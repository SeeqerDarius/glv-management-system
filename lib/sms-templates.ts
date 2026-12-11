export const SMS_TEMPLATE_KEYS = ["salary", "welcome", "progress70", "missedWeek", "weeklySummary", "weeklySummaryShort", "weeklyStaffPerformance", "staffReassignment", "staffCustomerAssigned", "staffLogin", "accountStatement", "accountBalanceSummary"] as const;
export type SmsTemplateKey = (typeof SMS_TEMPLATE_KEYS)[number];

export const SMS_TEMPLATE_DEFINITIONS: Record<SmsTemplateKey, {
  label: string;
  description: string;
  defaultTemplate: string;
  placeholders: readonly string[];
  previewValues: Record<string, string>;
}> = {
  salary: {
    label: "Salary payment",
    description: "Sent only to the staff member attached to the recorded salary payment.",
    defaultTemplate: "Rock Frost Group: Hello {{staffName}}, your salary payment of {{amount}} for {{salaryMonth}} was recorded on {{paymentDate}}. Thank you for your work.",
    placeholders: ["staffName", "amount", "salaryMonth", "paymentDate"],
    previewValues: { staffName: "Ama", amount: "GHS 1,200.00", salaryMonth: "2026-09", paymentDate: "2026-09-09" },
  },
  welcome: {
    label: "Customer welcome",
    description: "Sent only to the customer attached to the new payment plan.",
    defaultTemplate: "Rock Frost Group: Welcome {{customerName}}! Your {{productName}} plan starts {{startDate}}. Target: {{targetAmount}}. Daily payment: {{dailyAmount}}. Pay Small. Own Big.",
    placeholders: ["customerName", "productName", "startDate", "targetAmount", "dailyAmount"],
    previewValues: { customerName: "Kwame", productName: "Television", startDate: "2026-09-09", targetAmount: "GHS 3,500.00", dailyAmount: "GHS 25.00" },
  },
  progress70: {
    label: "70% progress",
    description: "Sent only to the customer whose plan reaches at least 70% paid.",
    defaultTemplate: "Rock Frost Group: Well done {{customerName}}! You have paid at least 70% toward {{productName}}. Paid: {{paidAmount}}. Balance: {{balance}}. Thank you!",
    placeholders: ["customerName", "productName", "paidAmount", "balance"],
    previewValues: { customerName: "Kwame", productName: "Television", paidAmount: "GHS 2,450.00", balance: "GHS 1,050.00" },
  },
  missedWeek: {
    label: "Missed payment",
    description: "Sent only to the customer whose active or overdue plan has had no payment for two full weeks (14 days).",
    defaultTemplate: "Rock Frost Group: Hello {{customerName}}, you have not made payment for your {{productName}} for at least 2 weeks. Balance: {{balance}}. Please contact {{staffName}} to arrange payment. If you have paid, contact GLV to reconcile your record.",
    placeholders: ["customerName", "productName", "balance", "daysSincePayment", "staffName"],
    previewValues: { customerName: "Kwame", productName: "Television", balance: "GHS 1,050.00", daysSincePayment: "14", staffName: "Ama" },
  },
  weeklySummary: {
    label: "Weekly summary — target met",
    description: "Sent when the customer paid at least their expected weekly amount. Use encouraging wording here.",
    defaultTemplate: "Rock Frost Group: Hello {{customerName}}, you paid {{weeklyAmount}} from {{weekStart}} to {{weekEnd}} and met your weekly target of {{expectedAmount}}. Great work this week—keep it up and stay on track!",
    placeholders: ["customerName", "weeklyAmount", "expectedAmount", "weekStart", "weekEnd", "staffName"],
    previewValues: { customerName: "Kwame", weeklyAmount: "GHS 175.00", expectedAmount: "GHS 175.00", weekStart: "2026-09-07", weekEnd: "2026-09-13", staffName: "Ama" },
  },
  weeklySummaryShort: {
    label: "Weekly summary — below target",
    description: "Sent instead of the encouraging message when the customer paid less than their expected weekly amount. Use a respectful reminder, not praise.",
    defaultTemplate: "Rock Frost Group: Hello {{customerName}}, you paid {{weeklyAmount}} from {{weekStart}} to {{weekEnd}}. Your weekly target is {{expectedAmount}}, so {{shortfallAmount}} is still short. Please contact {{staffName}} to catch up and protect your plan.",
    placeholders: ["customerName", "weeklyAmount", "expectedAmount", "shortfallAmount", "weekStart", "weekEnd", "staffName"],
    previewValues: { customerName: "Kwame", weeklyAmount: "GHS 90.00", expectedAmount: "GHS 175.00", shortfallAmount: "GHS 85.00", weekStart: "2026-09-07", weekEnd: "2026-09-13", staffName: "Ama" },
  },
  weeklyStaffPerformance: {
    label: "Weekly staff performance",
    description: "A staff deposit dated in the just-ended or just-ending Monday–Sunday week queues this staff member's message for the following Monday at 08:00 Ghana time. If the backdated deposit is entered after that time, it sends after recording. Collection and target percentage use that week's recorded customer payments; rank uses active account count. The legacy {{previousWeekDeposit}} placeholder remains an alias for the recorded collection total.",
    defaultTemplate: "GLV: Hello {{staffName}}, last week you collected {{previousWeekCollection}}, reaching {{targetAchievement}} of target. You ranked {{rank}} of {{rankedStaffCount}} staff. This week's collection target is {{newWeekTarget}}. Keep going!",
    placeholders: ["staffName", "previousWeekDeposit", "previousWeekCollection", "targetAchievement", "rank", "rankedStaffCount", "newWeekTarget", "previousWeekStart", "previousWeekEnd", "newWeekStart", "newWeekEnd"],
    previewValues: { staffName: "Ama", previousWeekDeposit: "GHS 1,250.00", previousWeekCollection: "GHS 1,250.00", targetAchievement: "83.33%", rank: "2", rankedStaffCount: "8", newWeekTarget: "GHS 1,500.00", previousWeekStart: "2026-10-19", previousWeekEnd: "2026-10-25", newWeekStart: "2026-10-26", newWeekEnd: "2026-11-01" },
  },
  staffReassignment: {
    label: "Customer staff reassignment",
    description: "Sent when an administrator assigns a customer to a different staff member. Includes the customer's first name, the new staff member's full name, staff code and phone number.",
    defaultTemplate: "Rock Frost Group: Hello {{customerName}}, your GLV account is now assigned to {{staffName}} ({{staffCode}}). You can reach {{staffName}} on {{staffPhone}} for account matters.",
    placeholders: ["customerName", "staffName", "staffCode", "staffPhone"],
    previewValues: { customerName: "Ama", staffName: "Juliet", staffCode: "JUL", staffPhone: "0541112233" },
  },
  staffCustomerAssigned: {
    label: "New customer assigned to staff",
    description: "Sent to the newly assigned staff member with the customer's name, GLV ID and primary phone number.",
    defaultTemplate: "GLV: New customer assigned: {{customerName}} ({{customerId}}), primary phone {{customerPhone}}. Please contact them to introduce yourself and support their account.",
    placeholders: ["customerName", "customerId", "customerPhone"],
    previewValues: { customerName: "Ama Mensah", customerId: "GLV/JUL/26/001", customerPhone: "0541112233" },
  },
  staffLogin: {
    label: "Staff login link",
    description: "Sent when a staff login is created or resent by an administrator from the staff profile. This link signs in to an already-created account; it is not the public staff application form.",
    defaultTemplate: "GLV: Hello {{staffName}}, your staff login is ready. Sign in at {{signInUrl}} using {{staffEmail}} and the temporary password provided by your administrator. You will be asked to change it after signing in.",
    placeholders: ["staffName", "staffEmail", "signInUrl"],
    previewValues: { staffName: "Ellen", staffEmail: "ellen@example.com", signInUrl: "https://glv-management-system.vercel.app/login" },
  },
  accountStatement: {
    label: "Customer account statement",
    description: "Sent only when an administrator confirms sending a point-in-time statement PDF.",
    defaultTemplate: "Hello {{customerName}}, your {{productName}} account statement is ready. Current balance: {{balance}}. View or download it here: {{statementUrl}}",
    placeholders: ["customerName", "productName", "balance", "statementUrl"],
    previewValues: { customerName: "Aba", productName: "GLV Fiber Mattress", balance: "GHS 1,630.00", statementUrl: "https://glv-management-system.vercel.app/api/customer-statements/example" },
  },
  accountBalanceSummary: {
    label: "Account balance summary",
    description: "Sent only when an administrator confirms a balance-only SMS. It does not include payment history or a statement link.",
    defaultTemplate: "Hello {{customerName}}, your {{productName}} account balance summary: Paid so far: {{paidAmount}}. Remaining balance: {{balance}}.",
    placeholders: ["customerName", "productName", "paidAmount", "balance"],
    previewValues: { customerName: "Aba", productName: "GLV Fiber Mattress", paidAmount: "GHS 210.00", balance: "GHS 1,630.00" },
  },
};

