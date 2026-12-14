"use server";

import {
  AccountStatus,
  CreditSource,
  CreditStatus,
  DeliveryStatus,
  UserPermission,
  UserRole,
} from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { dispatchDueSms } from "@/lib/sms-notifications";
import bcrypt from "bcryptjs";
import { auth } from "@/lib/auth";
import {
  getDormantReactivationAmounts,
  getStatusAfterBalanceChange,
  isDormantReactivationEligible,
  isFinishedStatus,
} from "@/lib/account-lifecycle";
import {
  createCustomerAccountForProduct,
  parseAccountStartDate,
} from "@/lib/customer-account-creation";
import {
  parsePaymentDate,
  recordPaymentForAccount,
} from "@/lib/payment-recording";
import { prisma } from "@/lib/prisma";
import {
  INVENTORY_REASONS,
  recordInventoryMovement,
} from "@/lib/inventory";
import { hasPermission } from "@/lib/roles";
import { verifyAdminDeleteConfirmation } from "@/lib/admin-delete";
import { isFutureDate } from "@/lib/date-rules";
import { createAccountDocument } from "@/lib/customer-documents";
import { LEGAL_TEMPLATE_KEYS } from "@/lib/legal-templates";
import {
  claimIdempotencyKey,
  completeIdempotencyKey,
  readIdempotencyKey,
} from "@/lib/idempotency";
import { getSettings } from "@/lib/settings";
import {
  effectiveRefundDeductionRate,
  minimumInitialDepositError,
} from "@/lib/business-rules";
import { recordReversibleAction } from "@/lib/undo";
import { formatMoney } from "@/lib/accounts";

export type AccountFormState = {
  errors?: {
    customerId?: string;
    productId?: string;
    startDate?: string;
    amount?: string;
    paymentDate?: string;
    method?: string;
    form?: string;
  };
};

async function requireUser() {
  const session = await auth();

  if (!session?.user?.id || !session.user.role) {
    throw new Error("Unauthorized");
  }

  return {
    id: session.user.id,
    role: session.user.role,
    permissions: session.user.permissions ?? [],
    staffId: session.user.staffId,
  };
}

async function requireAdmin() {
  const user = await requireUser();

  if (!hasPermission(user.role, user.permissions, UserPermission.MANAGE_ACCOUNTS)) {
    throw new Error("Unauthorized");
  }

  return user;
}

function cleanInput(value: FormDataEntryValue | null) {
  return String(value ?? "").trim();
}

function safeReturnTo(value: string, fallback: string) {
  return value.startsWith("/") && !value.startsWith("//") ? value : fallback;
}

function parseMoney(value: string) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

async function verifyAdminPassword(adminUserId: string, password: string) {
  if (!password) {
    return false;
  }

  const adminUser = await prisma.user.findUnique({
    where: {
      id: adminUserId,
    },
    select: {
      password: true,
    },
  });

  return adminUser
    ? bcrypt.compare(password, adminUser.password)
    : Promise.resolve(false);
}

