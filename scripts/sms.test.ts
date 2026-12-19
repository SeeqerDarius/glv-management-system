import assert from "node:assert/strict";
import { test, afterEach, mock } from "node:test";
import {
  expectedWeeklyAmount, metWeeklyTarget, MISSED_PAYMENT_WINDOW_MS,
  missedPaymentPeriod, normalizeSmsPhone, reachedSmsMilestone,
} from "../lib/sms-rules";
import { sendSms, SmsSendError } from "../lib/sms-provider";
import { renderSmsTemplate, smsFirstName, smsTemplateValue, validateSmsTemplate } from "../lib/sms-templates";
import { appendSmsSupportFooter, SMS_SUPPORT_FOOTER } from "../lib/sms-message";

afterEach(() => mock.restoreAll());
test("every outbound SMS gets exactly one GLV support footer", () => {
  assert.equal(appendSmsSupportFooter("Hello customer"), `Hello customer\n${SMS_SUPPORT_FOOTER}`);
  assert.equal(appendSmsSupportFooter(`Hello customer\n${SMS_SUPPORT_FOOTER}`), `Hello customer\n${SMS_SUPPORT_FOOTER}`);
});
test("editable SMS templates render allowed placeholders and reject unsafe template syntax", () => {
  assert.equal(renderSmsTemplate("salary", "Paid {{amount}} to {{staffName}}", { amount: "GHS 500.00", staffName: "Ama" }), "Paid GHS 500.00 to Ama");
  assert.throws(() => validateSmsTemplate("salary", "Hello {{customerName}}"), /not available/);
  assert.throws(() => validateSmsTemplate("welcome", "Hello {{customerName}"), /incomplete placeholder/);
  assert.throws(() => validateSmsTemplate("welcome", " "), /cannot be empty/);
});
test("SMS greetings use only the first name", () => {
  assert.equal(smsFirstName("  Ama Serwaa Mensah  "), "Ama");
  assert.equal(smsFirstName("Kwame"), "Kwame");
});
test("weekly summary templates identify the customer total, target and week", () => {
  assert.equal(
    renderSmsTemplate("weeklySummary", "Hello {{customerName}}, paid {{weeklyAmount}} of {{expectedAmount}} for {{weekStart}} to {{weekEnd}}", {
      customerName: "Kwame", weeklyAmount: "GHS 175.00", expectedAmount: "GHS 175.00", weekStart: "2026-09-07", weekEnd: "2026-09-13",
    }),
    "Hello Kwame, paid GHS 175.00 of GHS 175.00 for 2026-09-07 to 2026-09-13",
  );
  assert.equal(
    renderSmsTemplate("weeklySummaryShort", "Hello {{customerName}}, {{shortfallAmount}} short of {{expectedAmount}}", {
      customerName: "Kwame", shortfallAmount: "GHS 85.00", expectedAmount: "GHS 175.00",
    }),
    "Hello Kwame, GHS 85.00 short of GHS 175.00",
  );
  // The shortfall figure only belongs in the below-target wording.
  assert.throws(() => validateSmsTemplate("weeklySummary", "Short by {{shortfallAmount}}"), /not available/);
});
test("weekly staff performance template matches Weekly Recorded wording and new-week target", () => {
  const values = {
    staffName: "Ellen", previousWeekDeposit: "GHS 855.00", previousWeekCollection: "GHS 855.00", targetAchievement: "87.24%", rank: "1",
    rankedStaffCount: "1", newWeekTarget: "GHS 1183.00",
    previousWeekStart: "2026-10-19", previousWeekEnd: "2026-10-25",
    newWeekStart: "2026-10-26", newWeekEnd: "2026-11-01",
  };
  const message = renderSmsTemplate("weeklyStaffPerformance", null, values);
  assert.equal(message, "GLV: Hello Ellen, last week you collected GHS 855.00, reaching 87.24% of target. You ranked 1 of 1 staff. This week's collection target is GHS 1183.00. Keep going!");
  const previousDefault = "GLV: Hello {{staffName}}, last week you recorded deposits totaling {{previousWeekDeposit}}, reaching {{targetAchievement}} of target. You ranked {{rank}} of {{rankedStaffCount}} staff. This week's collection target is {{newWeekTarget}}. Keep going!";
  assert.equal(renderSmsTemplate("weeklyStaffPerformance", previousDefault, values), message);
  assert.equal(smsTemplateValue("weeklyStaffPerformance", "GLV: Hello {{staffName}}, customer payments recorded under your accounts last week totaled {{previousWeekCollection}}, reaching {{targetAchievement}} of target. You ranked {{rank}} of {{rankedStaffCount}} staff. This week's collection target is {{newWeekTarget}}. Keep going!"), smsTemplateValue("weeklyStaffPerformance", null));
  assert.throws(
    () => validateSmsTemplate("weeklyStaffPerformance", "Hello {{expectedAmount}}"),
    /not available/
  );
});
test("customer reassignment template exposes the new staff identity and contact number", () => {
  const values = { customerName: "Ama", staffName: "Juliet Quaye", staffCode: "JUL", staffPhone: "0541112233" };
  const rendered = renderSmsTemplate("staffReassignment", null, values);
  assert.match(rendered, /Hello Ama/);
  assert.match(rendered, /Juliet Quaye \(JUL\)/);
  assert.match(rendered, /0541112233/);
  assert.throws(() => validateSmsTemplate("staffReassignment", "Hello {{rank}}"), /not available/);
});
test("staff assignment template includes the customer's name, GLV ID and primary phone", () => {
  const rendered = renderSmsTemplate("staffCustomerAssigned", null, {
    customerName: "Ama Mensah", customerId: "GLV/JUL/26/001", customerPhone: "0541112233",
  });
  assert.match(rendered, /Ama Mensah/);
  assert.match(rendered, /GLV\/JUL\/26\/001/);
  assert.match(rendered, /0541112233/);
  assert.throws(() => validateSmsTemplate("staffCustomerAssigned", "Hello {{staffPhone}}"), /not available/);
});

