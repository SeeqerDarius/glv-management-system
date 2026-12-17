import { AccountStatus } from "@prisma/client";
import { collectionTargetForRange } from "@/lib/collection-targets";
import { getMonthlyStaffPerformanceReport } from "@/lib/monthly-staff-performance";
import { prisma } from "@/lib/prisma";
import { getSupportAuditEvents } from "@/lib/ai-audit-support";

export type SupportSource = { label: string; href: string };
export type SupportScope = {
  role: string;
  staffId: string | null;
  permissions: string[];
};

const BUSINESS_TIME_ZONE = "Africa/Accra";
const HOUR_MS = 60 * 60 * 1000;

function ghanaDateParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: BUSINESS_TIME_ZONE,
    year: "numeric",
    month: "numeric",
    day: "numeric",
  }).formatToParts(date);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return { year: value("year"), month: value("month"), day: value("day") };
}

function ghanaMidnightUtc(year: number, month: number, day: number) {
  // Ghana is UTC year-round, so midnight in Accra is 21:00 UTC on the prior day.
  return new Date(Date.UTC(year, month - 1, day) - 3 * HOUR_MS);
}

export function supportPeriodRange(period: string, now = new Date()) {
  const local = ghanaDateParts(now);
  const today = new Date(Date.UTC(local.year, local.month - 1, local.day));
  const weekday = today.getUTCDay();
  const monday = new Date(today);
  monday.setUTCDate(today.getUTCDate() + (weekday === 0 ? -6 : 1 - weekday));

  let start: Date;
  let endExclusive: Date;
  if (period === "today") {
    start = today;
    endExclusive = new Date(today);
    endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
  } else if (period === "this_week" || period === "last_week") {
    start = new Date(monday);
    if (period === "last_week") start.setUTCDate(start.getUTCDate() - 7);
    endExclusive = new Date(start);
    endExclusive.setUTCDate(endExclusive.getUTCDate() + 7);
    if (period === "this_week") {
      endExclusive = new Date(today);
      endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
    }
  } else if (period === "this_month" || period === "last_month") {
    const monthStart = new Date(Date.UTC(local.year, local.month - 1, 1));
    start = period === "last_month" ? new Date(Date.UTC(local.year, local.month - 2, 1)) : monthStart;
    endExclusive = period === "last_month"
      ? monthStart
      : new Date(Date.UTC(local.year, local.month - 1, local.day + 1));
  } else {
    throw new Error("Unsupported period");
  }

  const startDate = ghanaMidnightUtc(start.getUTCFullYear(), start.getUTCMonth() + 1, start.getUTCDate());
  const endDate = ghanaMidnightUtc(endExclusive.getUTCFullYear(), endExclusive.getUTCMonth() + 1, endExclusive.getUTCDate());
  return { start: startDate, endExclusive: endDate };
}

function periodLabel(period: string) {
  return ({
    today: "today",
    this_week: "this week to date",
    last_week: "last week",
    this_month: "this month to date",
    last_month: "last month",
  } as Record<string, string>)[period] ?? period;
}

function hasPermission(scope: SupportScope, ...permissions: string[]) {
  return scope.role === "SUPER_ADMIN" || permissions.some((permission) => scope.permissions.includes(permission));
}

export function supportCustomerWhere(scope: SupportScope, ...permissions: string[]) {
  if (scope.role === "SUPER_ADMIN" || (permissions.length > 0 && hasPermission(scope, ...permissions))) return {};
  return scope.staffId ? { staffId: scope.staffId } : { id: "__no_staff_profile__" };
}

function customerScope(scope: SupportScope, ...permissions: string[]) {
  return supportCustomerWhere(scope, ...permissions);
}

// Answer an exact customer ID lookup across all product accounts, including
// archived accounts. The account totals are the figures shown on the profile.
export async function getCustomerPaidTotal(customerId: string, scope: SupportScope) {
  const customer = await prisma.customer.findFirst({
    where: {
      ...customerScope(scope, "MANAGE_CUSTOMERS", "MANAGE_ACCOUNTS"),
      customerId: { equals: customerId, mode: "insensitive" },
    },
    select: {
      id: true,
      customerId: true,
      fullName: true,
      accounts: { select: { totalPaid: true } },
    },
  });
  if (!customer) return null;
  return {
    id: customer.id,
    customerId: customer.customerId,
    name: customer.fullName,
    accountCount: customer.accounts.length,
    totalPaid: Math.round(customer.accounts.reduce((sum, account) => sum + account.totalPaid, 0) * 100) / 100,
  };
}