export async function createAccount(
  _state: AccountFormState,
  formData: FormData
): Promise<AccountFormState> {
  const user = await requireUser();

  const customerId = cleanInput(formData.get("customerId"));
  const productId = cleanInput(formData.get("productId"));
  const startDateValue = cleanInput(formData.get("startDate"));
  const startDate = parseAccountStartDate(startDateValue);
  const firstPaymentAmountValue = cleanInput(formData.get("amount"));
  const firstPaymentAmount = Number(firstPaymentAmountValue);
  const firstPaymentDateValue = cleanInput(formData.get("paymentDate"));
  const firstPaymentDate = parsePaymentDate(firstPaymentDateValue);
  const firstPaymentMethod = cleanInput(formData.get("method"));
  const firstPaymentNotes = cleanInput(formData.get("notes"));
  const idempotencyKey = readIdempotencyKey(formData);
  const wantsFirstPayment = Boolean(
    firstPaymentAmountValue || firstPaymentDateValue
  );
  const settings = await getSettings();
  const errors: AccountFormState["errors"] = {};

  if (!customerId) errors.customerId = "Please select a customer.";
  if (!productId) errors.productId = "Please select a product.";
  if (!startDate) errors.startDate = "Please choose a valid start date.";
  if (startDate && isFutureDate(startDate)) {
    errors.startDate = "Start date cannot be in the future.";
  }
  if (wantsFirstPayment && (!Number.isFinite(firstPaymentAmount) || firstPaymentAmount <= 0)) {
    errors.amount = "Payment amount must be greater than zero.";
  }
  if (wantsFirstPayment) {
    const minimum = minimumInitialDepositError(
      settings.minimumDeposit,
      firstPaymentAmount
    );
    if (minimum !== null) {
      errors.amount = `The first payment must be at least ${formatMoney(minimum)}.`;
    }
  }
  if (wantsFirstPayment && !firstPaymentDate) {
    errors.paymentDate = "Please choose a valid payment date.";
  }
  if (wantsFirstPayment && firstPaymentDate && isFutureDate(firstPaymentDate)) {
    errors.paymentDate = "Payment date cannot be in the future.";
  }
  if (wantsFirstPayment && !firstPaymentMethod) {
    errors.method = "Please select a payment method.";
  }
  if (!idempotencyKey) {
    errors.form = "This form has expired. Refresh the page and try again.";
  }

  if (Object.keys(errors).length > 0) {
    return {
      errors,
    };
  }

  if (!startDate) {
    return {
      errors: {
        startDate: "Please choose a valid start date.",
      },
    };
  }

  const customer = await prisma.customer.findUnique({
    where: {
      id: customerId,
    },
    select: {
      id: true,
      staffId: true,
    },
  });
  const product = await prisma.product.findUnique({
    where: {
      id: productId,
    },
  });

  if (!customer) {
    return {
      errors: {
        customerId: "Selected customer could not be found.",
      },
    };
  }

  if (
    user.role === UserRole.STAFF &&
    customer.staffId !== user.staffId &&
    !hasPermission(
      user.role,
      user.permissions,
      UserPermission.MANAGE_ACCOUNTS
    )
  ) {
    return {
      errors: {
        customerId: "This customer is not assigned to your staff profile.",
      },
    };
  }

  if (!product) {
    return {
      errors: {
        productId: "Selected product could not be found.",
      },
    };
  }

  if (!product.active) {
    return {
      errors: {
        productId: "Inactive products cannot be used for new accounts.",
      },
    };
  }

  let accountId: string;
  const receiptPrefix = wantsFirstPayment ? settings.receiptPrefix : "";

  try {
    accountId = await prisma.$transaction(
      async (tx) => {
        const claim = await claimIdempotencyKey({
          tx,
          userId: user.id,
          operation: "CREATE_ACCOUNT",
          key: idempotencyKey!,
        });
        if (!claim.claimed) {
          if (!claim.resourceId) {
            throw new Error("The original account request is still processing.");
          }
          return claim.resourceId;
        }

        const account = await createCustomerAccountForProduct({
          tx,
          userId: user.id,
          customerId: customer.id,
          product,
          startDate,
        });

        if (wantsFirstPayment && firstPaymentDate) {
          await recordPaymentForAccount({
            tx,
            userId: user.id,
            account: {
              ...account,
              customer: {
                id: customer.id,
              },
              product: {
                id: product.id,
              },
            },
            amount: firstPaymentAmount,
            paymentDate: firstPaymentDate,
            method: firstPaymentMethod,
            notes: firstPaymentNotes,
            receiptPrefix,
          });
        }

        await completeIdempotencyKey(tx, claim.id, account.id);
        return account.id;
      },
      { maxWait: 10_000, timeout: 30_000 }
    );
  } catch (error) {
    console.error("CREATE_ACCOUNT_ERROR", error);
    return {
      errors: {
        form: "Unable to create account. Please check the details and try again.",
      },
    };
  }

  revalidatePath("/accounts");
  revalidatePath("/customers");
  revalidatePath(`/customers/${customer.id}`);
  revalidatePath("/products");
  revalidatePath(`/products/${productId}`);
  after(async () => {
    await dispatchDueSms().catch(() => console.error("SMS dispatch failed; inspect SMS queue."));
    await createAccountDocument({
      accountId,
      templateKey: LEGAL_TEMPLATE_KEYS.TERMS,
      type: "CUSTOMER_TERMS",
      createdBy: user.id,
      dedupeBase: `CUSTOMER_TERMS:${accountId}`,
    }).catch((error) => console.error("QUEUE_ACCOUNT_TERMS_ERROR", error));
  });
  redirect(`/accounts/${accountId}?created=account`);
}

