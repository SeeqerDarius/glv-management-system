import assert from "node:assert/strict";
import { test, afterEach, mock } from "node:test";
import { SMS_SUPPORT_FOOTER } from "../lib/sms-message";

afterEach(() => mock.restoreAll());

test("staff login SMS is queued with the configured sign-in URL and never includes a password", async () => {
  process.env.DATABASE_URL = "postgresql://test:test@localhost:1/test";
  process.env.NEXT_PUBLIC_APP_URL = "https://glv-management-system.vercel.app";
  const state = { created: [] as Array<{ type: string; recipient: string; body: string; sourceId: string }>, audits: [] as unknown[] };
  (globalThis as unknown as { prisma: unknown }).prisma = {
    setting: { findFirst() {} },
    staff: { findUnique() {} },
    smsNotification: { createMany() {}, findUnique() {} },
    auditLog: { create() {} },
  };
  const { prisma } = await import("../lib/prisma");
  mock.method(prisma.setting, "findFirst", async () => ({ smsNotificationsEnabled: true, smsStaffLoginTemplate: null }));
  mock.method(prisma.staff, "findUnique", async () => ({
    id: "staff-1", fullName: "Ellen Mensah", email: "ellen@example.com", phone: "0241234567", active: true,
    user: { id: "user-1" },
  }));
  mock.method(prisma.smsNotification, "createMany", async ({ data }: { data: typeof state.created }) => {
    state.created.push(...data);
    return { count: 1 };
  });
  mock.method(prisma.smsNotification, "findUnique", async () => ({ id: "sms-login-1" }));
  mock.method(prisma.auditLog, "create", async ({ data }: { data: unknown }) => { state.audits.push(data); });

  const { queueStaffLoginLinkSms } = await import("../lib/sms-notifications");
  const id = await queueStaffLoginLinkSms(prisma, { staffId: "staff-1", userId: "admin-1" });
  assert.equal(id, "sms-login-1");
  assert.equal(state.created.length, 1);
  assert.equal(state.created[0].type, "STAFF_LOGIN_LINK");
  assert.equal(state.created[0].recipient, "+233241234567");
  assert.equal(state.created[0].sourceId, "staff-1");
  assert.match(state.created[0].body, /https:\/\/glv-management-system\.vercel\.app\/login/);
  assert.match(state.created[0].body, /ellen@example\.com/);
  assert.doesNotMatch(state.created[0].body, /temporaryPassword|one-time password value/i);
  assert.ok(state.created[0].body.endsWith(SMS_SUPPORT_FOOTER));
  assert.equal(state.audits.length, 1);
});