export function paidTotalAccountNumber(message: string) {
  if (!/\b(paid|payments?|pay)\b/i.test(message) ||
      !/\b(total|how much|altogether|overall)\b/i.test(message) ||
      /\b(today|yesterday|week|month|year|since|between|during|last|this|on|before|after|from)\b/i.test(message)) return null;
  const matches = message.match(/\bGLV\/ACC\/[A-Z0-9-]+\/\d{2}\/\d+\b/gi);
  return matches?.length === 1 ? matches[0].toUpperCase() : null;
}

export async function getAccountPaidTotal(number: string, scope: SupportScope) {
  const account = await prisma.customerAccount.findFirst({
    where: {
      customer: customerScope(scope, "MANAGE_CUSTOMERS", "MANAGE_ACCOUNTS"),
      OR: [
        { accountNumber: { equals: number, mode: "insensitive" } },
        { numberAliases: { some: { number: { equals: number, mode: "insensitive" } } } },
      ],
    },
    select: {
      id: true, accountNumber: true, totalPaid: true, balance: true,
      product: { select: { name: true } },
      customer: { select: { fullName: true } },
    },
  });
  return account;
}

export async function getSupportAccountDetails(identifier: string, scope: SupportScope) {
  const account = await prisma.customerAccount.findFirst({
    where: {
      customer: customerScope(scope, "MANAGE_CUSTOMERS", "MANAGE_ACCOUNTS"),
      OR: [
        { id: identifier },
        { accountNumber: { equals: identifier, mode: "insensitive" } },
        { numberAliases: { some: { number: { equals: identifier, mode: "insensitive" } } } },
      ],
    },
    select: {
      id: true, accountNumber: true, status: true, deliveryStatus: true,
      targetAmount: true, totalPaid: true, balance: true,
      product: { select: { name: true } },
      customer: { select: { fullName: true, customerId: true } },
    },
  });
  return account;
}

export function canLookupSupportStaff(scope: SupportScope) {
  return hasPermission(scope, "VIEW_STAFF");
}

export async function getSupportStaffDetails(identifier: string, scope: SupportScope) {
  if (!/^c[a-z0-9]{24}$/.test(identifier) || !canLookupSupportStaff(scope)) return null;
  return prisma.staff.findUnique({
    where: { id: identifier },
    select: { id: true, code: true, fullName: true, active: true },
  });
}

export async function getSupportCustomerById(identifier: string, scope: SupportScope) {
  if (!/^c[a-z0-9]{24}$/.test(identifier)) return null;
  return prisma.customer.findFirst({
    where: { id: identifier, ...customerScope(scope, "MANAGE_CUSTOMERS", "MANAGE_ACCOUNTS") },
    select: { id: true, customerId: true, fullName: true, _count: { select: { accounts: true } } },
  });
}

export function paidTotalCustomerId(message: string) {
  // Only handle unqualified lifetime totals. Period questions need a payment query.
  if (!/\b(paid|payments?|pay)\b/i.test(message) ||
      !/\b(total|how much|altogether|overall)\b/i.test(message) ||
      /\b(today|yesterday|week|month|year|since|between|during|last|this|on|before|after|from)\b/i.test(message)) return null;
  const ids = message.match(/\b[A-Z][A-Z0-9]*\/[A-Z][A-Z0-9]*\/\d{2,4}\/\d+\b/gi);
  return ids?.length === 1 ? ids[0].toUpperCase() : null;
}

