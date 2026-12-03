import Link from "next/link";
import { randomUUID } from "node:crypto";
import { BackButton } from "@/components/back-button";
import { notFound } from "next/navigation";
import {
  AccountStatus,
  DeliveryStatus,
  UserPermission,
  UserRole,
} from "@prisma/client";
import {
  ArrowLeft,
  Eye,
  HandCoins,
  PackageCheck,
  PencilLine,
  Plus,
  Trash2,
} from "lucide-react";
import { deleteAccount, updateAccountDeliveryStatus } from "@/actions/accounts";
import { AccountDaysProgress } from "@/components/account-days-progress";
import { AccountPriceOverrideForm } from "@/components/account-price-override-form";
import { AccountProductCorrectionForm } from "@/components/account-product-correction-form";
import { ConfirmDeleteForm } from "@/components/confirm-delete-form";
import { CustomerCreditRefundForm } from "@/components/customer-credit-refund-form";
import { CustomerCustomSmsForm } from "@/components/customer-custom-sms-form";
import { DeliveryStatusIcon } from "@/components/delivery-status-icon";
import { ProductImagePreview } from "@/components/product-image-preview";
import { PaymentModal } from "@/components/payment-modal";
import { PlainSubmitButton } from "@/components/ui/plain-submit-button";
import { formatMoney, getEffectiveAccountStatus } from "@/lib/accounts";
import {
  isAwaitingDelivery,
  isFinishedStatus,
  scheduleAccountLifecycleSweep,
} from "@/lib/account-lifecycle";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { hasPermission, isAdminRole } from "@/lib/roles";
import { normalizeSmsPhone } from "@/lib/sms-rules";
import { smsProviderConfigured } from "@/lib/sms-provider";

type CustomerProfilePageProps = {
  params: Promise<{
    id: string;
  }>;
  searchParams: Promise<Record<string, string | undefined>>;
};

