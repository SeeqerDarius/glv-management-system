"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isAdminRole } from "@/lib/roles";
import { smsProviderConfigured } from "@/lib/sms-provider";
import { CUSTOMER_ACCOUNT_STATEMENT_TYPE, dispatchDueSms } from "@/lib/sms-notifications";
import { normalizeSmsPhone } from "@/lib/sms-rules";
import { appendSmsSupportFooter } from "@/lib/sms-message";
import { accountStatementLines } from "@/lib/account-statement";

function clean(value: FormDataEntryValue | null) {
  return String(value ?? "").trim();
}

export async function sendAccountStatementSms(formData: FormData) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId || !isAdminRole(session.user.role)) throw new Error("Unauthorized");

  const accountId = clean(formData.get("accountId"));
  const idempotencyKey = clean(formData.get("idempotencyKey"));
  const returnTo = `/accounts/${encodeURIComponent(accountId)}`;
  if (!accountId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idempotencyKey)) {
    redirect(`${returnTo}?statement=invalid`);
  }
  if (!smsProviderConfigured()) redirect(`${returnTo}?statement=provider`);

  const settings = await prisma.setting.findFirst({
    select: { smsNotificationsEnabled: true, defaultCurrency: true },
  });
  if (!settings?.smsNotificationsEnabled) redirect(`${returnTo}?statement=paused`);

  const source = await prisma.customerAccount.findUnique({
    where: { id: accountId },
    include: {
      customer: { select: { id: true, fullName: true, phone: true, customerId: true } },
      product: { select: { name: true } },
      payments: {
        orderBy: [{ paymentDate: "asc" }, { createdAt: "asc" }],
        select: { paymentDate: true, receiptNo: true, amount: true, method: true },
      },
    },
  });
  if (!source) redirect("/accounts");
  const recipient = normalizeSmsPhone(source.customer.phone);
  if (!recipient) redirect(`${returnTo}?statement=phone`);

  const dedupeKey = `${CUSTOMER_ACCOUNT_STATEMENT_TYPE}:${accountId}:${idempotencyKey}`;
  const duplicate = await prisma.smsNotification.findUnique({ where: { dedupeKey }, select: { id: true } });
  if (duplicate) redirect(`${returnTo}?statement=duplicate`);

  const generatedAt = new Date();
  const lines = accountStatementLines(source, settings.defaultCurrency || "GHS", generatedAt);
  const content = lines.join("\n");
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "https://glv-management-system.vercel.app";
  const result = await prisma.$transaction(async (tx) => {
    const document = await tx.customerDocument.create({
      data: {
        type: "ACCOUNT_STATEMENT",
        title: "Customer Account Statement",
        subject: `Account statement for ${source.product.name}`,
        content,
        customerId: source.customer.id,
        // Keep the point-in-time statement available if the account is later removed.
        accountId: null,
        createdBy: userId,
      },
    });
    const url = `${appUrl}/api/customer-statements/${document.publicToken}`;
    const firstName = source.customer.fullName.trim().split(/\s+/)[0] || "Customer";
    const body = appendSmsSupportFooter(
      `Hello ${firstName}, your ${source.product.name} account statement is ready. Current balance: ${settings.defaultCurrency || "GHS"} ${source.balance.toFixed(2)}. Download it here: ${url}`,
    );
    const notification = await tx.smsNotification.create({
      data: {
        type: CUSTOMER_ACCOUNT_STATEMENT_TYPE,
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
        action: "QUEUE_ACCOUNT_STATEMENT_SMS",
        entity: "CustomerAccount",
        entityId: accountId,
        newValue: JSON.stringify({ documentId: document.id, notificationId: notification.id, customerId: source.customer.id }),
      },
    });
    return notification;
  });

  after(() => dispatchDueSms(1, CUSTOMER_ACCOUNT_STATEMENT_TYPE, result.id)
    .catch(() => console.error("Account statement SMS dispatch failed; inspect the SMS queue.")));
  revalidatePath(returnTo);
  revalidatePath("/settings/sms/history");
  redirect(`${returnTo}?statement=queued`);
}
