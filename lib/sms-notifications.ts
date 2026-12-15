import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getEffectiveAccountStatus } from "@/lib/accounts";
import { collectionTargetForWeek } from "@/lib/collection-targets";
import {
  expectedWeeklyAmount, hasSmsRecipient, metWeeklyTarget, MISSED_PAYMENT_WINDOW_DAYS,
  missedPaymentPeriod, normalizeSmsPhone, reachedSmsMilestone,
} from "./sms-rules";
import { sendSms, SmsSendError, smsProviderConfigured } from "./sms-provider";
import { renderSmsTemplate, smsFirstName } from "./sms-templates";
import { randomUUID } from "node:crypto";
import { appendSmsSupportFooter } from "./sms-message";

type Client = Prisma.TransactionClient;
const money = (value: number, currency = "GHS") => `${currency} ${value.toFixed(2)}`;
export const CUSTOMER_CUSTOM_MESSAGE_TYPE = "CUSTOMER_CUSTOM_MESSAGE";
export const CUSTOMER_ACCOUNT_STATEMENT_TYPE = "CUSTOMER_ACCOUNT_STATEMENT";
export const CUSTOMER_ACCOUNT_BALANCE_SUMMARY_TYPE = "CUSTOMER_ACCOUNT_BALANCE_SUMMARY";
export const CUSTOMER_STAFF_REASSIGNED_TYPE = "CUSTOMER_STAFF_REASSIGNED";
export const STAFF_CUSTOMER_ASSIGNED_TYPE = "STAFF_CUSTOMER_ASSIGNED";
export const STAFF_LOGIN_LINK_TYPE = "STAFF_LOGIN_LINK";
export const MANUAL_BROADCAST_CUSTOMER_TYPE = "MANUAL_BROADCAST_CUSTOMER";
export const MANUAL_BROADCAST_STAFF_TYPE = "MANUAL_BROADCAST_STAFF";

const NO_RECIPIENT_REASON = "No usable phone number on the record. Nothing was sent.";

async function queue(tx: Client, data: {
  type: string; sourceId: string; dedupeKey: string; recipient: string | null; body: string;
  scheduledAt?: Date;
}) {
  const recipient = normalizeSmsPhone(data.recipient);
  // A customer or staff member without a usable number is skipped outright, so
  // nothing is queued and the provider is never called on their behalf.
  if (!recipient) return { count: 0 };
  return tx.smsNotification.createMany({
    data: [{ ...data, body: appendSmsSupportFooter(data.body), recipient, status: "PENDING", lastError: null }],
    skipDuplicates: true,
  });
}

export async function queueAccountSms(tx: Client, accountId: string, type: "WELCOME" | "PROGRESS_70") {
  const settings = await tx.setting.findFirst();
  if (!settings?.smsNotificationsEnabled) return;
  const account = await tx.customerAccount.findUnique({ where: { id: accountId }, include: { customer: true, product: true } });
  if (!account || ["CLOSED", "CANCELLED", "ARCHIVED", "SUSPENDED"].includes(account.status)) return;
  if (type === "PROGRESS_70" && !reachedSmsMilestone(account.totalPaid, account.targetAmount)) return;
  const body = type === "WELCOME"
    ? renderSmsTemplate("welcome", settings.smsWelcomeTemplate, {
      customerName: smsFirstName(account.customer.fullName), productName: account.product.name,
      startDate: account.startDate.toISOString().slice(0, 10),
      targetAmount: money(account.targetAmount, settings.defaultCurrency),
      dailyAmount: money(account.dailyAmount, settings.defaultCurrency),
    })
    : renderSmsTemplate("progress70", settings.smsProgress70Template, {
      customerName: smsFirstName(account.customer.fullName), productName: account.product.name,
      paidAmount: money(account.totalPaid, settings.defaultCurrency),
      balance: money(account.balance, settings.defaultCurrency),
    });
  await queue(tx, { type, sourceId: account.id, dedupeKey: `${type}:${account.id}`,
    recipient: account.customer.phone, body,
    scheduledAt: type === "WELCOME" ? new Date(Math.max(Date.now(), account.startDate.getTime())) : new Date() });
  if (type === "PROGRESS_70") {
    // A corrected payment can drop below 70% before dispatch, cancelling the notice.
    // Permit a later real crossing to re-arm it; accepted/unknown messages stay untouched.
    const recipient = normalizeSmsPhone(account.customer.phone);
    if (recipient) {
      await tx.smsNotification.updateMany({
        where: { dedupeKey: `${type}:${account.id}`, status: "CANCELLED" },
        data: { status: "PENDING", recipient, body: appendSmsSupportFooter(body), attempts: 0, scheduledAt: new Date(), lastError: null },
      });
    }
  }
}

