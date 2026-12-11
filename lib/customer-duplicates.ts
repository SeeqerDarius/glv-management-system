import { normalizeSmsPhone } from "@/lib/sms-rules";

export function isExactCustomerDuplicate(
  existing: { fullName: string; phone: string | null },
  fullName: string,
  phone: string,
) {
  const existingPhone = normalizeSmsPhone(existing.phone);
  const submittedPhone = normalizeSmsPhone(phone);
  const normalizeName = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();

  return Boolean(
    existingPhone && submittedPhone && existingPhone === submittedPhone &&
    normalizeName(existing.fullName) === normalizeName(fullName),
  );
}
