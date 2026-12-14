"use server";

import { after } from "next/server";
import { UserPermission } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { hasPermission } from "@/lib/roles";
import { smsProviderConfigured } from "@/lib/sms-provider";
import {
  CUSTOMER_CUSTOM_MESSAGE_TYPE,
  dispatchDueSms,
  queueCustomCustomerSms,
} from "@/lib/sms-notifications";

export async function sendCustomCustomerSms(formData: FormData) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId || !hasPermission(session.user.role, session.user.permissions, UserPermission.MANAGE_CUSTOMERS)) throw new Error("Unauthorized");

  const customerId = String(formData.get("customerId") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();
  const idempotencyKey = String(formData.get("idempotencyKey") ?? "").trim();
  if (!customerId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idempotencyKey)) {
    redirect(`/customers/${encodeURIComponent(customerId)}?sms=invalid`);
  }
  if (!body || body.length > 612) redirect(`/customers/${customerId}?sms=invalid`);
  if (!smsProviderConfigured()) redirect(`/customers/${customerId}?sms=provider`);

  const result = await prisma.$transaction((tx) => queueCustomCustomerSms(tx, {
    customerId,
    body,
    idempotencyKey,
    userId,
  }));
  if (!result.queued) {
    if ("reason" in result) {
      const status = result.reason === "sms-paused" ? "paused"
        : result.reason === "invalid-phone" ? "phone" : "not-found";
      redirect(`/customers/${customerId}?sms=${status}`);
    }
    if (result.duplicate) redirect(`/customers/${customerId}?sms=duplicate`);
    redirect(`/customers/${customerId}?sms=failed`);
  }

  const notificationId = result.notificationId;
  if (!notificationId) redirect(`/customers/${customerId}?sms=failed`);
  after(() => dispatchDueSms(1, CUSTOMER_CUSTOM_MESSAGE_TYPE, notificationId)
    .catch(() => console.error("Custom customer SMS dispatch failed; inspect the SMS queue.")));
  revalidatePath(`/customers/${customerId}`);
  revalidatePath("/settings/sms");
  redirect(`/customers/${customerId}?sms=queued`);
}
