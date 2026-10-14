import { and, eq, isNull } from "drizzle-orm";
import { serviceTickets, ticketSignatures } from "@/db/schema";
import { apiError, getWorkspaceRole, requireApiUser } from "@/app/lib/api";
import { canUpdateDeviceStatus } from "@/app/lib/access";
import { decodeSignature, signBlocker } from "@/app/lib/service-tickets";
import { findTicket } from "@/app/lib/ticket-server";

type RouteContext = { params: Promise<{ workspaceId: string; ticketId: string }> };

export const dynamic = "force-dynamic";

/** The customer's signature image. */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { workspaceId, ticketId } = await context.params;
    if (!await getWorkspaceRole(auth.db, workspaceId, auth.user.email)) return Response.json({ error: "Workspace not found." }, { status: 404 });
    if (!await findTicket(auth.db, workspaceId, ticketId)) return Response.json({ error: "Service ticket not found." }, { status: 404 });
    const [signature] = await auth.db.select({ storageKey: ticketSignatures.storageKey }).from(ticketSignatures).where(eq(ticketSignatures.ticketId, ticketId)).limit(1);
    const object = signature ? await auth.bindings.BUCKET.get(signature.storageKey) : null;
    if (!object) return Response.json({ error: "Signature not found." }, { status: 404 });
    return new Response(object.body, { headers: { "content-type": "image/png", "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff" } });
  } catch (error) { return apiError(error); }
}

/**
 * Records the customer's sign-off: `{ name, image }` with a PNG from the signature pad.
 * Only a Completed ticket with notes on what was done can be signed, and only once; signing locks the ticket as a record.
 */
export async function POST(request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { workspaceId, ticketId } = await context.params;
    const role = await getWorkspaceRole(auth.db, workspaceId, auth.user.email);
    if (!role || !canUpdateDeviceStatus(role)) return Response.json({ error: "Technician access or higher is required to collect a signature." }, { status: 403 });
    const ticket = await findTicket(auth.db, workspaceId, ticketId);
    if (!ticket) return Response.json({ error: "Service ticket not found." }, { status: 404 });
    const blocker = signBlocker(ticket);
    if (blocker) return Response.json({ error: blocker }, { status: 409 });
    const payload = await request.json() as { name?: unknown; image?: unknown };
    const name = typeof payload.name === "string" ? payload.name.trim().replace(/\s+/g, " ").slice(0, 120) : "";
    if (!name) return Response.json({ error: "Enter the customer's printed name." }, { status: 400 });
    const bytes = decodeSignature(payload.image);
    if (!bytes) return Response.json({ error: "The signature could not be read. Clear it and sign again." }, { status: 400 });
    const now = Date.now();
    const id = crypto.randomUUID();
    const storageKey = `workspaces/${workspaceId}/tickets/${ticketId}/signature-${id}.png`;
    await auth.bindings.BUCKET.put(storageKey, bytes, { httpMetadata: { contentType: "image/png" }, customMetadata: { ticketId, capturedBy: auth.user.email } });
    // Lock first, conditional on the ticket still being completed and unsigned, so two signatures can never be recorded.
    const locked = await auth.db.update(serviceTickets).set({ signedAt: now, updatedAt: now })
      .where(and(eq(serviceTickets.id, ticketId), isNull(serviceTickets.signedAt), eq(serviceTickets.status, "COMPLETED"))).returning({ id: serviceTickets.id });
    if (!locked.length) { await auth.bindings.BUCKET.delete(storageKey); return Response.json({ error: "This ticket changed while signing. Reload and try again." }, { status: 409 }); }
    try {
      await auth.db.insert(ticketSignatures).values({
        id, ticketId, signerName: name, storageKey, capturedBy: auth.user.email, signedAt: now,
        userAgent: (request.headers.get("user-agent") || "").slice(0, 300), ipAddress: (request.headers.get("cf-connecting-ip") || "").slice(0, 64),
      });
    } catch (error) {
      await auth.db.update(serviceTickets).set({ signedAt: null }).where(eq(serviceTickets.id, ticketId));
      await auth.bindings.BUCKET.delete(storageKey);
      throw error;
    }
    return Response.json({ ok: true, signedAt: now }, { status: 201 });
  } catch (error) { return apiError(error); }
}
