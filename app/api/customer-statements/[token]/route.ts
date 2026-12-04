import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { buildTextPdf } from "@/lib/simple-pdf";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const document = await prisma.customerDocument.findUnique({
    where: { publicToken: token },
    select: { type: true, title: true, content: true, id: true },
  });
  if (!document || document.type !== "ACCOUNT_STATEMENT") {
    return new Response("Statement not found", { status: 404 });
  }

  const safeId = document.id.slice(-8);
  return new NextResponse(
    buildTextPdf(document.title, document.content.split(/\r?\n/)),
    {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="GLV-Account-Statement-${safeId}.pdf"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    },
  );
}
