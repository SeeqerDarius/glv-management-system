import assert from "node:assert/strict";
import { test } from "node:test";
import { auditDayRange, pastedAuditQuery, safeAuditFields } from "../lib/ai-audit-query";
import { formatAuditAnswer, getSupportAuditEvents } from "../lib/ai-audit-support";

const customerId = "cmxoqryuj0015ju0773rd4ytj";
const staffId = "cmryhx6dv0000l704n3k8jkw8";
const smsId = "cmxoqryvd0017ju077em6pznc";
const superAdmin = { role: "SUPER_ADMIN", staffId: null, permissions: [] };

test("recognizes the copied Ghana audit entry and validates dates", () => {
  const query = pastedAuditQuery(`15 Dec 2026, 13:33 queue staff customer assigned sms
    After: staffId: ${staffId} Customer ${customerId}`);
  assert.deepEqual(query, {
    action: "QUEUE_STAFF_CUSTOMER_ASSIGNED_SMS", day: "2026-12-15", time: "13:33", ids: [staffId, customerId],
  });
  assert.equal(auditDayRange("2026-02-31"), null);
  assert.equal(auditDayRange("2026-12-15", "25:00"), null);
  assert.equal(auditDayRange("2026-12-15", "13:33")?.end.toISOString(), "2026-12-15T13:34:00.000Z");
  assert.deepEqual(safeAuditFields('{"staffId":"abc","recipient":"secret","password":"secret","amount":5}'),
    { staffId: "abc", amount: 5 });
});

test("denies audit access without the permission before querying", async () => {
  const result = await getSupportAuditEvents({ day: "2026-12-15" },
    { role: "ADMIN", staffId: null, permissions: [] }, {} as never);
  assert.equal(result.denied, true);
  assert.match(formatAuditAnswer(result), /View Audit Logs/);
});

test("explains an assignment using permitted names and provider status", async () => {
  let filter: unknown;
  const db = {
    auditLog: { findMany: async (args: unknown) => {
      filter = args;
      return [{ id: "audit", userId: "user", action: "QUEUE_STAFF_CUSTOMER_ASSIGNED_SMS",
        entity: "Customer", entityId: customerId, createdAt: new Date("2026-12-15T13:33:10Z"),
        oldValue: null, newValue: JSON.stringify({ staffId, notificationId: smsId, recipient: "private" }) }];
    } },
    user: { findMany: async () => [{ id: "user", name: "Ethel" }] },
    staff: { findMany: async () => [{ id: staffId, fullName: "Rebecca Awusi", code: "BEX" }] },
    customer: { findMany: async () => [{ id: customerId, fullName: "Millicent", customerId: "GLV/BEX/26/074" }] },
    customerAccount: { findMany: async () => [] },
    smsNotification: { findMany: async () => [{ id: smsId, status: "ACCEPTED", attempts: 1, sentAt: new Date("2026-12-15T13:33:11Z") }] },
  };
  const result = await getSupportAuditEvents({
    action: "QUEUE_STAFF_CUSTOMER_ASSIGNED_SMS", day: "2026-12-15", time: "13:33", ids: [customerId],
  }, superAdmin, db as never);
  assert.match(JSON.stringify(filter), /2026-12-15T13:33/);
  const answer = formatAuditAnswer(result);
  assert.match(answer, /Ethel queued.*Rebecca Awusi.*Millicent/);
  assert.match(answer, /ACCEPTED/);
  assert.match(answer, /does not confirm handset delivery/);
  assert.doesNotMatch(JSON.stringify(result), /private/);
  assert.ok(result.sources.some((source) => source.href === `/customers/${customerId}`));
});

test("audit viewers without notification access do not query SMS delivery records", async () => {
  const db = {
    auditLog: { findMany: async () => [] }, user: { findMany: async () => [] },
    staff: { findMany: async () => [] }, customer: { findMany: async () => [] },
    customerAccount: { findMany: async () => [] },
    smsNotification: { findMany: async () => { throw new Error("SMS access denied"); } },
  };
  const result = await getSupportAuditEvents({ day: "2026-12-15" },
    { role: "ADMIN", staffId: null, permissions: ["VIEW_AUDIT_LOGS"] }, db as never);
  assert.equal(result.denied, false);
});
