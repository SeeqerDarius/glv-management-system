"use client";

import { useActionState, useState } from "react";
import { sendSmsBroadcast, type SmsBroadcastState } from "@/actions/sms";
import { appendSmsSupportFooter } from "@/lib/sms-message";
import { formatGhanaScheduledAt, parseGhanaScheduledAt } from "@/lib/sms-schedule";
import { PlainSubmitButton } from "@/components/ui/plain-submit-button";

const initialState: SmsBroadcastState = { status: "idle", message: "" };

export function SmsBroadcastForm({
  customerCount,
  staffCount,
  smsEnabled,
  providerConfigured,
}: {
  customerCount: number;
  staffCount: number;
  smsEnabled: boolean;
  providerConfigured: boolean;
}) {
  const [state, formAction, pending] = useActionState(sendSmsBroadcast, initialState);
  const [audience, setAudience] = useState<"customers" | "staff">("customers");
  const [message, setMessage] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [batchId, setBatchId] = useState("");
  const [sendWhen, setSendWhen] = useState<"now" | "later">("now");
  const [scheduledAt, setScheduledAt] = useState("");
  const count = audience === "customers" ? customerCount : staffCount;
  const finalMessage = appendSmsSupportFooter(message);
  const scheduledDate = sendWhen === "later" ? parseGhanaScheduledAt(scheduledAt) : null;

  function reviewBroadcast() {
    if (!message.trim() || !count || finalMessage.length > 612 || !smsEnabled || !providerConfigured) return;
    if (sendWhen === "later" && !scheduledDate) return;
    setBatchId(crypto.randomUUID());
    setReviewing(true);
  }

  return <section className="space-y-4 rounded-lg border bg-white p-4">
    <div>
      <h2 className="text-lg font-semibold">Manual broadcast</h2>
      <p className="mt-1 text-sm text-gray-600">Write one message for all eligible customers or active staff. The support number is added automatically.</p>
    </div>

    <div className="flex flex-wrap gap-2" role="group" aria-label="Broadcast audience">
      {(["customers", "staff"] as const).map((option) => <button
        key={option}
        type="button"
        aria-pressed={audience === option}
        onClick={() => { setAudience(option); setReviewing(false); }}
        className={`rounded-md border px-4 py-2 text-sm font-medium ${audience === option ? "border-green-800 bg-green-800 text-white" : "border-gray-300 text-gray-700 hover:bg-gray-50"}`}
      >{option === "customers" ? `Customers (${customerCount})` : `Active staff (${staffCount})`}</button>)}
    </div>

    <p className="text-sm text-gray-600">
      {audience === "customers"
        ? "Customer messages go to each customer’s valid primary phone number. Alternative numbers are not used."
        : "Staff messages go to active staff members with a valid phone number."}
      {` ${count} eligible recipient${count === 1 ? "" : "s"}.`}
    </p>

    <fieldset className="space-y-3 rounded-lg border p-3">
      <legend className="px-1 text-sm font-medium">When should it be sent?</legend>
      <label className="flex items-center gap-2 text-sm">
        <input type="radio" name="sendWhen" value="now" checked={sendWhen === "now"} onChange={() => { setSendWhen("now"); setReviewing(false); }} />
        <span>Send now</span>
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="radio" name="sendWhen" value="later" checked={sendWhen === "later"} onChange={() => { setSendWhen("later"); setReviewing(false); }} />
        <span>Schedule for a date and time</span>
      </label>
      {sendWhen === "later" && <div className="space-y-1 pl-6">
        <label htmlFor="broadcast-scheduled-at" className="text-sm font-medium">Send at (Ghana time)</label>
        <input
          id="broadcast-scheduled-at"
          type="datetime-local"
          name="scheduledAt"
          value={scheduledAt}
          onChange={(event) => { setScheduledAt(event.target.value); setReviewing(false); }}
          required
          className="block w-full max-w-sm rounded-md border border-gray-300 px-3 py-2 outline-none focus:border-green-700 focus:ring-2 focus:ring-green-100"
        />
        <p className="text-xs text-gray-500">The queue checks scheduled broadcasts every five minutes, so delivery begins at or shortly after this time.</p>
      </div>}
    </fieldset>

    {!smsEnabled && <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">SMS is paused. Enable it in Notifications &gt; Channels before sending a broadcast.</p>}
    {!providerConfigured && <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">The SMS provider is not configured. No broadcast can be queued yet.</p>}

    <form action={formAction} className="space-y-3">
      <input type="hidden" name="audience" value={audience} />
      <input type="hidden" name="batchId" value={batchId} />
      <input type="hidden" name="sendWhen" value={sendWhen} />
      {sendWhen === "later" && <input type="hidden" name="scheduledAt" value={scheduledAt} />}
      <label className="block space-y-1">
        <span className="text-sm font-medium">Message</span>
        <textarea
          name="message"
          value={message}
          onChange={(event) => { setMessage(event.target.value); setReviewing(false); }}
          maxLength={612}
          rows={5}
          required
          disabled={reviewing || pending || state.status === "success"}
          placeholder="Write the message to send to this audience..."
          className="w-full rounded-md border border-gray-300 p-3 outline-none focus:border-green-700 focus:ring-2 focus:ring-green-100 disabled:bg-gray-50"
        />
      </label>
      <p className={`text-right text-xs ${finalMessage.length > 612 ? "text-red-700" : "text-gray-500"}`}>
        {finalMessage.length}/612 characters including the support footer
      </p>

      {!reviewing ? <button
        type="button"
        onClick={reviewBroadcast}
        disabled={!message.trim() || !count || finalMessage.length > 612 || !smsEnabled || !providerConfigured || (sendWhen === "later" && !scheduledDate) || state.status === "success"}
        className="rounded-md bg-green-800 px-4 py-2 font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
      >Review broadcast</button> : <div className="space-y-3 rounded-md border border-amber-300 bg-amber-50 p-4">
        <h3 className="font-semibold text-amber-950">Confirm this broadcast</h3>
        <p className="text-sm text-amber-950">This will {sendWhen === "later" ? "schedule" : "queue"} the message for {count} {audience === "customers" ? "customers" : "active staff members"}{sendWhen === "later" && scheduledDate ? `, to send at ${formatGhanaScheduledAt(scheduledDate)} Ghana time` : ""}.</p>
        <div className="whitespace-pre-wrap rounded-md bg-white p-3 text-sm">{finalMessage}</div>
        <div className="flex flex-wrap gap-2">
          <PlainSubmitButton pendingLabel={sendWhen === "later" ? "Scheduling messages" : "Queuing messages"} disabled={pending} className="rounded-md bg-green-800 px-4 py-2 font-medium text-white">{sendWhen === "later" ? "Schedule broadcast" : "Queue broadcast"}</PlainSubmitButton>
          <button type="button" disabled={pending} onClick={() => setReviewing(false)} className="rounded-md border border-gray-300 bg-white px-4 py-2 font-medium">Edit message</button>
        </div>
      </div>}
    </form>

    {state.status !== "idle" && <p role={state.status === "error" ? "alert" : "status"}
      className={`rounded-md p-3 text-sm ${state.status === "error" ? "bg-red-50 text-red-800" : "bg-green-50 text-green-900"}`}>
      {state.message}
    </p>}
    <p className="text-xs text-gray-500">Scheduled messages appear in Delivery queue immediately and stay pending until due. Provider acceptance is not proof of handset delivery.</p>
  </section>;
}
