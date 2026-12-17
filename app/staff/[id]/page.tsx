import Link from "next/link";
import { BackButton } from "@/components/back-button";
import { notFound, redirect } from "next/navigation";
import { UserPermission } from "@prisma/client";
import {
  ArrowLeft,
  CalendarDays,
  Eye,
  Mail,
  Pencil,
  Phone,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ProfileAvatar } from "@/components/profile-avatar";
import { formatMoney } from "@/lib/accounts";
import { auth } from "@/lib/auth";
import { permissionLabels } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { hasPermission, isSuperAdminRole } from "@/lib/roles";
import { resendStaffLoginSms } from "@/actions/staff";
import { PlainSubmitButton } from "@/components/ui/plain-submit-button";

type StaffDetailsPageProps = {
  params: Promise<{
    id: string;
  }>;
  searchParams?: Promise<{ sms?: string; activityPage?: string }>;
};

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

function formatDateTime(date: Date) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

const activityDetailKeys = new Set([
  "amount", "previousBalance", "newBalance", "balance", "totalPaid", "status",
  "receiptNo", "accountNumber", "customerId", "productId", "productName",
  "staffId", "staffCode", "method", "paymentDate", "reason", "name", "fullName",
]);

function activityDetails(value: string | null) {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return [];
    return Object.entries(parsed as Record<string, unknown>)
      .filter(([key, entry]) => activityDetailKeys.has(key) &&
        (typeof entry === "string" || typeof entry === "number"))
      .map(([key, entry]) => `${key}: ${String(entry).slice(0, 160)}`);
  } catch {
    return [];
  }
}

const staffSmsNotices: Record<string, string> = {
  queued: "The sign-in link SMS was queued. Check Settings > SMS for provider status; queued does not confirm delivery.",
  paused: "SMS notifications are paused. Enable them in Settings > SMS, then resend the link.",
  "missing-phone": "Add a valid Ghana phone number to this staff profile before sending the link.",
  "login-unavailable": "This staff login is inactive or unavailable, so no sign-in link was sent.",
  "staff-not-found": "The staff profile could not be found.",
  "not-queued": "The SMS could not be queued. Check the staff phone and SMS settings.",
};