export async function deleteAccount(formData: FormData): Promise<void> {
  const user = await requireAdmin();

  const id = cleanInput(formData.get("id"));
  const requestedReturnTo = cleanInput(formData.get("returnTo"));
  const returnTo = safeReturnTo(requestedReturnTo, `/accounts/${id}`);
  const successRedirect = requestedReturnTo ? returnTo : "/accounts";

  const account = await prisma.customerAccount.findUnique({
    where: {
      id,
    },
    include: {
      customer: true,
      product: true,
      payments: {
        orderBy: {
          paymentDate: "desc",
        },
      },
    },
  });

  if (!account) {
    redirect("/accounts?error=account-not-found");
  }

  await verifyAdminDeleteConfirmation({
    formData,
    adminUserId: user.id,
    redirectPath: returnTo,
    requiresStrongConfirmation: account.payments.length > 0,
  });

  try {
    await prisma.$transaction(async (tx) => {
      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: "DELETE_ACCOUNT",
          entity: "CustomerAccount",
          entityId: account.id,
          oldValue: JSON.stringify(account),
        },
      });

      await tx.payment.deleteMany({
        where: {
          accountId: account.id,
        },
      });

      await tx.customerAccount.delete({
        where: {
          id: account.id,
        },
      });
    });
  } catch {
    redirect(`${returnTo}?error=account-delete-blocked`);
  }

  revalidatePath("/accounts");
  revalidatePath(`/customers/${account.customerId}`);
  redirect(`${successRedirect}?deleted=account`);
}

export async function updateAccountPrice(formData: FormData): Promise<void> {
  const user = await requireAdmin();

  const id = cleanInput(formData.get("id"));
  const returnTo = safeReturnTo(cleanInput(formData.get("returnTo")), `/accounts/${id}`);
  const nextTargetAmount = parseMoney(cleanInput(formData.get("targetAmount")));
  const adminPassword = cleanInput(formData.get("adminPassword"));

  if (!nextTargetAmount || nextTargetAmount <= 0) {
    redirect(`${returnTo}?error=invalid-account-price`);
  }

  const passwordValid = await verifyAdminPassword(user.id, adminPassword);

  if (!adminPassword) {
    redirect(`${returnTo}?error=admin-password-required`);
  }

  if (!passwordValid) {
    redirect(`${returnTo}?error=invalid-admin-password`);
  }

  const account = await prisma.customerAccount.findUnique({
    where: {
      id,
    },
    select: {
      id: true,
      customerId: true,
      targetAmount: true,
      totalPaid: true,
      balance: true,
      status: true,
      product: {
        select: {
          id: true,
          layawayPrice: true,
        },
      },
    },
  });

  if (!account) {
    redirect("/accounts?error=account-not-found");
  }

  const nextBalance = Math.max(nextTargetAmount - account.totalPaid, 0);
  // Raising the price of an archived plan reopens it for collection rather
  // than leaving a balance on a record that refuses payments.
  const nextStatus = getStatusAfterBalanceChange(account.status, nextBalance);

  await prisma.$transaction(async (tx) => {
    await tx.customerAccount.update({
      where: {
        id: account.id,
      },
      data: {
        targetAmount: nextTargetAmount,
        balance: nextBalance,
        status: nextStatus,
      },
    });

    await tx.auditLog.create({
      data: {
        userId: user.id,
        action: "UPDATE_ACCOUNT_PRICE",
        entity: "CustomerAccount",
        entityId: account.id,
        oldValue: JSON.stringify({
          targetAmount: account.targetAmount,
          balance: account.balance,
          status: account.status,
          productId: account.product.id,
          productLayawayPrice: account.product.layawayPrice,
        }),
        newValue: JSON.stringify({
          targetAmount: nextTargetAmount,
          balance: nextBalance,
          status: nextStatus,
          productId: account.product.id,
          productLayawayPrice: account.product.layawayPrice,
        }),
      },
    });
  });

  revalidatePath("/accounts");
  revalidatePath(`/accounts/${account.id}`);
  revalidatePath(`/customers/${account.customerId}`);
  redirect(`${returnTo}?updated=account-price`);
}

