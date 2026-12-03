import assert from "node:assert/strict";
import { test } from "node:test";
import { queueCustomCustomerSms } from "../lib/sms-notifications";
import { appendSmsSupportFooter } from "../lib/sms-message";

test("custom customer SMS is plain text, queued for BMS SMS and audit logged once", async () => {
  const rows: Array<Record<string, unknown>> = [];
  const audit: Array<Record<string, unknown>> = [];
  const tx = {
    customer: { findUnique: async () => ({ id: "customer-1", phone: "0241234567" }) },
    setting: { findFirst: async () => ({ smsNotificationsEnabled: true }) },
    smsNotification: {
      createMany: async ({ data }: { data: Array<Record<string, unknown>> }) => {
        if (rows.some((row) => row.dedupeKey === data[0].dedupeKey)) return { count: 0 };
        rows.push(data[0]);
        return { count: 1 };
      },
      findUnique: async () => ({ id: "sms-1" }),
    },
    auditLog: { create: async ({ data }: { data: Record<string, unknown> }) => { audit.push(data); return data; } },
  };
  const input = {
    customerId: "customer-1",
    body: "Your complaint has been received. We are rectifying it.",
    idempotencyKey: "9d0af0df-e0ad-4872-9cd4-581ded8fda3c",
    userId: "admin-1",
  };

  const first = await queueCustomCustomerSms(tx as never, input);
  const duplicate = await queueCustomCustomerSms(tx as never, input);

  assert.equal(first.queued, true);
  assert.equal(first.notificationId, "sms-1");
  assert.equal(duplicate.duplicate, true);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].type, "CUSTOMER_CUSTOM_MESSAGE");
  assert.equal(rows[0].sourceId, "customer-1");
  assert.equal(rows[0].recipient, "+233241234567");
  assert.equal(rows[0].body, appendSmsSupportFooter(input.body));
  assert.equal(rows[0].status, "PENDING");
  assert.equal(audit.length, 1);
  assert.equal(audit[0].action, "QUEUE_CUSTOMER_CUSTOM_SMS");
});

test("custom customer SMS is not queued when SMS is paused or the number is invalid", async () => {
  const tx = {
    customer: { findUnique: async () => ({ id: "customer-1", phone: "not a phone" }) },
    setting: { findFirst: async () => ({ smsNotificationsEnabled: false }) },
  };
  const paused = await queueCustomCustomerSms(tx as never, {
    customerId: "customer-1", body: "Hello", idempotencyKey: "one", userId: "admin-1",
  });
  assert.deepEqual(paused, { queued: false, reason: "sms-paused" });

  const enabledTx = { ...tx, setting: { findFirst: async () => ({ smsNotificationsEnabled: true }) } };
  const invalidPhone = await queueCustomCustomerSms(enabledTx as never, {
    customerId: "customer-1", body: "Hello", idempotencyKey: "two", userId: "admin-1",
  });
  assert.deepEqual(invalidPhone, { queued: false, reason: "invalid-phone" });
});
