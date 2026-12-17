import Link from "next/link";
import { randomUUID } from "node:crypto";
import { BackButton } from "@/components/back-button";
import { notFound } from "next/navigation";
import {
  AccountStatus,
  CreditSource,
  CreditStatus,
  DeliveryStatus,
  UserPermission,
  UserRole,
} from "@prisma/client";
import {
  ArrowLeft,
  HandCoins,
  PackageCheck,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import {
  deleteAccount,
  reactivateDormantAccount,
  updateAccountDeliveryStatus,
} from "@/actions/accounts";
import { generateCustomerDocument } from "@/actions/customer-documents";
import { AccountDaysProgress } from "@/components/account-days-progress";
import { AccountStatementActions } from "@/components/account-statement-actions";
import { AccountProductCorrectionForm } from "@/components/account-product-correction-form";
import { CustomerCreditRefundForm } from "@/components/customer-credit-refund-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import { ConfirmDeleteForm } from "@/components/confirm-delete-form";
import { DeliveryStatusIcon } from "@/components/delivery-status-icon";
import { DeliverWithBalanceForm } from "@/components/deliver-with-balance-form";
import { ProductImagePreview } from "@/components/product-image-preview";
import { UndoNotice, UndoPanel } from "@/components/undo-panel";
import { listUndoableActions } from "@/lib/undo";
import { PaymentModal } from "@/components/payment-modal";
import { formatMoney, getEffectiveAccountStatus } from "@/lib/accounts";
import { accountStatementFingerprint } from "@/lib/account-statement";
import {
  blocksPayments,
  canDeliverWithBalance as canDeliverWithBalanceRule,
  getDormantReactivationAmounts,
  getDormantReactivationCutoffDate,
  isDormantReactivationEligible,
  isFinishedStatus,
  scheduleAccountLifecycleSweep,
} from "@/lib/account-lifecycle";
import { todayDateInputValue } from "@/lib/date-rules";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { hasPermission, isAdminRole } from "@/lib/roles";
import { getSettings } from "@/lib/settings";
import { effectiveRefundDeductionRate } from "@/lib/business-rules";

type AccountDetailsPageProps = {
  params: Promise<{
    id: string;
  }>;
  searchParams: Promise<Record<string, string | undefined>>;
};

function formatDate(date: Date) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

function canEditPayment(createdAt: Date, windowHours: number) {
  const elapsedMs = Date.now() - createdAt.getTime();
  return elapsedMs >= 0 && elapsedMs <= windowHours * 60 * 60 * 1000;
}

export default async function AccountDetailsPage({
  params,
  searchParams,
}: AccountDetailsPageProps) {
  const { id } = await params;
  const { created, error, warning, refunded, updated, undone, undoError, statement, statementMode } =
    await searchParams;
  const session = await auth();
  const isStaff = session?.user?.role === UserRole.STAFF;
  const isAdmin = isAdminRole(session?.user?.role);
  const canManageAll = hasPermission(
    session?.user?.role,
    session?.user?.permissions,
    UserPermission.MANAGE_ACCOUNTS,
  );
  const canManagePayments = hasPermission(
    session?.user?.role,
    session?.user?.permissions,
    UserPermission.MANAGE_PAYMENTS,
  );
  const settings = await getSettings();
  const paymentEditWindowHours = Number(settings.paymentEditWindowHours ?? 3);

  scheduleAccountLifecycleSweep();

  const account = await prisma.customerAccount.findFirst({
    where: {
      id,
      ...(isStaff && !canManageAll && session.user.staffId
        ? {
            customer: {
              staffId: session.user.staffId,
            },
          }
        : {}),
    },
    include: {
      customer: {
        include: {
          staff: true,
        },
      },
      product: true,
      payments: {
        orderBy: {
          paymentDate: "desc",
        },
      },
      credits: {
        orderBy: {
          createdAt: "desc",
        },
        include: {
          payment: {
            select: {
              receiptNo: true,
            },
          },
        },
      },
      documents: {
        orderBy: { createdAt: "desc" },
        take: 20,
      },
    },
  });

  if (!account) {
    notFound();
  }

  const products = isAdmin
    ? await prisma.product.findMany({
        where: {
          active: true,
        },
        orderBy: {
          name: "asc",
        },
        select: {
          id: true,
          name: true,
          category: true,
          imageUrl: true,
          layawayPrice: true,
          dailyAmount: true,
          duration: true,
        },
      })
    : [];

  const status = getEffectiveAccountStatus(account);
  const canRecordPayment =
    account.balance > 0 &&
    account.status !== AccountStatus.COMPLETED &&
    account.status !== AccountStatus.CANCELLED &&
    account.status !== AccountStatus.SUSPENDED &&
    account.status !== AccountStatus.CLOSED &&
    account.status !== AccountStatus.ARCHIVED;
  // Archived plans are paid off too, so they keep their delivery controls.
  const isPaidOff = isFinishedStatus(account.status) && account.balance <= 0;
  const isArchived = account.status === AccountStatus.ARCHIVED;
  const isDelivered = account.deliveryStatus === DeliveryStatus.DELIVERED;
  // Reopening a filed plan is an admin correction; the server enforces it too.
  const canMarkPending = isDelivered && (!isArchived || isAdmin);
  // Trusted customers can receive the product before the plan is paid off.
  // Only an admin may release it; any account status qualifies.
  const canDeliverWithBalance = isAdmin && canDeliverWithBalanceRule(account);
  const openClosureRefund = account.credits
    .filter(
      (credit) =>
        credit.source === CreditSource.ACCOUNT_CLOSURE_REFUND &&
        credit.status === CreditStatus.OPEN
    )
    .reduce((total, credit) => total + credit.remainingAmount, 0);
  const canReactivateDormant =
    isAdmin && isDormantReactivationEligible(account);
  const canGenerateCancellation =
    isAdmin &&
    (account.status === AccountStatus.CLOSED ||
      account.status === AccountStatus.CANCELLED);
  const undoableActions = isAdmin
    ? await listUndoableActions({ entity: "CustomerAccount", entityId: account.id })
    : [];
  const reactivationCutoffDate = getDormantReactivationCutoffDate(account);
  const reactivationRate = effectiveRefundDeductionRate(
    settings.refundDeductionPercent
  );
  const reactivationAmounts = getDormantReactivationAmounts(
    account.totalPaid,
    reactivationRate
  );
  const reactivationBalance = Math.max(
    account.targetAmount - reactivationAmounts.nextTotalPaid,
    0
  );
  const statementCurrency = settings.defaultCurrency || "GHS";
  const statementPreviewDate = new Date().toISOString();
  const statementFingerprint = accountStatementFingerprint(account, statementCurrency);
  const statementPayments = [...account.payments]
    .sort((a, b) => a.paymentDate.getTime() - b.paymentDate.getTime() || a.receiptNo.localeCompare(b.receiptNo))
    .map((payment) => ({
      paymentDate: payment.paymentDate.toISOString(),
      receiptNo: payment.receiptNo,
      method: payment.method,
      amount: payment.amount,
    }));

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <BackButton
            fallbackHref="/accounts"
            className="group/back mt-1 flex size-8 items-center justify-center rounded-md text-gray-400 transition-all duration-150 hover:bg-gray-100 hover:text-gray-700"
          >
            <ArrowLeft className="size-4 transition-transform duration-200 group-hover/back:scale-125 group-hover/back:-translate-x-0.5" />
          </BackButton>
          <ProductImagePreview
            src={account.product.imageUrl}
            alt={account.product.name}
            className="size-16 rounded-lg bg-white"
            iconClassName="size-7"
            previewTitle={account.product.name}
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="break-words text-2xl font-bold text-gray-950 sm:text-3xl">
                {account.product.name}
              </h1>
              <Badge variant={status === "OVERDUE" ? "destructive" : "default"}>
                {status}
              </Badge>
            </div>
            <p className="mt-1 text-sm text-gray-600">
              Account for {account.customer.fullName}
            </p>
            <p className="mt-1 break-all text-sm text-gray-600">{account.accountNumber}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-0.5">
          <AccountStatementActions
            accountId={account.id}
            canSendSms={isAdmin}
            idempotencyKey={randomUUID()}
            previewDate={statementPreviewDate}
            previewFingerprint={statementFingerprint}
            statement={{
              customerName: account.customer.fullName,
              customerId: account.customer.customerId,
              phone: account.customer.phone || "No primary phone number",
              productName: account.product.name,
              accountReference: account.id,
              status: account.status,
              currency: statementCurrency,
              targetAmount: account.targetAmount,
              totalPaid: account.totalPaid,
              balance: account.balance,
              startDate: account.startDate.toISOString(),
              expectedEndDate: account.expectedEndDate.toISOString(),
              payments: statementPayments,
            }}
          />
          {isAdmin ? (
            <ConfirmDeleteForm
              action={deleteAccount}
              id={account.id}
              title={`Delete ${account.product.name} account?`}
              hasLinkedHistory={account.payments.length > 0}
              description="This permanently deletes the account and every related payment record. This cannot be undone."
              triggerClassName="group/del flex size-8 items-center justify-center rounded-md text-gray-400 transition-all duration-150 hover:bg-red-50 hover:text-red-600"
            >
              <Trash2 className="size-4 transition-transform duration-200 group-hover/del:scale-125 group-hover/del:-translate-y-0.5" />
            </ConfirmDeleteForm>
          ) : null}
          {canRecordPayment ? (
            <PaymentModal
              accounts={[account]}
              selectedCustomerId={account.customer.id}
              selectedAccountId={account.id}
              customerName={account.customer.fullName}
              trigger={
                <button
                  type="button"
                  aria-label="Record payment"
                  title="Record Payment"
                  className="group/pay flex size-8 items-center justify-center rounded-md text-gray-400 transition-all duration-150 hover:bg-lime-50 hover:text-green-700"
                >
                  <HandCoins className="size-4 transition-transform duration-200 group-hover/pay:scale-125 group-hover/pay:-translate-y-0.5" />
                </button>
              }
            />
          ) : null}
          {isAdmin ? (
            <AccountProductCorrectionForm
              accountId={account.id}
              currentProductId={account.product.id}
              currentProductName={account.product.name}
              products={products}
              totalPaid={account.totalPaid}
              returnTo={`/accounts/${account.id}`}
              showLabel
            />
          ) : null}
        </div>
      </div>

      {statement ? (
        <div role="status" className={`rounded-md border p-3 text-sm ${
          statement === "queued"
            ? "border-lime-200 bg-lime-50 text-lime-900"
            : "border-amber-200 bg-amber-50 text-amber-900"
        }`}>
          {statement === "queued" ? statementMode === "balance"
            ? "Balance summary SMS queued for delivery. No statement PDF or payment history was included. Check SMS history for provider status."
            : "Statement link SMS queued for delivery. Check SMS history for provider status." : null}
          {statement === "changed" ? "Account details changed after this preview. Review the refreshed statement and confirm again before sending." : null}
          {statement === "paused" ? "SMS is currently paused in Settings, so the statement was not sent." : null}
          {statement === "provider" ? "SMS provider is not configured, so the statement was not sent." : null}
          {statement === "phone" ? "This customer does not have a valid primary phone number for SMS." : null}
          {statement === "duplicate" ? "This statement request was already submitted." : null}
          {statement === "invalid" ? "The statement request could not be validated." : null}
        </div>
      ) : null}

      {created === "account" ? (
        <div className="flex flex-col gap-3 rounded-lg border border-lime-200 bg-lime-50 p-4 text-sm text-lime-950 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-semibold">Customer account created successfully.</p>
            <p className="mt-1 text-lime-800">
              Add another product account for {account.customer.fullName}, or
              continue working with this account.
            </p>
          </div>
          <Button asChild className="w-full shrink-0 sm:w-auto">
            <Link href={`/accounts/new?customerId=${account.customer.id}`}>
              <Plus className="size-4" />
              Create Another Account
            </Link>
          </Button>
        </div>
      ) : null}

      {isDelivered && account.deliveredWithBalance ? (
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
          <p className="font-medium">
            Delivered before the plan was fully paid.
          </p>
          <p className="mt-1 text-blue-800">
            {account.balanceAtDelivery !== null
              ? `${formatMoney(account.balanceAtDelivery)} was still owed at handover`
              : "A balance was still owed at handover"}
            {account.deliveredAt
              ? ` on ${formatDate(account.deliveredAt)}`
              : ""}
            . Outstanding balance now: {formatMoney(account.balance)}.
          </p>
          {account.deliveryNote ? (
            <p className="mt-2 text-blue-800">
              <span className="font-medium">Reason:</span>{" "}
              {account.deliveryNote}
            </p>
          ) : null}
          {account.balance > 0 ? (
            <p className="mt-2 text-blue-800">
              Keep collecting until the balance reaches zero.
            </p>
          ) : (
            <p className="mt-2 text-blue-800">
              The balance has since been cleared in full.
            </p>
          )}
          {isAdmin ? (
            <form action={updateAccountDeliveryStatus} className="mt-3">
              <input type="hidden" name="id" value={account.id} />
              <input
                type="hidden"
                name="deliveryStatus"
                value={DeliveryStatus.PENDING}
              />
              <SubmitButton
                variant="outline"
                size="sm"
                className="gap-2"
                pendingLabel="Updating"
              >
                <RotateCcw className="size-4" />
                Mark pending
              </SubmitButton>
            </form>
          ) : null}
        </div>
      ) : null}

      {canDeliverWithBalance ? (
        <div className="flex flex-col gap-3 rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-medium">
              Release the product before the plan is paid off?
            </p>
            <p className="mt-1 text-blue-800">
              {formatMoney(account.balance)} is still owed. Consistent
              customers can receive the product now and keep paying the
              balance. The amount owed at handover is recorded.
            </p>
            {blocksPayments(account.status) ? (
              <p className="mt-1 font-medium text-amber-800">
                This account is {account.status.toLowerCase()}, so payments
                cannot be recorded on it. The balance can only be collected
                after the account is reactivated or its status is changed.
              </p>
            ) : null}
            {openClosureRefund > 0 ? (
              <p className="mt-1 font-medium text-amber-800">
                The open closure refund of {formatMoney(openClosureRefund)} will
                be voided, because a customer who holds the product is not owed
                a refund.
              </p>
            ) : null}
          </div>
          <DeliverWithBalanceForm
            accountId={account.id}
            customerName={account.customer.fullName}
            productName={account.product.name}
            balanceLabel={formatMoney(account.balance)}
          />
        </div>
      ) : null}

      {isPaidOff ? (
        <div className="flex flex-col gap-3 rounded-lg border border-lime-200 bg-lime-50 p-4 text-sm text-lime-900 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="font-medium">
              {isDelivered
                ? `This product has been delivered${
                    account.deliveredAt
                      ? ` (${formatDate(account.deliveredAt)})`
                      : ""
                  }.`
                : "This account is paid in full. Delivery is pending."}
            </p>
            <p className="mt-1 text-lime-800">
              {isDelivered
                ? isArchived
                  ? "The plan is finished and archived."
                  : `The plan archives automatically ${Number(settings.deliveryTimeAfterCompletionDays) > 0 ? `${settings.deliveryTimeAfterCompletionDays} days` : "2 days"} after delivery.`
                : "Mark the product as delivered after the customer receives it."}
            </p>
            {!isDelivered && isAdmin ? (
              <details className="mt-3 text-lime-900">
                <summary className="cursor-pointer text-xs font-medium underline underline-offset-2">
                  Handed over earlier and never recorded?
                </summary>
                <form
                  action={updateAccountDeliveryStatus}
                  className="mt-2 flex flex-col gap-2 sm:flex-row sm:items-end"
                >
                  <input type="hidden" name="id" value={account.id} />
                  <input
                    type="hidden"
                    name="deliveryStatus"
                    value={DeliveryStatus.DELIVERED}
                  />
                  <input type="hidden" name="pastHandover" value="yes" />
                  <label className="text-xs font-medium">
                    Date handed over
                    <input
                      type="date"
                      name="deliveredOn"
                      max={todayDateInputValue()}
                      defaultValue={todayDateInputValue()}
                      required
                      className="mt-1 block rounded-md border border-lime-300 bg-white px-3 py-2 text-sm text-gray-950"
                    />
                  </label>
                  <SubmitButton
                    variant="outline"
                    size="sm"
                    className="gap-2"
                    pendingLabel="Recording"
                  >
                    <PackageCheck className="size-4" />
                    Record past handover
                  </SubmitButton>
                </form>
                <p className="mt-2 max-w-xl text-xs text-lime-800">
                  Records the delivery on that date without taking a unit off
                  inventory, because the unit already left the store room.
                </p>
              </details>
            ) : null}
          </div>
          {!isDelivered || canMarkPending ? (
            <form action={updateAccountDeliveryStatus}>
              <input type="hidden" name="id" value={account.id} />
              <input
                type="hidden"
                name="deliveryStatus"
                value={
                  isDelivered
                    ? DeliveryStatus.PENDING
                    : DeliveryStatus.DELIVERED
                }
              />
              <SubmitButton
                variant={isDelivered ? "outline" : "default"}
                className="w-full gap-2 sm:w-auto"
                pendingLabel="Updating"
              >
                {isDelivered ? (
                  <>
                    <RotateCcw className="size-4" />
                    Mark pending
                  </>
                ) : (
                  <>
                    <PackageCheck className="size-4" />
                    Mark delivered
                  </>
                )}
              </SubmitButton>
            </form>
          ) : null}
        </div>
      ) : null}

      <UndoNotice undone={undone} undoError={undoError} />

      {isAdmin ? (
        <UndoPanel
          actions={undoableActions}
          returnTo={`/accounts/${account.id}`}
        />
      ) : null}

      {canReactivateDormant ? (
        <div className="flex flex-col gap-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl">
            <p className="font-medium">
              Reactivate this dormant account with the six-month service fee.
            </p>
            <p className="mt-1 text-amber-900">
              Eligible from {formatDate(reactivationCutoffDate)}. A {Math.round(reactivationRate * 100)}% service
              fee ({formatMoney(reactivationAmounts.serviceFee)}) will be
              deducted from the old paid balance, leaving{" "}
              {formatMoney(reactivationAmounts.nextTotalPaid)} paid and{" "}
              {formatMoney(reactivationBalance)} outstanding.
            </p>
          </div>
          <form
            action={reactivateDormantAccount}
            className="flex flex-col gap-2 sm:min-w-72 sm:flex-row sm:items-end"
          >
            <input type="hidden" name="id" value={account.id} />
            <input
              type="hidden"
              name="returnTo"
              value={`/accounts/${account.id}`}
            />
            <label className="flex-1 text-xs font-medium text-amber-950">
              Admin password
              <input
                type="password"
                name="adminPassword"
                className="mt-1 w-full rounded-md border border-amber-300 bg-white px-3 py-2 text-sm text-gray-950 outline-none focus:border-amber-500"
                required
              />
            </label>
            <SubmitButton className="shrink-0" pendingLabel="Reactivating">
              Reactivate
            </SubmitButton>
          </form>
        </div>
      ) : null}

      {canGenerateCancellation || canReactivateDormant ? (
        <section className="space-y-4 rounded-lg border border-lime-200 bg-lime-50 p-5">
          <div>
            <h2 className="text-lg font-semibold text-gray-950">Customer Legal Documents</h2>
            <p className="text-sm text-gray-600">Generate the calculation required for this account&apos;s current lifecycle stage.</p>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            {canGenerateCancellation ? (
              <form action={generateCustomerDocument} className="space-y-3 rounded-md border bg-white p-4">
                <input type="hidden" name="accountId" value={account.id} />
                <input type="hidden" name="kind" value="CANCELLATION" />
                <p className="font-medium">Cancellation Calculation</p>
                <input name="refundMethod" aria-label="Expected refund method" placeholder="Refund method" defaultValue="Customer credit / original payment channel" className="w-full rounded border p-2 text-sm" />
                <input name="processingTime" aria-label="Expected processing time" placeholder="Processing time" defaultValue="Within 10 business days after approval" className="w-full rounded border p-2 text-sm" />
                <SubmitButton variant="outline" className="w-full" pendingLabel="Generating">Generate Calculation</SubmitButton>
              </form>
            ) : null}
            {canReactivateDormant ? (
              <form action={generateCustomerDocument} className="rounded-md border bg-white p-4">
                <input type="hidden" name="accountId" value={account.id} />
                <input type="hidden" name="kind" value="REACTIVATION" />
                <p className="font-medium">Reactivation Calculation</p>
                <p className="mt-1 text-xs text-gray-500">Show previous payment, service charge, remaining amount, new balance and expected date.</p>
                <SubmitButton variant="outline" className="mt-4 w-full" pendingLabel="Generating">Generate Calculation</SubmitButton>
              </form>
            ) : null}
          </div>
        </section>
      ) : null}

      {account.documents.length > 0 ? (
        <section className="rounded-lg border bg-white">
          <div className="border-b p-5">
            <h2 className="text-lg font-semibold">Generated Customer Documents</h2>
          </div>
          <div className="divide-y">
            {account.documents.map((document) => (
              <div key={document.id} className="flex items-center justify-between gap-4 p-4">
                <div>
                  <p className="font-medium">{document.title}</p>
                  <p className="text-xs text-gray-500">{formatDate(document.createdAt)}</p>
                </div>
                <Button asChild size="sm" variant="outline">
                  <Link href={`/documents/${document.id}`}>View / PDF</Link>
                </Button>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {warning === "delivery-without-stock" ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Delivery recorded, but inventory held no stock of this product, so the
          count could not be reduced. Correct the count on the{" "}
          <Link
            href="/inventory"
            className="font-medium underline underline-offset-2"
          >
            inventory page
          </Link>{" "}
          so the books match the shelf.
        </div>
      ) : null}

      {error === "delivery-not-completed" ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          This account is not fully paid. Use &quot;Deliver with balance
          owing&quot; to release the product early, or record the remaining
          payments first.
        </div>
      ) : null}

      {error === "delivery-requires-admin" ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Only an Admin or Super Admin can release a product before the plan is
          fully paid. Ask an admin to confirm this delivery.
        </div>
      ) : null}

      {error === "delivery-reason-required" ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Give a reason before delivering a product that is not fully paid.
        </div>
      ) : null}

      {error === "delivery-archived-requires-admin" ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          This plan is archived. Only an Admin or Super Admin can mark its
          delivery pending again.
        </div>
      ) : null}

      {error === "delivery-past-requires-admin" ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Only an Admin or Super Admin can record a handover that happened
          earlier.
        </div>
      ) : null}

      {error === "delivery-past-date-invalid" ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Choose the date the product was handed over. It cannot be in the
          future.
        </div>
      ) : null}

      {updated === "account-reactivated" ? (
        <div className="rounded-lg border border-lime-200 bg-lime-50 p-4 text-sm text-lime-900">
          Account reactivated. The dormant service fee was deducted from the old paid balance.
        </div>
      ) : null}

      {error === "reactivation-not-eligible" ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          This account is not eligible for six-month dormant reactivation yet.
        </div>
      ) : null}

      {error === "document-not-eligible" ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          This legal calculation is not available at the account&apos;s current lifecycle stage.
        </div>
      ) : null}

      {updated === "account-product" ? (
        <div className="rounded-lg border border-lime-200 bg-lime-50 p-4 text-sm text-lime-900">
          Account product corrected. Existing payments now count toward the corrected product.
        </div>
      ) : null}

      {updated === "payment" ? (
        <div className="rounded-lg border border-lime-200 bg-lime-50 p-4 text-sm text-lime-900">
          Payment updated and account balance recalculated.
        </div>
      ) : null}

      {refunded === "credit" ? (
        <div className="rounded-lg border border-lime-200 bg-lime-50 p-4 text-sm text-lime-900">
          Customer credit marked as refunded.
        </div>
      ) : null}

      {error === "invalid-account-product" ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          Select an active replacement product before correcting this account.
        </div>
      ) : null}

      {error === "credit-not-found" || error === "credit-not-open" ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          This credit could not be refunded. It may already be closed.
        </div>
      ) : null}

      {error === "account-delete-blocked" ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          This account could not be deleted. Review its related records and try again.
        </div>
      ) : null}

      {error === "delete-confirmation-required" ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          Type DELETE in the confirmation box before deleting account records.
        </div>
      ) : null}

      {error === "admin-password-required" || error === "invalid-admin-password" ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          Enter a valid admin password before changing account records.
        </div>
      ) : null}

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border bg-white p-5">
          <h2 className="text-base font-semibold text-gray-950">
            Customer Information
          </h2>
          <dl className="mt-4 grid gap-3 text-sm">
            <div>
              <dt className="text-gray-500">Name</dt>
              <dd className="font-medium text-gray-950">
                {account.customer.fullName}
              </dd>
            </div>
            <div>
              <dt className="text-gray-500">Customer ID</dt>
              <dd className="font-medium text-gray-950">
                {account.customer.customerId}
              </dd>
            </div>
            <div>
              <dt className="text-gray-500">Phone</dt>
              <dd className="font-medium text-gray-950">
                {account.customer.phone || "-"}
              </dd>
            </div>
            <div>
              <dt className="text-gray-500">Assigned Staff</dt>
              <dd className="font-medium text-gray-950">
                {account.customer.staff.fullName} ({account.customer.staff.code})
              </dd>
            </div>
          </dl>
        </div>

        <div className="rounded-lg border bg-white p-5">
          <h2 className="text-base font-semibold text-gray-950">
            Product Information
          </h2>
          <div className="mt-4 rounded-md border border-lime-200 bg-lime-50 p-3 text-sm">
            <ProductImagePreview
              src={account.product.imageUrl}
              alt={account.product.name}
              className="h-48 w-full rounded-lg bg-white sm:h-56"
              iconClassName="size-12"
              imageClassName="object-contain"
              previewTitle={account.product.name}
            />
            <div className="mt-3">
              <p className="text-lg font-semibold text-gray-950">
                {account.product.name}
              </p>
              <p className="mt-1 text-sm text-gray-600">
                {account.product.category} |{" "}
                {formatMoney(account.product.layawayPrice)}
              </p>
              {account.product.imageUrl ? (
                <p className="mt-2 text-xs font-medium text-green-700">
                  Click the picture to preview it full size.
                </p>
              ) : null}
            </div>
          </div>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border bg-white p-5">
          <p className="text-sm text-gray-500">Target Amount</p>
          <p className="mt-2 text-xl font-semibold text-gray-950">
            {formatMoney(account.targetAmount)}
          </p>
        </div>
        <div className="rounded-lg border bg-white p-5">
          <p className="text-sm text-gray-500">Daily Amount</p>
          <p className="mt-2 text-xl font-semibold text-gray-950">
            {formatMoney(account.dailyAmount)}
          </p>
        </div>
        <div className="rounded-lg border bg-white p-5">
          <p className="text-sm text-gray-500">Total Paid</p>
          <p className="mt-2 text-xl font-semibold text-gray-950">
            {formatMoney(account.totalPaid)}
          </p>
        </div>
        <div className="rounded-lg border bg-white p-5">
          <p className="text-sm text-gray-500">Balance</p>
          <p className="mt-2 text-xl font-semibold text-gray-950">
            {formatMoney(account.balance)}
          </p>
        </div>
      </section>

      <section className="rounded-lg border bg-white p-5">
        <AccountDaysProgress
          totalPaid={account.totalPaid}
          dailyAmount={account.dailyAmount}
          duration={account.product.duration}
          showLabel
        />
      </section>

      <section className="rounded-lg border bg-white">
        <div className="border-b p-5">
          <h2 className="text-base font-semibold text-gray-950">
            Refund / Credit Ledger
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-[620px] text-sm">
            <thead>
              <tr className="bg-gray-100 text-left text-gray-700">
                <th className="p-3 font-medium">Date</th>
                <th className="p-3 font-medium">Receipt</th>
                <th className="p-3 font-medium">Credit</th>
                <th className="p-3 font-medium">Remaining</th>
                <th className="p-3 font-medium">Status</th>
                {isAdmin ? (
                  <th className="p-3 text-right font-medium">Actions</th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {account.credits.map((credit) => (
                <tr key={credit.id} className="border-t">
                  <td className="p-3">{formatDate(credit.createdAt)}</td>
                  <td className="p-3 font-mono text-xs">
                    {credit.payment?.receiptNo ?? "-"}
                  </td>
                  <td className="p-3 font-semibold text-gray-950">
                    {formatMoney(credit.amount)}
                  </td>
                  <td className="p-3">{formatMoney(credit.remainingAmount)}</td>
                  <td className="p-3">{credit.status}</td>
                  {isAdmin ? (
                    <td className="p-3 text-right">
                      {credit.status === "OPEN" && credit.remainingAmount > 0 ? (
                        <div className="flex justify-end">
                          <CustomerCreditRefundForm
                            creditId={credit.id}
                            amount={credit.remainingAmount}
                            returnTo={`/accounts/${account.id}`}
                          />
                        </div>
                      ) : (
                        <span className="text-xs text-gray-400">-</span>
                      )}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {account.credits.length === 0 ? (
          <div className="border-t p-8 text-center text-sm text-gray-600">
            No overpayment credits recorded for this account.
          </div>
        ) : null}
      </section>

      <section className="grid gap-4 md:grid-cols-3">
        <div className="rounded-lg border bg-white p-5">
          <p className="text-sm text-gray-500">Duration</p>
          <p className="mt-2 text-xl font-semibold text-gray-950">
            {account.product.duration} days
          </p>
        </div>
        <div className="rounded-lg border bg-white p-5">
          <p className="text-sm text-gray-500">Start Date</p>
          <p className="mt-2 text-xl font-semibold text-gray-950">
            {formatDate(account.startDate)}
          </p>
        </div>
        <div className="rounded-lg border bg-white p-5">
          <p className="text-sm text-gray-500">Expected End Date</p>
          <p className="mt-2 text-xl font-semibold text-gray-950">
            {formatDate(account.expectedEndDate)}
          </p>
        </div>
        <div className="rounded-lg border bg-white p-5">
          <p className="text-sm text-gray-500">Delivery</p>
          <div className="mt-2">
            <DeliveryStatusIcon
              status={account.deliveryStatus}
              withBalance={account.deliveredWithBalance}
            />
          </div>
          {account.deliveredAt ? (
            <p className="mt-2 text-xs text-gray-500">
              Delivered {formatDate(account.deliveredAt)}
            </p>
          ) : null}
          {account.deliveredWithBalance ? (
            <p className="mt-1 text-xs text-blue-700">
              Handed over with{" "}
              {account.balanceAtDelivery !== null
                ? formatMoney(account.balanceAtDelivery)
                : "a balance"}{" "}
              still owing
            </p>
          ) : null}
        </div>
      </section>

      <section className="rounded-lg border bg-white">
        <div className="border-b p-5">
          <h2 className="text-base font-semibold text-gray-950">
            Payment History
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-[620px] text-sm">
            <thead>
              <tr className="bg-gray-100 text-left text-gray-700">
                <th className="p-3 font-medium">Receipt</th>
                <th className="p-3 font-medium">Date</th>
                <th className="p-3 font-medium">Amount</th>
                <th className="p-3 font-medium">Method</th>
                <th className="p-3 font-medium">Notes</th>
                <th className="p-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {account.payments.map((payment) => {
                const canEdit =
                  canEditPayment(payment.createdAt, paymentEditWindowHours) &&
                  (isAdmin ||
                    canManagePayments ||
                    (isStaff && account.customer.staffId === session.user.staffId));

                return (
                  <tr key={payment.id} className="border-t">
                    <td className="p-3 font-semibold text-gray-950">
                      {payment.receiptNo}
                    </td>
                    <td className="p-3">{formatDate(payment.paymentDate)}</td>
                    <td className="p-3">{formatMoney(payment.amount)}</td>
                    <td className="p-3">{payment.method}</td>
                    <td className="p-3">{payment.notes || "-"}</td>
                    <td className="p-3 text-right">
                      {canEdit ? (
                        <Link
                          href={`/payments/${payment.id}/edit`}
                          aria-label={`Edit receipt ${payment.receiptNo}`}
                          title="Edit Payment"
                          className="ml-auto flex size-8 items-center justify-center rounded-md text-gray-400 transition hover:bg-lime-50 hover:text-green-700"
                        >
                          <Pencil className="size-4" />
                        </Link>
                      ) : (
                        <span className="text-xs text-gray-400">-</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {account.payments.length === 0 ? (
          <div className="border-t p-8 text-center text-sm text-gray-600">
            No payments recorded for this account yet.
          </div>
        ) : null}
      </section>
    </div>
  );
}
