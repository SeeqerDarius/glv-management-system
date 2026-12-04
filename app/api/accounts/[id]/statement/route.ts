import { UserPermission, UserRole } from "@prisma/client";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { hasPermission } from "@/lib/roles";
import { prisma } from "@/lib/prisma";
import { buildTextPdf } from "@/lib/simple-pdf";
import { accountStatementLines, safeStatementFilename } from "@/lib/account-statement";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  const isStaff = session.user.role === UserRole.STAFF;
  const canManageAll = hasPermission(
    session.user.role,
    session.user.permissions,
    UserPermission.MANAGE_ACCOUNTS,
  );
  if (isStaff && !canManageAll && !session.user.staffId) {
    return NextResponse.json({ error: "Account not found" }, { status: 404 });
  }
  const account = await prisma.customerAccount.findFirst({
    where: {
      id,
      ...(isStaff && !canManageAll && session.user.staffId
        ? { customer: { staffId: session.user.staffId } }
        : {}),
    },
    include: {
      customer: { select: { fullName: true, customerId: true } },
      product: { select: { name: true } },
      payments: {
        orderBy: [{ paymentDate: "asc" }, { createdAt: "asc" }],
        select: { paymentDate: true, receiptNo: true, amount: true, method: true },
      },
    },
  });
  if (!account) return NextResponse.json({ error: "Account not found" }, { status: 404 });

  const settings = await prisma.setting.findFirst({ select: { defaultCurrency: true } });
  const filename = safeStatementFilename(account.id);
  return new NextResponse(
    buildTextPdf("Customer Account Statement", accountStatementLines(account, settings?.defaultCurrency || "GHS")),
    {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    },
  );
}