test("staff login template includes the sign-in URL and email without exposing a password", () => {
  const rendered = renderSmsTemplate("staffLogin", null, {
    staffName: "Ellen",
    staffEmail: "ellen@example.com",
    signInUrl: "https://glv-management-system.vercel.app/login",
  });
  assert.match(rendered, /Sign in at https:\/\/glv-management-system\.vercel\.app\/login/);
  assert.match(rendered, /using ellen@example\.com/);
  assert.match(rendered, /temporary password provided by your administrator/);
  assert.doesNotMatch(rendered, /{{.*}}/);
  assert.throws(() => validateSmsTemplate("staffLogin", "Use {{temporaryPassword}}"), /not available/);
});
test("missed-payment template supports the assigned staff first name", () => {
  assert.equal(
    renderSmsTemplate("missedWeek", "Hello {{customerName}}, contact {{staffName}}.", { customerName: "Kwame", staffName: "Ama" }),
    "Hello Kwame, contact Ama.",
  );
});
test("Ghana phones accept local/international formats and reject corrupt input", () => {
  for (const value of ["0241234567", "+233 24 123 4567", "233241234567", "00233241234567"]) assert.equal(normalizeSmsPhone(value), "+233241234567");
  for (const value of [null, "", "024123", "call 0241234567", "23324123456789"]) assert.equal(normalizeSmsPhone(value), null);
});
test("70% boundary handles money precision, jumps and invalid targets", () => {
  assert.equal(reachedSmsMilestone(699.99, 1000), false);
  assert.equal(reachedSmsMilestone(700, 1000), true);
  assert.equal(reachedSmsMilestone(1000, 1000), true);
  assert.equal(reachedSmsMilestone(1, 0), false);
  assert.equal(reachedSmsMilestone(Infinity, 100), false);
});
test("missed-payment reminder waits two full weeks, then repeats per further fortnight", () => {
  const start = new Date("2026-09-01T00:00:00Z");
  const account = { status: "ACTIVE", balance: 100, startDate: start, payments: [] };
  // One unpaid week is not enough any more.
  assert.equal(missedPaymentPeriod(account, new Date(+start + MISSED_PAYMENT_WINDOW_MS / 2)), null);
  assert.equal(missedPaymentPeriod(account, new Date(+start + MISSED_PAYMENT_WINDOW_MS - 1)), null);
  assert.ok(missedPaymentPeriod(account, new Date(+start + MISSED_PAYMENT_WINDOW_MS))?.endsWith(":1"));
  assert.ok(missedPaymentPeriod(account, new Date(+start + MISSED_PAYMENT_WINDOW_MS * 2))?.endsWith(":2"));
  for (const status of ["COMPLETED", "CANCELLED", "CLOSED", "DORMANT", "SUSPENDED", "ARCHIVED"]) assert.equal(missedPaymentPeriod({ ...account, status }, new Date(+start + MISSED_PAYMENT_WINDOW_MS)), null);
  assert.equal(missedPaymentPeriod({ ...account, balance: 0 }, new Date(+start + MISSED_PAYMENT_WINDOW_MS)), null);
  assert.equal(missedPaymentPeriod({ ...account, payments: [{ id: "p", paymentDate: start, createdAt: new Date(+start + MISSED_PAYMENT_WINDOW_MS) }] }, new Date(+start + MISSED_PAYMENT_WINDOW_MS)), null);
});
test("reactivating an account restarts the missed-payment clock", () => {
  const start = new Date("2026-01-01T00:00:00Z");
  const paidAt = new Date("2026-03-01T00:00:00Z");
  const reactivatedAt = new Date("2026-09-01T00:00:00Z");
  const account = {
    status: "ACTIVE", balance: 100, startDate: start,
    payments: [{ id: "p1", paymentDate: paidAt, createdAt: paidAt }],
  };
  // Six months idle, then reactivated: the reminder must not fire the same day.
  const reactivated = { ...account, reactivatedAt };
  assert.equal(missedPaymentPeriod(reactivated, reactivatedAt), null);
  assert.equal(missedPaymentPeriod(reactivated, new Date(+reactivatedAt + MISSED_PAYMENT_WINDOW_MS - 1)), null);
  // Without the reactivation the same account is long overdue for a reminder.
  assert.ok(missedPaymentPeriod(account, reactivatedAt)?.endsWith(":13"));
  // The fortnight after reactivation counts from the reactivation, under a key
  // that cannot collide with the reminders sent before the account closed.
  assert.equal(
    missedPaymentPeriod(reactivated, new Date(+reactivatedAt + MISSED_PAYMENT_WINDOW_MS)),
    `p1:r${+reactivatedAt}:1`
  );
  // An account that was never reactivated keeps its original dedupe key.
  assert.equal(
    missedPaymentPeriod(account, new Date(+paidAt + MISSED_PAYMENT_WINDOW_MS)),
    "p1:1"
  );
  // A payment after the reactivation takes the clock back over.
  const paidAgain = new Date("2026-09-20T00:00:00Z");
  assert.equal(
    missedPaymentPeriod({ ...reactivated, payments: [{ id: "p2", paymentDate: paidAgain, createdAt: paidAgain }] },
      new Date(+paidAgain + MISSED_PAYMENT_WINDOW_MS)),
    "p2:1"
  );
});
test("expected weekly amount and target comparison tolerate float noise and odd data", () => {
  assert.equal(expectedWeeklyAmount([25]), 175);
  assert.equal(expectedWeeklyAmount([25, 10]), 245);
  assert.equal(expectedWeeklyAmount([]), 0);
  assert.equal(expectedWeeklyAmount([Number.NaN, -5, 10]), 70);
  assert.equal(metWeeklyTarget(175, 175), true);
  assert.equal(metWeeklyTarget(0.1 + 0.2, 0.3), true);
  assert.equal(metWeeklyTarget(174.99, 175), false);
  assert.equal(metWeeklyTarget(200, 175), true);
  // No collecting plan means there is nothing to fall short of.
  assert.equal(metWeeklyTarget(0, 0), true);
});
test("BMS payload and campaign acceptance follow the documented contract", async () => {
  process.env.MNOTIFY_API_KEY = "test-only-key";
  process.env.MNOTIFY_SENDER_ID = "GODS LOVE V";
  mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    assert.equal(new URL(url).hostname, "api.mnotify.com");
    assert.equal(new URL(url).searchParams.get("key"), "test-only-key");
    assert.deepEqual(JSON.parse(String(options.body)), { recipient: ["0241234567"], sender: "GODS LOVE V", message: `Test\n${SMS_SUPPORT_FOOTER}`, is_schedule: false, schedule_date: "" });
    return Response.json({ status: "success", summary: { _id: "campaign", total_sent: 1, total_rejected: 0 } });
  });
  assert.equal(await sendSms("+233241234567", "Test"), "campaign");
});
test("BMS timeout, rejection, throttle and malformed success are handled safely", async () => {
  process.env.MNOTIFY_API_KEY = "test-only-key";
  process.env.MNOTIFY_SENDER_ID = "GODS LOVE V";
  for (const [response, outcome] of [
    [Response.json({ status: "error" }), "FAILED"], [new Response("", { status: 429 }), "PENDING"],
    [new Response("", { status: 503 }), "UNKNOWN"], [Response.json({ status: "success", summary: { total_sent: 0 } }), "UNKNOWN"], [null, "UNKNOWN"],
  ] as const) {
    mock.method(globalThis, "fetch", async () => { if (!response) throw new Error("secret URL"); return response; });
    await assert.rejects(sendSms("0241234567", "Test"), (error: unknown) => error instanceof SmsSendError && error.outcome === outcome && !error.message.includes("secret URL"));
    mock.restoreAll();
  }
});

