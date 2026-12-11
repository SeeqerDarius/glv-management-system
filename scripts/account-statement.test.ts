import assert from "node:assert/strict";
import test from "node:test";
import { accountBalanceSummarySmsText, accountStatementFingerprint, accountStatementLines } from "../lib/account-statement";
import { buildTextPdf } from "../lib/simple-pdf";
import { renderSmsTemplate } from "../lib/sms-templates";

type StatementAccount = Parameters<typeof accountStatementFingerprint>[0];

function account(payments: StatementAccount["payments"] = []): StatementAccount {
  return {
    id: "account-ref-12345678",
    customerId: "customer-db-id",
    productId: "product-db-id",
    startDate: new Date("2026-01-01T12:00:00Z"),
    expectedEndDate: new Date("2026-07-01T12:00:00Z"),
    targetAmount: 1840,
    dailyAmount: 10,
    totalPaid: 210,
    balance: 1630,
    status: "ACTIVE",
    deliveryStatus: "PENDING",
    deliveredAt: null,
    deliveredBy: null,
    deliveredWithBalance: false,
    balanceAtDelivery: null,
    deliveryNote: null,
    reactivatedAt: null,
    createdAt: new Date("2026-01-01T12:00:00Z"),
    customer: { fullName: "Aba Customer", customerId: "GLV/PEP/26/006", phone: "0551234567" },
    product: { name: "GLV Fiber Mattress" },
    payments,
  } as unknown as StatementAccount;
}

test("statement lines show account totals and payment details", () => {
  const lines = accountStatementLines(account([{
    paymentDate: new Date("2026-02-03T12:00:00Z"),
    receiptNo: "GLV/RCPT/26/00123",
    method: "Cash",
    amount: 210,
  }]), "GHS", new Date("2026-02-04T12:00:00Z"));
  assert.ok(lines.includes("Customer ID: GLV/PEP/26/006"));
  assert.ok(lines.includes("Agreed account total: GHS 1,840.00"));
  assert.ok(lines.includes("Total recorded payments: GHS 210.00"));
  assert.ok(lines.includes("Current balance: GHS 1,630.00"));
  assert.ok(lines.some((line) => line.includes("GLV/RCPT/26/00123") && line.includes("GHS 210.00")));
});

test("statement handles accounts with no payment history and builds a PDF", () => {
  const lines = accountStatementLines(account(), "GHS", new Date("2026-02-04T12:00:00Z"));
  assert.ok(lines.includes("No payments recorded for this account."));
  const pdf = buildTextPdf("Customer Account Statement", lines);
  assert.equal(pdf.subarray(0, 8).toString("ascii"), "%PDF-1.4");
  assert.ok(pdf.toString("ascii").includes("%%EOF"));
});

test("preview fingerprint is stable across payment ordering and changes with statement data", () => {
  const firstPayment = {
    paymentDate: new Date("2026-02-03T12:00:00Z"),
    receiptNo: "GLV/RCPT/26/00123",
    method: "Cash",
    amount: 210,
  };
  const secondPayment = {
    paymentDate: new Date("2026-02-04T12:00:00Z"),
    receiptNo: "GLV/RCPT/26/00124",
    method: "Mobile Money",
    amount: 50,
  };
  const snapshot = account([firstPayment, secondPayment]);
  const reversed = account([secondPayment, firstPayment]);
  assert.equal(accountStatementFingerprint(snapshot), accountStatementFingerprint(reversed));
  assert.notEqual(accountStatementFingerprint(snapshot), accountStatementFingerprint(account([firstPayment])));
  const changedPhone = {
    ...snapshot,
    customer: { ...snapshot.customer, phone: "0559998877" },
  };
  assert.notEqual(accountStatementFingerprint(snapshot), accountStatementFingerprint(changedPhone));
});

test("balance summary SMS mode contains totals but no statement link or payment ledger", () => {
  const summary = accountBalanceSummarySmsText("Aba", "GLV Fiber Mattress", 210, 1630);
  assert.match(summary, /Aba/);
  assert.match(summary, /Paid so far/);
  assert.match(summary, /Remaining balance/);
  assert.doesNotMatch(summary, /GLV\/RCPT|Payment history|https?:/);
});

test("account SMS templates use saved wording and only their allowed account values", () => {
  const summary = renderSmsTemplate("accountBalanceSummary", "Hi {{customerName}}: {{paidAmount}} paid, {{balance}} due on {{productName}}", {
    customerName: "Aba", productName: "Mattress", paidAmount: "GHS 210.00", balance: "GHS 1,630.00",
  });
  assert.equal(summary, "Hi Aba: GHS 210.00 paid, GHS 1,630.00 due on Mattress");
  assert.doesNotMatch(summary, /history|https?:/i);
  const statement = renderSmsTemplate("accountStatement", null, {
    customerName: "Aba", productName: "Mattress", balance: "GHS 1,630.00", statementUrl: "https://example.com/statement",
  });
  assert.match(statement, /https:\/\/example\.com\/statement/);
  assert.throws(() => renderSmsTemplate("accountBalanceSummary", "{{statementUrl}}", {}), /not available/);
});