export default async function CustomerProfilePage({
  params,
  searchParams,
}: CustomerProfilePageProps) {
  const { id } = await params;
  const { deleted, error, refunded, updated, sms } = await searchParams;
  const session = await auth();
  const isStaff = session?.user?.role === UserRole.STAFF;
  const isAdmin = isAdminRole(session?.user?.role);
  const canManageAll = hasPermission(
    session?.user?.role,
    session?.user?.permissions,
    UserPermission.MANAGE_CUSTOMERS,
  );

  scheduleAccountLifecycleSweep();

  const customer = await prisma.customer.findFirst({
    where: {
      id,
      ...(isStaff && !canManageAll && session.user.staffId
        ? {
            staffId: session.user.staffId,
          }
        : {}),
    },
    include: {
      staff: true,
      accounts: {
        orderBy: {
          createdAt: "desc",
        },
        include: {
          product: true,
          payments: {
            select: {
              id: true,
            },
          },
        },
      },
      credits: {
        orderBy: {
          createdAt: "desc",
        },
        include: {
          account: {
            select: {
              id: true,
              product: {
                select: {
                  name: true,
                  imageUrl: true,
                },
              },
            },
          },
          payment: {
            select: {
              receiptNo: true,
            },
          },
        },
      },
    },
  });

  if (!customer) {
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
  const smsSettings = isAdmin
    ? await prisma.setting.findFirst({ select: { smsNotificationsEnabled: true } })
    : null;
  const customSmsReady = Boolean(
    isAdmin && smsSettings?.smsNotificationsEnabled && smsProviderConfigured() &&
    normalizeSmsPhone(customer.phone),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <BackButton
            fallbackHref="/customers"
            className="group/back mt-1 flex size-8 items-center justify-center rounded-md text-gray-400 transition-all duration-150 hover:bg-gray-100 hover:text-gray-700"
          >
            <ArrowLeft className="size-4 transition-transform duration-200 group-hover/back:scale-125 group-hover/back:-translate-x-0.5" />
          </BackButton>
          <div className="min-w-0">
            <h1 className="break-words text-2xl font-bold text-gray-950 sm:text-3xl">
              {customer.fullName}
            </h1>
            <p className="mt-1 text-sm text-gray-600">{customer.customerId}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-0.5">
          <Link
            href={`/accounts/new?customerId=${customer.id}`}
            aria-label="Create account"
            title="Create Account"
            className="group/add flex size-8 items-center justify-center rounded-md text-gray-400 transition-all duration-150 hover:bg-lime-50 hover:text-green-700"
          >
            <Plus className="size-4 transition-transform duration-200 group-hover/add:scale-125 group-hover/add:rotate-90" />
          </Link>
          <Link
            href={`/customers/${customer.id}/edit`}
            aria-label={`Edit ${customer.fullName}`}
            title="Edit"
            className="group/edit flex size-8 items-center justify-center rounded-md text-gray-400 transition-all duration-150 hover:bg-blue-50 hover:text-blue-700"
          >
            <PencilLine className="size-4 transition-transform duration-200 group-hover/edit:scale-125 group-hover/edit:rotate-6" />
          </Link>
        </div>
      </div>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-lg border bg-white p-5">
          <h2 className="text-base font-semibold text-gray-950">Profile</h2>
          <dl className="mt-4 grid gap-3 text-sm">
            <div>
              <dt className="text-gray-500">Primary phone (SMS)</dt>
              <dd className="font-medium text-gray-950">
                {customer.phone || "-"}
              </dd>
            </div>
            <div>
              <dt className="text-gray-500">Alternative phone</dt>
              <dd className="font-medium text-gray-950">
                {customer.alternativePhone || "-"}
              </dd>
            </div>
            <div>
              <dt className="text-gray-500">Address</dt>
              <dd className="font-medium text-gray-950">
                {customer.address || "-"}
              </dd>
            </div>
            <div>
              <dt className="text-gray-500">National ID</dt>
              <dd className="font-medium text-gray-950">
                {customer.nationalId || "-"}
              </dd>
            </div>
          </dl>
        </div>

        <div className="rounded-lg border bg-white p-5">
          <h2 className="text-base font-semibold text-gray-950">Assigned Staff</h2>
          <dl className="mt-4 grid gap-3 text-sm">
            <div>
              <dt className="text-gray-500">Name</dt>
              <dd className="font-medium text-gray-950">
                {customer.staff.fullName}
              </dd>
            </div>
            <div>
              <dt className="text-gray-500">Code</dt>
              <dd className="font-medium text-gray-950">{customer.staff.code}</dd>
            </div>
            <div>
              <dt className="text-gray-500">Phone</dt>
              <dd className="font-medium text-gray-950">
                {customer.staff.phone || "-"}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {isAdmin ? (
        <section className="rounded-lg border bg-white p-5">
          <h2 className="text-base font-semibold text-gray-950">Send a custom SMS</h2>
          <p className="mt-1 text-sm text-gray-600">
            Write a one-off message for {customer.fullName}. It goes as plain SMS to the phone number on this profile; it does not use an automatic template.
          </p>
          {sms === "queued" ? (
            <p role="status" className="mt-3 rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-900">
              The message was queued for SMS delivery. Check Settings &gt; SMS for provider status; provider acceptance does not confirm handset delivery.
            </p>
          ) : null}
          {sms === "duplicate" ? (
            <p role="status" className="mt-3 rounded-md border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900">This submission was already queued, so no duplicate SMS was created.</p>
          ) : null}
          {sms === "paused" ? (
            <p role="alert" className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">SMS notifications are paused. Enable SMS in Settings &gt; SMS before sending a custom message.</p>
          ) : null}
          {sms === "provider" ? (
            <p role="alert" className="mt-3 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">The BMS SMS provider is not configured. Set up the provider before sending.</p>
          ) : null}
          {sms === "phone" ? (
            <p role="alert" className="mt-3 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">This customer does not have a usable Ghana phone number. Correct it in the profile before sending.</p>
          ) : null}
          {sms === "invalid" || sms === "failed" || sms === "not-found" ? (
            <p role="alert" className="mt-3 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">The message could not be queued. Check the customer record and message, then try again.</p>
          ) : null}
          {customSmsReady ? (
            <CustomerCustomSmsForm customerId={customer.id} idempotencyKey={randomUUID()} />
          ) : (
            <p className="mt-3 text-sm text-gray-600">
              {!normalizeSmsPhone(customer.phone)
                ? "Add a valid Ghana phone number to this profile to enable custom SMS."
                : !smsSettings?.smsNotificationsEnabled
                  ? "SMS notifications are paused. Enable them in Settings > SMS to send a custom message."
                  : "The BMS SMS provider is not configured yet."}
            </p>
          )}
        </section>
      ) : null}

      {deleted === "account" ? (
        <div className="rounded-lg border border-lime-200 bg-lime-50 p-4 text-sm text-lime-900">
          Account and related payments were deleted.
        </div>
      ) : null}

      {updated === "account-price" ? (
        <div className="rounded-lg border border-lime-200 bg-lime-50 p-4 text-sm text-lime-900">
          Account price updated for this customer only.
        </div>
      ) : null}

      {updated === "account-product" ? (
        <div className="rounded-lg border border-lime-200 bg-lime-50 p-4 text-sm text-lime-900">
          Account product corrected. Existing payments now count toward the corrected product.
        </div>
      ) : null}

      {refunded === "credit" ? (
        <div className="rounded-lg border border-lime-200 bg-lime-50 p-4 text-sm text-lime-900">
          Customer credit marked as refunded.
        </div>
      ) : null}

      {error === "account-delete-blocked" ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          This account could not be deleted. Review its related records and try
          again.
        </div>
      ) : null}

      {error === "invalid-account-price" ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          Enter a valid account price greater than zero.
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

      <section className="rounded-lg border bg-white">
        <div className="border-b p-5">
          <h2 className="text-base font-semibold text-gray-950">
            Refund / Credit Ledger
          </h2>
        </div>

        <div className="overflow-x-auto">
        <table className="min-w-[760px] text-sm">
          <thead>
            <tr className="bg-gray-100 text-left text-gray-700">
              <th className="p-3 font-medium">Date</th>
              <th className="p-3 font-medium">Product</th>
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
            {customer.credits.map((credit) => (
              <tr key={credit.id} className="border-t">
                <td className="p-3">{credit.createdAt.toLocaleDateString("en-GB")}</td>
                <td className="p-3">
                  {credit.account ? (
                    <div className="flex min-w-0 items-center gap-2">
                      <ProductImagePreview
                        src={credit.account.product.imageUrl}
                        alt={credit.account.product.name}
                        className="size-9 bg-white"
                        previewTitle={credit.account.product.name}
                      />
                      <span className="truncate">
                        {credit.account.product.name}
                      </span>
                    </div>
                  ) : (
                    "-"
                  )}
                </td>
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
                          returnTo={`/customers/${customer.id}`}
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

        {customer.credits.length === 0 ? (
          <div className="border-t p-8 text-center text-sm text-gray-600">
            No overpayment credits recorded for this customer.
          </div>
        ) : null}
      </section>

      <section className="rounded-lg border bg-white">
        <div className="border-b p-5">
          <h2 className="text-base font-semibold text-gray-950">
            Account History
          </h2>
        </div>

        <div className="overflow-x-auto">
        <table className="min-w-[860px] text-sm">
          <thead>
            <tr className="bg-gray-100 text-left text-gray-700">
              <th className="p-3 font-medium">Product</th>
              <th className="p-3 font-medium">Target</th>
              <th className="p-3 font-medium">Paid</th>
              <th className="p-3 font-medium">Balance</th>
              <th className="p-3 font-medium">Status</th>
              <th className="p-3 font-medium">Delivery</th>
              <th className="p-3 font-medium">Paid Progress</th>
              <th className="p-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {customer.accounts.map((account) => {
              const status = getEffectiveAccountStatus(account);
              const canRecordPayment =
                account.balance > 0 &&
                status !== AccountStatus.COMPLETED &&
                status !== AccountStatus.CANCELLED &&
                status !== AccountStatus.SUSPENDED &&
                status !== AccountStatus.CLOSED &&
                status !== AccountStatus.ARCHIVED;
              // Archived plans that are still owed their product count too.
              const canMarkDelivered = isAwaitingDelivery(account);

              return (
                <tr key={account.id} className="border-t">
                  <td className="p-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <ProductImagePreview
                        src={account.product.imageUrl}
                        alt={account.product.name}
                        className="size-9 bg-white"
                        previewTitle={account.product.name}
                      />
                      <span className="truncate">{account.product.name}</span>
                    </div>
                  </td>
                  <td className="p-3">{formatMoney(account.targetAmount)}</td>
                  <td className="p-3">{formatMoney(account.totalPaid)}</td>
                  <td className="p-3">{formatMoney(account.balance)}</td>
                  <td className="p-3">{status}</td>
                  <td className="p-3">
                    {isFinishedStatus(account.status) ||
                    account.deliveryStatus === DeliveryStatus.DELIVERED ? (
                      <DeliveryStatusIcon
                        status={account.deliveryStatus}
                        withBalance={account.deliveredWithBalance}
                      />
                    ) : (
                      <span className="text-xs text-gray-400">-</span>
                    )}
                  </td>
                  <td className="p-3">
                    <AccountDaysProgress
                      totalPaid={account.totalPaid}
                      dailyAmount={account.dailyAmount}
                      duration={account.product.duration}
                    />
                  </td>
                  <td className="p-3 text-right">
                    <div className="flex items-center justify-end gap-0.5">
                      <Link
                        href={`/accounts/${account.id}`}
                        aria-label={`View ${account.product.name} account`}
                        title="View"
                        className="group/view flex size-8 items-center justify-center rounded-md text-gray-400 transition-all duration-150 hover:bg-blue-50 hover:text-blue-700"
                      >
                        <Eye className="size-4 transition-transform duration-200 group-hover/view:scale-125 group-hover/view:-rotate-6" />
                      </Link>
                      {canRecordPayment ? (
                        <PaymentModal
                          accounts={[{
                            ...account,
                            customer: {
                              id: customer.id,
                              customerId: customer.customerId,
                              fullName: customer.fullName,
                            },
                          }]}
                          selectedCustomerId={customer.id}
                          selectedAccountId={account.id}
                          customerName={customer.fullName}
                          trigger={
                            <button
                              type="button"
                              aria-label={`Record payment for ${account.product.name}`}
                              title="Record Payment"
                              className="group/pay flex size-8 items-center justify-center rounded-md text-gray-400 transition-all duration-150 hover:bg-lime-50 hover:text-green-700"
                            >
                              <HandCoins className="size-4 transition-transform duration-200 group-hover/pay:scale-125 group-hover/pay:-translate-y-0.5" />
                            </button>
                          }
                        />
                      ) : null}
                      {canMarkDelivered ? (
                        <form action={updateAccountDeliveryStatus}>
                          <input type="hidden" name="id" value={account.id} />
                          <input
                            type="hidden"
                            name="deliveryStatus"
                            value={DeliveryStatus.DELIVERED}
                          />
                          <PlainSubmitButton
                            iconOnly
                            aria-label={`Mark ${account.product.name} as delivered`}
                            title="Mark delivered"
                            className="group/delivered flex size-8 items-center justify-center rounded-md text-gray-400 transition-all duration-150 hover:bg-green-50 hover:text-green-700"
                          >
                            <PackageCheck className="size-4 transition-transform duration-200 group-hover/delivered:scale-125 group-hover/delivered:-translate-y-0.5" />
                          </PlainSubmitButton>
                        </form>
                      ) : null}
                      {isAdmin ? (
                        <AccountPriceOverrideForm
                          accountId={account.id}
                          productName={account.product.name}
                          currentPrice={account.targetAmount}
                          returnTo={`/customers/${customer.id}`}
                        />
                      ) : null}
                      {isAdmin ? (
                        <AccountProductCorrectionForm
                          accountId={account.id}
                          currentProductId={account.product.id}
                          currentProductName={account.product.name}
                          products={products}
                          totalPaid={account.totalPaid}
                          returnTo={`/customers/${customer.id}`}
                        />
                      ) : null}
                      {isAdmin ? (
                        <ConfirmDeleteForm
                          action={deleteAccount}
                          id={account.id}
                          title={`Delete ${account.product.name} account?`}
                          description="This permanently deletes the account and every related payment record. This cannot be undone."
                          hasLinkedHistory={account.payments.length > 0}
                          hiddenFields={{ returnTo: `/customers/${customer.id}` }}
                          triggerClassName="group/del flex size-8 items-center justify-center rounded-md text-gray-400 transition-all duration-150 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="size-4 transition-transform duration-200 group-hover/del:scale-125 group-hover/del:-translate-y-0.5" />
                        </ConfirmDeleteForm>
                      ) : null}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>

        {customer.accounts.length === 0 ? (
          <div className="border-t p-8 text-center text-sm text-gray-600">
            No accounts created for this customer yet.
          </div>
        ) : null}
      </section>
    </div>
  );
}
