"use server";

import { after } from "next/server";
import { UserPermission } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/roles";
import { smsProviderConfigured } from "@/lib/sms-provider";
import { CUSTOMER_ACCOUNT_BALANCE_SUMMARY_TYPE, CUSTOMER_ACCOUNT_STATEMENT_TYPE, dispatchDueSms } from "@/lib/sms-notifications";
import { normalizeSmsPhone } from "@/lib/sms-rules";
import { appendSmsSupportFooter } from "@/lib/sms-message";
import { accountStatementFingerprint, accountStatementLines, statementMoney } from "@/lib/account-statement";
import { renderSmsTemplate } from "@/lib/sms-templates";

function clean(value: FormDataEntryValue | null) {
  return String(value ?? "").trim();
}

export async function sendAccountStatementSms(formData: FormData) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId || !hasPermission(session.user.role, session.user.permissions, UserPermission.MANAGE_ACCOUNTS)) throw new Error("Unauthorized");

  const accountId = clean(formData.get("accountId"));
  const idempotencyKey = clean(formData.get("idempotencyKey"));
  const previewFingerprint = clean(formData.get("previewFingerprint"));
  const previewDateValue = clean(formData.get("previewDate"));
  const mode = clean(formData.get("sendMode"));
  const returnTo = `/accounts/${encodeURIComponent(accountId)}`;
  const previewDate = new Date(previewDateValue);
  if (!accountId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idempotencyKey) ||
      !/^[0-9a-f]{64}$/i.test(previewFingerprint) || Number.isNaN(previewDate.getTime()) ||
      !["statement", "balance"].includes(mode)) {
    redirect(`${returnTo}?statement=invalid`);
  }
  if (!smsProviderConfigured()) redirect(`${returnTo}?statement=provider`);

  const settings = await prisma.setting.findFirst({
    select: {
      smsNotificationsEnabled: true,
      defaultCurrency: true,
      smsAccountStatementTemplate: true,
      smsAccountBalanceSummaryTemplate: true,
    },
  });
  if (!settings?.smsNotificationsEnabled) redirect(`${returnTo}?statement=paused`);

  const source = await prisma.customerAccount.findUnique({
    where: { id: accountId },
    include: {
      customer: { select: { id: true, fullName: true, phone: true, customerId: true } },
      product: { select: { name: true } },
      payments: {
        orderBy: [{ paymentDate: "asc" }, { receiptNo: "asc" }],
        select: { paymentDate: true, receiptNo: true, amount: true, method: true },
      },
    },
  });
  if (!source) redirect("/accounts");
  const currency = settings.defaultCurrency || "GHS";
  if (accountStatementFingerprint(source, currency) !== previewFingerprint) {
    redirect(`${returnTo}?statement=changed`);
  }
  const recipient = normalizeSmsPhone(source.customer.phone);
  if (!recipient) redirect(`${returnTo}?statement=phone`);

  const notificationType = mode === "balance" ? CUSTOMER_ACCOUNT_BALANCE_SUMMARY_TYPE : CUSTOMER_ACCOUNT_STATEMENT_TYPE;
  const dedupeKey = `${notificationType}:${accountId}:${idempotencyKey}`;
  const duplicate = await prisma.smsNotification.findUnique({ where: { dedupeKey }, select: { id: true } });
  if (duplicate) redirect(`${returnTo}?statement=duplicate`);

  const generatedAt = new Date();
  const result = await prisma.$transaction(async (tx) => {
    const document = mode === "statement"
      ? await tx.customerDocument.create({
          data: {
            type: "ACCOUNT_STATEMENT",
            title: "Customer Account Statement",
            subject: `Account statement for ${source.product.name}`,
            content: accountStatementLines(source, currency, previewDate).join("\n"),
            customerId: source.customer.id,
            // Keep the point-in-time statement available if the account is later removed.
            accountId: null,
            createdBy: userId,
          },
          select: { id: true, publicToken: true },
        })
      : null;
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://glv-management-system.vercel.app";
    const statementUrl = document ? `${appUrl}/api/customer-statements/${document.publicToken}` : null;
    const firstName = source.customer.fullName.trim().split(/\s+/)[0] || "Customer";
    const message = mode === "balance"
      ? renderSmsTemplate("accountBalanceSummary", settings.smsAccountBalanceSummaryTemplate, {
          customerName: firstName,
          productName: source.product.name,
          paidAmount: statementMoney(source.totalPaid, currency),
          balance: statementMoney(source.balance, currency),
        })
      : renderSmsTemplate("accountStatement", settings.smsAccountStatementTemplate, {
          customerName: firstName,
          productName: source.product.name,
          balance: statementMoney(source.balance, currency),
          statementUrl: statementUrl ?? "",
        });
    const body = appendSmsSupportFooter(message);
    const notification = await tx.smsNotification.create({
      data: {
        type: notificationType,
        sourceId: source.customer.id,
        dedupeKey,
        recipient,
        body,
        status: "PENDING",
        scheduledAt: generatedAt,
      },
      select: { id: true },
    });
    await tx.auditLog.create({
      data: {
        userId,
        action: mode === "balance" ? "QUEUE_ACCOUNT_BALANCE_SUMMARY_SMS" : "QUEUE_ACCOUNT_STATEMENT_SMS",
        entity: "CustomerAccount",
        entityId: accountId,
        newValue: JSON.stringify({ documentId: document?.id ?? null, notificationId: notification.id, customerId: source.customer.id, mode }),
      },
    });
    return notification;
  });

  after(() => dispatchDueSms(1, notificationType, result.id)
    .catch(() => console.error("Account SMS dispatch failed; inspect the SMS queue.")));
  revalidatePath(returnTo);
  revalidatePath("/settings/sms/history");
  redirect(`${returnTo}?statement=queued&statementMode=${mode}`);
}
