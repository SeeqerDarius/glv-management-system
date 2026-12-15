import { updateSettings } from "@/actions/settings";
import { PlainSubmitButton } from "@/components/ui/plain-submit-button";

export function NotificationChannelSettings({
  emailEnabled,
  smsEnabled,
  whatsappEnabled,
}: {
  emailEnabled: boolean;
  smsEnabled: boolean;
  whatsappEnabled: boolean;
}) {
  return <form action={updateSettings} className="space-y-4 rounded-lg border bg-white p-4">
    <input type="hidden" name="section" value="notifications" />
    <input type="hidden" name="returnTo" value="/notifications?tab=channels" />
    <input type="hidden" name="smsNotificationsEnabled" value={smsEnabled ? "on" : "off"} />
    <div>
      <h2 className="text-lg font-semibold">Other delivery channels</h2>
      <p className="mt-1 text-sm text-gray-600">SMS provider and automatic message controls are in the SMS Provider tab.</p>
    </div>
    <label className="flex items-start justify-between gap-3 rounded-lg border px-3 py-3 text-sm">
      <span><span className="block font-medium">Email notifications</span><span className="mt-1 block text-xs text-gray-600">Queues customer documents and receipts for email when Resend is configured.</span></span>
      <input type="checkbox" name="emailNotificationsEnabled" defaultChecked={emailEnabled} className="mt-1 size-4 accent-lime-600" />
    </label>
    <label className="flex items-start justify-between gap-3 rounded-lg border px-3 py-3 text-sm">
      <span><span className="block font-medium">WhatsApp notifications</span><span className="mt-1 block text-xs text-gray-600">Queues customer notices for WhatsApp when Twilio WhatsApp is configured.</span></span>
      <input type="checkbox" name="whatsappRemindersEnabled" defaultChecked={whatsappEnabled} className="mt-1 size-4 accent-lime-600" />
    </label>
    <div className="flex justify-end border-t pt-4">
      <PlainSubmitButton pendingLabel="Saving" className="rounded-md bg-green-800 px-4 py-2 font-medium text-white">Save channel settings</PlainSubmitButton>
    </div>
  </form>;
}
