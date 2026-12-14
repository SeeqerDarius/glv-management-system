import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { isSuperAdminRole } from "@/lib/roles";

export const dynamic = "force-dynamic";

type SmsHistoryPageProps = {
  searchParams: Promise<Record<string, string | undefined>>;
};

type HistoryItem = {
  id: string;
  type: string;
  recipient: string;
  body: string;
  status: string;
  attempts: number;
  createdAt: Date;
  sentAt: Date | null;
  providerId: string | null;
  lastError: string | null;
  recipientKind: "Customer" | "Assigned staff";
  source: "SMS queue" | "Customer message";
};

function parseDate(value?: string) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formatGhanaDate(value: Date) {
  return new Intl.DateTimeFormat("en-GH", {
    timeZone: "Africa/Accra",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(value);
}

function eventLabel(type: string) {
  const labels: Record<string, string> = {
    WELCOME: "Customer welcome",
    PROGRESS_70: "70% payment progress",
    MISSED_WEEK: "Missed payment reminder",
    WEEKLY_SUMMARY: "Weekly customer summary",
    CUSTOMER_CUSTOM_MESSAGE: "Manual custom message",
    CUSTOMER_ACCOUNT_STATEMENT: "Account statement link",
    CUSTOMER_ACCOUNT_BALANCE_SUMMARY: "Account balance summary",
    CUSTOMER_STAFF_REASSIGNED: "Staff reassignment notice to customer",
    STAFF_CUSTOMER_ASSIGNED: "New customer notice to staff",
    PAYMENT_RECEIPT: "Payment receipt",
  };
  return labels[type] ?? type.replaceAll("_", " ").toLowerCase();
}

function queryHref(params: URLSearchParams, changes: Record<string, string | null>) {
  const next = new URLSearchParams(params);
  for (const [key, value] of Object.entries(changes)) {
    if (value) next.set(key, value);
    else next.delete(key);
  }
  return `/settings/sms/history?${next.toString()}`;
}

export default async function SmsHistoryPage({ searchParams }: SmsHistoryPageProps) {
  const session = await auth();
  if (!session?.user || !isSuperAdminRole(session.user.role)) redirect("/dashboard");

  const params = await searchParams;
  const query = params.q?.trim() ?? "";
  const selectedId = params.customer?.trim() ?? "";
  const from = parseDate(params.from);
  const toStart = parseDate(params.to);
  const to = toStart ? new Date(toStart.getTime() + 24 * 60 * 60 * 1000) : null;
  const statusFilter = ["PENDING", "PROCESSING", "ACCEPTED", "SENT", "FAILED", "UNKNOWN", "CANCELLED"].includes((params.status ?? "").toUpperCase())
    ? params.status!.toUpperCase()
    : "ALL";
  const typeFilter = ["automatic", "manual", "assignment"].includes(params.type ?? "") ? params.type! : "all";
  const urlParams = new URLSearchParams();
  if (query) urlParams.set("q", query);
  if (params.from) urlParams.set("from", params.from);
  if (params.to) urlParams.set("to", params.to);
  if (typeFilter !== "all") urlParams.set("type", typeFilter);
  if (statusFilter !== "ALL") urlParams.set("status", statusFilter);

  const matchingCustomers = query
    ? await prisma.customer.findMany({
        where: {
          OR: [
            { fullName: { contains: query, mode: "insensitive" } },
            { customerId: { contains: query, mode: "insensitive" } },
            { phone: { contains: query, mode: "insensitive" } },
            { alternativePhone: { contains: query, mode: "insensitive" } },
          ],
        },
        orderBy: { fullName: "asc" },
        take: 20,
        select: { id: true, customerId: true, fullName: true, phone: true, staff: { select: { code: true } } },
      })
    : [];

  const customer = selectedId
    ? await prisma.customer.findUnique({
        where: { id: selectedId },
        select: {
          id: true,
          customerId: true,
          fullName: true,
          phone: true,
          alternativePhone: true,
          staff: { select: { fullName: true, code: true } },
          accounts: { select: { id: true } },
        },
      })
    : null;

  let history: HistoryItem[] = [];
  if (customer) {
    const createdAt = {
      ...(from ? { gte: from } : {}),
      ...(to ? { lt: to } : {}),
    };
    const hasDateFilter = Object.keys(createdAt).length > 0;
    const sourceIds = [customer.id, ...customer.accounts.map((account) => account.id)];
    const [notifications, customerMessages] = await Promise.all([
      prisma.smsNotification.findMany({
        where: {
          sourceId: { in: sourceIds },
          type: { in: ["WELCOME", "PROGRESS_70", "MISSED_WEEK", "WEEKLY_SUMMARY", "CUSTOMER_CUSTOM_MESSAGE", "CUSTOMER_ACCOUNT_STATEMENT", "CUSTOMER_ACCOUNT_BALANCE_SUMMARY", "CUSTOMER_STAFF_REASSIGNED", "STAFF_CUSTOMER_ASSIGNED"] },
          ...(hasDateFilter ? { createdAt } : {}),
          ...(statusFilter !== "ALL" ? { status: statusFilter } : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
      prisma.customerMessage.findMany({
        where: {
          customerId: customer.id,
          channel: "SMS",
          ...(hasDateFilter ? { createdAt } : {}),
          ...(statusFilter !== "ALL" ? { status: statusFilter } : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 200,
      }),
    ]);
    history = [
      ...notifications.map((message): HistoryItem => ({
        id: `sms-${message.id}`,
        type: message.type,
        recipient: message.recipient,
        body: message.body,
        status: message.status,
        attempts: message.attempts,
        createdAt: message.createdAt,
        sentAt: message.sentAt,
        providerId: message.providerId,
        lastError: message.lastError,
        recipientKind: message.type === "STAFF_CUSTOMER_ASSIGNED" ? "Assigned staff" : "Customer",
        source: "SMS queue",
      })),
      ...customerMessages.map((message): HistoryItem => ({
        id: `customer-${message.id}`,
        type: message.type,
        recipient: message.recipient,
        body: message.body,
        status: message.status,
        attempts: message.attempts,
        createdAt: message.createdAt,
        sentAt: message.sentAt,
        providerId: message.providerId,
        lastError: message.lastError,
        recipientKind: "Customer",
        source: "Customer message",
      })),
    ].filter((message) => {
      if (typeFilter === "manual") return message.type === "CUSTOMER_CUSTOM_MESSAGE" || message.type === "CUSTOMER_ACCOUNT_STATEMENT" || message.type === "CUSTOMER_ACCOUNT_BALANCE_SUMMARY";
      if (typeFilter === "assignment") return message.type.includes("ASSIGNED") || message.type.includes("REASSIGNED");
      if (typeFilter === "automatic") return message.type !== "CUSTOMER_CUSTOM_MESSAGE" && message.type !== "CUSTOMER_ACCOUNT_STATEMENT" && message.type !== "CUSTOMER_ACCOUNT_BALANCE_SUMMARY";
      return true;
    }).sort((a, b) => (b.sentAt ?? b.createdAt).getTime() - (a.sentAt ?? a.createdAt).getTime());
  }

  return (
    <main className="w-full min-w-0 space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href="/settings/sms" className="text-sm text-gray-600 underline">Back to SMS settings</Link>
          <h1 className="mt-2 text-2xl font-bold text-gray-950">Customer SMS History</h1>
          <p className="mt-1 text-sm text-gray-600">Search a customer to review SMS messages to them and assignment alerts sent to their staff.</p>
        </div>
      </div>

      <form action="/settings/sms/history" method="get" className="grid min-w-0 grid-cols-1 gap-3 rounded-lg border bg-white p-4 sm:grid-cols-2 xl:grid-cols-[minmax(16rem,1.5fr)_repeat(2,minmax(9rem,1fr))_minmax(10rem,1fr)_minmax(10rem,1fr)_auto] xl:items-end">
        <label className="min-w-0 space-y-1 text-sm font-medium text-gray-700 sm:col-span-2 xl:col-span-1">
          <span>Customer</span>
          <input name="q" defaultValue={query} placeholder="Name, GLV ID, or phone" className="w-full min-w-0 rounded-md border px-3 py-2.5" />
        </label>
        <label className="min-w-0 space-y-1 text-sm font-medium text-gray-700">
          <span>From</span><input type="date" name="from" defaultValue={params.from ?? ""} className="block w-full min-w-0 rounded-md border px-2 py-2" />
        </label>
        <label className="min-w-0 space-y-1 text-sm font-medium text-gray-700">
          <span>To</span><input type="date" name="to" defaultValue={params.to ?? ""} className="block w-full min-w-0 rounded-md border px-2 py-2" />
        </label>
        <label className="min-w-0 space-y-1 text-sm font-medium text-gray-700">
          <span>Type</span><select name="type" defaultValue={typeFilter} className="block w-full min-w-0 rounded-md border px-2 py-2.5">
            <option value="all">All messages</option><option value="automatic">Automatic</option><option value="manual">Manual</option><option value="assignment">Assignment</option>
          </select>
        </label>
        <label className="min-w-0 space-y-1 text-sm font-medium text-gray-700">
          <span>Status</span><select name="status" defaultValue={statusFilter} className="block w-full min-w-0 rounded-md border px-2 py-2.5">
            <option value="ALL">All statuses</option><option value="PENDING">Pending</option><option value="ACCEPTED">Accepted</option><option value="SENT">Sent</option><option value="FAILED">Failed</option><option value="UNKNOWN">Unknown</option><option value="CANCELLED">Cancelled</option>
          </select>
        </label>
        <button className="w-full rounded-md bg-green-900 px-4 py-2.5 font-medium text-white xl:w-auto">Search</button>
      </form>

      <div className="grid gap-4 lg:grid-cols-[minmax(17rem,0.8fr)_minmax(0,1.8fr)]">
        <section className="overflow-hidden rounded-lg border bg-white">
          <h2 className="border-b bg-gray-50 px-4 py-3 font-semibold">Matching customers</h2>
          {matchingCustomers.length ? matchingCustomers.map((result) => {
            const selected = result.id === customer?.id;
            return <Link key={result.id} href={queryHref(urlParams, { customer: result.id })} className={`block border-b px-4 py-3 hover:bg-lime-50 ${selected ? "bg-lime-50" : ""}`}>
              <span className="block font-semibold text-gray-950">{result.fullName}</span>
              <span className="mt-0.5 block text-sm text-gray-600">{result.customerId} · {result.staff.code}</span>
              <span className="mt-0.5 block text-xs text-gray-500">{result.phone || "No primary phone"}</span>
            </Link>;
          }) : <p className="p-4 text-sm text-gray-600">{query ? "No customer matches that search." : "Search by customer name, GLV ID, or phone number."}</p>}
          {matchingCustomers.length === 20 ? <p className="px-4 py-3 text-xs text-gray-500">Showing the first 20 matches. Narrow your search for more specific results.</p> : null}
        </section>

        <section className="min-w-0 rounded-lg border bg-white">
          {customer ? <>
            <div className="border-b p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><h2 className="text-lg font-bold text-gray-950">{customer.fullName}</h2><p className="text-sm text-gray-600">{customer.customerId} · {customer.staff.fullName} ({customer.staff.code})</p></div>
                <Link href={`/customers/${customer.id}`} className="text-sm font-medium text-green-900 underline">Open customer profile</Link>
              </div>
              <p className="mt-3 text-sm text-gray-700">Primary phone: {customer.phone || "Not recorded"}{customer.alternativePhone ? ` · Alternative: ${customer.alternativePhone}` : ""}</p>
            </div>
            <div className="border-b bg-blue-50 px-4 py-2 text-xs text-blue-950">Status shows the GLV/provider record. Accepted means the SMS provider accepted it, not confirmed handset delivery.</div>
            <div className="divide-y">
              {history.map((message) => <article key={message.id} className="space-y-2 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold text-gray-950">{eventLabel(message.type)}</h3><span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-700">To {message.recipientKind}</span></div>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${message.status === "ACCEPTED" || message.status === "SENT" ? "bg-green-100 text-green-900" : message.status === "FAILED" ? "bg-red-100 text-red-900" : message.status === "UNKNOWN" ? "bg-amber-100 text-amber-900" : "bg-gray-100 text-gray-700"}`}>{message.status}</span>
                </div>
                <p className="whitespace-pre-wrap text-sm text-gray-800">{message.body}</p>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500">
                  <span>{message.sentAt ? "Sent to provider" : "Queued"}: {formatGhanaDate(message.sentAt ?? message.createdAt)} Ghana time</span>
                  <span>Recipient: {message.recipient}</span><span>Attempts: {message.attempts}</span><span>{message.source}</span>
                  {message.providerId ? <span className="break-all">Campaign: {message.providerId}</span> : null}
                </div>
                {message.lastError ? <p className="text-sm text-red-700">{message.lastError}</p> : null}
              </article>)}
              {!history.length ? <p className="p-5 text-sm text-gray-600">No SMS records match this customer and filter set.</p> : null}
              {history.length === 200 ? <p className="border-t bg-gray-50 px-4 py-3 text-xs text-gray-600">Showing the latest 200 matching records. Narrow the date range for earlier messages.</p> : null}
            </div>
          </> : <p className="p-6 text-sm text-gray-600">Select a matching customer to view their SMS history.</p>}
        </section>
      </div>
    </main>
  );
}
