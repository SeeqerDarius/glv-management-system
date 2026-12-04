import type { CustomerAccount, Customer, Product, Payment } from "@prisma/client";

type StatementAccount = CustomerAccount & {
  customer: Pick<Customer, "fullName" | "customerId">;
  product: Pick<Product, "name">;
  payments: Pick<Payment, "paymentDate" | "receiptNo" | "amount" | "method">[];
};

function date(value: Date) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Accra",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(value);
}

function money(value: number, currency: string) {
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
    `Agreed account total: ${money(account.targetAmount, currency)}`,
    `Total recorded payments: ${money(account.totalPaid, currency)}`,
    `Current balance: ${money(account.balance, currency)}`,
    `Start date: ${date(account.startDate)}`,
    `Expected completion: ${date(account.expectedEndDate)}`,
    "",
    "PAYMENT HISTORY",
    "Date | Receipt | Method | Amount",
    ...(account.payments.length
      ? account.payments.map((payment) =>
          `${date(payment.paymentDate)} | ${payment.receiptNo} | ${payment.method} | ${money(payment.amount, currency)}`,
        )
      : ["No payments recorded for this account."]),
    "",
    `Payments shown: ${account.payments.length}`,
    "This statement reflects the account records at the date shown above.",
    "For support, contact 0549565816.",
  ];
}

export function safeStatementFilename(accountId: string) {
  return `GLV-Account-Statement-${accountId.slice(-8)}.pdf`;
}
