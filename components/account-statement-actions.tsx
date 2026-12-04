"use client";

import Link from "next/link";
import { useState } from "react";
import { Download, MessageSquareText } from "lucide-react";
import { sendAccountStatementSms } from "@/actions/customer-statements";
import { Button } from "@/components/ui/button";
import { PlainSubmitButton } from "@/components/ui/plain-submit-button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

type StatementPreview = {
  customerName: string;
  customerId: string;
  phone: string;
  productName: string;
  accountReference: string;
  status: string;
  currency: string;
  targetAmount: number;
  totalPaid: number;
  balance: number;
  startDate: string;
  expectedEndDate: string;
  payments: Array<{ paymentDate: string; receiptNo: string; method: string; amount: number }>;
};

function money(value: number, currency: string) {
  return `${currency} ${value.toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function date(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Accra",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

export function AccountStatementActions({
  accountId,
  canSendSms,
  idempotencyKey,
  previewFingerprint,
  previewDate,
  statement,
}: {
  accountId: string;
  canSendSms: boolean;
  idempotencyKey: string;
  previewFingerprint: string;
  previewDate: string;
  statement: StatementPreview;
}) {
  const [sendMode, setSendMode] = useState<"statement" | "balance">("statement");
  const firstName = statement.customerName.trim().split(/\s+/)[0] || "Customer";
  const smsPreview = sendMode === "balance"
    ? `Hello ${firstName}, your ${statement.productName} account balance summary: Paid so far: ${money(statement.totalPaid, statement.currency)}. Remaining balance: ${money(statement.balance, statement.currency)}.\nFor support, contact 0549565816.`
    : `Hello ${firstName}, your ${statement.productName} account statement is ready. Current balance: ${money(statement.balance, statement.currency)}. Download it here: [secure PDF link created after confirmation]\nFor support, contact 0549565816.`;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button asChild variant="outline" size="sm">
        <Link href={`/api/accounts/${encodeURIComponent(accountId)}/statement`}>
          <Download className="size-4" />
          Download statement PDF
        </Link>
      </Button>
      {canSendSms ? (
        <Dialog>
          <DialogTrigger asChild>
            <Button variant="default" size="sm">
              <MessageSquareText className="size-4" />
              Send statement by SMS
            </Button>
          </DialogTrigger>
          <DialogContent className="grid max-h-[92vh] max-w-4xl grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden p-0">
            <DialogHeader className="border-b px-5 py-4 pr-12">
              <DialogTitle>Review what you&apos;ll send</DialogTitle>
              <DialogDescription>
                Choose a full statement or a balance summary. Nothing is sent until you confirm below.
              </DialogDescription>
            </DialogHeader>
            <form action={sendAccountStatementSms} className="grid min-h-0 grid-rows-[minmax(0,1fr)_auto]">
              <input type="hidden" name="accountId" value={accountId} />
              <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
              <input type="hidden" name="previewFingerprint" value={previewFingerprint} />
              <input type="hidden" name="previewDate" value={previewDate} />
              <input type="hidden" name="sendMode" value={sendMode} />
              <div className="min-h-0 space-y-5 overflow-y-auto px-5 py-5">
                <header className="border-b-2 border-lime-600 pb-4 text-center">
                  <h2 className="text-lg font-bold text-gray-950">GOD&apos;S LOVE VENTURES</h2>
                  <p className="mt-1 text-sm font-semibold tracking-wide text-gray-700">{sendMode === "balance" ? "ACCOUNT BALANCE SUMMARY" : "CUSTOMER ACCOUNT STATEMENT"}</p>
                  <p className="mt-1 text-xs text-gray-500">Statement date: {date(previewDate)}</p>
                </header>

                <fieldset className="grid gap-3 sm:grid-cols-2">
                  <legend className="mb-2 text-sm font-semibold text-gray-900">Choose message details</legend>
                  <label className={`cursor-pointer rounded-lg border p-3 ${sendMode === "statement" ? "border-lime-500 bg-lime-50 ring-1 ring-lime-500" : "bg-white"}`}>
                    <input type="radio" name="visibleSendMode" value="statement" checked={sendMode === "statement"} onChange={() => setSendMode("statement")} className="mr-2 accent-lime-600" />
                    <span className="font-medium">Full statement PDF</span>
                    <span className="mt-1 block pl-6 text-xs text-gray-600">Sends a secure PDF link with the account summary and payment history.</span>
                  </label>
                  <label className={`cursor-pointer rounded-lg border p-3 ${sendMode === "balance" ? "border-lime-500 bg-lime-50 ring-1 ring-lime-500" : "bg-white"}`}>
                    <input type="radio" name="visibleSendMode" value="balance" checked={sendMode === "balance"} onChange={() => setSendMode("balance")} className="mr-2 accent-lime-600" />
                    <span className="font-medium">Balance summary only</span>
                    <span className="mt-1 block pl-6 text-xs text-gray-600">Sends paid so far and remaining balance only. No PDF or payment history.</span>
                  </label>
                </fieldset>

                <section className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                  <p><span className="font-medium text-gray-600">Customer:</span> {statement.customerName}</p>
                  <p><span className="font-medium text-gray-600">Customer ID:</span> {statement.customerId}</p>
                  <p><span className="font-medium text-gray-600">Product:</span> {statement.productName}</p>
                  <p className="break-all"><span className="font-medium text-gray-600">Account reference:</span> {statement.accountReference}</p>
                  <p><span className="font-medium text-gray-600">Status:</span> {statement.status}</p>
                  <p><span className="font-medium text-gray-600">SMS will go to:</span> {statement.phone}</p>
                </section>

                <section>
                  <h3 className="mb-2 text-sm font-semibold text-gray-900">Account summary</h3>
                  <div className="grid gap-3 rounded-lg border bg-gray-50 p-4 sm:grid-cols-3">
                    <div><p className="text-xs text-gray-500">Agreed total</p><p className="mt-1 font-semibold">{money(statement.targetAmount, statement.currency)}</p></div>
                    <div><p className="text-xs text-gray-500">Payments recorded</p><p className="mt-1 font-semibold">{money(statement.totalPaid, statement.currency)}</p></div>
                    <div><p className="text-xs text-gray-500">Current balance</p><p className="mt-1 font-semibold">{money(statement.balance, statement.currency)}</p></div>
                    <div><p className="text-xs text-gray-500">Start date</p><p className="mt-1">{date(statement.startDate)}</p></div>
                    <div><p className="text-xs text-gray-500">Expected completion</p><p className="mt-1">{date(statement.expectedEndDate)}</p></div>
                  </div>
                </section>

                {sendMode === "statement" ? (
                  <section>
                    <h3 className="mb-2 text-sm font-semibold text-gray-900">Payment history ({statement.payments.length})</h3>
                    <div className="overflow-x-auto rounded-lg border">
                      <table className="w-full min-w-[620px] text-left text-sm">
                        <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                          <tr><th className="px-3 py-2.5">Date</th><th className="px-3 py-2.5">Receipt</th><th className="px-3 py-2.5">Method</th><th className="px-3 py-2.5 text-right">Amount</th></tr>
                        </thead>
                        <tbody className="divide-y">
                          {statement.payments.length ? statement.payments.map((payment) => (
                            <tr key={payment.receiptNo}>
                              <td className="whitespace-nowrap px-3 py-2.5">{date(payment.paymentDate)}</td>
                              <td className="px-3 py-2.5">{payment.receiptNo}</td>
                              <td className="px-3 py-2.5">{payment.method}</td>
                              <td className="whitespace-nowrap px-3 py-2.5 text-right">{money(payment.amount, statement.currency)}</td>
                            </tr>
                          )) : (
                            <tr><td colSpan={4} className="px-3 py-5 text-center text-gray-500">No payments recorded for this account.</td></tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </section>
                ) : null}
                <section>
                  <h3 className="mb-2 text-sm font-semibold text-gray-900">SMS message preview</h3>
                  <p className="whitespace-pre-wrap rounded-lg border bg-gray-50 p-4 text-sm leading-6 text-gray-700">{smsPreview}</p>
                  <p className="mt-1 text-xs text-gray-500">To: {statement.phone}</p>
                </section>
              </div>
              <DialogFooter className="border-t bg-white px-5 py-3">
                <DialogClose asChild>
                  <Button type="button" variant="outline">Back to account</Button>
                </DialogClose>
                <PlainSubmitButton
                  pendingLabel="Queueing SMS"
                  className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground transition hover:bg-primary/80"
                >
                  {sendMode === "balance" ? "Confirm and send summary SMS" : "Confirm and send statement link"}
                </PlainSubmitButton>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}
