import Link from "next/link";
import { randomUUID } from "node:crypto";
import { Download, MessageSquareText } from "lucide-react";
import { sendAccountStatementSms } from "@/actions/customer-statements";
import { Button } from "@/components/ui/button";
import { PlainSubmitButton } from "@/components/ui/plain-submit-button";

export function AccountStatementActions({
  accountId,
  canSendSms,
}: {
  accountId: string;
  canSendSms: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button asChild variant="outline" size="sm">
        <Link href={`/api/accounts/${encodeURIComponent(accountId)}/statement`}>
          <Download className="size-4" />
          Download statement PDF
        </Link>
      </Button>
      {canSendSms ? (
        <form action={sendAccountStatementSms}>
          <input type="hidden" name="accountId" value={accountId} />
          <input type="hidden" name="idempotencyKey" value={randomUUID()} />
          <PlainSubmitButton
            pendingLabel="Preparing statement"
            className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground transition hover:bg-primary/80"
          >
            <MessageSquareText className="size-4" />
            Send statement by SMS
          </PlainSubmitButton>
        </form>
      ) : null}
    </div>
  );
}