export async function updateAccountProduct(formData: FormData): Promise<void> {
  const user = await requireAdmin();

  const id = cleanInput(formData.get("id"));
  const productId = cleanInput(formData.get("productId"));
  const returnTo = safeReturnTo(cleanInput(formData.get("returnTo")), `/accounts/${id}`);
  const adminPassword = cleanInput(formData.get("adminPassword"));

  if (!productId) {
    redirect(`${returnTo}?error=invalid-account-product`);
  }

  if (!adminPassword) {
    redirect(`${returnTo}?error=admin-password-required`);
  }

  const passwordValid = await verifyAdminPassword(user.id, adminPassword);

  if (!passwordValid) {
    redirect(`${returnTo}?error=invalid-admin-password`);
  }

  const [account, product] = await Promise.all([
    prisma.customerAccount.findUnique({
      where: {
        id,
      },
      include: {
        product: true,
        customer: {
          select: {
            staffId: true,
          },
        },
      },
    }),
    prisma.product.findUnique({
      where: {
        id: productId,
      },
    }),
  ]);

  if (!account) {
    redirect("/accounts?error=account-not-found");
  }

  if (!product || !product.active) {
    redirect(`${returnTo}?error=invalid-account-product`);
  }

  if (product.id === account.productId) {
    redirect(`${returnTo}?updated=account-product`);
  }

  const expectedEndDate = new Date(account.startDate);
  expectedEndDate.setDate(expectedEndDate.getDate() + product.duration);

  const nextTargetAmount = product.layawayPrice;
  const nextDailyAmount = product.dailyAmount;
  const nextBalance = Math.max(nextTargetAmount - account.totalPaid, 0);
  const creditAmount = Math.max(account.totalPaid - nextTargetAmount, 0);
  // The correction resets delivery to pending, so an archived plan cannot stay
  // archived: paid off it waits for delivery, owing it is collected on again.
  const nextStatus = getStatusAfterBalanceChange(
    account.status === AccountStatus.ARCHIVED
      ? AccountStatus.COMPLETED
      : account.status,
    nextBalance
  );

  try {
    await prisma.$transaction(async (tx) => {
      await tx.customerAccount.update({
        where: {
          id: account.id,
        },
        data: {
          productId: product.id,
          targetAmount: nextTargetAmount,
          dailyAmount: nextDailyAmount,
          expectedEndDate,
          balance: nextBalance,
          status: nextStatus,
          deliveryStatus: DeliveryStatus.PENDING,
          deliveredAt: null,
          deliveredBy: null,
        },
      });

      const existingCredits = await tx.customerCredit.aggregate({
        where: {
          accountId: account.id,
          status: {
            not: CreditStatus.VOID,
          },
        },
        _sum: {
          amount: true,
        },
      });
      const existingCreditAmount = existingCredits._sum.amount ?? 0;
      const additionalCreditAmount = Math.max(
        creditAmount - existingCreditAmount,
        0
      );

      const createdCredit =
        additionalCreditAmount > 0
          ? await tx.customerCredit.create({
              data: {
                customerId: account.customerId,
                accountId: account.id,
                amount: additionalCreditAmount,
                remainingAmount: additionalCreditAmount,
                status: CreditStatus.OPEN,
                source: CreditSource.MANUAL_ADJUSTMENT,
                notes: `Credit from product correction: ${account.product.name} to ${product.name}`,
                createdBy: user.id,
              },
            })
          : null;

      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: "UPDATE_ACCOUNT_PRODUCT",
          entity: "CustomerAccount",
          entityId: account.id,
          oldValue: JSON.stringify({
            productId: account.productId,
            productName: account.product.name,
            targetAmount: account.targetAmount,
            dailyAmount: account.dailyAmount,
            expectedEndDate: account.expectedEndDate,
            balance: account.balance,
            status: account.status,
            deliveryStatus: account.deliveryStatus,
            deliveredAt: account.deliveredAt,
            deliveredBy: account.deliveredBy,
          }),
          newValue: JSON.stringify({
            productId: product.id,
            productName: product.name,
            targetAmount: nextTargetAmount,
            dailyAmount: nextDailyAmount,
            expectedEndDate,
            balance: nextBalance,
            status: nextStatus,
            deliveryStatus: DeliveryStatus.PENDING,
            deliveredAt: null,
            deliveredBy: null,
            retainedTotalPaid: account.totalPaid,
            creditAmount,
            additionalCreditId: createdCredit?.id ?? null,
            additionalCreditAmount,
          }),
        },
      });
    });
  } catch (error) {
    console.error("UPDATE_ACCOUNT_PRODUCT_ERROR", error);
    redirect(`${returnTo}?error=invalid-account-product`);
  }

  revalidatePath("/accounts");
  revalidatePath(`/accounts/${account.id}`);
  revalidatePath(`/customers/${account.customerId}`);
  revalidatePath(`/products/${account.productId}`);
  revalidatePath(`/products/${product.id}`);
  redirect(`${returnTo}?updated=account-product`);
}

