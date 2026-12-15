"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isSuperAdminRole } from "@/lib/roles";
import { dispatchDueSms, MANUAL_BROADCAST_CUSTOMER_TYPE, MANUAL_BROADCAST_STAFF_TYPE } from "@/lib/sms-notifications";
import { appendSmsSupportFooter } from "@/lib/sms-message";
import { normalizeSmsPhone } from "@/lib/sms-rules";
import { smsProviderConfigured } from "@/lib/sms-provider";
import { formatGhanaScheduledAt, parseGhanaScheduledAt } from "@/lib/sms-schedule";
import { SMS_TEMPLATE_DEFINITIONS, type SmsTemplateKey, validateSmsTemplate } from "@/lib/sms-templates";

export async function retryFailedSms(form: FormData) {
  const session = await auth();
  if (!session?.user?.id || !isSuperAdminRole(session.user.role)) throw new Error("Unauthorized");
  const userId = session.user.id;
  const id = String(form.get("id") ?? "");
  await prisma.$transaction(async (tx) => {
    const changed = await tx.smsNotification.updateMany({ where: { id, status: "FAILED" },
      data: { status: "PENDING", scheduledAt: new Date(), attempts: 0, lastError: null } });
    if (changed.count) await tx.auditLog.create({ data: { userId,
      action: "RETRY_SMS", entity: "SmsNotification", entityId: id } });
  });
  after(() => dispatchDueSms().catch(() => console.error("SMS retry dispatch failed.")));
  revalidatePath("/notifications");
}

export async function updateSmsConfiguration(form: FormData) {
  const session = await auth();
  if (!session?.user?.id || !isSuperAdminRole(session.user.role)) throw new Error("Unauthorized");
  const userId = session.user.id;
  const enabled = form.get("smsNotificationsEnabled") === "on";
  await prisma.$transaction(async (tx) => {
    const existing = await tx.setting.findFirst({ orderBy: { createdAt: "asc" } });
    if (!existing) throw new Error("Company settings are not configured.");
    await tx.setting.update({ where: { id: existing.id }, data: { smsNotificationsEnabled: enabled } });
    await tx.auditLog.create({ data: {
      userId, action: enabled ? "ENABLE_SMS_NOTIFICATIONS" : "DISABLE_SMS_NOTIFICATIONS",
      entity: "Setting", entityId: existing.id,
      oldValue: JSON.stringify({ smsNotificationsEnabled: existing.smsNotificationsEnabled }),
      newValue: JSON.stringify({ smsNotificationsEnabled: enabled }),
    } });
  });
  revalidatePath("/notifications");
  revalidatePath("/settings");
}

export type SmsBroadcastState = { status: "idle" | "error" | "success"; message: string; queued?: number };

