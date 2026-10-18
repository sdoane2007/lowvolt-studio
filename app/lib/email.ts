// Sending email through Resend's REST API (no SDK, so it runs the same on Cloudflare Workers).
//
// Site secrets:
//   RESEND_API_KEY      a sending-only key restricted to the lowvoltstudio.com domain (required to send)
//   EMAIL_FROM_ADDRESS  optional; defaults to proposals@lowvoltstudio.com
// Each shop's name is the display name and its company email (proposal settings) is the reply-to address,
// so customers see "ClearLP <proposals@lowvoltstudio.com>" and their replies go to the shop.

export const DEFAULT_FROM_ADDRESS = "proposals@lowvoltstudio.com";

export type OutgoingEmail = {
  to: string[]; subject: string; html: string; text: string; fromName: string; replyTo?: string | null;
  /** Same key for the same logical email, so a retry never sends twice. */
  idempotencyKey: string; tags?: { name: string; value: string }[];
};

export class EmailNotConfiguredError extends Error {
  constructor() { super("Email is not set up yet. Add the RESEND_API_KEY secret to the site."); }
}

/** Resend refused or could not take the email. The message is safe to show. */
export class EmailSendError extends Error {}

export function emailConfigured() {
  return Boolean(process.env.RESEND_API_KEY?.trim());
}

/** Keeps a display name safe inside `Name <address>`. */
export function displayName(name: string) {
  return name.replace(/[<>"\r\n]/g, "").replace(/\s+/g, " ").trim().slice(0, 80) || "LowVolt Studio";
}

export function isEmailAddress(value: string) {
  return value.length <= 254 && /^[^\s@<>",]+@[^\s@<>",]+\.[^\s@<>",]+$/.test(value);
}

/** Splits "a@x.com, b@y.com" into clean, unique addresses. Returns null if any address is invalid. */
export function parseRecipients(value: unknown, max = 10): string[] | null {
  const list = (Array.isArray(value) ? value : typeof value === "string" ? value.split(/[,;\s]+/) : [])
    .map((item) => String(item).trim().toLowerCase()).filter(Boolean);
  if (!list.length || list.length > max || list.some((item) => !isEmailAddress(item))) return null;
  return [...new Set(list)];
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Sends one email. Retries only network errors, 5xx, and 429 (honoring retry-after), with the same
 * idempotency key so Resend never delivers it twice. Returns Resend's email id.
 */
export async function sendEmail(email: OutgoingEmail, fetcher: typeof fetch = fetch): Promise<string> {
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) throw new EmailNotConfiguredError();
  const from = `${displayName(email.fromName)} <${process.env.EMAIL_FROM_ADDRESS?.trim() || DEFAULT_FROM_ADDRESS}>`;
  const body = JSON.stringify({
    from, to: email.to, subject: email.subject.slice(0, 200), html: email.html, text: email.text,
    ...(email.replyTo && isEmailAddress(email.replyTo) ? { reply_to: email.replyTo } : {}),
    ...(email.tags ? { tags: email.tags } : {}),
  });
  let lastError = "The email could not be sent.";
  for (let attempt = 0; attempt < 3; attempt += 1) {
    let response: Response;
    try {
      response = await fetcher("https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json", "idempotency-key": email.idempotencyKey.slice(0, 256) },
        body,
      });
    } catch {
      lastError = "The email service could not be reached.";
      await wait(400 * (attempt + 1));
      continue;
    }
    const payload = await response.json().catch(() => ({})) as { id?: string; message?: string; name?: string };
    if (response.ok && payload.id) return payload.id;
    lastError = payload.message || `The email service answered ${response.status}.`;
    if (response.status !== 429 && response.status < 500) break;
    const retryAfter = Number(response.headers.get("retry-after"));
    await wait(Number.isFinite(retryAfter) && retryAfter > 0 ? Math.min(retryAfter, 5) * 1000 : 500 * (attempt + 1));
  }
  throw new EmailSendError(`The email was not sent. ${lastError}`);
}

// ---------- simple branded HTML ----------

export const escapeHtml = (value: string) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const paragraphs = (value: string) => value.split(/\n{2,}/).map((block) => `<p style="margin:0 0 14px">${escapeHtml(block).replace(/\n/g, "<br>")}</p>`).join("");

/** A plain, mobile-friendly email with the shop's name and accent color, an optional button, and a footer. */
export function emailLayout(options: { company: string; accent: string; heading: string; message: string; button?: { label: string; url: string }; details?: [string, string][]; footer?: string }) {
  const accent = /^#[0-9a-f]{6}$/i.test(options.accent) ? options.accent : "#0a3153";
  const details = options.details?.length ? `<table role="presentation" style="width:100%;border-collapse:collapse;margin:6px 0 18px;font-size:14px">${options.details.map(([label, value]) => `<tr><td style="padding:6px 0;color:#5b6f80;width:40%">${escapeHtml(label)}</td><td style="padding:6px 0;color:#14202b;font-weight:600;text-align:right">${escapeHtml(value)}</td></tr>`).join("")}</table>` : "";
  const button = options.button ? `<p style="margin:22px 0"><a href="${escapeHtml(options.button.url)}" style="display:inline-block;padding:13px 22px;border-radius:8px;background:${accent};color:#ffffff;font-weight:700;text-decoration:none">${escapeHtml(options.button.label)}</a></p>` : "";
  const html = `<!doctype html><html><body style="margin:0;background:#f4f7fa;font-family:Arial,Helvetica,sans-serif;color:#14202b">
<table role="presentation" width="100%" style="background:#f4f7fa;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" style="max-width:560px;background:#ffffff;border-radius:10px;overflow:hidden;border:1px solid #dde6ed">
<tr><td style="padding:18px 24px;border-bottom:3px solid ${accent};font-size:18px;font-weight:800;color:${accent}">${escapeHtml(options.company)}</td></tr>
<tr><td style="padding:24px;font-size:15px;line-height:1.55">
<h1 style="margin:0 0 14px;font-size:20px;color:#14202b">${escapeHtml(options.heading)}</h1>
${paragraphs(options.message)}${details}${button}
${options.button ? `<p style="margin:0;color:#7a8a99;font-size:12px">Or copy this link: ${escapeHtml(options.button.url)}</p>` : ""}
</td></tr>
<tr><td style="padding:14px 24px;background:#f8fafc;color:#7a8a99;font-size:12px">${escapeHtml(options.footer || `Sent by ${options.company} with LowVolt Studio. Reply to this email to reach ${options.company}.`)}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [options.company, "", options.heading, "", options.message, "",
    ...(options.details || []).map(([label, value]) => `${label}: ${value}`), "",
    ...(options.button ? [`${options.button.label}: ${options.button.url}`, ""] : []),
    options.footer || `Sent by ${options.company} with LowVolt Studio. Reply to this email to reach ${options.company}.`].join("\n");
  return { html, text };
}