/** Queue an administrator-written, plain-text SMS for one customer. */
export async function queueCustomCustomerSms(
  tx: Client,
  input: { customerId: string; body: string; idempotencyKey: string; userId: string },
) {
  const [customer, settings] = await Promise.all([
    tx.customer.findUnique({ where: { id: input.customerId }, select: { id: true, phone: true } }),
    tx.setting.findFirst({ select: { smsNotificationsEnabled: true } }),
  ]);
  if (!customer) return { queued: false as const, reason: "customer-not-found" as const };
  if (!settings?.smsNotificationsEnabled) return { queued: false as const, reason: "sms-paused" as const };
  const recipient = normalizeSmsPhone(customer.phone);
  if (!recipient) return { queued: false as const, reason: "invalid-phone" as const };

  const dedupeKey = `${CUSTOMER_CUSTOM_MESSAGE_TYPE}:${customer.id}:${input.idempotencyKey}`;
  const created = await tx.smsNotification.createMany({
    data: [{
      type: CUSTOMER_CUSTOM_MESSAGE_TYPE,
      sourceId: customer.id,
      dedupeKey,
      recipient,
      body: appendSmsSupportFooter(input.body),
      status: "PENDING",
      scheduledAt: new Date(),
      lastError: null,
    }],
    skipDuplicates: true,
  });
  const message = await tx.smsNotification.findUnique({ where: { dedupeKey }, select: { id: true } });
  if (created.count) {
    await tx.auditLog.create({ data: {
      userId: input.userId,
      action: "QUEUE_CUSTOMER_CUSTOM_SMS",
      entity: "Customer",
      entityId: customer.id,
      newValue: JSON.stringify({ notificationId: message?.id, recipient, body: input.body }),
    } });
  }
  return {
    queued: created.count === 1,
    duplicate: created.count === 0,
    notificationId: message?.id ?? null,
  } as const;
}

/** Queue a customer notice after an administrator reassigns their account owner. */
export async function queueCustomerStaffReassignmentSms(
  tx: Client,
  input: { customerId: string; staffId: string; userId: string },
) {
  const [customer, staff, settings] = await Promise.all([
    tx.customer.findUnique({
      where: { id: input.customerId },
      select: { id: true, fullName: true, phone: true, staffId: true },
    }),
    tx.staff.findUnique({
      where: { id: input.staffId },
      select: { id: true, fullName: true, code: true, phone: true, active: true },
    }),
    tx.setting.findFirst({ select: { smsNotificationsEnabled: true, smsCustomerStaffReassignmentTemplate: true } }),
  ]);
  if (!customer || customer.staffId !== input.staffId || !staff?.active) return null;
  if (!settings?.smsNotificationsEnabled) return null;
  const recipient = normalizeSmsPhone(customer.phone);
  const staffPhone = normalizeSmsPhone(staff.phone);
  if (!recipient || !staffPhone) return null;
  const displayStaffPhone = `0${staffPhone.slice(4)}`;
  const body = appendSmsSupportFooter(renderSmsTemplate("staffReassignment", settings.smsCustomerStaffReassignmentTemplate, {
    customerName: smsFirstName(customer.fullName),
    staffName: staff.fullName,
    staffCode: staff.code,
    staffPhone: displayStaffPhone,
  }));
  const dedupeKey = `${CUSTOMER_STAFF_REASSIGNED_TYPE}:${customer.id}:${staff.id}:${randomUUID()}`;
  const created = await tx.smsNotification.createMany({
    data: [{
      type: CUSTOMER_STAFF_REASSIGNED_TYPE,
      sourceId: customer.id,
      dedupeKey,
      recipient,
      body,
      status: "PENDING",
      scheduledAt: new Date(),
      lastError: null,
    }],
    skipDuplicates: true,
  });
  const message = created.count
    ? await tx.smsNotification.findUnique({ where: { dedupeKey }, select: { id: true } })
    : null;
  if (message) {
    await tx.auditLog.create({ data: {
      userId: input.userId,
      action: "QUEUE_CUSTOMER_STAFF_REASSIGNMENT_SMS",
      entity: "Customer",
      entityId: customer.id,
      newValue: JSON.stringify({ notificationId: message.id, staffId: staff.id, recipient, staffPhone: displayStaffPhone }),
    } });
  }
  return message?.id ?? null;
}

