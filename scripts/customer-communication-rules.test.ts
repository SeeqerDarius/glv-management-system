import assert from "node:assert/strict";
import { test } from "node:test";
import { chooseCustomerCommunicationChannel } from "../lib/customer-communication-rules";

test("payment receipts fall back to configured BMS SMS when WhatsApp is enabled but unavailable", () => {
  assert.deepEqual(chooseCustomerCommunicationChannel({
    type: "PAYMENT_RECEIPT",
    email: null,
    phone: "0241234567",
    emailEnabled: false,
    whatsappEnabled: true,
    smsEnabled: true,
    whatsappConfigured: false,
    smsConfigured: true,
  }), { channel: "SMS", recipient: "0241234567" });
});

test("configured WhatsApp remains preferred for payment receipts", () => {
  assert.deepEqual(chooseCustomerCommunicationChannel({
    type: "PAYMENT_RECEIPT",
    email: "customer@example.com",
    phone: "0241234567",
    emailEnabled: true,
    whatsappEnabled: true,
    smsEnabled: true,
    whatsappConfigured: true,
    smsConfigured: true,
  }), { channel: "WHATSAPP", recipient: "0241234567" });
});

test("other customer communications retain email preference and skip unavailable channels", () => {
  assert.deepEqual(chooseCustomerCommunicationChannel({
    type: "CUSTOMER_TERMS",
    email: "customer@example.com",
    phone: "0241234567",
    emailEnabled: true,
    whatsappEnabled: true,
    smsEnabled: true,
    whatsappConfigured: false,
    smsConfigured: true,
  }), { channel: "EMAIL", recipient: "customer@example.com" });
  assert.equal(chooseCustomerCommunicationChannel({
    type: "CUSTOMER_TERMS",
    email: null,
    phone: "0241234567",
    emailEnabled: false,
    whatsappEnabled: true,
    smsEnabled: true,
    whatsappConfigured: false,
    smsConfigured: false,
  }), null);
});
