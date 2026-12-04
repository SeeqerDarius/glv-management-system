import { createHash } from "node:crypto";
import type { CustomerAccount, Customer, Product, Payment } from "@prisma/client";

type StatementAccount = CustomerAccount & {
  customer: Pick<Customer, "fullName" | "customerId">;
  product: Pick<Product, "name">;
  payments: Pick<Payment, "paymentDate" | "receiptNo" | "amount" | "method">[];
};

type FingerprintedStatementAccount = StatementAccount & {
  customer: Pick<Customer, "phone">;
};

function date(value: Date) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Accra",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(value);
}

export function statementMoney(value: number, currency: string) {
  return `${currency} ${value.toLocaleString("en-GH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function accountStatementLines(
  account: StatementAccount,
  currency = "GHS",
  generatedAt = new Date(),
) {
  return [
    "GOD'S LOVE VENTURES",
    "CUSTOMER ACCOUNT STATEMENT",
    "",
    `Customer: ${account.customer.fullName}`,
    `Customer ID: ${account.customer.customerId}`,
    `Product: ${account.product.name}`,
    `Account reference: ${account.id}`,
    `Statement date: ${date(generatedAt)}`,
    `Account status: ${account.status}`,
    "",
    "ACCOUNT SUMMARY",
    `Agreed account total: ${statementMoney(account.targetAmount, currency)}`,
    `Total recorded payments: ${statementMoney(account.totalPaid, currency)}`,
    `Current balance: ${statementMoney(account.balance, currency)}`,
    `Start date: ${date(account.startDate)}`,
    `Expected completion: ${date(account.expectedEndDate)}`,
    "",
    "PAYMENT HISTORY",
    "Date | Receipt | Method | Amount",
    ...(account.payments.length
      ? account.payments.map((payment) =>
          `${date(payment.paymentDate)} | ${payment.receiptNo} | ${payment.method} | ${statementMoney(payment.amount, currency)}`,
        )
      : ["No payments recorded for this account."]),
    "",
    `Payments shown: ${account.payments.length}`,
    "This statement reflects the account records at the date shown above.",
    "For support, contact 0549565816.",
  ];
}

export function accountBalanceSummarySmsText(
  firstName: string,
  productName: string,
  totalPaid: number,
  balance: number,
  currency = "GHS",
) {
  return `Hello ${firstName}, your ${productName} account balance summary: Paid so far: ${statementMoney(totalPaid, currency)}. Remaining balance: ${statementMoney(balance, currency)}.`;
}

export function accountStatementFingerprint(
  account: FingerprintedStatementAccount,
  currency = "GHS",
) {
  const payments = [...account.payments]
    .sort((a, b) =>
      a.paymentDate.getTime() - b.paymentDate.getTime() ||
      a.receiptNo.localeCompare(b.receiptNo),
    )
    .map((payment) => [
      payment.paymentDate.toISOString(),
      payment.receiptNo,
      payment.method,
      payment.amount,
    ]);
  const snapshot = [
    account.id,
    account.customer.fullName,
    account.customer.customerId,
    account.customer.phone,
    account.product.name,
    account.targetAmount,
    account.totalPaid,
    account.balance,
    account.status,
    account.startDate.toISOString(),
    account.expectedEndDate.toISOString(),
    currency,
    payments,
  ];
  return createHash("sha256").update(JSON.stringify(snapshot)).digest("hex");
}

export function safeStatementFilename(accountId: string) {
  return `GLV-Account-Statement-${accountId.slice(-8)}.pdf`;
}