/** Notify the newly assigned staff member with the customer's contact details. */
export async function queueStaffCustomerAssignedSms(
  tx: Client,
  input: { customerId: string; staffId: string; userId: string },
) {
  const [customer, staff, settings] = await Promise.all([
    tx.customer.findUnique({
      where: { id: input.customerId },
      select: { id: true, customerId: true, fullName: true, phone: true, staffId: true },
    }),
    tx.staff.findUnique({
      where: { id: input.staffId },
      select: { id: true, phone: true, active: true },
    }),
    tx.setting.findFirst({ select: { smsNotificationsEnabled: true, smsStaffCustomerAssignedTemplate: true } }),
  ]);
  if (!customer || customer.staffId !== input.staffId || !staff?.active || !settings?.smsNotificationsEnabled) return null;
  const recipient = normalizeSmsPhone(staff.phone);
  if (!recipient) return null;
  const normalizedCustomerPhone = normalizeSmsPhone(customer.phone);
  const customerPhone = normalizedCustomerPhone
    ? `0${normalizedCustomerPhone.slice(4)}`
    : "not recorded";
  const body = renderSmsTemplate("staffCustomerAssigned", settings.smsStaffCustomerAssignedTemplate, {
    customerName: customer.fullName,
    customerId: customer.customerId,
    customerPhone,
  });
  const dedupeKey = `${STAFF_CUSTOMER_ASSIGNED_TYPE}:${customer.id}:${staff.id}:${randomUUID()}`;
  const created = await tx.smsNotification.createMany({
    data: [{
      type: STAFF_CUSTOMER_ASSIGNED_TYPE,
      sourceId: customer.id,
      dedupeKey,
      recipient,
      body: appendSmsSupportFooter(body),
      status: "PENDING",
      scheduledAt: new Date(),
      lastError: null,
    }],
    skipDuplicates: true,
  });
  if (!created.count) return null;
  const message = await tx.smsNotification.findUnique({ where: { dedupeKey }, select: { id: true } });
  if (message) {
    await tx.auditLog.create({ data: {
      userId: input.userId,
      action: "QUEUE_STAFF_CUSTOMER_ASSIGNED_SMS",
      entity: "Customer",
      entityId: customer.id,
      newValue: JSON.stringify({ notificationId: message.id, staffId: staff.id, recipient }),
    } });
  }
  return message?.id ?? null;
}

function staffLoginUrl() {
  const configuredBase = process.env.NEXT_PUBLIC_APP_URL || "https://glv-management-system.vercel.app";
  return new URL("/login", configuredBase).toString();
}

/** Queue the already-created staff member's sign-in link. Never includes a password. */
export async function queueStaffLoginLinkSms(
  tx: Client,
  input: { staffId: string; userId: string },
) {
  const [staff, settings] = await Promise.all([
    tx.staff.findUnique({
      where: { id: input.staffId },
      select: { id: true, fullName: true, email: true, phone: true, active: true, user: { select: { id: true } } },
    }),
    tx.setting.findFirst({ select: { smsNotificationsEnabled: true, smsStaffLoginTemplate: true } }),
  ]);
  if (!staff || !staff.active || !staff.user || !settings?.smsNotificationsEnabled) return null;
  const recipient = normalizeSmsPhone(staff.phone);
  if (!recipient) return null;
  const body = renderSmsTemplate("staffLogin", settings.smsStaffLoginTemplate, {
    staffName: staff.fullName,
    staffEmail: staff.email,
    signInUrl: staffLoginUrl(),
  });
  const dedupeKey = `${STAFF_LOGIN_LINK_TYPE}:${staff.id}:${randomUUID()}`;
  const created = await tx.smsNotification.createMany({
    data: [{
      type: STAFF_LOGIN_LINK_TYPE,
      sourceId: staff.id,
      dedupeKey,
      recipient,
      body: appendSmsSupportFooter(body),
      status: "PENDING",
      scheduledAt: new Date(),
      lastError: null,
    }],
    skipDuplicates: true,
  });
  if (!created.count) return null;
  const message = await tx.smsNotification.findUnique({ where: { dedupeKey }, select: { id: true } });
  if (message) {
    await tx.auditLog.create({ data: {
      userId: input.userId,
      action: "QUEUE_STAFF_LOGIN_LINK_SMS",
      entity: "Staff",
      entityId: staff.id,
      newValue: JSON.stringify({ notificationId: message.id, recipient }),
    } });
  }
  return message?.id ?? null;
}

