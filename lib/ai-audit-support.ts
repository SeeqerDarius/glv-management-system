import { prisma } from "@/lib/prisma";
import type { SupportScope } from "@/lib/ai-support-data";
import { auditDayRange, safeAuditFields } from "@/lib/ai-audit-query";

type AuditQuery = { action?: string; day?: string; time?: string; ids?: string[] };

function allowed(scope: SupportScope, ...permissions: string[]) {
  return scope.role === "SUPER_ADMIN" || permissions.some((p) => scope.permissions.includes(p));
}

export async function getSupportAuditEvents(query: AuditQuery, scope: SupportScope, db = prisma) {
  if (!allowed(scope, "VIEW_AUDIT_LOGS")) return { denied: true, events: [], sources: [] };
  const ids = [...new Set((query.ids ?? []).filter((id) => /^c[a-z0-9]{24}$/.test(id)))].slice(0, 4);
  if ((query.ids ?? []).some((id) => !/^c[a-z0-9]{24}$/.test(id))) throw new Error("Invalid record ID.");
  const range = query.day ? auditDayRange(query.day, query.time) : null;
  if ((query.day && !range) || (query.time && !query.day) ||
      (query.action && !/^[A-Z][A-Z0-9_]{1,79}$/.test(query.action)) ||
      (!range && !ids.length)) throw new Error("A valid date or record ID is required.");
  const logs = await db.auditLog.findMany({
    where: {
      ...(query.action ? { action: query.action } : {}),
      ...(range ? { createdAt: { gte: range.start, lt: range.end } } : {}),
      ...(ids.length ? { OR: [
        { id: { in: ids } }, { entityId: { in: ids } },
        ...(range ? ids.map((id) => ({ newValue: { contains: id } })) : []),
      ] } : {}),
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 11,
    select: { id: true, userId: true, action: true, entity: true, entityId: true,
      createdAt: true, oldValue: true, newValue: true },
  });
  const selected = logs.slice(0, 10).map((log) => ({
    ...log, before: safeAuditFields(log.oldValue), after: safeAuditFields(log.newValue),
  }));
  const staffIds = new Set<string>();
  const customerIds = new Set<string>();
  const accountIds = new Set<string>();
  const notificationIds = new Set<string>();
  for (const log of selected) {
    if (log.entity === "Staff") staffIds.add(log.entityId);
    if (log.entity === "Customer") customerIds.add(log.entityId);
    if (["CustomerAccount", "Account"].includes(log.entity)) accountIds.add(log.entityId);
    for (const fields of [log.before, log.after]) {
      for (const key of ["staffId", "oldStaffId", "newStaffId"]) {
        if (typeof fields[key] === "string") staffIds.add(fields[key] as string);
      }
    }
    if (log.action.startsWith("QUEUE_") && typeof log.after.notificationId === "string") {
      notificationIds.add(log.after.notificationId);
    }
  }
  const canViewStaff = allowed(scope, "VIEW_STAFF");
  const allCustomers = allowed(scope, "MANAGE_CUSTOMERS", "MANAGE_ACCOUNTS");
  const customerScope = allCustomers ? {} : { staffId: scope.staffId || "__no_staff_profile__" };
  const [users, staff, customers, accounts, notifications] = await Promise.all([
    db.user.findMany({ where: { id: { in: [...new Set(selected.map((l) => l.userId))] } }, select: { id: true, name: true } }),
    canViewStaff ? db.staff.findMany({ where: { id: { in: [...staffIds] } }, select: { id: true, fullName: true, code: true } }) : [],
    db.customer.findMany({ where: { id: { in: [...customerIds] }, ...customerScope }, select: { id: true, fullName: true, customerId: true } }),
    db.customerAccount.findMany({ where: { id: { in: [...accountIds] }, customer: customerScope },
      select: { id: true, accountNumber: true, product: { select: { name: true } } } }),
    scope.role === "SUPER_ADMIN" ? db.smsNotification.findMany({ where: { id: { in: [...notificationIds] } },
      select: { id: true, status: true, attempts: true, sentAt: true } }) : [],
  ]);
  const userMap = new Map(users.map((u) => [u.id, u.name]));
  const staffMap = new Map(staff.map((s) => [s.id, { label: `${s.fullName} (${s.code})`, href: `/staff/${s.id}` }]));
  const customerMap = new Map(customers.map((c) => [c.id, { label: `${c.fullName} (${c.customerId})`, href: `/customers/${c.id}` }]));
  const accountMap = new Map(accounts.map((a) => [a.id, { label: `${a.accountNumber} (${a.product.name})`, href: `/accounts/${a.id}` }]));
  const notificationMap = new Map(notifications.map((n) => [n.id, n]));
  const ref = (map: Map<string, { label: string; href: string }>, value: unknown) =>
    typeof value === "string" ? map.get(value) ?? null : null;
  const scalar = (fields: Record<string, string | number | boolean>) => {
    const keys = ["status", "amount", "balance", "totalPaid", "accountNumber"];
    return Object.fromEntries(Object.entries(fields).filter(([key]) => keys.includes(key)));
  };
  const events = selected.map((log) => ({
    id: log.id, action: log.action, entity: log.entity, at: log.createdAt.toISOString(),
    actor: userMap.get(log.userId) ?? null,
    record: ref(customerMap, log.entityId) ?? ref(staffMap, log.entityId) ?? ref(accountMap, log.entityId),
    staff: ref(staffMap, log.after.staffId ?? log.after.newStaffId),
    previousStaff: ref(staffMap, log.before.oldStaffId ?? log.before.staffId),
    before: scalar(log.before), after: scalar(log.after),
    sms: typeof log.after.notificationId === "string" ? notificationMap.get(log.after.notificationId) ?? null : null,
  }));
  const sources = [
    ...selected.map((log) => ({ label: "Audit log", href: `/audit-logs?q=${encodeURIComponent(log.entityId)}` })),
    ...(events.some((event) => event.sms) ? [{ label: "SMS delivery log", href: "/notifications?tab=delivery" }] : []),
    ...events.flatMap((e) => [e.record, e.staff, e.previousStaff].filter((r): r is { label: string; href: string } => Boolean(r))),
  ];
  return { denied: false, events, truncated: logs.length > 10, sources: [...new Map(sources.map((s) => [s.href, s])).values()] };
}

export function formatAuditAnswer(result: Awaited<ReturnType<typeof getSupportAuditEvents>>) {
  if (result.denied) return "You need View Audit Logs permission to explain audit entries.";
  if (!result.events.length) return "I couldn't find a matching audit entry. Check the date, time and record ID.";
  const lines = result.events.map((event) => {
    const at = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Africa/Accra", day: "2-digit", month: "short", year: "numeric",
      hour: "2-digit", minute: "2-digit",
    }).format(new Date(event.at));
    const actor = event.actor || "An unlisted user";
    const record = event.record?.label || event.entity;
    const sms = event.sms
      ? ` SMS status: ${event.sms.status}, ${event.sms.attempts} attempt(s)${event.sms.sentAt ? `, processed at ${new Date(event.sms.sentAt).toISOString()} UTC` : ""}.${event.sms.status === "ACCEPTED" ? " Provider acceptance does not confirm handset delivery." : ""}`
      : "";
    if (event.action === "QUEUE_STAFF_CUSTOMER_ASSIGNED_SMS") {
      const recipient = event.staff?.label || "the assigned staff member";
      return `${at} Ghana time. ${actor} queued a staff assignment SMS for ${recipient} about ${record}.${sms}`;
    }
    if (event.action === "QUEUE_CUSTOMER_STAFF_REASSIGNMENT_SMS") {
      return `${at} Ghana time. ${actor} queued an assignment SMS for ${record}${event.staff ? `, naming ${event.staff.label} as the assigned staff member` : ""}.${sms}`;
    }
    if (event.action === "CREATE_CUSTOMER") {
      return `${at} Ghana time. ${actor} created ${record}.${event.staff ? ` Assigned staff: ${event.staff.label}.` : ""}`;
    }
    if (event.action === "REASSIGN_CUSTOMER_STAFF") {
      return `${at} Ghana time. ${actor} changed the staff assignment for ${record}${event.previousStaff ? ` from ${event.previousStaff.label}` : ""}${event.staff ? ` to ${event.staff.label}` : ""}.`;
    }
    const staff = event.staff ? ` Assigned staff: ${event.staff.label}.` : "";
    const previous = event.previousStaff ? ` Previous staff: ${event.previousStaff.label}.` : "";
    const changes = Object.keys(event.before).length || Object.keys(event.after).length
      ? ` Recorded values: ${JSON.stringify({ before: event.before, after: event.after })}.` : "";
    return `${at} Ghana time. ${actor} performed "${event.action.toLowerCase().replaceAll("_", " ")}" on ${record}.${staff}${previous}${changes}${sms}`;
  });
  return lines.join("\n\n") + (result.truncated ? "\nShowing the 10 most recent matches." : "");
}