export async function updateAccountDeliveryStatus(formData: FormData): Promise<void> {
  const user = await requireUser();

  const id = cleanInput(formData.get("id"));
  const nextStatusValue = cleanInput(formData.get("deliveryStatus"));
  const nextStatus =
    nextStatusValue === DeliveryStatus.DELIVERED
      ? DeliveryStatus.DELIVERED
      : DeliveryStatus.PENDING;
  // Handing over a product that is not fully paid is a deliberate trust
  // decision, so it has to be asked for explicitly rather than inferred.
  const allowOutstandingBalance =
    cleanInput(formData.get("allowOutstandingBalance")) === "yes";
  const deliveryNote = cleanInput(formData.get("deliveryNote")).slice(0, 500);
  // A handover that happened earlier and was never recorded: the unit already
  // left the shelf, so recording it now must not take a second one off stock.
  const pastHandover =
    nextStatus === DeliveryStatus.DELIVERED &&
    cleanInput(formData.get("pastHandover")) === "yes";
  const handedOverOn = pastHandover
    ? parsePaymentDate(cleanInput(formData.get("deliveredOn")))
    : null;

  const account = await prisma.customerAccount.findUnique({
    where: {
      id,
    },
    select: {
      id: true,
      customerId: true,
      productId: true,
      status: true,
      balance: true,
      deliveryStatus: true,
      deliveredAt: true,
      deliveredBy: true,
      deliveredWithBalance: true,
      balanceAtDelivery: true,
      deliveryNote: true,
      customer: {
        select: {
          staffId: true,
        },
      },
    },
  });

  if (!account) {
    redirect("/accounts?error=account-not-found");
  }

  const canManageAccount =
    hasPermission(user.role, user.permissions, UserPermission.MANAGE_ACCOUNTS) ||
    (user.role === UserRole.STAFF && account.customer.staffId === user.staffId);

  if (!canManageAccount) {
    throw new Error("Unauthorized");
  }

  // Archived plans are fully paid plans that were delivered and filed away, so
  // they are as deliverable as a completed one. Treating only COMPLETED as paid
  // left an archived plan that was still owed its product with no way to
  // record the handover.
  const fullyPaid = isFinishedStatus(account.status) && account.balance <= 0;
  const withBalance =
    nextStatus === DeliveryStatus.DELIVERED && !fullyPaid;
  const isArchived = account.status === AccountStatus.ARCHIVED;

  // Reopening a filed plan is a correction, not routine counter work.
  if (
    nextStatus === DeliveryStatus.PENDING &&
    isArchived &&
    !hasPermission(user.role, user.permissions, UserPermission.MANAGE_ACCOUNTS)
  ) {
    redirect(`/accounts/${account.id}?error=delivery-archived-requires-admin`);
  }

  if (pastHandover) {
    if (!hasPermission(user.role, user.permissions, UserPermission.MANAGE_ACCOUNTS)) {
      redirect(`/accounts/${account.id}?error=delivery-past-requires-admin`);
    }

    if (!handedOverOn || isFutureDate(handedOverOn)) {
      redirect(`/accounts/${account.id}?error=delivery-past-date-invalid`);
    }
  }

  if (withBalance) {
    // Early delivery is allowed whatever the account status (dormant, closed,
    // suspended, cancelled and archived included); the admin decides.
    if (!allowOutstandingBalance) {
      redirect(`/accounts/${account.id}?error=delivery-not-completed`);
    }

    // Writing off the remaining balance is an owner-level call, so only admins
    // may release a product before it is paid for.
    if (!hasPermission(user.role, user.permissions, UserPermission.MANAGE_ACCOUNTS)) {
      redirect(`/accounts/${account.id}?error=delivery-requires-admin`);
    }

    if (!deliveryNote) {
      redirect(`/accounts/${account.id}?error=delivery-reason-required`);
    }
  }

  const deliveredAt =
    nextStatus === DeliveryStatus.DELIVERED
      ? (handedOverOn ?? new Date())
      : null;
  const alreadyDelivered = account.deliveryStatus === DeliveryStatus.DELIVERED;
  // Marking an archived plan pending again puts it back in the delivery queue;
  // the archive only holds plans that were handed over.
  const nextAccountStatus =
    nextStatus === DeliveryStatus.PENDING && isArchived
      ? AccountStatus.COMPLETED
      : account.status;

  const movement = await prisma.$transaction(async (tx) => {
    // A customer who holds the product is not owed a closure refund, so an
    // open one on a closed plan is voided when the product goes out on credit.
    // Without this the customer could take both the product and the refund.
    const voidedClosureCredits = withBalance
      ? await tx.customerCredit.findMany({
          where: {
            accountId: account.id,
            source: CreditSource.ACCOUNT_CLOSURE_REFUND,
            status: CreditStatus.OPEN,
          },
          select: { id: true, amount: true, remainingAmount: true },
        })
      : [];

    if (voidedClosureCredits.length > 0) {
      await tx.customerCredit.updateMany({
        where: {
          id: { in: voidedClosureCredits.map((credit) => credit.id) },
          status: CreditStatus.OPEN,
        },
        data: {
          status: CreditStatus.VOID,
          remainingAmount: 0,
          resolvedBy: user.id,
          resolvedAt: new Date(),
        },
      });
    }

    await tx.customerAccount.update({
      where: {
        id: account.id,
      },
      data:
        nextStatus === DeliveryStatus.DELIVERED
          ? {
              deliveryStatus: DeliveryStatus.DELIVERED,
              deliveredAt,
              deliveredBy: user.id,
              deliveredWithBalance: withBalance,
              // The balance owed at handover is frozen here so later payments
              // never hide how much credit was extended.
              balanceAtDelivery: withBalance ? account.balance : null,
              deliveryNote: withBalance ? deliveryNote : null,
            }
          : {
              status: nextAccountStatus,
              deliveryStatus: DeliveryStatus.PENDING,
              deliveredAt: null,
              deliveredBy: null,
              deliveredWithBalance: false,
              balanceAtDelivery: null,
              deliveryNote: null,
            },
    });

    await tx.auditLog.create({
      data: {
        userId: user.id,
        action: withBalance
          ? "DELIVER_ACCOUNT_WITH_OUTSTANDING_BALANCE"
          : "UPDATE_ACCOUNT_DELIVERY_STATUS",
        entity: "CustomerAccount",
        entityId: account.id,
        oldValue: JSON.stringify({
          status: account.status,
          deliveryStatus: account.deliveryStatus,
          deliveredAt: account.deliveredAt,
          deliveredBy: account.deliveredBy,
          deliveredWithBalance: account.deliveredWithBalance,
          balanceAtDelivery: account.balanceAtDelivery,
          deliveryNote: account.deliveryNote,
        }),
        newValue: JSON.stringify({
          deliveryStatus: nextStatus,
          deliveredAt: deliveredAt?.toISOString() ?? null,
          deliveredBy: nextStatus === DeliveryStatus.DELIVERED ? user.id : null,
          deliveredWithBalance: withBalance,
          balanceAtDelivery: withBalance ? account.balance : null,
          deliveryNote: withBalance ? deliveryNote : null,
          accountStatus: nextAccountStatus,
          pastHandover,
          voidedClosureCredits,
        }),
      },
    });

    // Handing the product over takes it off the shelf; reversing a delivery
    // puts it back. Only a real change of state moves stock, so re-confirming
    // an already delivered account does not decrement twice.
    if (
      nextStatus === DeliveryStatus.DELIVERED &&
      !alreadyDelivered &&
      !pastHandover
    ) {
      // Stock is allowed to be wrong: if the unit was never booked in, the
      // customer still walks away with it. The count floors at zero and the
      // operator is told, rather than the handover being blocked at the
      // counter.
      return recordInventoryMovement(tx, {
        productId: account.productId,
        delta: -1,
        reason: INVENTORY_REASONS.DELIVERED,
        createdBy: user.id,
        accountId: account.id,
        note: "Handed over to customer.",
        clampAtZero: false,
      });
    }

    if (nextStatus === DeliveryStatus.PENDING && alreadyDelivered) {
      // Put back only a unit this account actually took. A past handover, a
      // delivery made when the shelf was already empty, or one recorded before
      // stock was tracked never took a unit, and returning one would invent
      // stock that is not in the store room.
      const lastMovement = await tx.inventoryMovement.findFirst({
        where: { accountId: account.id },
        orderBy: { createdAt: "desc" },
        select: { productId: true, reason: true, delta: true },
      });

      if (
        lastMovement?.reason !== INVENTORY_REASONS.DELIVERED ||
        lastMovement.delta >= 0
      ) {
        return null;
      }

      return recordInventoryMovement(tx, {
        productId: lastMovement.productId,
        delta: 1,
        reason: INVENTORY_REASONS.RETURNED,
        createdBy: user.id,
        accountId: account.id,
        note: "Delivery reversed, unit back in stock.",
      });
    }

    return null;
  });

  revalidatePath("/accounts");
  revalidatePath(`/accounts/${account.id}`);
  revalidatePath(`/customers/${account.customerId}`);
  revalidatePath("/products");
  revalidatePath(`/products/${account.productId}`);
  revalidatePath("/inventory");
  revalidatePath("/dashboard");

  // The delivery is recorded either way; this only tells the operator the shelf
  // count did not have the unit, so the books need a correction.
  if (movement?.clamped) {
    redirect(`/accounts/${account.id}?warning=delivery-without-stock`);
  }
}

