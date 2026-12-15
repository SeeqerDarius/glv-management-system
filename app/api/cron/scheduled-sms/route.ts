import {
  dispatchDueSms,
  MANUAL_BROADCAST_CUSTOMER_TYPE,
  MANUAL_BROADCAST_STAFF_TYPE,
} from "@/lib/sms-notifications";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(request: Request) {
  if (!process.env.CRON_SECRET || request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const [customers, staff] = await Promise.all([
      dispatchDueSms(100, MANUAL_BROADCAST_CUSTOMER_TYPE),
      dispatchDueSms(100, MANUAL_BROADCAST_STAFF_TYPE),
    ]);
    return Response.json({ ok: true, dispatch: { customers, staff } });
  } catch {
    console.error("Scheduled SMS run failed.");
    return Response.json({ error: "Scheduled SMS run failed." }, { status: 500 });
  }
}
