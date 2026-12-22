export function SmsBroadcastMessageField({
  value,
  onChange,
  readOnly,
}: {
  value: string;
  onChange: (value: string) => void;
  readOnly: boolean;
}) {
  return <textarea
    name="message"
    value={value}
    onChange={(event) => onChange(event.target.value)}
    maxLength={612}
    rows={5}
    required
    readOnly={readOnly}
    placeholder="Write the message to send to this audience..."
    className="w-full rounded-md border border-gray-300 p-3 outline-none focus:border-green-700 focus:ring-2 focus:ring-green-100 read-only:bg-gray-50"
  />;
}