export async function searchCustomerAccounts(identifier: string, scope: SupportScope) {
  const value = identifier.trim().slice(0, 120);
  if (value.length < 2) return { results: [], sources: [] as SupportSource[] };

  const customers = await prisma.customer.findMany({
    where: {
      ...customerScope(scope, "MANAGE_CUSTOMERS", "MANAGE_ACCOUNTS"),
      OR: [
        { customerId: { equals: value, mode: "insensitive" } },
        { fullName: { contains: value, mode: "insensitive" } },
      ],
    },
    take: 5,
    orderBy: { fullName: "asc" },
    select: {
      id: true,
      customerId: true,
      fullName: true,
      accounts: {
        orderBy: { createdAt: "desc" },
        take: 12,
        select: {
          id: true,
          status: true,
          deliveryStatus: true,
          targetAmount: true,
          totalPaid: true,
          balance: true,
          startDate: true,
          product: { select: { name: true } },
          payments: {
            orderBy: { paymentDate: "desc" },
            take: 3,
            select: { amount: true, paymentDate: true, receiptNo: true },
          },
        },
      },
    },
  });

  return {
    results: customers.map((customer) => ({
      customerId: customer.customerId,
      customerName: customer.fullName,
      accounts: customer.accounts.map((account) => ({
        accountId: account.id,
        product: account.product.name,
        status: account.status,
        deliveryStatus: account.deliveryStatus,
        target: account.targetAmount,
        paid: account.totalPaid,
        balance: account.balance,
        startDate: account.startDate.toISOString().slice(0, 10),
        recentPayments: account.payments.map((payment) => ({
          amount: payment.amount,
          date: payment.paymentDate.toISOString().slice(0, 10),
          receiptNo: payment.receiptNo,
        })),
      })),
    })),
    sources: customers.map((customer) => ({
      label: `${customer.customerId} account profile`,
      href: `/customers/${customer.id}`,
    })),
  };
}

export async function getCollectionSummary(
  period: string,
  basis: string,
  scope: SupportScope,
) {
  if (!["today", "this_week", "last_week", "this_month", "last_month"].includes(period)) {
    throw new Error("Unsupported period");
  }
  if (!["recorded_customer_payments", "staff_deposits"].includes(basis)) {
    throw new Error("Unsupported collection basis");
  }
  const { start, endExclusive } = supportPeriodRange(period);
  const canViewAllCollections = hasPermission(scope, "VIEW_REPORTS", "MANAGE_PAYMENTS");
  const staff = scope.staffId
    ? await prisma.staff.findMany({
        where: canViewAllCollections ? {} : { id: scope.staffId },
        orderBy: { code: "asc" },
        select: { id: true, code: true, fullName: true },
      })
    : [];

  const assignedAccounts = scope.staffId || canViewAllCollections
    ? await prisma.customerAccount.findMany({
        where: {
          customer: canViewAllCollections ? {} : { staffId: scope.staffId || "__no_staff_profile__" },
          status: { notIn: [AccountStatus.CANCELLED, AccountStatus.CLOSED] },
          startDate: { lt: endExclusive },
          balance: { gt: 0 },
        },
        select: { status: true, startDate: true, balance: true, dailyAmount: true, customer: { select: { staffId: true } } },
      })
    : [];
  const targetByStaff = new Map<string, number>();
  for (const member of staff) {
    targetByStaff.set(member.id, collectionTargetForRange(
      assignedAccounts.filter((account) => account.customer.staffId === member.id),
      start,
      new Date(endExclusive.getTime() - 1),
    ));
  }

  const byStaff = new Map(staff.map((member) => [member.id, 0]));
  if (basis === "staff_deposits") {
    const deposits = await prisma.staffDeposit.groupBy({
      by: ["staffId"],
      where: {
        depositDate: { gte: start, lt: endExclusive },
        ...(canViewAllCollections ? {} : { staffId: scope.staffId || "__no_staff_profile__" }),
      },
      _sum: { amount: true },
    });
    for (const row of deposits) byStaff.set(row.staffId, row._sum.amount ?? 0);
  } else {
    const groupedPayments = await prisma.payment.groupBy({
      by: ["accountId"],
      where: {
        paymentDate: { gte: start, lt: endExclusive },
        account: { customer: canViewAllCollections ? {} : { staffId: scope.staffId || "__no_staff_profile__" } },
      },
      _sum: { amount: true },
    });
    const accountIds = groupedPayments.map((row) => row.accountId);
    const owners = accountIds.length
      ? await prisma.customerAccount.findMany({
          where: { id: { in: accountIds } },
          select: { id: true, customer: { select: { staffId: true } } },
        })
      : [];
    const staffByAccount = new Map(owners.map((account) => [account.id, account.customer.staffId]));
    for (const row of groupedPayments) {
      const ownerStaffId = staffByAccount.get(row.accountId);
      if (ownerStaffId) byStaff.set(ownerStaffId, (byStaff.get(ownerStaffId) ?? 0) + (row._sum.amount ?? 0));
    }
  }

  const rows = staff.map((member) => ({
    staffCode: member.code,
    staffName: member.fullName,
    amount: byStaff.get(member.id) ?? 0,
    collectionTarget: targetByStaff.get(member.id) ?? 0,
  }));
  const total = rows.reduce((sum, row) => sum + row.amount, 0);
  const label = basis === "staff_deposits" ? "staff deposits" : "recorded customer payments";
  return {
    period: periodLabel(period),
    basis: label,
    start: start.toISOString(),
    endExclusive: endExclusive.toISOString(),
    total,
    rows,
    note: "Recorded customer payments and staff deposits are separate measures. The target is the expected daily collection across assigned unfinished accounts, excluding Closed and Cancelled accounts, for the selected dates.",
    sources: [{ label: "Reports", href: "/reports" }, { label: "Payments", href: "/payments" }],
  };
}

