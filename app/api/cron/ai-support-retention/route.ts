import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request) {
  if (
    !process.env.CRON_SECRET ||
    request.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`
  ) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await prisma.aiSupportConversation.deleteMany({
      where: { expiresAt: { lt: new Date() } },
    });
    return Response.json({ ok: true, deletedConversations: result.count });
  } catch {
    console.error("AI support retention cleanup failed.");
    return Response.json({ error: "AI support cleanup failed." }, { status: 500 });
  }
}
