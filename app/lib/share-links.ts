// Private customer links. The link carries a long random token; only its SHA-256 hash is stored,
// so a database copy (or a backup) cannot be used to open anyone's proposal.
// Kept free of framework imports so it can be unit tested directly in Node.

/** How long an emailed proposal link keeps working. */
export const LINK_DAYS = 60;

const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/** 32 random bytes as URL-safe text (43 characters). */
export function newToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return base64url(bytes);
}

/** Tokens look like what newToken() makes; anything else is rejected before touching the database. */
export function isTokenShape(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{43}$/.test(value);
}

export async function hashToken(token: string) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)));
  return [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export type LinkState = "ok" | "expired" | "revoked";

export function linkState(link: { expiresAt: number; revokedAt: number | null }, now = Date.now()): LinkState {
  if (link.revokedAt) return "revoked";
  return now >= link.expiresAt ? "expired" : "ok";
}

/**
 * What the customer can do on a proposal link: approve it, see that it is already approved,
 * or be told it is no longer current (a newer revision exists, it was declined, or it was archived).
 */
export function proposalLinkView(link: { revision: number | null; expiresAt: number; revokedAt: number | null }, proposal: { status: string; revision: number } | null, now = Date.now()) {
  const state = linkState(link, now);
  if (!proposal || state === "revoked") return "unavailable" as const;
  if (link.revision !== proposal.revision) return "replaced" as const;
  if (proposal.status === "APPROVED") return "approved" as const;
  if (proposal.status !== "SENT") return "closed" as const;
  return state === "expired" ? "expired" as const : "open" as const;
}

/** Signer name or title as typed on the approval page. */
export function cleanSignerText(value: unknown, max = 120) {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "";
}