export async function getPortfolioSummary(scope: SupportScope) {
  const where = { customer: customerScope(scope, "MANAGE_ACCOUNTS", "MANAGE_CUSTOMERS") };
  const [statusGroups, count] = await Promise.all([
    prisma.customerAccount.groupBy({
      by: ["status"],
      where,
      _count: { _all: true },
      _sum: { balance: true },
    }),
    prisma.customer.count({ where: customerScope(scope, "MANAGE_ACCOUNTS", "MANAGE_CUSTOMERS") }),
  ]);
  const byStatus = statusGroups.map((group) => ({
    status: group.status,
    accounts: group._count._all,
    balance: Number(group._sum.balance ?? 0),
  }));
  return {
    customers: count,
    totalAccounts: byStatus.reduce((sum, item) => sum + item.accounts, 0),
    outstandingBalance: byStatus.reduce((sum, item) => sum + item.balance, 0),
    byStatus,
    sources: [{ label: "Accounts", href: "/accounts" }, { label: "Customers", href: "/customers" }],
  };
}

export async function getNewCustomerSummary(period: string, scope: SupportScope) {
  if (!["today", "this_week", "last_week", "this_month", "last_month"].includes(period)) {
    throw new Error("Unsupported customer reporting period");
  }
  const { start, endExclusive } = supportPeriodRange(period);
  const count = await prisma.customer.count({
    where: {
      ...customerScope(scope, "MANAGE_CUSTOMERS"),
      createdAt: { gte: start, lt: endExclusive },
    },
  });
  return {
    period: periodLabel(period),
    newCustomers: count,
    measure: "Customer records created during the selected period",
    ...(!hasPermission(scope, "MANAGE_CUSTOMERS") ? { scope: "Customers assigned to the signed-in staff member" } : {}),
    sources: [{ label: "Customers", href: "/customers" }],
  };
}

export async function getBusinessSnapshot(period: string, scope: SupportScope) {
  if (!["today", "this_week", "last_week", "this_month", "last_month"].includes(period)) {
    throw new Error("Unsupported business snapshot period");
  }
  const [growth, collections, deposits, portfolio] = await Promise.all([
    getNewCustomerSummary(period, scope),
    getCollectionSummary(period, "recorded_customer_payments", scope),
    getCollectionSummary(period, "staff_deposits", scope),
    getPortfolioSummary(scope),
  ]);
  const collectionTarget = collections.rows.reduce((sum, row) => sum + row.collectionTarget, 0);
  return {
    period: periodLabel(period),
    newCustomers: growth.newCustomers,
    recordedCustomerPayments: collections.total,
    staffDeposits: deposits.total,
    depositVariance: collections.total - deposits.total,
    collectionTarget,
    collectionTargetAttainmentPercent: collectionTarget > 0
      ? collections.total / collectionTarget * 100
      : null,
    currentPortfolio: {
      customers: portfolio.customers,
      accounts: portfolio.totalAccounts,
      outstandingBalance: portfolio.outstandingBalance,
      byStatus: portfolio.byStatus,
    },
    note: "Customer and account status totals are current snapshots, not historical counts for the selected period. Recorded customer payments and staff deposits are separate measures. The target is expected collections on assigned unfinished accounts, excluding Closed and Cancelled accounts.",
    sources: [
      { label: "Reports", href: "/reports" },
      { label: "Customers", href: "/customers" },
      { label: "Accounts", href: "/accounts" },
    ],
  };
}

