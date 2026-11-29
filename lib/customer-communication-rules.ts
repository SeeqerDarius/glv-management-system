export type CommunicationChannel = "EMAIL" | "WHATSAPP" | "SMS";

export function chooseCustomerCommunicationChannel(input: {
  type: string;
  email: string | null | undefined;
  phone: string | null | undefined;
  emailEnabled: boolean;
  whatsappEnabled: boolean;
  smsEnabled: boolean;
  whatsappConfigured: boolean;
  smsConfigured: boolean;
}): { channel: CommunicationChannel; recipient: string } | null {
  const email = input.emailEnabled && input.email
    ? { channel: "EMAIL" as const, recipient: input.email }
    : null;
  const whatsapp = input.whatsappEnabled && input.whatsappConfigured && input.phone
    ? { channel: "WHATSAPP" as const, recipient: input.phone }
    : null;
  const sms = input.smsEnabled && input.smsConfigured && input.phone
    ? { channel: "SMS" as const, recipient: input.phone }
    : null;

  if (input.type === "PAYMENT_RECEIPT") return whatsapp || sms || email;
  return email || whatsapp || sms;
}
