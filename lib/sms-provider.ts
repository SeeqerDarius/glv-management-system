import { normalizeSmsPhone } from "./sms-rules";
import { appendSmsSupportFooter } from "./sms-message";

export class SmsSendError extends Error {
  constructor(message: string, public readonly outcome: "FAILED" | "PENDING" | "UNKNOWN") {
    super(message);
  }
}

export function smsProviderConfigured() {
  return Boolean(process.env.MNOTIFY_API_KEY && process.env.MNOTIFY_SENDER_ID);
}

// Provider responses can contain credentials, phone numbers or message text.
// Persist only recognized diagnostic categories, never the raw response.
export function providerRejectionDetail(payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const value = payload as Record<string, unknown>;
  const message = [value.message, value.error, value.detail, value.description]
    .filter((item): item is string => typeof item === "string").join(" ").toLowerCase();
  if (/otp|one.time.password/.test(message)) return "OTP sender or URL configuration requires review.";
  if (/sender|sender.?id/.test(message)) return "Sender ID configuration or approval requires review.";
  if (/api.?key|unauthori[sz]ed|authentication|invalid token|invalid key/.test(message)) return "API authentication requires review.";
  if (/credit|balance|insufficient|wallet/.test(message)) return "Provider credit or wallet requires review.";
  if (/permission|forbidden|access denied|not allowed/.test(message)) return "Provider access permission requires review.";
  if (/recipient|phone number|invalid number/.test(message)) return "Recipient number was rejected.";
  if (/rate limit|too many requests/.test(message)) return "Provider rate limit reached.";
  return null;
}

async function readRejectionDetail(response: Response) {
  // Bound the response read and avoid storing arbitrary provider text.
  try {
    const reader = response.body?.getReader();
    if (!reader) return null;
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (size < 8192) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 8192) { await reader.cancel(); return null; }
      chunks.push(value);
    }
    if (size >= 8192) { await reader.cancel(); return null; }
    return providerRejectionDetail(JSON.parse(Buffer.concat(chunks).toString("utf8")));
  } catch { return null; }
}

export async function sendSms(recipient: string, body: string) {
  const to = normalizeSmsPhone(recipient);
  if (!to?.startsWith("+233")) throw new SmsSendError("A valid Ghana phone number is required.", "FAILED");
  if (!smsProviderConfigured()) throw new SmsSendError("SMS provider is not configured.", "PENDING");
  const sender = process.env.MNOTIFY_SENDER_ID!;
  if (sender.length > 11) throw new SmsSendError("Sender ID must be at most 11 characters.", "FAILED");
  let response: Response;
  try {
    response = await fetch(`https://api.mnotify.com/api/sms/quick?key=${encodeURIComponent(process.env.MNOTIFY_API_KEY!)}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ recipient: [`0${to.slice(4)}`], sender, message: appendSmsSupportFooter(body), is_schedule: false, schedule_date: "" }),
      redirect: "error",
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    // A timeout may follow provider acceptance. Never blindly resend it.
    throw new SmsSendError("Provider outcome unknown. Check provider logs before retrying.", "UNKNOWN");
  }
  if (!response.ok) {
    const detail = await readRejectionDetail(response);
    throw new SmsSendError(`SMS provider HTTP ${response.status}.${detail ? ` ${detail}` : ""}`,
      response.status === 429 ? "PENDING" : response.status >= 500 ? "UNKNOWN" : "FAILED");
  }
  const result = await response.json().catch(() => null) as {
    status?: string; code?: string; summary?: { _id?: string; total_sent?: number; total_rejected?: number };
  } | null;
  if (result?.status === "error") throw new SmsSendError(`BMS rejected the SMS. ${providerRejectionDetail(result) ?? "Check provider configuration."}`, "FAILED");
  if (result?.status !== "success" || !result.summary?._id ||
      result.summary.total_sent !== 1 || result.summary.total_rejected !== 0) {
    throw new SmsSendError("Provider acceptance could not be verified. Check BMS campaign history.", "UNKNOWN");
  }
  return result.summary._id;
}