export async function getMonthlyPerformance(month: string, scope: SupportScope) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error("Month must use YYYY-MM format");
  const canViewAllStaffPerformance = hasPermission(scope, "VIEW_REPORTS");
  if (!canViewAllStaffPerformance && !scope.staffId) {
    return { rows: [], note: "No staff profile is linked to this login.", sources: [] as SupportSource[] };
  }
  const [year, monthNumber] = month.split("-").map(Number);
  const report = await getMonthlyStaffPerformanceReport(new Date(year, monthNumber - 1, 1), canViewAllStaffPerformance ? undefined : scope.staffId!);
  const rows = report.rows.map((row) => ({
    staffCode: row.staffCode,
    staffName: row.staffName,
    monthlyDeposits: row.monthlyDeposits,
    monthlyTarget: row.monthlyTarget,
    targetAttainmentPercent: row.monthlyTarget > 0 ? row.monthlyDeposits / row.monthlyTarget * 100 : null,
    activeAccounts: row.activeAccounts,
    newActiveAccounts: row.newActiveAccounts,
    ...(canViewAllStaffPerformance ? { rank: row.rank } : {}),
  }));
  return {
    month,
    rows,
    rankBasis: "current active account count; ties share rank",
    note: "Monthly deposits are compared with the target for assigned unfinished accounts except Closed and Cancelled. Historical active-account counts are reconstructed from current account status because status history is not stored.",
    sources: [{ label: "Reports", href: "/reports#staff-performance" }],
  };
}

export async function runSupportTool(name: string, rawArguments: unknown, scope: SupportScope) {
  if (!rawArguments || typeof rawArguments !== "object" || Array.isArray(rawArguments)) {
    throw new Error("Invalid tool arguments");
  }
  const args = rawArguments as Record<string, unknown>;
  if (name === "get_audit_events") {
    if ((args.action !== undefined && typeof args.action !== "string") ||
        (args.day !== undefined && typeof args.day !== "string") ||
        (args.time !== undefined && typeof args.time !== "string") ||
        (args.identifier !== undefined && typeof args.identifier !== "string")) throw new Error("Invalid audit filters");
    return getSupportAuditEvents({
      action: args.action as string | undefined, day: args.day as string | undefined,
      time: args.time as string | undefined,
      ids: typeof args.identifier === "string" ? [args.identifier.toLowerCase()] : [],
    }, scope);
  }
  if (name === "search_customer_accounts") {
    if (typeof args.identifier !== "string") throw new Error("Customer identifier required");
    return searchCustomerAccounts(args.identifier, scope);
  }
  if (name === "get_collection_summary") {
    if (typeof args.period !== "string" || typeof args.basis !== "string") {
      throw new Error("Period and basis are required");
    }
    return getCollectionSummary(args.period, args.basis, scope);
  }
  if (name === "get_new_customer_summary") {
    if (typeof args.period !== "string") throw new Error("Period is required");
    return getNewCustomerSummary(args.period, scope);
  }
  if (name === "get_business_snapshot") {
    if (typeof args.period !== "string") throw new Error("Period is required");
    return getBusinessSnapshot(args.period, scope);
  }
  if (name === "get_portfolio_summary") return getPortfolioSummary(scope);
  if (name === "get_monthly_staff_performance") {
    if (typeof args.month !== "string") throw new Error("Month is required");
    return getMonthlyPerformance(args.month, scope);
  }
  throw new Error("Unsupported support tool");
}