export default async function StaffDetailsPage({
  params,
  searchParams,
}: StaffDetailsPageProps) {
  const { id } = await params;
  const query = searchParams ? await searchParams : {};
  const smsNotice = query.sms;
  const session = await auth();

  if (!hasPermission(session?.user?.role, session?.user?.permissions, UserPermission.VIEW_STAFF)) {
    redirect("/dashboard");
  }
  const canViewAudit = hasPermission(session?.user?.role, session?.user?.permissions, UserPermission.VIEW_AUDIT_LOGS);
  const canManageStaff = isSuperAdminRole(session?.user?.role);
  const staff = await prisma.staff.findUnique({
    where: {
      id,
    },
    include: {
      user: true,
      customers: {
        orderBy: {
          createdAt: "desc",
        },
        take: 8,
        include: {
          _count: {
            select: {
              accounts: true,
            },
          },
        },
      },
      salaryPayments: {
        orderBy: {
          paymentDate: "desc",
        },
        take: 8,
      },
      _count: {
        select: {
          customers: true,
          salaryPayments: true,
        },
      },
    },
  });

  if (!staff) {
    notFound();
  }

  const activityPage = /^\d{1,7}$/.test(query.activityPage ?? "")
    ? Math.max(1, Number(query.activityPage))
    : 1;
  const activityPageSize = 25;
  const activityUserId = canViewAudit ? staff.user?.id : undefined;
  const activityCount = activityUserId
    ? await prisma.auditLog.count({ where: { userId: activityUserId } })
    : 0;
  const lastActivityPage = Math.max(1, Math.ceil(activityCount / activityPageSize));
  const currentActivityPage = Math.min(activityPage, lastActivityPage);
  const activities = activityUserId
    ? await prisma.auditLog.findMany({
        where: { userId: activityUserId },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip: (currentActivityPage - 1) * activityPageSize,
        take: activityPageSize,
        select: { id: true, action: true, entity: true, entityId: true, createdAt: true, oldValue: true, newValue: true },
      })
    : [];

  const permissions = staff.user?.permissions ?? [];
  const salaryPaid = staff.salaryPayments.reduce(
    (total, payment) => total + payment.amount,
    0,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <BackButton
            fallbackHref="/staff"
            className="group/back mt-1 flex size-8 items-center justify-center rounded-md text-gray-400 transition-all duration-150 hover:bg-gray-100 hover:text-gray-700"
          >
            <ArrowLeft className="size-4 transition-transform duration-200 group-hover/back:scale-125 group-hover/back:-translate-x-0.5" />
          </BackButton>
          <ProfileAvatar
            name={staff.fullName}
            src={staff.user?.profileImageUrl}
            className="size-16 text-xl sm:size-18"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="break-words text-2xl font-bold text-gray-950 sm:text-3xl">
                {staff.fullName}
              </h1>
              <Badge variant={staff.active ? "default" : "secondary"}>
                {staff.active ? "Active" : "Inactive"}
              </Badge>
            </div>
            <p className="mt-1 text-sm text-gray-600">
              Staff code {staff.code}
            </p>
            {staff.position ? (
              <p className="mt-2 inline-flex rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-700">
                {staff.position}
              </p>
            ) : null}
          </div>
        </div>

        {canManageStaff ? (
        <div className="flex flex-wrap items-center gap-0.5">
          <Link
            href={`/staff/${staff.id}/edit`}
            aria-label={`Edit ${staff.fullName}`}
            title="Edit"
            className="group/edit flex size-8 items-center justify-center rounded-md text-gray-400 transition-all duration-150 hover:bg-lime-50 hover:text-green-700"
          >
            <Pencil className="size-4 transition-transform duration-200 group-hover/edit:scale-125 group-hover/edit:rotate-12" />
          </Link>
        </div>
        ) : null}
      </div>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-lg border bg-white p-5">
          <p className="flex items-center gap-2 text-sm text-gray-500">
            <UserCheck className="size-4" />
            Assigned Customers
          </p>
          <p className="mt-2 text-2xl font-semibold text-gray-950">
            {staff._count.customers}
          </p>
        </div>
        <div className="rounded-lg border bg-white p-5">
          <p className="flex items-center gap-2 text-sm text-gray-500">
            <ShieldCheck className="size-4" />
            Login
          </p>
          <p className="mt-2 text-2xl font-semibold text-gray-950">
            {staff.user ? "Created" : "Missing"}
          </p>
          <p className="mt-1 text-xs text-gray-500">
            {staff.user?.mustChangePassword
              ? "Password change required"
              : "Password is current"}
          </p>
        </div>
        {canManageStaff ? (
        <div className="rounded-lg border bg-white p-5">
          <p className="text-sm text-gray-500">Monthly Salary</p>
          <p className="mt-2 text-2xl font-semibold text-gray-950">
            {formatMoney(staff.monthlySalary)}
          </p>
        </div>
        ) : null}
        {canManageStaff ? (
        <div className="rounded-lg border bg-white p-5">
          <p className="text-sm text-gray-500">Recent Salary Paid</p>
          <p className="mt-2 text-2xl font-semibold text-gray-950">
            {formatMoney(salaryPaid)}
          </p>
          <p className="mt-1 text-xs text-gray-500">
            Last {staff.salaryPayments.length} payment
            {staff.salaryPayments.length === 1 ? "" : "s"}
          </p>
        </div>
        ) : null}
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-lg border bg-white p-5">
          <h2 className="text-base font-semibold text-gray-950">Profile</h2>
          <dl className="mt-4 grid gap-3 text-sm">
            <div>
              <dt className="text-gray-500">Position / Rank</dt>
              <dd className="mt-1 font-medium text-gray-950">
                {staff.position || "-"}
              </dd>
            </div>
            <div>
              <dt className="flex items-center gap-2 text-gray-500">
                <Mail className="size-4" />
                Email
              </dt>
              <dd className="mt-1 font-medium text-gray-950">{staff.email}</dd>
            </div>
            <div>
              <dt className="flex items-center gap-2 text-gray-500">
                <Phone className="size-4" />
                Phone
              </dt>
              <dd className="mt-1 font-medium text-gray-950">
                {staff.phone || "-"}
              </dd>
            </div>
            <div>
              <dt className="flex items-center gap-2 text-gray-500">
                <CalendarDays className="size-4" />
                Added
              </dt>
              <dd className="mt-1 font-medium text-gray-950">
                {formatDate(staff.createdAt)}
              </dd>
            </div>
          </dl>
        </div>

        <div className="rounded-lg border bg-white p-5">
          <h2 className="text-base font-semibold text-gray-950">
            Access & Presence
          </h2>
          <dl className="mt-4 grid gap-3 text-sm">
            <div>
              <dt className="text-gray-500">Last Seen</dt>
              <dd className="font-medium text-gray-950">
                {staff.user?.lastSeenAt
                  ? formatDateTime(staff.user.lastSeenAt)
                  : "-"}
              </dd>
            </div>
            <div>
              <dt className="text-gray-500">Current Presence</dt>
              <dd className="font-medium text-gray-950">
                {staff.user?.online ? "Online" : "Offline"}
              </dd>
            </div>
            <div>
              <dt className="text-gray-500">Assistant Admin Privileges</dt>
              <dd className="mt-2 flex flex-wrap gap-2">
                {permissions.length ? (
                  permissions.map((permission) => (
                    <span
                      key={permission}
                      className="rounded-full bg-lime-50 px-2.5 py-1 text-xs font-medium text-green-700"
                    >
                      {permissionLabels[permission]}
                    </span>
                  ))
                ) : (
                  <span className="text-gray-950">None</span>
                )}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {canManageStaff ? (
        <section className="rounded-lg border bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-gray-950">Staff sign-in link</h2>
              <p className="mt-1 text-sm text-gray-600">
                Text the sign-in link to this staff member&apos;s phone. Their temporary password must be shared separately.
              </p>
            </div>
            {staff.user ? (
              <form action={resendStaffLoginSms}>
                <input type="hidden" name="id" value={staff.id} />
                <PlainSubmitButton pendingLabel="Queueing SMS" className="rounded-md bg-green-800 px-4 py-2 text-sm font-medium text-white">
                  Resend link by SMS
                </PlainSubmitButton>
              </form>
            ) : (
              <p className="text-sm text-amber-800">This staff profile has no login account.</p>
            )}
          </div>
          {smsNotice ? (
            <p role={smsNotice === "queued" ? "status" : "alert"} className={`mt-4 rounded-md border p-3 text-sm ${smsNotice === "queued" ? "border-green-200 bg-green-50 text-green-800" : "border-amber-200 bg-amber-50 text-amber-900"}`}>
                {staffSmsNotices[smsNotice] ?? "Unable to send the sign-in link SMS."}
            </p>
          ) : null}
        </section>
      ) : null}

      {canViewAudit ? (
        <section id="staff-activity" className="rounded-lg border bg-white">
          <div className="border-b p-5">
            <h2 className="text-base font-semibold text-gray-950">Staff activity audit log</h2>
            <p className="mt-1 text-sm text-gray-600">
              Recorded actions performed using this staff member&apos;s login.
            </p>
          </div>
          {activities.length ? (
            <>
              <div className="overflow-x-auto">
                <table className="min-w-[560px] w-full text-left text-sm">
                  <thead className="bg-gray-100 text-gray-700">
                    <tr>
                      <th className="p-3 font-medium">Date and time</th>
                      <th className="p-3 font-medium">Action</th>
                      <th className="p-3 font-medium">Record type</th>
                      <th className="p-3 font-medium">Record reference</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activities.map((activity) => (
                      <tr key={activity.id} className="border-t">
                        <td className="whitespace-nowrap p-3">{formatDateTime(activity.createdAt)}</td>
                        <td className="p-3">
                          {activity.action.toLowerCase().replaceAll("_", " ")}
                          {activityDetails(activity.oldValue).length || activityDetails(activity.newValue).length ? (
                            <details className="mt-1 text-xs text-gray-600">
                              <summary className="cursor-pointer text-green-700">Details</summary>
                              {activityDetails(activity.oldValue).length ? (
                                <p className="mt-1 break-words">Before: {activityDetails(activity.oldValue).join(", ")}</p>
                              ) : null}
                              {activityDetails(activity.newValue).length ? (
                                <p className="mt-1 break-words">After: {activityDetails(activity.newValue).join(", ")}</p>
                              ) : null}
                            </details>
                          ) : null}
                        </td>
                        <td className="p-3">{activity.entity}</td>
                        <td className="break-all p-3 text-xs text-gray-600">{activity.entityId}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t p-4 text-sm">
                <span>{activityCount} recorded actions, page {currentActivityPage} of {lastActivityPage}</span>
                <div className="flex gap-3">
                  {currentActivityPage > 1 ? (
                    <Link className="text-green-700 underline" href={`/staff/${staff.id}?activityPage=${currentActivityPage - 1}#staff-activity`}>Previous</Link>
                  ) : null}
                  {currentActivityPage < lastActivityPage ? (
                    <Link className="text-green-700 underline" href={`/staff/${staff.id}?activityPage=${currentActivityPage + 1}#staff-activity`}>Next</Link>
                  ) : null}
                </div>
              </div>
            </>
          ) : (
            <p className="p-5 text-sm text-gray-600">
              {activityUserId ? "No recorded actions for this login." : "This staff member has no linked login."}
            </p>
          )}
        </section>
      ) : null}

      {canManageStaff ? (
      <section className="rounded-lg border bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b p-5">
          <div>
            <h2 className="text-base font-semibold text-gray-950">
              Assigned Customers
            </h2>
            <p className="mt-1 text-xs text-gray-500">
              Showing latest {staff.customers.length} of {staff._count.customers}
            </p>
          </div>
          <Button asChild variant="outline">
            <Link href={`/customers?staffId=${staff.id}`}>Open Customers</Link>
          </Button>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-[680px] text-sm">
            <thead>
              <tr className="bg-gray-100 text-left text-gray-700">
                <th className="p-3 font-medium">Customer ID</th>
                <th className="p-3 font-medium">Name</th>
                <th className="p-3 font-medium">Phone</th>
                <th className="p-3 text-right font-medium">Accounts</th>
                <th className="p-3 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody>
              {staff.customers.map((customer) => (
                <tr key={customer.id} className="border-t">
                  <td className="p-3 font-semibold text-gray-950">
                    {customer.customerId}
                  </td>
                  <td className="p-3">{customer.fullName}</td>
                  <td className="p-3">{customer.phone || "-"}</td>
                  <td className="p-3 text-right tabular-nums">
                    {customer._count.accounts}
                  </td>
                  <td className="p-3 text-right">
                    <Link
                      href={`/customers/${customer.id}`}
                      aria-label={`View ${customer.fullName}`}
                      title="View"
                      className="group/view ml-auto flex size-8 items-center justify-center rounded-md text-gray-400 transition-all duration-150 hover:bg-blue-50 hover:text-blue-700"
                    >
                      <Eye className="size-4 transition-all duration-200 group-hover/view:scale-125 group-hover/view:opacity-70" />
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {staff.customers.length === 0 ? (
            <div className="border-t p-8 text-center text-sm text-gray-600">
              No customers assigned to this staff member yet.
            </div>
          ) : null}
        </div>
      </section>
      ) : null}

      <section className="rounded-lg border bg-white">
        <div className="border-b p-5">
          <h2 className="text-base font-semibold text-gray-950">
            Salary Payment History
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-[560px] text-sm">
            <thead>
              <tr className="bg-gray-100 text-left text-gray-700">
                <th className="p-3 font-medium">Date</th>
                <th className="p-3 text-right font-medium">Amount</th>
                <th className="p-3 font-medium">Notes</th>
              </tr>
            </thead>
            <tbody>
              {staff.salaryPayments.map((payment) => (
                <tr key={payment.id} className="border-t">
                  <td className="p-3">{formatDate(payment.paymentDate)}</td>
                  <td className="p-3 text-right font-semibold text-gray-950">
                    {formatMoney(payment.amount)}
                  </td>
                  <td className="p-3">{payment.notes || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {staff.salaryPayments.length === 0 ? (
            <div className="border-t p-8 text-center text-sm text-gray-600">
              No salary payments recorded for this staff member.
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}
