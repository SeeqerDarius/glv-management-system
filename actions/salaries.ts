"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { dispatchDueSms, queueSalarySms } from "@/lib/sms-notifications";
import { auth } from "@/lib/auth";
import { verifyAdminDeleteConfirmation } from "@/lib/admin-delete";
import { prisma } from "@/lib/prisma";
import { isSuperAdminRole } from "@/lib/roles";
import { recordReversibleAction } from "@/lib/undo";
import { formatMoney } from "@/lib/accounts";
import { isFutureDate } from "@/lib/date-rules";
import { isFutureSalaryMonth, parseSalaryMonth } from "@/lib/salary-periods";

async function requireAdmin() {
  const session = await auth();
  if (!session?.user?.id || !isSuperAdminRole(session.user.role)) {
    throw new Error("Unauthorized");
  }
  return { id: session.user.id };
}

function clean(value: FormDataEntryValue | null) {
  return String(value ?? "").trim();
}

export async function recordStaffSalary(formData: FormData): Promise<void> {
  const user = await requireAdmin();
  const returnToBusiness = clean(formData.get("returnTo")) === "business";
  const target = returnToBusiness ? "/business" : "/reports";
  const anchor = returnToBusiness ? "#payroll" : "#salary-tracking";
  const staffId = clean(formData.get("staffId"));
  const amount = Number(clean(formData.get("amount")));
  const dateValue = clean(formData.get("paymentDate"));
  const paymentDate = new Date(`${dateValue}T00:00:00`);
  const salaryMonthValue = clean(formData.get("salaryMonth"));
  const salaryMonth = parseSalaryMonth(salaryMonthValue);
  const notes = clean(formData.get("notes"));

  if (!staffId) redirect(`${target}?salaryError=missing-staff${anchor}`);
  if (!Number.isFinite(amount) || amount <= 0) {
    redirect(`${target}?salaryError=invalid-amount${anchor}`);
  }
  if (!dateValue || Number.isNaN(paymentDate.getTime())) {
    redirect(`${target}?salaryError=invalid-date${anchor}`);
  }
  if (isFutureDate(paymentDate)) {
    redirect(`${target}?salaryError=future-date${anchor}`);
  }
  if (!salaryMonth) {
    redirect(`${target}?salaryError=invalid-salary-month${anchor}`);
  }
  if (isFutureSalaryMonth(salaryMonth)) {
    redirect(`${target}?salaryError=future-salary-month${anchor}`);
  }

  const staff = await prisma.staff.findUnique({ where: { id: staffId } });
  if (!staff) redirect(`${target}?salaryError=missing-staff${anchor}`);

  await prisma.$transaction(async (tx) => {
    const payment = await tx.staffSalaryPayment.create({
      data: {
        staffId: staff.id,
        amount,
        paymentDate,
        salaryMonth,
        notes: notes || null,
        paidBy: user.id,
      },
    });
    await queueSalarySms(tx, payment.id);
    await tx.auditLog.create({
      data: {
        userId: user.id,
        action: "RECORD_STAFF_SALARY",
        entity: "StaffSalaryPayment",
        entityId: payment.id,
        newValue: JSON.stringify({
          paymentId: payment.id,
          staffId: staff.id,
          amount,
          paymentDate,
          salaryMonth,
          notes: notes || null,
        }),
      },
    });
  });

  after(() => dispatchDueSms().catch(() => console.error("SMS dispatch failed; inspect SMS queue.")));
  revalidatePath("/reports");
  revalidatePath("/business");
  revalidatePath("/dashboard");
  redirect(`${target}?${returnToBusiness ? "saved=salary" : "salaryRecorded=1"}${anchor}`);
}

export async function deleteStaffSalary(formData: FormData): Promise<void> {
  const user = await requireAdmin();
  const id = clean(formData.get("id"));
  const payment = await prisma.staffSalaryPayment.findUnique({
    where: { id },
    include: { staff: true },
  });
  if (!payment) redirect("/reports?salaryError=not-found#salary-tracking");

  await verifyAdminDeleteConfirmation({
    formData,
    adminUserId: user.id,
    redirectPath: "/reports",
    requiresStrongConfirmation: true,
  });

  await prisma.$transaction(async (tx) => {
    await tx.auditLog.create({
      data: {
        userId: user.id,
        action: "DELETE_STAFF_SALARY",
        entity: "StaffSalaryPayment",
        entityId: payment.id,
        oldValue: JSON.stringify(payment),
      },
    });
    await recordReversibleAction(tx, {
      action: "DELETE_STAFF_SALARY",
      entity: "StaffSalaryPayment",
      entityId: payment.id,
      performedBy: user.id,
      summary: `Deleted ${payment.staff.code}'s salary payment of ${formatMoney(payment.amount)}.`,
      payload: {
        salary: {
          id: payment.id,
          staffId: payment.staffId,
          amount: payment.amount,
          paymentDate: payment.paymentDate,
          salaryMonth: payment.salaryMonth,
          notes: payment.notes,
          paidBy: payment.paidBy,
          createdAt: payment.createdAt,
        },
      },
    });

    await tx.staffSalaryPayment.delete({ where: { id: payment.id } });
  });

  revalidatePath("/reports");
  revalidatePath("/dashboard");
  redirect("/reports?salaryDeleted=1#salary-tracking");
}