export async function reactivateDormantAccount(formData: FormData): Promise<void> {
  const user = await requireAdmin();

  const id = cleanInput(formData.get("id"));
  const returnTo = safeReturnTo(cleanInput(formData.get("returnTo")), `/accounts/${id}`);
  const adminPassword = cleanInput(formData.get("adminPassword"));

  if (!adminPassword) {
    redirect(`${returnTo}?error=admin-password-required`);
  }

  const passwordValid = await verifyAdminPassword(user.id, adminPassword);

  if (!passwordValid) {
    redirect(`${returnTo}?error=invalid-admin-password`);
  }

  const account = await prisma.customerAccount.findUnique({
    where: {
      id,
    },
    include: {
      customer: {
        select: {
          fullName: true,
        },
      },
      product: {
        select: {
          name: true,
        },
      },
      payments: {
        orderBy: {
          paymentDate: "desc",
        },
        take: 1,
        select: {
          paymentDate: true,
        },
      },
      credits: {
        where: {
          source: CreditSource.ACCOUNT_CLOSURE_REFUND,
          status: CreditStatus.OPEN,
        },
        select: {
          id: true,
          amount: true,
          remainingAmount: true,
          status: true,
          resolvedBy: true,
          resolvedAt: true,
        },
      },
    },
  });

  if (!account) {
    redirect("/accounts?error=account-not-found");
  }

  if (!isDormantReactivationEligible(account)) {
    redirect(`${returnTo}?error=reactivation-not-eligible`);
  }

  const reactivatedAt = new Date();
  const settings = await getSettings();
  const { serviceFee, nextTotalPaid, serviceFeeRate } =
    getDormantReactivationAmounts(
      account.totalPaid,
      effectiveRefundDeductionRate(settings.refundDeductionPercent)
    );
  const nextBalance = Math.max(account.targetAmount - nextTotalPaid, 0);
  const nextStatus =
    nextBalance <= 0 ? AccountStatus.COMPLETED : AccountStatus.ACTIVE;

  await createAccountDocument({
    accountId: account.id,
    templateKey: LEGAL_TEMPLATE_KEYS.REACTIVATION,
    type: "REACTIVATION_CALCULATION",
    createdBy: user.id,
    dedupeBase: `REACTIVATION_CALCULATION:${account.id}:${Date.now()}`,
    values: {
      previousAmountPaid: formatMoney(account.totalPaid),
      deductionRate: `${Math.round(serviceFeeRate * 100)}%`,
      reactivationCharge: formatMoney(serviceFee),
      amountRemainingAfterCharge: formatMoney(nextTotalPaid),
      newBalance: formatMoney(nextBalance),
      expectedCompletionDate: account.expectedEndDate.toLocaleDateString("en-GB"),
    },
  }).catch((error) =>
    console.error("QUEUE_REACTIVATION_CALCULATION_ERROR", error)
  );

  await prisma.$transaction(async (tx) => {
    await tx.customerAccount.update({
      where: {
        id: account.id,
      },
      data: {
        totalPaid: nextTotalPaid,
        balance: nextBalance,
        status: nextStatus,
        // Reactivation restarts the dormancy ladder. Without this stamp the
        // clock still reads the pre-closure payment date, so the next
        // lifecycle sweep re-closes the account and deducts a second fee.
        reactivatedAt,
        // A product already handed over stays delivered. Only an undelivered
        // plan falls back to pending when it is reactivated.
        ...(nextStatus === AccountStatus.COMPLETED || account.deliveredWithBalance
          ? {}
          : {
              deliveryStatus: DeliveryStatus.PENDING,
              deliveredAt: null,
              deliveredBy: null,
              deliveredWithBalance: false,
              balanceAtDelivery: null,
              deliveryNote: null,
            }),
      },
    });

    if (account.credits.length > 0) {
      await tx.customerCredit.updateMany({
        where: {
          id: {
            in: account.credits.map((credit) => credit.id),
          },
        },
        data: {
          status: CreditStatus.VOID,
          remainingAmount: 0,
          resolvedBy: user.id,
          resolvedAt: new Date(),
        },
      });
    }

    await recordReversibleAction(tx, {
      action: "REACTIVATE_DORMANT_ACCOUNT",
      entity: "CustomerAccount",
      entityId: account.id,
      performedBy: user.id,
      performedAt: reactivatedAt,
      summary: `Reactivated ${account.customer.fullName}'s ${account.product.name} plan: ${formatMoney(serviceFee)} service fee deducted, ${formatMoney(nextBalance)} left outstanding.`,
      payload: {
        before: {
          status: account.status,
          totalPaid: account.totalPaid,
          balance: account.balance,
          deliveryStatus: account.deliveryStatus,
          deliveredAt: account.deliveredAt,
          deliveredBy: account.deliveredBy,
          deliveredWithBalance: account.deliveredWithBalance,
          balanceAtDelivery: account.balanceAtDelivery,
          deliveryNote: account.deliveryNote,
          reactivatedAt: account.reactivatedAt,
        },
        after: {
          status: nextStatus,
          totalPaid: nextTotalPaid,
          balance: nextBalance,
        },
        voidedCredits: account.credits.map((credit) => ({
          id: credit.id,
          status: credit.status,
          remainingAmount: credit.remainingAmount,
          resolvedBy: credit.resolvedBy,
          resolvedAt: credit.resolvedAt,
        })),
      },
    });

    await tx.auditLog.create({
      data: {
        userId: user.id,
        action: "REACTIVATE_DORMANT_ACCOUNT",
        entity: "CustomerAccount",
        entityId: account.id,
        oldValue: JSON.stringify({
          status: account.status,
          totalPaid: account.totalPaid,
          balance: account.balance,
          deliveryStatus: account.deliveryStatus,
          deliveredAt: account.deliveredAt,
          reactivatedAt: account.reactivatedAt,
          closureCreditIds: account.credits.map((credit) => credit.id),
        }),
        newValue: JSON.stringify({
          status: nextStatus,
          totalPaid: nextTotalPaid,
          balance: nextBalance,
          serviceFee,
          serviceFeeRate,
          reactivatedAt,
          voidedClosureCreditIds: account.credits.map((credit) => credit.id),
        }),
      },
    });
  });

  revalidatePath("/accounts");
  revalidatePath(`/accounts/${account.id}`);
  revalidatePath(`/customers/${account.customerId}`);
  revalidatePath("/dashboard");
  revalidatePath("/reports");
  revalidatePath("/activity");
  redirect(`${returnTo}?updated=account-reactivated`);
}
