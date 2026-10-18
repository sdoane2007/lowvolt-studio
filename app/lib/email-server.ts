import { desc, eq } from "drizzle-orm";
import type { getDb } from "@/db";
import { emailSends, organizations, proposalSettings, shareLinks } from "@/db/schema";
import { apiError } from "./api";
import { EmailNotConfiguredError, EmailSendError } from "./email";
import { cleanSettings, parseStoredJson, type ProposalSettings } from "./proposal";
import { LINK_DAYS, hashToken, newToken } from "./share-links";

type Db = ReturnType<typeof getDb>;

export type EmailHistoryItem = { id: string; kind: string; recipients: string[]; subject: string; sentBy: string | null; createdAt: number };

/** The address customers open links on. APP_URL wins (set it if the site has more than one address); otherwise the address of this request. */
export function appOrigin(request: Request) {
  const configured = process.env.APP_URL?.trim().replace(/\/+$/, "");
  return configured && /^https?:\/\//.test(configured) ? configured : new URL(request.url).origin;
}

/** The shop's letterhead settings and logo, used for email branding and the public proposal page. */
export async function workspaceBranding(db: Db, organizationId: string): Promise<{ settings: ProposalSettings; logoStorageKey: string | null; logoMimeType: string | null; updatedAt: number }> {
  const [organization] = await db.select({ name: organizations.name, logoStorageKey: organizations.logoStorageKey, logoMimeType: organizations.logoMimeType, updatedAt: organizations.updatedAt }).from(organizations).where(eq(organizations.id, organizationId)).limit(1);
  const [row] = await db.select({ settingsJson: proposalSettings.settingsJson }).from(proposalSettings).where(eq(proposalSettings.organizationId, organizationId)).limit(1);
  return { settings: cleanSettings(parseStoredJson(row?.settingsJson), organization?.name || ""), logoStorageKey: organization?.logoStorageKey || null, logoMimeType: organization?.logoMimeType || null, updatedAt: organization?.updatedAt || 0 };
}

/** Makes a new private proposal link and returns the plain token (shown once, in the email). */
export async function createProposalLink(db: Db, options: { organizationId: string; projectId: string; revision: number; recipient: string; createdBy: string; now?: number }) {
  const token = newToken();
  const now = options.now ?? Date.now();
  await db.insert(shareLinks).values({
    tokenHash: await hashToken(token), organizationId: options.organizationId, kind: "PROPOSAL", projectId: options.projectId, revision: options.revision,
    recipient: options.recipient.slice(0, 500), createdBy: options.createdBy, createdAt: now, expiresAt: now + LINK_DAYS * 86_400_000,
  });
  return token;
}

export async function findLink(db: Db, token: string) {
  const [link] = await db.select().from(shareLinks).where(eq(shareLinks.tokenHash, await hashToken(token))).limit(1);
  return link || null;
}

export async function logEmail(db: Db, values: { organizationId: string; kind: string; projectId?: string | null; ticketId?: string | null; recipients: string[]; subject: string; resendId: string | null; sentBy: string | null }) {
  await db.insert(emailSends).values({
    id: crypto.randomUUID(), organizationId: values.organizationId, kind: values.kind, projectId: values.projectId ?? null, ticketId: values.ticketId ?? null,
    recipients: values.recipients.join(", ").slice(0, 1000), subject: values.subject.slice(0, 200), resendId: values.resendId, sentBy: values.sentBy, createdAt: Date.now(),
  });
}

export async function emailHistory(db: Db, where: { projectId: string } | { ticketId: string }): Promise<EmailHistoryItem[]> {
  const rows = await db.select().from(emailSends)
    .where("projectId" in where ? eq(emailSends.projectId, where.projectId) : eq(emailSends.ticketId, where.ticketId))
    .orderBy(desc(emailSends.createdAt)).limit(25);
  return rows.map((row) => ({ id: row.id, kind: row.kind, recipients: row.recipients.split(/,\s*/).filter(Boolean), subject: row.subject, sentBy: row.sentBy, createdAt: row.createdAt }));
}


/** Email problems are shown to the person who clicked Send; anything else is a normal API error. */
export function emailApiError(error: unknown) {
  if (error instanceof EmailNotConfiguredError) return Response.json({ error: error.message }, { status: 503 });
  if (error instanceof EmailSendError) return Response.json({ error: error.message }, { status: 502 });
  return apiError(error);
}
