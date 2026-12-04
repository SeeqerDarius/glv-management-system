import assert from "node:assert/strict";
import test from "node:test";
import { accountStatementLines } from "../lib/account-statement";
import { buildTextPdf } from "../lib/simple-pdf";

type StatementAccount = Parameters<typeof accountStatementLines>[0];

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
    customer: { fullName: "Aba Customer", customerId: "GLV/PEP/26/006" },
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
