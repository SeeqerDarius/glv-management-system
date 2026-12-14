"use server";

import { Prisma, UserPermission, UserRole } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import {
  CUSTOMER_STAFF_REASSIGNED_TYPE,
  queueStaffCustomerAssignedSms,
  dispatchDueSms,
  queueCustomerStaffReassignmentSms,
} from "@/lib/sms-notifications";
import bcrypt from "bcryptjs";
import { auth } from "@/lib/auth";
import {
  createCustomerAccountForProduct,
  parseAccountStartDate,
} from "@/lib/customer-account-creation";
import {
  parsePaymentDate,
  recordPaymentForAccount,
} from "@/lib/payment-recording";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/roles";
import { verifyAdminDeleteConfirmation } from "@/lib/admin-delete";
import { getSettings } from "@/lib/settings";
import { isFutureDate } from "@/lib/date-rules";
import { isExactCustomerDuplicate } from "@/lib/customer-duplicates";
import { createAccountDocument } from "@/lib/customer-documents";
import { LEGAL_TEMPLATE_KEYS } from "@/lib/legal-templates";
import {
  claimIdempotencyKey,
  completeIdempotencyKey,
  readIdempotencyKey,
} from "@/lib/idempotency";

export type CustomerFormState = {
  errors?: {
    fullName?: string;
    phone?: string;
    productId?: string;
    startDate?: string;
    amount?: string;
    paymentDate?: string;
    method?: string;
    form?: string;
  };
  duplicateWarning?: string;
  duplicateBlocked?: boolean;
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

async function logCustomerAudit({
  userId,
  action,
  customerId,
  oldValue,
  newValue,
}: {
  userId: string;
  action: string;
  customerId: string;
  oldValue?: unknown;
  newValue?: unknown;
}) {
  await prisma.auditLog.create({
    data: {
      userId,
      action,
      entity: "Customer",
      entityId: customerId,
      oldValue: oldValue ? JSON.stringify(oldValue) : null,
      newValue: newValue ? JSON.stringify(newValue) : null,
    },
  });
}

function cleanInput(value: FormDataEntryValue | null) {
  return String(value ?? "").trim();
}

async function resolveStaffId(formData: FormData, role: UserRole, staffId?: string | null) {
  if (role === UserRole.STAFF) {
    if (!staffId) {
      throw new Error("Staff user is not linked to a staff profile.");
    }

    return staffId;
  }

  const selectedStaffId = cleanInput(formData.get("staffId"));

  if (!selectedStaffId) {
    throw new Error("Please assign a staff member.");
  }

  return selectedStaffId;
}

export async function generateCustomerId(staffId: string) {
  const prefix = await getCustomerIdPrefix(staffId);

  return getNextCustomerId(prisma, prefix);
}

async function getCustomerIdPrefix(staffId: string) {
  const staff = await prisma.staff.findUnique({
    where: {
      id: staffId,
    },
    select: {
      code: true,
    },
  });

  if (!staff) {
    throw new Error("Staff member not found.");
  }

  const year = new Date().getFullYear().toString().slice(-2);
  const settings = await getSettings();

  return `${settings.customerIdPrefix}/${staff.code}/${year}/`;
}

async function getNextCustomerId(
  client: Pick<typeof prisma, "customer"> | Prisma.TransactionClient,
  prefix: string
) {

  const existingCustomers = await client.customer.findMany({
    where: {
      customerId: {
        startsWith: prefix,
      },
    },
    select: {
      customerId: true,
    },
  });

  const maxNumber = existingCustomers.reduce((max, customer) => {
    const value = Number(customer.customerId.replace(prefix, ""));
    return Number.isFinite(value) && value > max ? value : max;
  }, 0);

  return `${prefix}${String(maxNumber + 1).padStart(3, "0")}`;
}

async function generateCustomerIdForCreate(
  tx: Prisma.TransactionClient,
  prefix: string
) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${prefix}))`;

  return getNextCustomerId(tx, prefix);
}

export async function createCustomer(
  _state: CustomerFormState,
  formData: FormData
): Promise<CustomerFormState> {
  const user = await requireUser();

  const fullName = cleanInput(formData.get("fullName"));
  const phone = cleanInput(formData.get("phone"));
  const alternativePhone = cleanInput(formData.get("alternativePhone"));
  const email = cleanInput(formData.get("email"));
  const productId = cleanInput(formData.get("productId"));
  const startDateValue = cleanInput(formData.get("startDate"));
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
  const wantsInitialAccount = Boolean(
    productId || startDateValue || wantsFirstPayment
  );
  const startDate = parseAccountStartDate(startDateValue);
  const errors: CustomerFormState["errors"] = {};

  if (!fullName) {
    errors.fullName = "Customer name is required.";
  }

  if (wantsInitialAccount && !productId) {
    errors.productId = "Please select a product.";
  }

  if (wantsInitialAccount && !startDate) {
    errors.startDate = "Please choose a valid start date.";
  }
  if (wantsInitialAccount && startDate && isFutureDate(startDate)) {
    errors.startDate = "Start date cannot be in the future.";
  }

  if (wantsFirstPayment && (!Number.isFinite(firstPaymentAmount) || firstPaymentAmount <= 0)) {
    errors.amount = "Payment amount must be greater than zero.";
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

  const duplicateConditions = [
    phone ? { phone } : null,
    { fullName: { equals: fullName, mode: "insensitive" as const } },
    { fullName: { contains: fullName, mode: "insensitive" as const } },
  ].filter(
    (
      condition
    ): condition is
      | { phone: string }
      | { fullName: { equals: string; mode: "insensitive" } }
      | { fullName: { contains: string; mode: "insensitive" } } =>
      condition !== null
  );

  if (phone) {
    const exactNameMatches = await prisma.customer.findMany({
      where: {
        OR: [
          { fullName: { equals: fullName, mode: "insensitive" } },
          { phone },
        ],
      },
      select: { fullName: true, customerId: true, phone: true },
    });
    const exactDuplicate = exactNameMatches.find(
      (customer) => isExactCustomerDuplicate(customer, fullName, phone),
    );
    if (exactDuplicate) {
      return {
        duplicateBlocked: true,
        duplicateWarning: `${exactDuplicate.fullName} (${exactDuplicate.customerId}) already exists with the same name and phone number. Contact an administrator for assistance instead of creating another record.`,
      };
    }
  }

  const possibleDuplicate = await prisma.customer.findFirst({
    where: {
      OR: duplicateConditions,
    },
    select: { fullName: true, customerId: true },
  });

  if (possibleDuplicate && formData.get("confirmDuplicate") !== "true") {
    return {
      duplicateWarning: `${possibleDuplicate.fullName} (${possibleDuplicate.customerId}) already exists. Do you still want to add this customer?`,
    };
  }

  const staffId = await resolveStaffId(formData, user.role, user.staffId);
  const customerIdPrefix = await getCustomerIdPrefix(staffId);
  const product = productId
    ? await prisma.product.findUnique({
        where: {
          id: productId,
        },
      })
    : null;

  if (productId && !product) {
    return {
      errors: {
        productId: "Selected product could not be found.",
      },
    };
  }

  if (product && !product.active) {
    return {
      errors: {
        productId: "Inactive products cannot be used for new accounts.",
      },
    };
  }

  let customer: Awaited<ReturnType<typeof prisma.customer.create>>;
  let accountId: string | null = null;
  let assignmentSmsIds: string[] = [];
  const receiptPrefix = wantsFirstPayment
    ? (await getSettings()).receiptPrefix
    : "";

  try {
    const result = await prisma.$transaction(
      async (tx) => {
        const claim = await claimIdempotencyKey({
          tx,
          userId: user.id,
          operation: "CREATE_CUSTOMER",
          key: idempotencyKey!,
        });
        if (!claim.claimed) {
          if (!claim.resourceId) {
            throw new Error("The original customer request is still processing.");
          }
          const existingCustomer = await tx.customer.findUnique({
            where: { id: claim.resourceId },
          });
          if (!existingCustomer) {
            throw new Error("The original customer could not be found.");
          }
          return {
            customer: existingCustomer,
            accountId: null,
            assignmentSmsIds: [],
          };
        }

        const customerId = await generateCustomerIdForCreate(
          tx,
          customerIdPrefix
        );
        const createdCustomer = await tx.customer.create({
          data: {
            customerId,
            fullName,
            phone: phone || null,
            alternativePhone: alternativePhone || null,
            email: email || null,
            address: cleanInput(formData.get("address")) || null,
            nationalId: cleanInput(formData.get("nationalId")) || null,
            staffId,
          },
        });

        await tx.auditLog.create({
          data: {
            userId: user.id,
            action: "CREATE_CUSTOMER",
            entity: "Customer",
            entityId: createdCustomer.id,
            newValue: JSON.stringify(createdCustomer),
          },
        });

        const assignmentSmsId = await queueStaffCustomerAssignedSms(tx, {
          customerId: createdCustomer.id,
          staffId,
          userId: user.id,
        });

        const account =
          product && startDate
            ? await createCustomerAccountForProduct({
                tx,
                userId: user.id,
                customerId: createdCustomer.id,
                product,
                startDate,
              })
            : null;

        if (account && wantsFirstPayment && firstPaymentDate) {
          await recordPaymentForAccount({
            tx,
            userId: user.id,
            account: {
              ...account,
              customer: {
                id: createdCustomer.id,
              },
              product: {
                id: product!.id,
              },
            },
            amount: firstPaymentAmount,
            paymentDate: firstPaymentDate,
            method: firstPaymentMethod,
            notes: firstPaymentNotes,
            receiptPrefix,
          });
        }

        await completeIdempotencyKey(tx, claim.id, createdCustomer.id);
        return {
          customer: createdCustomer,
          accountId: account?.id ?? null,
          assignmentSmsIds: assignmentSmsId ? [assignmentSmsId] : [],
        };
      },
      {
        maxWait: 10_000,
        timeout: 30_000,
      }
    );

    customer = result.customer;
    accountId = result.accountId;
    assignmentSmsIds = result.assignmentSmsIds;
  } catch (error) {
    console.error("CREATE_CUSTOMER_ERROR", error);
    return {
      errors: {
        form: "Unable to create customer. Please check the details and try again.",
      },
    };
  }

  revalidatePath("/customers");
  if (accountId) {
    after(async () => {
      await dispatchDueSms().catch(() => console.error("SMS dispatch failed; inspect SMS queue."));
      await createAccountDocument({
        accountId,
        templateKey: LEGAL_TEMPLATE_KEYS.TERMS,
        type: "CUSTOMER_TERMS",
        createdBy: user.id,
        dedupeBase: `CUSTOMER_TERMS:${accountId}`,
      }).catch((error) => console.error("QUEUE_CUSTOMER_TERMS_ERROR", error));
    });
    revalidatePath("/accounts");
    revalidatePath("/products");
    revalidatePath(`/products/${productId}`);
    redirect(`/accounts/${accountId}`);
  }

  if (assignmentSmsIds.length) {
    after(() => dispatchDueSms(assignmentSmsIds.length, undefined, undefined, assignmentSmsIds)
      .catch(() => console.error("New customer staff alert dispatch failed; inspect the SMS queue.")));
  }

  redirect(`/customers/${customer.id}`);
}

export async function updateCustomer(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = cleanInput(formData.get("id"));

  const existingCustomer = await prisma.customer.findUnique({
    where: {
      id,
    },
  });

  if (!existingCustomer) {
    redirect("/customers?error=customer-not-found");
  }

  const canManageAllCustomers = hasPermission(
    user.role,
    user.permissions,
    UserPermission.MANAGE_CUSTOMERS
  );

  if (
    user.role === UserRole.STAFF &&
    existingCustomer.staffId !== user.staffId &&
    !canManageAllCustomers
  ) {
    throw new Error("Unauthorized");
  }

  const staffId = canManageAllCustomers
    ? await resolveStaffId(formData, user.role, user.staffId)
    : existingCustomer.staffId;

  if (existingCustomer.staffId !== staffId) {
    if (!canManageAllCustomers) {
      throw new Error("Unauthorized");
    }

    const adminPassword = cleanInput(formData.get("adminPassword"));

    if (!adminPassword) {
      redirect(`/customers/${id}/edit?error=admin-password-required`);
    }

    const adminUser = await prisma.user.findUnique({
      where: {
        id: user.id,
      },
      select: {
        password: true,
      },
    });

    const passwordValid = adminUser
      ? await bcrypt.compare(adminPassword, adminUser.password)
      : false;

    if (!passwordValid) {
      redirect(`/customers/${id}/edit?error=invalid-admin-password`);
    }
  }

  const customer = await prisma.customer.update({
    where: {
      id,
    },
    data: {
      fullName: cleanInput(formData.get("fullName")),
      phone: cleanInput(formData.get("phone")) || null,
      alternativePhone: cleanInput(formData.get("alternativePhone")) || null,
      email: cleanInput(formData.get("email")) || null,
      address: cleanInput(formData.get("address")) || null,
      nationalId: cleanInput(formData.get("nationalId")) || null,
      staffId,
    },
  });

  await logCustomerAudit({
    userId: user.id,
    action: "UPDATE_CUSTOMER",
    customerId: customer.id,
    oldValue: existingCustomer,
    newValue: customer,
  });

  if (existingCustomer.staffId !== staffId) {
    await logCustomerAudit({
      userId: user.id,
      action: "REASSIGN_CUSTOMER_STAFF",
      customerId: customer.id,
      oldValue: {
        oldStaffId: existingCustomer.staffId,
        customerId: customer.id,
        adminUserId: user.id,
      },
      newValue: {
        oldStaffId: existingCustomer.staffId,
        newStaffId: staffId,
        customerId: customer.id,
        adminUserId: user.id,
      },
    });

    const notificationIds = await prisma.$transaction(async (tx) => {
      const ids: string[] = [];
      const customerNotice = await queueCustomerStaffReassignmentSms(tx, {
        customerId: customer.id,
        staffId,
        userId: user.id,
      });
      if (customerNotice) ids.push(customerNotice);
      const staffNotice = await queueStaffCustomerAssignedSms(tx, {
        customerId: customer.id,
        staffId,
        userId: user.id,
      });
      if (staffNotice) ids.push(staffNotice);
      return ids;
    });
    if (notificationIds.length) {
      after(() => dispatchDueSms(notificationIds.length, undefined, undefined, notificationIds)
        .catch(() => console.error("Customer reassignment SMS dispatch failed; inspect the SMS queue.")));
    }
  }

  revalidatePath("/customers");
  revalidatePath(`/customers/${id}`);
  redirect(`/customers/${id}`);
}

export async function bulkReassignCustomers(formData: FormData): Promise<void> {
  const user = await requireUser();

  if (!hasPermission(user.role, user.permissions, UserPermission.MANAGE_CUSTOMERS)) {
    throw new Error("Unauthorized");
  }

  const customerIds = Array.from(
    new Set(formData.getAll("customerIds").map(cleanInput).filter(Boolean))
  );
  const newStaffId = cleanInput(formData.get("staffId"));
  const returnTo = cleanInput(formData.get("returnTo")) || "/customers";

  if (customerIds.length === 0) {
    redirect(`${returnTo}?error=no-selection`);
  }

  const newStaff = await prisma.staff.findFirst({
    where: {
      id: newStaffId,
      active: true,
    },
  });
  const customers = await prisma.customer.findMany({
    where: {
      id: {
        in: customerIds,
      },
    },
    select: {
      id: true,
      customerId: true,
      fullName: true,
      staffId: true,
    },
  });

  if (!newStaff) {
    redirect(`${returnTo}?error=invalid-staff`);
  }

  if (customers.length === 0) {
    redirect(`${returnTo}?error=no-selection`);
  }

  const reassignedCustomers = customers.filter((customer) => customer.staffId !== newStaff.id);
  const notificationIds = await prisma.$transaction(async (tx) => {
    await tx.customer.updateMany({
      where: {
        id: {
          in: customers.map((customer) => customer.id),
        },
      },
      data: {
        staffId: newStaff.id,
      },
    });

    await tx.auditLog.create({
      data: {
        userId: user.id,
        action: "BULK_REASSIGN_CUSTOMERS",
        entity: "Customer",
        entityId: `bulk:${customers.length}`,
        oldValue: JSON.stringify(
          customers.map((customer) => ({
            customerId: customer.id,
            oldStaffId: customer.staffId,
          }))
        ),
        newValue: JSON.stringify({
          customerIds: customers.map((customer) => customer.id),
          newStaffId: newStaff.id,
          adminUserId: user.id,
        }),
      },
    });
    const queuedIds: string[] = [];
    for (const customer of reassignedCustomers) {
      const customerNotice = await queueCustomerStaffReassignmentSms(tx, {
        customerId: customer.id,
        staffId: newStaff.id,
        userId: user.id,
      });
      if (customerNotice) queuedIds.push(customerNotice);
      const staffNotice = await queueStaffCustomerAssignedSms(tx, {
        customerId: customer.id,
        staffId: newStaff.id,
        userId: user.id,
      });
      if (staffNotice) queuedIds.push(staffNotice);
    }
    return queuedIds;
  });

  if (notificationIds.length) {
    after(() => dispatchDueSms(notificationIds.length, CUSTOMER_STAFF_REASSIGNED_TYPE, undefined, notificationIds)
      .catch(() => console.error("Bulk customer reassignment SMS dispatch failed; inspect the SMS queue.")));
  }

  revalidatePath("/customers");
  revalidatePath("/accounts");
  redirect(`${returnTo}?delegated=${customers.length}`);
}

export async function deleteCustomer(formData: FormData): Promise<void> {
  const user = await requireUser();

  const id = cleanInput(formData.get("id"));

  if (!hasPermission(user.role, user.permissions, UserPermission.MANAGE_CUSTOMERS)) {
    throw new Error("Unauthorized");
  }

  const customer = await prisma.customer.findUnique({
    where: {
      id,
    },
    include: {
      accounts: {
        include: {
          payments: true,
        },
      },
    },
  });

  if (!customer) {
    redirect("/customers?error=customer-not-found");
  }

  await verifyAdminDeleteConfirmation({
    formData,
    adminUserId: user.id,
    redirectPath: "/customers",
    requiresStrongConfirmation: customer.accounts.length > 0,
  });

  try {
    await prisma.$transaction(async (tx) => {
      const accountIds = customer.accounts.map((account) => account.id);

      await tx.auditLog.create({
        data: {
          userId: user.id,
          action: "DELETE_CUSTOMER",
          entity: "Customer",
          entityId: customer.id,
          oldValue: JSON.stringify(customer),
        },
      });

      if (accountIds.length > 0) {
        await tx.payment.deleteMany({
          where: {
            accountId: {
              in: accountIds,
            },
          },
        });

        await tx.customerAccount.deleteMany({
          where: {
            id: {
              in: accountIds,
            },
          },
        });
      }

      await tx.customer.delete({
        where: {
          id: customer.id,
        },
      });
    });
  } catch {
    redirect("/customers?error=customer-delete-blocked");
  }

  revalidatePath("/customers");
  redirect("/customers?deleted=customer");
}
