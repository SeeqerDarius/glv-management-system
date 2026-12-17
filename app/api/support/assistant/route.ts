import { NextResponse } from "next/server";
import {
  AiSupportError,
  requestSupportReply,
  supportSystemPrompt,
  type SupportMessage,
  type SupportSource,
} from "@/lib/ai-support";
import { getAccountPaidTotal, getCustomerPaidTotal, getSupportAccountDetails, getSupportCustomerById, getSupportStaffDetails, paidTotalAccountNumber, paidTotalCustomerId, runSupportTool, type SupportScope } from "@/lib/ai-support-data";
import { supportAccountIdentifier } from "@/lib/ai-account-lookup";
import { pastedAuditQuery } from "@/lib/ai-audit-query";
import { formatAuditAnswer, getSupportAuditEvents } from "@/lib/ai-audit-support";
import { auth } from "@/lib/auth";
import { normalizeOwnerRole } from "@/lib/owner";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const RETENTION_DAYS = 90;
const MAX_MESSAGE_LENGTH = 2000;

function addRetentionDays(date: Date) {
  const result = new Date(date);
  result.setDate(result.getDate() + RETENTION_DAYS);
  return result;
}

async function authenticatedUser() {
  const session = await auth();
  if (!session?.user?.id) return null;
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      permissions: true,
      staffId: true,
    },
  });
  if (!user) return null;
  return { ...user, role: normalizeOwnerRole(user.email, user.role) };
}

async function expireOldConversations() {
  await prisma.aiSupportConversation.deleteMany({
    where: { expiresAt: { lt: new Date() } },
  });
}

export async function GET() {
  const user = await authenticatedUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  await expireOldConversations();
  const conversation = await prisma.aiSupportConversation.findUnique({
    where: { userId: user.id },
    select: {
      updatedAt: true,
      messages: {
        orderBy: { createdAt: "desc" },
        take: 40,
        select: { role: true, content: true, sources: true, createdAt: true },
      },
    },
  });
  const messages = (conversation?.messages ?? []).reverse().map((message) => ({
    role: message.role === "assistant" ? "assistant" : "user",
    content: message.content,
    sources: Array.isArray(message.sources) ? message.sources as SupportSource[] : [],
    createdAt: message.createdAt.toISOString(),
  }));
  return NextResponse.json({ messages, updatedAt: conversation?.updatedAt.toISOString() ?? null });
}