export async function queueSalarySms(tx: Client, paymentId: string) {
  const settings = await tx.setting.findFirst();
  if (!settings?.smsNotificationsEnabled) return;
  const payment = await tx.staffSalaryPayment.findUnique({ where: { id: paymentId }, include: { staff: true } });
  if (!payment) return;
  await queue(tx, { type: "SALARY", sourceId: payment.id, dedupeKey: `SALARY:${payment.id}`,
    recipient: payment.staff.phone,
    body: renderSmsTemplate("salary", settings.smsSalaryTemplate, {
      staffName: smsFirstName(payment.staff.fullName), amount: money(payment.amount, settings.defaultCurrency),
      salaryMonth: payment.salaryMonth.toISOString().slice(0, 7),
      paymentDate: payment.paymentDate.toISOString().slice(0, 10),
    }) });
}

const accountInclude = { customer: { include: { staff: true } }, product: true, payments: { orderBy: { createdAt: "desc" as const }, take: 1 } };

export async function queueMissedPaymentSms(now = new Date()) {
  const settings = await prisma.setting.findFirst();
  if (!settings?.smsNotificationsEnabled) return { queued: 0 };
  let cursor: string | undefined;
  let queued = 0;
  // Bounded pages keep scans from loading the entire customer database at once.
  for (;;) {
    const accounts = await prisma.customerAccount.findMany({
      where: { status: { in: ["ACTIVE", "OVERDUE"] }, balance: { gt: 0 }, startDate: { lte: now } },
      include: accountInclude, orderBy: { id: "asc" }, take: 200,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    if (!accounts.length) break;
    for (const account of accounts) {
      const period = missedPaymentPeriod(account, now);
      if (!period) continue;
      // No number means the reminder is skipped entirely, never queued.
      if (!hasSmsRecipient(account.customer.phone)) continue;
      const result = await queue(prisma, { type: "MISSED_WEEK", sourceId: account.id,
        dedupeKey: `MISSED_WEEK:${account.id}:${period}`, recipient: account.customer.phone,
        body: renderSmsTemplate("missedWeek", settings.smsMissedWeekTemplate, {
          customerName: smsFirstName(account.customer.fullName), productName: account.product.name,
          balance: money(account.balance, settings.defaultCurrency),
          daysSincePayment: String(Math.max(MISSED_PAYMENT_WINDOW_DAYS,
            Math.floor((now.getTime() - (account.payments[0]?.createdAt ?? account.startDate).getTime()) / 86_400_000))),
          staffName: smsFirstName(account.customer.staff.fullName),
        }) });
      queued += result.count;
    }
    cursor = accounts[accounts.length - 1].id;
  }
  return { queued };
}

function weekRange(date: Date) {
  const start = new Date(date);
  const day = start.getDay();
  start.setDate(start.getDate() + (day === 0 ? -6 : 1 - day));
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  end.setHours(23, 59, 59, 999);
  return { start, end };
}

export async function queueWeeklyCustomerSummarySms(tx: Client, staffId: string, depositDate: Date) {
  const settings = await tx.setting.findFirst();
  if (!settings?.smsNotificationsEnabled) return { queued: 0 };
  const staff = await tx.staff.findUnique({ where: { id: staffId }, select: { fullName: true } });
  if (!staff) return { queued: 0 };
  const { start, end } = weekRange(depositDate);
  const payments = await tx.payment.findMany({
    where: { paymentDate: { gte: start, lte: end }, account: { customer: { staffId } } },
    select: { amount: true, account: { select: { customer: { select: { id: true, fullName: true, phone: true } } } } },
  });
  const customers = new Map<string, { fullName: string; phone: string | null; amount: number }>();
  for (const payment of payments) {
    const customer = payment.account.customer;
    const current = customers.get(customer.id);
    customers.set(customer.id, { fullName: customer.fullName, phone: customer.phone, amount: (current?.amount ?? 0) + payment.amount });
  }

  // The expected weekly amount is the daily amount of every plan the customer is
  // still collecting on, so a customer with two plans is measured against both.
  const collectingAccounts = customers.size
    ? await tx.customerAccount.findMany({
      where: {
        customerId: { in: Array.from(customers.keys()) },
        status: { notIn: ["CANCELLED", "CLOSED"] },
        balance: { gt: 0 },
        startDate: { lte: end },
      },
      select: { customerId: true, dailyAmount: true },
    })
    : [];
  const dailyAmounts = new Map<string, number[]>();
  for (const account of collectingAccounts) {
    const current = dailyAmounts.get(account.customerId) ?? [];
    current.push(account.dailyAmount);
    dailyAmounts.set(account.customerId, current);
  }

  let queued = 0;
  const weekKey = start.toISOString().slice(0, 10);
  for (const [customerId, customer] of customers) {
    // Skipped before any work: no number means no message at all.
    const recipient = normalizeSmsPhone(customer.phone);
    if (!recipient) continue;

    const expected = expectedWeeklyAmount(dailyAmounts.get(customerId) ?? []);
    const onTarget = metWeeklyTarget(customer.amount, expected);
    const templateKey = onTarget ? "weeklySummary" : "weeklySummaryShort";
    const body = renderSmsTemplate(templateKey,
      onTarget ? settings.smsWeeklySummaryTemplate : settings.smsWeeklySummaryShortTemplate, {
      customerName: smsFirstName(customer.fullName),
      weeklyAmount: money(customer.amount, settings.defaultCurrency),
      expectedAmount: money(expected, settings.defaultCurrency),
      shortfallAmount: money(Math.max(expected - customer.amount, 0), settings.defaultCurrency),
      weekStart: weekKey, weekEnd: end.toISOString().slice(0, 10), staffName: smsFirstName(staff.fullName),
    });
    const dedupeKey = `WEEKLY_SUMMARY:${staffId}:${customerId}:${weekKey}`;
    const result = await queue(tx, { type: "WEEKLY_SUMMARY", sourceId: customerId, dedupeKey, recipient: customer.phone, body });
    queued += result.count;
    // A later deposit in the same week refreshes the amount and the wording.
    await tx.smsNotification.updateMany({
      where: { dedupeKey, status: "PENDING" },
      data: { recipient, body: appendSmsSupportFooter(body), lastError: null },
    });
  }
  return { queued };
}

async function weeklyStaffPerformanceContent(
  tx: Client,
  staffId: string,
  reportWeekStart: Date,
) {
  const settings = await tx.setting.findFirst();
  if (!settings?.smsNotificationsEnabled) return null;
  const staff = await tx.staff.findMany({ where: { active: true }, orderBy: { fullName: "asc" } });
  const member = staff.find((candidate) => candidate.id === staffId);
  if (!member) return null;

  const newWeekStart = new Date(reportWeekStart);
  newWeekStart.setDate(newWeekStart.getDate() + 7);
  const { end: newWeekEnd } = weekRange(newWeekStart);
  const previousWeekEnd = new Date(newWeekStart.getTime() - 1);
  // Weekly Recorded comes from customer payment records, not the trigger deposit.
  const payments = await tx.payment.findMany({
    where: {
      paymentDate: { gte: reportWeekStart, lt: newWeekStart },
      account: { customer: { staffId: { in: staff.map((candidate) => candidate.id) } } },
    },
    select: { amount: true, account: { select: { customer: { select: { staffId: true } } } } },
  });
  const collectionsByStaff = new Map<string, number>();
  for (const payment of payments) {
    const paymentStaffId = payment.account.customer.staffId;
    if (paymentStaffId) {
      collectionsByStaff.set(paymentStaffId, (collectionsByStaff.get(paymentStaffId) ?? 0) + payment.amount);
    }
  }

  const accounts = await tx.customerAccount.findMany({
    where: { customer: { staffId: { in: staff.map((candidate) => candidate.id) } } },
    select: {
      status: true,
      expectedEndDate: true,
      startDate: true,
      balance: true,
      dailyAmount: true,
      customer: { select: { staffId: true } },
    },
  });
  const previousWeekTargets = new Map<string, number>();
  const newWeekTargets = new Map<string, number>();
  const activeAccountsByStaff = new Map<string, number>();
  for (const account of accounts) {
    const accountStaffId = account.customer.staffId;
    if (!accountStaffId) continue;
    if (getEffectiveAccountStatus(account) === "ACTIVE") {
      activeAccountsByStaff.set(accountStaffId, (activeAccountsByStaff.get(accountStaffId) ?? 0) + 1);
    }
    if (["CANCELLED", "CLOSED"].includes(account.status) || account.balance <= 0 || account.startDate > newWeekEnd) continue;
    previousWeekTargets.set(accountStaffId, (previousWeekTargets.get(accountStaffId) ?? 0) + collectionTargetForWeek(account, reportWeekStart));
    newWeekTargets.set(accountStaffId, (newWeekTargets.get(accountStaffId) ?? 0) + collectionTargetForWeek(account, newWeekStart));
  }

  // Both weekly and monthly staff ranking use the Active account count shown in Reports.
  const activeAccountCount = activeAccountsByStaff.get(member.id) ?? 0;
  const rank = 1 + staff.filter((candidate) =>
    (activeAccountsByStaff.get(candidate.id) ?? 0) > activeAccountCount
  ).length;
  const collected = collectionsByStaff.get(member.id) ?? 0;
  const target = previousWeekTargets.get(member.id) ?? 0;
  const collectedCents = Math.round(collected * 100);
  const targetCents = Math.round(target * 100);
  const achievement = targetCents > 0 ? collectedCents / targetCents : null;
  const weekKey = reportWeekStart.toISOString().slice(0, 10);
  const body = renderSmsTemplate("weeklyStaffPerformance", settings.smsWeeklyStaffPerformanceTemplate, {
    staffName: smsFirstName(member.fullName),
    previousWeekDeposit: money(collected, settings.defaultCurrency),
    previousWeekCollection: money(collected, settings.defaultCurrency),
    targetAchievement: achievement !== null ? `${(achievement * 100).toFixed(2)}%` : "N/A",
    rank: String(rank),
    rankedStaffCount: String(staff.length),
    newWeekTarget: money(newWeekTargets.get(member.id) ?? 0, settings.defaultCurrency),
    previousWeekStart: weekKey,
    previousWeekEnd: previousWeekEnd.toISOString().slice(0, 10),
    newWeekStart: newWeekStart.toISOString().slice(0, 10),
    newWeekEnd: newWeekEnd.toISOString().slice(0, 10),
  });
  return { recipient: member.phone, body };
}

function weeklyPerformanceSendTime(reportWeekStart: Date) {
  const sendAt = new Date(reportWeekStart);
  sendAt.setDate(sendAt.getDate() + 7);
  // Ghana time is UTC; this corresponds to Monday at 08:00 in production.
  sendAt.setUTCHours(8, 0, 0, 0);
  return sendAt;
}

/** Queue the recording staff member's performance SMS for the following Monday at 08:00 Ghana time. */
export async function queueWeeklyStaffPerformanceSms(
  tx: Client,
  depositId: string,
  now = new Date(),
) {
  const settings = await tx.setting.findFirst();
  if (!settings?.smsNotificationsEnabled) return { queued: 0 };

  const { start: currentWeekStart } = weekRange(now);
  const previousWeekStart = new Date(currentWeekStart);
  previousWeekStart.setDate(previousWeekStart.getDate() - 7);
  const triggerDeposit = await tx.staffDeposit.findUnique({
    where: { id: depositId },
    select: { id: true, staffId: true, depositDate: true },
  });
  if (!triggerDeposit) return { queued: 0 };
  const { start: reportWeekStart } = weekRange(triggerDeposit.depositDate);
  // Staff deposits can be backdated to Sunday's reporting date. Accept the
  // week just ending and the week that just ended; older deposit dates must
  // not be described as last week's performance.
  if (reportWeekStart.getTime() !== currentWeekStart.getTime() &&
      reportWeekStart.getTime() !== previousWeekStart.getTime()) return { queued: 0 };
  const content = await weeklyStaffPerformanceContent(tx, triggerDeposit.staffId, reportWeekStart);
  const recipient = content ? normalizeSmsPhone(content.recipient) : null;
  if (!content || !recipient) return { queued: 0 };

  const weekKey = reportWeekStart.toISOString().slice(0, 10);
  const dedupeKey = `WEEKLY_STAFF_PERFORMANCE:${triggerDeposit.staffId}:${weekKey}`;
  const result = await queue(tx, {
    type: "WEEKLY_STAFF_PERFORMANCE",
    sourceId: triggerDeposit.id,
    dedupeKey,
    recipient,
    body: appendSmsSupportFooter(content.body),
    scheduledAt: weeklyPerformanceSendTime(reportWeekStart),
  });
  await tx.smsNotification.updateMany({
    where: { dedupeKey, status: "PENDING" },
    data: {
      sourceId: triggerDeposit.id,
      recipient,
      body: appendSmsSupportFooter(content.body),
      scheduledAt: weeklyPerformanceSendTime(reportWeekStart),
      lastError: null,
    },
  });
  return { queued: result.count };
}

async function currentRecipient(message: { type: string; sourceId: string; dedupeKey: string }) {
  if (message.type === MANUAL_BROADCAST_CUSTOMER_TYPE) {
    const customer = await prisma.customer.findUnique({ where: { id: message.sourceId }, select: { phone: true } });
    return customer ? { phone: customer.phone } : null;
  }
  if (message.type === MANUAL_BROADCAST_STAFF_TYPE) {
    const staff = await prisma.staff.findUnique({ where: { id: message.sourceId }, select: { phone: true, active: true } });
    return staff?.active ? { phone: staff.phone } : null;
  }
  if (message.type === "SALARY") {
    const payment = await prisma.staffSalaryPayment.findUnique({ where: { id: message.sourceId }, include: { staff: true } });
    return payment ? { phone: payment.staff.phone } : null;
  }
  if (message.type === "WEEKLY_SUMMARY") {
    const staffId = message.dedupeKey.split(":")[1];
    const customer = await prisma.customer.findUnique({ where: { id: message.sourceId }, select: { phone: true, staffId: true } });
    return customer && customer.staffId === staffId ? { phone: customer.phone } : null;
  }
  if (message.type === "WEEKLY_STAFF_PERFORMANCE") {
    const [, staffId, weekKey] = message.dedupeKey.split(":");
    const weekStart = new Date(`${weekKey}T00:00:00`);
    if (!staffId || !weekKey || Number.isNaN(weekStart.getTime())) return null;
    const weekEnd = new Date(weekStart);
    weekEnd.setDate(weekEnd.getDate() + 7);
    const [staff, triggerDeposit] = await Promise.all([
      prisma.staff.findUnique({ where: { id: staffId }, select: { id: true, phone: true, active: true } }),
      prisma.staffDeposit.findUnique({ where: { id: message.sourceId }, select: { id: true, staffId: true, depositDate: true } }),
    ]);
    if (!staff?.active || triggerDeposit?.staffId !== staff.id) return null;
    const { start: depositWeekStart } = weekRange(triggerDeposit.depositDate);
    return depositWeekStart.getTime() === weekStart.getTime() ? { phone: staff.phone } : null;
  }
  if (message.type === CUSTOMER_CUSTOM_MESSAGE_TYPE) {
    const customer = await prisma.customer.findUnique({
      where: { id: message.sourceId },
      select: { phone: true },
    });
    return customer ? { phone: customer.phone } : null;
  }
  if (message.type === CUSTOMER_ACCOUNT_STATEMENT_TYPE || message.type === CUSTOMER_ACCOUNT_BALANCE_SUMMARY_TYPE) {
    const customer = await prisma.customer.findUnique({
      where: { id: message.sourceId },
      select: { phone: true },
    });
    return customer ? { phone: customer.phone } : null;
  }
  if (message.type === CUSTOMER_STAFF_REASSIGNED_TYPE) {
    const customer = await prisma.customer.findUnique({
      where: { id: message.sourceId },
      select: { phone: true, staffId: true },
    });
    const assignedStaffId = message.dedupeKey.split(":")[2];
    return customer?.staffId === assignedStaffId ? { phone: customer.phone } : null;
  }
  if (message.type === STAFF_CUSTOMER_ASSIGNED_TYPE) {
    const customer = await prisma.customer.findUnique({
      where: { id: message.sourceId },
      select: { staffId: true },
    });
    const assignedStaffId = message.dedupeKey.split(":")[2];
    const staff = assignedStaffId
      ? await prisma.staff.findUnique({ where: { id: assignedStaffId }, select: { phone: true, active: true } })
      : null;
    return customer?.staffId === assignedStaffId && staff?.active ? { phone: staff.phone } : null;
  }
  if (message.type === STAFF_LOGIN_LINK_TYPE) {
    const staff = await prisma.staff.findUnique({
      where: { id: message.sourceId },
      select: { phone: true, active: true, user: { select: { id: true } } },
    });
    return staff?.active && staff.user ? { phone: staff.phone } : null;
  }
  const account = await prisma.customerAccount.findUnique({ where: { id: message.sourceId }, include: accountInclude });
  if (!account || ["CLOSED", "CANCELLED", "ARCHIVED", "SUSPENDED"].includes(account.status)) return null;
  if (message.type === "PROGRESS_70" && !reachedSmsMilestone(account.totalPaid, account.targetAmount)) return null;
  if (message.type === "MISSED_WEEK") {
    const period = missedPaymentPeriod(account);
    if (!period || message.dedupeKey !== `MISSED_WEEK:${account.id}:${period}`) return null;
  }
  return { phone: account.customer.phone };
}

export async function dispatchDueSms(limit = 20, type?: string, notificationId?: string, notificationIds?: string[]) {
  const settings = await prisma.setting.findFirst();
  if (!settings?.smsNotificationsEnabled || !smsProviderConfigured()) return { accepted: 0, paused: true };
  await prisma.smsNotification.updateMany({
    where: {
      status: "PROCESSING",
      updatedAt: { lt: new Date(Date.now() - 10 * 60 * 1000) },
      ...(type ? { type } : {}),
    },
    data: { status: "UNKNOWN", lastError: "Worker interrupted. Check provider logs before retrying." },
  });
  const due = await prisma.smsNotification.findMany({
    where: {
      status: "PENDING",
      scheduledAt: { lte: new Date() },
      attempts: { lt: 5 },
      ...(type ? { type } : {}),
      ...(notificationId ? { id: notificationId } : {}),
      ...(notificationIds ? { id: { in: notificationIds } } : {}),
    },
    orderBy: { scheduledAt: "asc" }, take: limit,
  });
  let accepted = 0;
  for (let offset = 0; offset < due.length; offset += 5) {
    await Promise.all(due.slice(offset, offset + 5).map(async (message) => {
    const claimed = await prisma.smsNotification.updateMany({ where: { id: message.id, status: "PENDING" },
      data: { status: "PROCESSING", attempts: { increment: 1 } } });
    if (!claimed.count) return;
    try {
      const recipient = await currentRecipient(message);
      if (!recipient) {
        await prisma.smsNotification.update({ where: { id: message.id }, data: { status: "CANCELLED", lastError: "Source deleted or notification no longer applicable." } });
        return;
      }
      let recipientPhone = recipient.phone;
      let body = message.body;
      if (message.type === "WEEKLY_STAFF_PERFORMANCE") {
        const [, staffId, weekKey] = message.dedupeKey.split(":");
        const reportWeekStart = new Date(`${weekKey}T00:00:00Z`);
        const refreshed = staffId && !Number.isNaN(reportWeekStart.getTime())
          ? await prisma.$transaction((tx) => weeklyStaffPerformanceContent(tx, staffId, reportWeekStart))
          : null;
        if (!refreshed) {
          await prisma.smsNotification.update({ where: { id: message.id }, data: { status: "CANCELLED", lastError: "Staff or SMS settings are no longer eligible." } });
          return;
        }
        recipientPhone = refreshed.recipient;
        body = refreshed.body;
      }
      const phone = normalizeSmsPhone(recipientPhone);
      // The number can be cleared after queueing. Retire the message instead of
      // attempting a send that cannot reach anyone.
      if (!phone) {
        await prisma.smsNotification.update({ where: { id: message.id },
          data: { status: "CANCELLED", lastError: NO_RECIPIENT_REASON } });
        return;
      }
      // Refresh financial amounts immediately before dispatch, after corrections.
      if (message.type === "PROGRESS_70" || message.type === "MISSED_WEEK") {
        const account = await prisma.customerAccount.findUniqueOrThrow({ where: { id: message.sourceId } });
        body = body.replace(/Balance: [^.]+\.\d{2}/, `Balance: ${money(account.balance, settings.defaultCurrency)}`)
          .replace(/Paid: [^.]+\.\d{2}/, `Paid: ${money(account.totalPaid, settings.defaultCurrency)}`);
      }
      const finalBody = appendSmsSupportFooter(body);
      const providerId = await sendSms(phone, finalBody);
      await prisma.smsNotification.update({ where: { id: message.id },
        data: { status: "ACCEPTED", recipient: phone, body: finalBody, providerId, sentAt: new Date(), lastError: null } });
      accepted++;
    } catch (error) {
      const outcome = error instanceof SmsSendError ? error.outcome : "UNKNOWN";
      await prisma.smsNotification.update({ where: { id: message.id }, data: {
        status: outcome === "PENDING" && message.attempts >= 4 ? "FAILED" : outcome,
        lastError: error instanceof SmsSendError ? error.message : "Dispatch interrupted. Check provider logs before retrying.",
        scheduledAt: new Date(Date.now() + 60 * 60 * 1000),
      } });
    }
    }));
  }
  return { accepted, paused: false };
}
