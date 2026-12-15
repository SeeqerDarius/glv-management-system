import Link from "next/link";
import { redirect } from "next/navigation";
import { updateSmsConfiguration, updateSmsTemplates } from "@/actions/sms";
import { NotificationChannelSettings } from "@/components/notification-channel-settings";
import { SmsBroadcastForm } from "@/components/sms-broadcast-form";
import { SmsHistoryPanel } from "@/components/sms-history-panel";
import { SmsTemplateEditor } from "@/components/sms-template-editor";
import { SmsDeliveryLogTabs, SmsTabs, type SmsDeliveryMessage } from "@/components/sms-tabs";
import { PlainSubmitButton } from "@/components/ui/plain-submit-button";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isSuperAdminRole } from "@/lib/roles";
import { smsProviderConfigured } from "@/lib/sms-provider";
import { smsTemplateValue } from "@/lib/sms-templates";
import { hasSmsRecipient } from "@/lib/sms-rules";

export const dynamic = "force-dynamic";

type NotificationsPageProps = { searchParams: Promise<Record<string, string | undefined>> };

export default async function NotificationsPage({ searchParams }: NotificationsPageProps) {
  const session = await auth();
  if (!session?.user || !isSuperAdminRole(session.user.role)) redirect("/dashboard");
  const params = await searchParams;
  const tabIds = ["channels", "broadcast", "templates", "rules", "delivery", "history"];
  const activeTab = tabIds.includes(params.tab ?? "") ? params.tab! : "channels";
  const [settings, messages, counts, customerPhones, activeStaffPhones] = await Promise.all([
    prisma.setting.findFirst(),
    prisma.smsNotification.findMany({ orderBy: { createdAt: "desc" }, take: 100 }),
    prisma.smsNotification.groupBy({ by: ["status"], _count: true }),
    prisma.customer.findMany({ select: { phone: true } }),
    prisma.staff.findMany({ where: { active: true }, select: { phone: true } }),
  ]);
  const deliveryMessages: SmsDeliveryMessage[] = messages.map((message) => ({
    id: message.id,
    createdAt: message.createdAt.toISOString(),
    scheduledAt: message.scheduledAt.toISOString(),
    type: message.type,
    recipient: message.recipient,
    status: message.status,
    attempts: message.attempts,
    body: message.body,
    lastError: message.lastError,
    providerId: message.providerId,
  }));

  const templateTabs = [
    {
      id: "customers",
      label: "Customer messages",
      content: <div className="grid gap-4 lg:grid-cols-2">
        <SmsTemplateEditor templateKey="welcome" initialValue={smsTemplateValue("welcome", settings?.smsWelcomeTemplate)} />
        <SmsTemplateEditor templateKey="progress70" initialValue={smsTemplateValue("progress70", settings?.smsProgress70Template)} />
        <SmsTemplateEditor templateKey="missedWeek" initialValue={smsTemplateValue("missedWeek", settings?.smsMissedWeekTemplate)} />
        <SmsTemplateEditor templateKey="weeklySummary" initialValue={smsTemplateValue("weeklySummary", settings?.smsWeeklySummaryTemplate)} />
        <SmsTemplateEditor templateKey="weeklySummaryShort" initialValue={smsTemplateValue("weeklySummaryShort", settings?.smsWeeklySummaryShortTemplate)} />
        <SmsTemplateEditor templateKey="staffReassignment" initialValue={smsTemplateValue("staffReassignment", settings?.smsCustomerStaffReassignmentTemplate)} />
        <SmsTemplateEditor templateKey="accountStatement" initialValue={smsTemplateValue("accountStatement", settings?.smsAccountStatementTemplate)} />
        <SmsTemplateEditor templateKey="accountBalanceSummary" initialValue={smsTemplateValue("accountBalanceSummary", settings?.smsAccountBalanceSummaryTemplate)} />
      </div>,
    },
    {
      id: "staff",
      label: "Staff messages",
      content: <div className="grid gap-4 lg:grid-cols-2">
        <SmsTemplateEditor templateKey="weeklyStaffPerformance" initialValue={smsTemplateValue("weeklyStaffPerformance", settings?.smsWeeklyStaffPerformanceTemplate)} />
        <SmsTemplateEditor templateKey="staffCustomerAssigned" initialValue={smsTemplateValue("staffCustomerAssigned", settings?.smsStaffCustomerAssignedTemplate)} />
        <SmsTemplateEditor templateKey="staffLogin" initialValue={smsTemplateValue("staffLogin", settings?.smsStaffLoginTemplate)} />
      </div>,
    },
    {
      id: "business",
      label: "Business and payroll",
      content: <div className="grid gap-4 lg:grid-cols-2">
        <SmsTemplateEditor templateKey="salary" initialValue={smsTemplateValue("salary", settings?.smsSalaryTemplate)} />
      </div>,
    },
  ];

  const rules = [
    ["Salary payment", "A salary payment is recorded", "Once per salary payment"],
    ["Customer welcome", "A new product payment plan starts", "Once per account"],
    ["70% progress", "Recorded payments reach at least 70% of target", "Once per account"],
    ["Missed payment", "An active or overdue account has no payment for 14 full days (2 weeks)", "Once per further unpaid two-week period"],
    ["Weekly summary: target met", "A staff deposit is recorded and the customer paid at least their expected weekly amount", "Once per paying customer assigned to that staff member each week"],
    ["Weekly summary: below target", "A staff deposit is recorded and the customer paid less than their expected weekly amount", "Once per paying customer assigned to that staff member each week"],
    ["Weekly staff performance", "A staff deposit dated in the current or just-ended week queues that staff member's SMS for Monday at 08:00 Ghana time", "The message uses Weekly Recorded and active-account rank for the backdated week, plus the target for the following week. Late deposits for the just-ended week are sent after recording if Monday 08:00 has passed. The deposit amount only triggers sending."],
    ["Customer staff reassignment", "An administrator reassigns a customer to a different staff member", "Once per actual staff change; includes the new staff member's name, code and phone number."],
    ["New customer assigned to staff", "A customer is assigned or reassigned to a staff member", "Once per actual assignment; sends the new staff member the customer's name, GLV ID and primary phone number."],
    ["Staff login link", "A staff login is created or an administrator requests a resend from the staff profile", "One SMS per create or explicit resend; includes the sign-in link and staff email, not the temporary password."],
  ];

  const configuration = <section className="space-y-4 rounded-lg border bg-white p-4">
    <div><h2 className="text-lg font-semibold">Provider configuration</h2>
      <p className="mt-1 text-sm text-gray-600">Manage the SMS connection and automatic sending.</p></div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div><p className="text-xs text-gray-500">Provider</p><p className="font-medium">BMS Africa</p></div>
      <div><p className="text-xs text-gray-500">API key</p><p className="font-medium">{process.env.MNOTIFY_API_KEY ? "Configured securely" : "Setup required"}</p></div>
      <div><p className="text-xs text-gray-500">Approved network sender</p><p className="font-medium">{process.env.MNOTIFY_SENDER_ID || "Setup required"}</p></div>
      <div><p className="text-xs text-gray-500">Message brand</p><p className="font-medium">Rock Frost Group</p></div>
      <div><p className="text-xs text-gray-500">Daily reminder run</p><p className="font-medium">09:00 Ghana time</p></div>
    </div>
    <form action={updateSmsConfiguration} className="flex flex-wrap items-center gap-3 border-t pt-4">
      <label className="flex items-center gap-2">
        <input type="checkbox" name="smsNotificationsEnabled" defaultChecked={settings?.smsNotificationsEnabled ?? false} className="h-4 w-4" />
        <span className="font-medium">Enable automatic SMS notifications</span>
      </label>
      <PlainSubmitButton pendingLabel="Saving" className="rounded bg-green-800 px-4 py-2 font-medium text-white">Save SMS configuration</PlainSubmitButton>
    </form>
    {!smsProviderConfigured() && <p className="text-sm text-red-700">The server API key and approved sender must be configured before messages can be delivered.</p>}
  </section>;
  const channels = <div className="space-y-4">
    {configuration}
    <NotificationChannelSettings
      emailEnabled={settings?.emailNotificationsEnabled ?? false}
      smsEnabled={settings?.smsNotificationsEnabled ?? false}
      whatsappEnabled={settings?.whatsappRemindersEnabled ?? false}
    />
  </div>;
  const broadcast = <SmsBroadcastForm
    customerCount={customerPhones.filter((record) => hasSmsRecipient(record.phone)).length}
    staffCount={activeStaffPhones.filter((record) => hasSmsRecipient(record.phone)).length}
    smsEnabled={settings?.smsNotificationsEnabled ?? false}
    providerConfigured={smsProviderConfigured()}
  />;

  const templates = <form action={updateSmsTemplates} className="space-y-4 rounded-lg border bg-white p-4">
    <div><h2 className="text-lg font-semibold">Message templates</h2>
      <p className="mt-1 text-sm text-gray-600">Templates are grouped by who receives the message. Choose a placeholder to insert live GLV data. Previews include the standard support footer. Changes apply to notifications queued after you save; messages already in the delivery queue keep their reviewed wording.</p></div>
    <SmsTabs label="Message template audience" tabs={templateTabs} defaultTab="customers" />
    <div className="flex flex-wrap gap-3 border-t pt-4">
      <PlainSubmitButton pendingLabel="Saving" className="rounded bg-green-800 px-4 py-2 font-medium text-white">Save message templates</PlainSubmitButton>
      <PlainSubmitButton name="intent" value="reset" pendingLabel="Resetting" className="rounded border px-4 py-2 font-medium">Reset all to defaults</PlainSubmitButton>
    </div>
  </form>;

  const rulesPanel = <section className="rounded-lg border bg-white p-4">
    <h2 className="mb-3 text-lg font-semibold">Automatic notification rules</h2>
    <div className="overflow-x-auto"><table className="min-w-full text-left text-sm">
      <thead><tr>{["Notification", "Trigger", "Frequency"].map((heading) => <th key={heading} className="p-2">{heading}</th>)}</tr></thead>
      <tbody>{rules.map((row) => <tr key={row[0]} className="border-t">{row.map((cell) => <td key={cell} className="p-2">{cell}</td>)}</tr>)}</tbody>
    </table></div>
  </section>;

  const delivery = <div className="space-y-4">
    <section className="space-y-2 rounded-lg border bg-white p-4">
      <h2 className="text-lg font-semibold">Delivery status</h2>
      <p>Notifications: {settings?.smsNotificationsEnabled ? "Enabled" : "Paused"}</p>
      <p className="text-sm">Accepted means BMS accepted the message. Check <a href="https://app.bms.africa/dashboard/sms/campaigns" className="underline" target="_blank" rel="noreferrer">BMS campaign history</a> for delivery confirmation.</p>
      <p className="text-sm">Customers and staff without a usable phone number are skipped entirely, so no message is queued or attempted for them. Correct phone numbers or provider setup before retrying failed messages. Unknown results require checking BMS history and operator reconciliation to prevent duplicate texts.</p>
      <p className="text-sm">{counts.map((item) => `${item.status}: ${item._count}`).join(" · ") || "No messages yet."}</p>
    </section>
    <section className="space-y-3 rounded-lg border bg-white p-4">
      <div><h2 className="text-lg font-semibold">Delivery queue by message type</h2>
        <p className="mt-1 text-sm text-gray-600">Filter the latest 100 queued messages by their notification type. Retry remains available for failed messages.</p></div>
      <SmsDeliveryLogTabs messages={deliveryMessages} />
    </section>
  </div>;

  return <main className="w-full min-w-0 space-y-6 p-4 md:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Link href="/settings" className="text-sm underline">General Settings</Link>
    </div>
    <div><h1 className="text-2xl font-bold">Notifications</h1>
      <p className="mt-2 text-sm text-gray-600">Manage delivery channels, broadcasts, templates, automatic rules, and message history.</p></div>
    {params.error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
      {params.error === "company-required-first"
        ? "Save Company Information in Settings first, then save these channel preferences."
        : "Notification channel settings could not be saved. Review the values and try again."}
    </p>}
    {params.saved === "1" && <p role="status" className="rounded-lg border border-lime-200 bg-lime-50 p-3 text-sm text-lime-900">Notification channel settings saved.</p>}
    <SmsTabs
      label="Notification workspace sections"
      defaultTab={activeTab}
      tabs={[
        { id: "channels", label: "Channels", content: channels },
        { id: "broadcast", label: "Broadcast", content: broadcast },
        { id: "templates", label: "Message templates", content: templates },
        { id: "rules", label: "Automatic rules", content: rulesPanel },
        { id: "delivery", label: "Delivery queue", count: messages.length, content: delivery },
        { id: "history", label: "SMS History", content: <SmsHistoryPanel searchParams={params} /> },
      ]}
    />
  </main>;
}