export async function POST(request: Request) {
  const user = await authenticatedUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => null)) as { message?: unknown } | null;
  const message = typeof body?.message === "string" ? body.message.trim().slice(0, MAX_MESSAGE_LENGTH) : "";
  if (!message) {
    return NextResponse.json({ error: "Send a question for AI Support." }, { status: 400 });
  }

  await expireOldConversations();
  const now = new Date();
  const existingConversation = await prisma.aiSupportConversation.findUnique({
    where: { userId: user.id },
    select: { id: true },
  });
  const previous = existingConversation
    ? await prisma.aiSupportMessage.findMany({
        where: { conversationId: existingConversation.id },
        orderBy: { createdAt: "desc" },
        take: 10,
        select: { role: true, content: true },
      })
    : [];
  const messages: SupportMessage[] = [
    ...previous.reverse().map((item) => ({
      role: item.role === "assistant" ? "assistant" as const : "user" as const,
      content: item.content,
    })),
    { role: "user", content: message },
  ];

  const settings = await prisma.setting.findFirst({
    select: {
      defaultCurrency: true,
      procurementThresholdPercent: true,
      paymentEditWindowHours: true,
      smsNotificationsEnabled: true,
    },
  }).catch(() => null);
  const role = user.role;
  const roleLabel = role === "SUPER_ADMIN" ? "Super Admin" : role === "ADMIN" ? "Admin" : "Staff";
  const systemPrompt = supportSystemPrompt({
    role,
    roleLabel,
    userName: user.name || "GLV User",
    permissions: user.permissions,
    currency: settings?.defaultCurrency || "GHS",
    procurementThresholdPercent: settings?.procurementThresholdPercent ?? 70,
    paymentEditWindowHours: settings?.paymentEditWindowHours ?? 3,
    smsEnabled: settings?.smsNotificationsEnabled ?? false,
    businessDate: new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Accra",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(now),
  });
  const scope: SupportScope = {
    role,
    staffId: user.staffId,
    permissions: user.permissions,
  };

  try {
    const auditQuery = pastedAuditQuery(message);
    const customerId = paidTotalCustomerId(message);
    const accountNumber = paidTotalAccountNumber(message);
    const accountIdentifier = supportAccountIdentifier(message);
    const result = auditQuery ? await (async () => {
      const audit = await getSupportAuditEvents(auditQuery, scope);
      return { reply: formatAuditAnswer(audit), sources: audit.sources };
    })() : accountNumber ? await (async () => {
      const account = await getAccountPaidTotal(accountNumber, scope);
      if (!account) return { reply: "I couldn't find that account in your accessible records. Check the account number or ask an admin about access.", sources: [] };
      const currency = settings?.defaultCurrency || "GHS";
      const amount = account.totalPaid.toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      return {
        reply: `${account.customer.fullName} has paid ${currency} ${amount} on ${account.product.name} (${account.accountNumber}).`,
        sources: [{ label: "Account details", href: `/accounts/${account.id}` }],
      };
    })() : customerId ? await (async () => {
      const customer = await getCustomerPaidTotal(customerId, scope);
      if (!customer) return { reply: "I couldn't find that customer in your accessible records. Check the customer ID or ask an admin about access.", sources: [] };
      const currency = settings?.defaultCurrency || "GHS";
      const amount = customer.totalPaid.toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      return {
        reply: `${customer.name} (${customer.customerId}) has paid ${currency} ${amount} in total across ${customer.accountCount} ${customer.accountCount === 1 ? "account" : "accounts"}.`,
        sources: [{ label: "Customer profile", href: `/customers/${customer.id}` }],
      };
    })() : accountIdentifier ? await (async () => {
      const account = await getSupportAccountDetails(accountIdentifier, scope);
      if (!account) {
        const staff = await getSupportStaffDetails(accountIdentifier, scope);
        if (staff) return {
          reply: `This ID belongs to the staff profile for ${staff.fullName} (${staff.code}). The profile is ${staff.active ? "active" : "inactive"}.`,
          sources: [{ label: "Staff profile", href: `/staff/${staff.id}` }],
        };
        const customer = await getSupportCustomerById(accountIdentifier, scope);
        if (customer) return {
          reply: `This ID belongs to ${customer.fullName} (${customer.customerId}). Their profile has ${customer._count.accounts} product account(s).`,
          sources: [{ label: "Customer profile", href: `/customers/${customer.id}` }],
        };
        return { reply: "I couldn't find an accessible account, staff or customer profile for that ID. Check the ID or ask an admin about access.", sources: [] };
      }
      const money = (value: number) => `${settings?.defaultCurrency || "GHS"} ${value.toLocaleString("en-GH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      return {
        reply: `Account ${account.accountNumber} belongs to ${account.customer.fullName} (${account.customer.customerId}) for ${account.product.name}. Status: ${account.status}. Paid: ${money(account.totalPaid)} of ${money(account.targetAmount)}. Balance: ${money(account.balance)}. Delivery: ${account.deliveryStatus}.`,
        sources: [{ label: "Account details", href: `/accounts/${account.id}` }],
      };
    })() : await requestSupportReply({
      systemPrompt,
      messages,
      runTool: async (name, args) => {
        const output = await runSupportTool(name, args, scope) as { sources?: SupportSource[]; [key: string]: unknown };
        const { sources = [], ...data } = output;
        return {
          data: { ...data, asOf: new Date().toISOString(), timeZone: "Africa/Accra" },
          sources,
        };
      },
    });
    const createdAt = new Date();
    await prisma.$transaction(async (transaction) => {
      const conversation = await transaction.aiSupportConversation.upsert({
        where: { userId: user.id },
        create: { userId: user.id, expiresAt: addRetentionDays(createdAt) },
        update: { expiresAt: addRetentionDays(createdAt) },
        select: { id: true },
      });
      await transaction.aiSupportMessage.create({
        data: { conversationId: conversation.id, role: "user", content: message },
      });
      await transaction.aiSupportMessage.create({
        data: {
          conversationId: conversation.id,
          role: "assistant",
          content: result.reply,
          sources: result.sources,
        },
      });
    });
    return NextResponse.json({
      reply: result.reply,
      sources: result.sources,
      asOf: createdAt.toISOString(),
    });
  } catch (error) {
    if (error instanceof AiSupportError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("AI_SUPPORT_UNEXPECTED_ERROR", error);
    return NextResponse.json(
      { error: "AI Support could not prepare a response. Try again shortly." },
      { status: 502 },
    );
  }
}
