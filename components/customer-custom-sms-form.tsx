import { sendCustomCustomerSms } from "@/actions/customer-sms";
import { PlainSubmitButton } from "@/components/ui/plain-submit-button";

export function CustomerCustomSmsForm({
  customerId,
  idempotencyKey,
}: {
  customerId: string;
  idempotencyKey: string;
}) {
  return (
    <form action={sendCustomCustomerSms} className="mt-4 space-y-3">
      <input type="hidden" name="customerId" value={customerId} />
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <label className="block text-sm font-medium" htmlFor="customer-custom-sms-body">
        Message
      </label>
      <textarea
        id="customer-custom-sms-body"
        name="body"
        required
        maxLength={612}
        rows={4}
        placeholder="Write a message for this customer…"
        className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-gray-500">Plain SMS, up to 612 characters. Sending is recorded in the audit log.</p>
        <PlainSubmitButton
          pendingLabel="Queueing message"
          className="rounded-md bg-green-800 px-4 py-2 text-sm font-semibold text-white"
        >
          Send custom SMS
        </PlainSubmitButton>
      </div>
    </form>
  );
}