const placeholderPattern = /{{\s*([A-Za-z0-9]+)\s*}}/g;

export function validateSmsTemplate(key: SmsTemplateKey, template: string) {
  const value = template.trim();
  if (!value) throw new Error(`${SMS_TEMPLATE_DEFINITIONS[key].label} message cannot be empty.`);
  if (value.length > 612) throw new Error(`${SMS_TEMPLATE_DEFINITIONS[key].label} message must be 612 characters or fewer.`);
  const allowed = new Set(SMS_TEMPLATE_DEFINITIONS[key].placeholders);
  for (const match of value.matchAll(placeholderPattern)) {
    if (!allowed.has(match[1])) throw new Error(`{{${match[1]}}} is not available in the ${SMS_TEMPLATE_DEFINITIONS[key].label} message.`);
  }
  const unmatched = value.replace(placeholderPattern, "");
  if (unmatched.includes("{{") || unmatched.includes("}}")) throw new Error(`${SMS_TEMPLATE_DEFINITIONS[key].label} contains an incomplete placeholder.`);
  return value;
}

export function renderSmsTemplate(key: SmsTemplateKey, template: string | null | undefined, values: Record<string, string>) {
  const source = validateSmsTemplate(key, smsTemplateValue(key, template));
  return source.replace(placeholderPattern, (_match, name: string) => values[name] ?? "");
}

export function smsTemplateValue(key: SmsTemplateKey, value: string | null | undefined) {
  const saved = value?.trim();
  const previousDefaultTemplates = new Set([
    "GLV: Hello {{staffName}}, last week you recorded deposits totaling {{previousWeekDeposit}}, reaching {{targetAchievement}} of target. You ranked {{rank}} of {{rankedStaffCount}} staff. This week's collection target is {{newWeekTarget}}. Keep going!",
    "GLV: Hello {{staffName}}, customer payments recorded under your accounts last week totaled {{previousWeekCollection}}, reaching {{targetAchievement}} of target. You ranked {{rank}} of {{rankedStaffCount}} staff. This week's collection target is {{newWeekTarget}}. Keep going!",
  ]);
  if (key === "weeklyStaffPerformance" && saved && previousDefaultTemplates.has(saved)) {
    return SMS_TEMPLATE_DEFINITIONS[key].defaultTemplate;
  }
  return saved || SMS_TEMPLATE_DEFINITIONS[key].defaultTemplate;
}

export function smsFirstName(fullName: string) {
  return fullName.trim().split(/\s+/)[0] || "Customer";
}