export async function sendSmsBroadcast(_previousState: SmsBroadcastState, form: FormData): Promise<SmsBroadcastState> {
  const session = await auth();
  if (!session?.user?.id || !isSuperAdminRole(session.user.role)) throw new Error("Unauthorized");

  const audience = String(form.get("audience") ?? "");
  const rawMessage = String(form.get("message") ?? "").trim();
  const batchId = String(form.get("batchId") ?? "");
  const sendWhen = String(form.get("sendWhen") ?? "now");
  const requestedTime = String(form.get("scheduledAt") ?? "");
  if (audience !== "customers" && audience !== "staff") return { status: "error", message: "Choose customers or staff." };
  if (sendWhen !== "now" && sendWhen !== "later") return { status: "error", message: "Choose when this broadcast should be sent." };
  if (!/^[0-9a-f-]{36}$/i.test(batchId)) return { status: "error", message: "Review the broadcast again before sending." };
  if (!rawMessage) return { status: "error", message: "Write a message before sending." };

  const requestedSchedule = sendWhen === "later" ? parseGhanaScheduledAt(requestedTime) : null;
  if (sendWhen === "later" && (!requestedSchedule || requestedSchedule.getTime() <= Date.now())) {
    return { status: "error", message: "Choose a future date and time in Ghana time." };
  }
  const scheduledAt = requestedSchedule ?? new Date();

  const body = appendSmsSupportFooter(rawMessage);
  if (body.length > 612) return { status: "error", message: "The message and support footer must fit within 612 characters." };
  const [settings, targets] = await Promise.all([
    prisma.setting.findFirst({ select: { smsNotificationsEnabled: true } }),
    audience === "customers"
      ? prisma.customer.findMany({ select: { id: true, phone: true } })
      : prisma.staff.findMany({ where: { active: true }, select: { id: true, phone: true } }),
  ]);
  if (!settings?.smsNotificationsEnabled) return { status: "error", message: "SMS notifications are paused. Enable SMS in Notifications first." };
  if (!smsProviderConfigured()) return { status: "error", message: "The SMS provider is not configured. No messages were queued." };

  const eligible = targets.flatMap((target) => {
    const recipient = normalizeSmsPhone(target.phone);
    return recipient ? [{ id: target.id, recipient }] : [];
  });
  if (!eligible.length) return { status: "error", message: `No ${audience} have a valid primary phone number. Nothing was queued.` };

  const type = audience === "customers" ? MANUAL_BROADCAST_CUSTOMER_TYPE : MANUAL_BROADCAST_STAFF_TYPE;
  const queuedIds: string[] = [];
  const result = await prisma.$transaction(async (tx) => {
    const created = await tx.smsNotification.createMany({
      data: eligible.map(({ id, recipient }) => ({
        type,
        sourceId: id,
        dedupeKey: `MANUAL_BROADCAST:${batchId}:${id}`,
        recipient,
        body,
        status: "PENDING",
        scheduledAt,
        lastError: null,
      })),
      skipDuplicates: true,
    });
    if (created.count) {
      const records = await tx.smsNotification.findMany({
        where: { type, dedupeKey: { startsWith: `MANUAL_BROADCAST:${batchId}:` } },
        select: { id: true },
      });
      queuedIds.push(...records.map((record) => record.id));
      await tx.auditLog.create({ data: {
        userId: session.user.id!,
        action: sendWhen === "later" ? "MANUAL_SMS_BROADCAST_SCHEDULED" : "MANUAL_SMS_BROADCAST_QUEUED",
        entity: "SmsBroadcast",
        entityId: batchId,
        newValue: JSON.stringify({ audience, queued: created.count, message: body, scheduledAt: scheduledAt.toISOString() }),
      } });
    }
    return created.count;
  });

  if (!result) return { status: "success", message: "This broadcast was already queued.", queued: 0 };
  if (sendWhen === "now") after(async () => {
    // Process in bounded sets. If the platform ends background work early,
    // remaining PENDING messages stay in the normal SMS queue for the cron worker.
    for (let offset = 0; offset < queuedIds.length; offset += 100) {
      await dispatchDueSms(100, type, undefined, queuedIds.slice(offset, offset + 100));
    }
  });
  revalidatePath("/notifications");
  return sendWhen === "later"
    ? { status: "success", message: `Scheduled ${result} SMS messages for ${formatGhanaScheduledAt(scheduledAt)} Ghana time. They will appear in the Delivery queue until sent.`, queued: result }
    : { status: "success", message: `Queued ${result} SMS messages. Check the delivery queue for provider status.`, queued: result };
}

const templateFields: Record<SmsTemplateKey, string> = {
  salary: "smsSalaryTemplate", welcome: "smsWelcomeTemplate",
  progress70: "smsProgress70Template", missedWeek: "smsMissedWeekTemplate",
  weeklySummary: "smsWeeklySummaryTemplate",
  weeklySummaryShort: "smsWeeklySummaryShortTemplate",
  weeklyStaffPerformance: "smsWeeklyStaffPerformanceTemplate",
  staffReassignment: "smsCustomerStaffReassignmentTemplate",
  staffCustomerAssigned: "smsStaffCustomerAssignedTemplate",
  staffLogin: "smsStaffLoginTemplate",
  accountStatement: "smsAccountStatementTemplate",
  accountBalanceSummary: "smsAccountBalanceSummaryTemplate",
};

export async function updateSmsTemplates(form: FormData) {
  const session = await auth();
  if (!session?.user?.id || !isSuperAdminRole(session.user.role)) throw new Error("Unauthorized");
  const userId = session.user.id;
  const resetAll = form.get("intent") === "reset";
  const templates = Object.fromEntries(Object.entries(templateFields).map(([key, field]) => {
    const templateKey = key as SmsTemplateKey;
    const value = resetAll ? SMS_TEMPLATE_DEFINITIONS[templateKey].defaultTemplate : String(form.get(`${templateKey}Template`) ?? "");
    return [field, validateSmsTemplate(templateKey, value)];
  }));
  await prisma.$transaction(async (tx) => {
    const existing = await tx.setting.findFirst({ orderBy: { createdAt: "asc" } });
    if (!existing) throw new Error("Company settings are not configured.");
    await tx.setting.update({ where: { id: existing.id }, data: templates });
    await tx.auditLog.create({ data: {
      userId, action: resetAll ? "RESET_SMS_TEMPLATES" : "UPDATE_SMS_TEMPLATES",
      entity: "Setting", entityId: existing.id,
      newValue: JSON.stringify({ templates: Object.keys(templateFields) }),
    } });
  });
  revalidatePath("/settings/sms");
}