test("BMS rejection details are categorized without exposing provider secrets", async () => {
  process.env.MNOTIFY_API_KEY = "test-only-key";
  process.env.MNOTIFY_SENDER_ID = "GODS LOVE V";
  mock.method(globalThis, "fetch", async () => Response.json({
    message: "OTP sender ID missing URL, key=test-only-key, recipient 0241234567",
  }, { status: 403 }));
  try {
    await assert.rejects(sendSms("0241234567", "Test"), (error: unknown) =>
      error instanceof SmsSendError && error.outcome === "FAILED" &&
      error.message.includes("HTTP 403") && error.message.includes("OTP sender") &&
      !error.message.includes("test-only-key") && !error.message.includes("0241234567"));
  } finally { mock.restoreAll(); }
});
test("event queue respects toggle and unique event keys; a missing phone queues nothing", async () => {
  process.env.DATABASE_URL = "postgresql://test:test@localhost:1/test";
  // Plain delegate stubs avoid Prisma's dynamic proxy descriptors and any DB connection.
  (globalThis as unknown as { prisma: unknown }).prisma = {
    setting: { findFirst() {} }, customerAccount: { findUnique() {}, findUniqueOrThrow() {}, findMany() {} },
    customer: { findUnique() {} }, staff: { findUnique() {} }, payment: { findMany() {} },
    staffSalaryPayment: { findUnique() {} },
    smsNotification: { createMany() {}, findMany() {}, updateMany() {}, update() {} },
  };
  const { prisma } = await import("../lib/prisma");
  const { queueAccountSms, queueSalarySms } = await import("../lib/sms-notifications");
  let enabled = false;
  mock.method(prisma.setting, "findFirst", async () => ({ smsNotificationsEnabled: enabled, defaultCurrency: "GHS" }));
  mock.method(prisma.customerAccount, "findUnique", async () => ({ id: "a", status: "ACTIVE", targetAmount: 100, totalPaid: 70, balance: 30, dailyAmount: 5, startDate: new Date(), customer: { fullName: "Test", phone: "0241234567" }, product: { name: "Test product" } }));
  mock.method(prisma.staffSalaryPayment, "findUnique", async () => ({ id: "s", amount: 500, salaryMonth: new Date(), paymentDate: new Date(), staff: { fullName: "Test", phone: null } }));
  const rows = new Map<string, { status: string }>();
  const rearm = mock.method(prisma.smsNotification, "updateMany", async ({ where }: { where: { status: string; dedupeKey: string } }) => {
    assert.equal(where.status, "CANCELLED"); assert.equal(where.dedupeKey, "PROGRESS_70:a"); return { count: 0 };
  });
  mock.method(prisma.smsNotification, "createMany", async ({ data, skipDuplicates }: { data: Array<{ dedupeKey: string; status: string }>; skipDuplicates: boolean }) => {
    assert.equal(skipDuplicates, true);
    if (rows.has(data[0].dedupeKey)) return { count: 0 };
    rows.set(data[0].dedupeKey, data[0]); return { count: 1 };
  });
  await queueAccountSms(prisma, "a", "WELCOME"); assert.equal(rows.size, 0);
  enabled = true;
  await queueAccountSms(prisma, "a", "WELCOME"); await queueAccountSms(prisma, "a", "WELCOME");
  await queueAccountSms(prisma, "a", "PROGRESS_70"); await queueSalarySms(prisma, "s");
  // The salary staff member has no phone, so nothing is queued for them at all.
  assert.equal(rows.size, 2); assert.equal(rows.has("SALARY:s"), false);
  assert.equal(rows.get("WELCOME:a")?.status, "PENDING");
  assert.equal(rearm.mock.callCount(), 1);
});
test("weekly deposit summary praises the target, warns the shortfall and skips missing phones", async () => {
  const { prisma } = await import("../lib/prisma");
  const { queueWeeklyCustomerSummarySms } = await import("../lib/sms-notifications");
  mock.method(prisma.setting, "findFirst", async () => ({
    smsNotificationsEnabled: true,
    smsWeeklySummaryTemplate: "Well done {{customerName}}, you paid {{weeklyAmount}} of {{expectedAmount}}.",
    smsWeeklySummaryShortTemplate: "Hello {{customerName}}, you paid {{weeklyAmount}} of {{expectedAmount}} and are {{shortfallAmount}} short.",
    defaultCurrency: "GHS",
  }));
  mock.method(prisma.staff, "findUnique", async () => ({ fullName: "Ama Mensah" }));
  mock.method(prisma.payment, "findMany", async () => [
    { amount: 10, account: { customer: { id: "c1", fullName: "Kwame Asare", phone: "0241234567" } } },
    { amount: 15, account: { customer: { id: "c1", fullName: "Kwame Asare", phone: "0241234567" } } },
    { amount: 8, account: { customer: { id: "c2", fullName: "Esi Boateng", phone: "0201234567" } } },
    { amount: 40, account: { customer: { id: "c3", fullName: "Yaw Owusu", phone: null } } },
  ]);
  // c1's ACTIVE plan plus a DORMANT unpaid plan total 3.00 a day (21.00 a week).
  // c2 owes 5.00 a day (35.00 a week) and fell short.
  mock.method(prisma.customerAccount, "findMany", async ({ where }: { where: { status: { notIn: string[] } } }) => {
    assert.deepEqual(where.status.notIn, ["CANCELLED", "CLOSED"]);
    return [
    { customerId: "c1", dailyAmount: 2 },
    { customerId: "c1", dailyAmount: 1 },
    { customerId: "c2", dailyAmount: 5 },
    { customerId: "c3", dailyAmount: 1 },
    ];
  });
  const bodies: string[] = [];
  mock.method(prisma.smsNotification, "createMany", async ({ data }: { data: Array<{ body: string }> }) => { bodies.push(data[0].body); return { count: 1 }; });
  mock.method(prisma.smsNotification, "updateMany", async () => ({ count: 1 }));
  const result = await queueWeeklyCustomerSummarySms(prisma, "staff-1", new Date("2026-09-11T12:00:00"));
  // Yaw has no usable number, so he is never queued.
  assert.equal(result.queued, 2);
  assert.deepEqual(bodies.sort(), [
    `Hello Esi, you paid GHS 8.00 of GHS 35.00 and are GHS 27.00 short.\n${SMS_SUPPORT_FOOTER}`,
    `Well done Kwame, you paid GHS 25.00 of GHS 21.00.\n${SMS_SUPPORT_FOOTER}`,
  ]);
});
test("dispatch suppresses completed reminders and concurrent duplicate workers", async () => {
  const { prisma } = await import("../lib/prisma");
  const { dispatchDueSms } = await import("../lib/sms-notifications");
  mock.method(prisma.setting, "findFirst", async () => ({ smsNotificationsEnabled: true }));
  mock.method(prisma.smsNotification, "findMany", async () => [{ id: "m", type: "MISSED_WEEK", sourceId: "a", dedupeKey: "old", attempts: 0, body: "Test" }]);
  let claimed = false;
  mock.method(prisma.smsNotification, "updateMany", async ({ where }: { where: { id?: string } }) => {
    if (!where.id || claimed) return { count: 0 }; claimed = true; return { count: 1 };
  });
  mock.method(prisma.customerAccount, "findUnique", async () => ({ status: "COMPLETED", balance: 0, startDate: new Date(), customer: { phone: "0241234567" }, payments: [] }));
  const update = mock.method(prisma.smsNotification, "update", async ({ data }: { data: { status: string } }) => { assert.equal(data.status, "CANCELLED"); });
  const fetch = mock.method(globalThis, "fetch", async () => { throw new Error("Must not send"); });
  await Promise.all([dispatchDueSms(), dispatchDueSms()]);
  assert.equal(fetch.mock.callCount(), 0); assert.equal(update.mock.callCount(), 1);
});
