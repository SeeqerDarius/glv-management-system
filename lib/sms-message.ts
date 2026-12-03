export const SMS_SUPPORT_FOOTER = "For support, contact 0549565816.";

export function appendSmsSupportFooter(body: string) {
  const trimmed = body.trimEnd();
  if (trimmed.endsWith(SMS_SUPPORT_FOOTER)) return trimmed;
  return `${trimmed}\n${SMS_SUPPORT_FOOTER}`;
}
