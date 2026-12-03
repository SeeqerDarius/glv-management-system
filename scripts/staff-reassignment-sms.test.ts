import assert from "node:assert/strict";
import { test, afterEach, mock } from "node:test";
import { SMS_SUPPORT_FOOTER } from "../lib/sms-message";

afterEach(() => mock.restoreAll());

test("staff reassignment SMS names the new staff member and includes the staff and GLV support numbers", async () => {
  process.env.DATABASE_URL = "postgresql://test:test@localhost:1/test";
  const state = { created: [] as unknown[], audits: [] as unknown[] };
  (globalThis as unknown as { prisma: unknown }).prisma = {
    setting: { findFirst() {} },
    customer: { findUnique() {} },
    staff: { findUnique() {} },
    smsNotification: { createMany() {}, findUnique() {} },
    auditLog: { create() {} },
  };
  const { prisma } = await import("../lib/prisma");
  mock.method(prisma.setting, "findFirst", async () => ({
    smsNotificationsEnabled: true,
    smsCustomerStaffReassignmentTemplate: "Hi {{customerName}}, {{staffName}} ({{staffCode}}) now manages your account. Call {{staffPhone}}.",
  }));
  mock.method(prisma.customer, "findUnique", async () => ({
    id: "customer-1", fullName: "Ama Mensah", phone: "0241234567", staffId: "staff-2",
  }));
  mock.method(prisma.staff, "findUnique", async () => ({
    id: "staff-2", fullName: "Juliet Quaye", code: "JUL", phone: "0541112233", active: true,
  }));
  mock.method(prisma.smsNotification, "createMany", async ({ data }: { data: unknown[] }) => {
    state.created.push(...data);
    return { count: 1 };
  });
  mock.method(prisma.smsNotification, "findUnique", async () => ({ id: "sms-1" }));
  mock.method(prisma.auditLog, "create", async ({ data }: { data: unknown }) => {
    state.audits.push(data);
  });

  const { queueCustomerStaffReassignmentSms } = await import("../lib/sms-notifications");
  const id = await queueCustomerStaffReassignmentSms(prisma, {
    customerId: "customer-1", staffId: "staff-2", userId: "admin-1",
  });
  assert.equal(id, "sms-1");
  assert.equal(state.created.length, 1);
  const sms = state.created[0] as { recipient: string; body: string; type: string };
  assert.equal(sms.type, "CUSTOMER_STAFF_REASSIGNED");
  assert.equal(sms.recipient, "+233241234567");
  assert.match(sms.body, /Juliet Quaye \(JUL\)/);
  assert.match(sms.body, /0541112233/);
  assert.ok(sms.body.endsWith(SMS_SUPPORT_FOOTER));
  assert.equal(state.audits.length, 1);
});

test("reassignment notice is skipped when SMS is paused or the new staff number is missing", async () => {
  process.env.DATABASE_URL = "postgresql://test:test@localhost:1/test";
  (globalThis as unknown as { prisma: unknown }).prisma = {
    setting: { findFirst() {} }, customer: { findUnique() {} }, staff: { findUnique() {} },
    smsNotification: { createMany() {}, findUnique() {} }, auditLog: { create() {} },
  };
  const { prisma } = await import("../lib/prisma");
  let smsEnabled = false;
  let currentStaffId = "staff-2";
  let staffPhone: string | null = null;
  mock.method(prisma.setting, "findFirst", async () => ({ smsNotificationsEnabled: smsEnabled }));
  mock.method(prisma.customer, "findUnique", async () => ({
    id: "customer-1", fullName: "Ama Mensah", phone: "0241234567", staffId: currentStaffId,
  }));
  mock.method(prisma.staff, "findUnique", async () => ({
    id: "staff-2", fullName: "Juliet Quaye", code: "JUL", phone: staffPhone, active: true,
  }));
  const { queueCustomerStaffReassignmentSms } = await import("../lib/sms-notifications");
  assert.equal(await queueCustomerStaffReassignmentSms(prisma, {
    customerId: "customer-1", staffId: "staff-2", userId: "admin-1",
  }), null);
  smsEnabled = true;
  assert.equal(await queueCustomerStaffReassignmentSms(prisma, {
    customerId: "customer-1", staffId: "staff-2", userId: "admin-1",
  }), null);
  staffPhone = "0541112233";
  currentStaffId = "staff-3";
  assert.equal(await queueCustomerStaffReassignmentSms(prisma, {
    customerId: "customer-1", staffId: "staff-2", userId: "admin-1",
  }), null);
});

test("newly assigned staff receives the customer name, GLV ID and primary phone", async () => {
  process.env.DATABASE_URL = "postgresql://test:test@localhost:1/test";
  const state = { created: [] as Array<{ type: string; recipient: string; body: string }>, audits: [] as unknown[] };
  (globalThis as unknown as { prisma: unknown }).prisma = {
    setting: { findFirst() {} },
    customer: { findUnique() {} },
    staff: { findUnique() {} },
    smsNotification: { createMany() {}, findUnique() {} },
    auditLog: { create() {} },
  };
  const { prisma } = await import("../lib/prisma");
  mock.method(prisma.setting, "findFirst", async () => ({
    smsNotificationsEnabled: true,
    smsStaffCustomerAssignedTemplate: "New: {{customerName}}, {{customerId}}, phone {{customerPhone}}",
  }));
  mock.method(prisma.customer, "findUnique", async () => ({
    id: "customer-1", customerId: "GLV/JUL/26/001", fullName: "Ama Mensah",
    phone: "0241234567", staffId: "staff-2",
  }));
  mock.method(prisma.staff, "findUnique", async () => ({
    id: "staff-2", phone: "0541112233", active: true,
  }));
  mock.method(prisma.smsNotification, "createMany", async ({ data }: { data: typeof state.created }) => {
    state.created.push(...data);
    return { count: 1 };
  });
  mock.method(prisma.smsNotification, "findUnique", async () => ({ id: "sms-staff-1" }));
  mock.method(prisma.auditLog, "create", async ({ data }: { data: unknown }) => { state.audits.push(data); });

  const { queueStaffCustomerAssignedSms } = await import("../lib/sms-notifications");
  const id = await queueStaffCustomerAssignedSms(prisma, {
    customerId: "customer-1", staffId: "staff-2", userId: "admin-1",
  });
  assert.equal(id, "sms-staff-1");
  assert.equal(state.created.length, 1);
  assert.equal(state.created[0].type, "STAFF_CUSTOMER_ASSIGNED");
  assert.equal(state.created[0].recipient, "+233541112233");
  assert.match(state.created[0].body, /Ama Mensah, GLV\/JUL\/26\/001, phone 0241234567/);
  assert.ok(state.created[0].body.endsWith(SMS_SUPPORT_FOOTER));
  assert.equal(state.audits.length, 1);
});
