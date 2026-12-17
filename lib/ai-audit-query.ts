const months: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

export function auditDayRange(day: string, time?: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))) return null;
  const start = new Date(`${day}T${time || "00:00"}:00.000Z`);
  if (!Number.isFinite(start.getTime()) || start.toISOString().slice(0, 10) !== day) return null;
  return { start, end: new Date(start.getTime() + (time ? 60_000 : 86_400_000)) };
}

// Audit entries copied from the GLV screen use Ghana time and a human-readable action.
export function pastedAuditQuery(message: string) {
  const actions = [
    "QUEUE_STAFF_CUSTOMER_ASSIGNED_SMS", "QUEUE_CUSTOMER_STAFF_REASSIGNMENT_SMS",
    "QUEUE_CUSTOMER_CUSTOM_SMS", "QUEUE_STAFF_LOGIN_LINK_SMS",
    "REASSIGN_CUSTOMER_STAFF", "BULK_REASSIGN_CUSTOMERS", "CREATE_CUSTOMER",
    "UPDATE_CUSTOMER", "DELETE_CUSTOMER", "CREATE_ACCOUNT", "DELETE_ACCOUNT",
    "UPDATE_ACCOUNT_PRODUCT", "UPDATE_ACCOUNT_PRICE", "UPDATE_ACCOUNT_LIFECYCLE_STATUS",
    "REACTIVATE_DORMANT_ACCOUNT", "ARCHIVE_DELIVERED_ACCOUNT", "RESTORE_ARCHIVED_ACCOUNT",
    "RECORD_PAYMENT", "UPDATE_PAYMENT", "DELETE_PAYMENT", "RECORD_STAFF_DEPOSIT",
    "DELETE_STAFF_DEPOSIT", "RECORD_STAFF_SALARY", "DELETE_STAFF_SALARY",
    "CREATE_STAFF", "UPDATE_STAFF", "UPDATE_USER_PRIVILEGES",
  ];
  const normalized = message.toUpperCase().replace(/[_\s]+/g, " ");
  const action = actions.sort((a, b) => b.length - a.length)
    .find((item) => normalized.includes(item.replaceAll("_", " ")));
  const date = message.match(/\b(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})(?:,?\s+([01]\d|2[0-3]):([0-5]\d))?/);
  const iso = message.match(/\b(\d{4}-\d{2}-\d{2})(?:[ T,]+([01]\d|2[0-3]):([0-5]\d))?/);
  const ids = [...new Set((message.match(/\bc[a-z0-9]{24}\b/gi) ?? []).map((id) => id.toLowerCase()))].slice(0, 4);
  if (!action || (!date && !iso) || !ids.length) return null;
  const month = date ? months[date[2].toLowerCase()] : null;
  const day = iso?.[1] ?? (date && month ? `${date[3]}-${String(month).padStart(2, "0")}-${date[1].padStart(2, "0")}` : "");
  const hour = iso?.[2] ?? date?.[4];
  const minute = iso?.[3] ?? date?.[5];
  const time = hour && minute ? `${hour}:${minute}` : undefined;
  if (!auditDayRange(day, time)) return null;
  return { action, day, time, ids };
}

export function safeAuditFields(value: string | null) {
  if (!value) return {} as Record<string, string | number | boolean>;
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const allowed = new Set(["staffId", "oldStaffId", "newStaffId", "customerId", "accountId",
      "notificationId", "status", "amount", "balance", "totalPaid", "accountNumber"]);
    return Object.fromEntries(Object.entries(parsed).filter(([key, item]) =>
      allowed.has(key) && (typeof item === "number" || typeof item === "boolean" ||
        (typeof item === "string" && item.length <= 100 && /^[\w/ .-]+$/.test(item)))
    )) as Record<string, string | number | boolean>;
  } catch {
    return {};
  }
}
