import { and, eq } from "drizzle-orm";
import { customerSites, projects } from "@/db/schema";
import { apiError, getWorkspaceRole, requireApiUser } from "@/app/lib/api";
import { canEdit } from "@/app/lib/access";
import { cleanSite, findSite } from "@/app/lib/customer-sites";
import { findCustomerSite, listCustomerSites } from "@/app/lib/customers-server";

type RouteContext = { params: Promise<{ workspaceId: string; customerId: string; siteId: string }> };

export const dynamic = "force-dynamic";

/**
 * Edits a site (`{ site }`) or archives/restores it (`{ archived }`). Sites are never deleted, so job history is kept.
 * Editing the name or address also updates the copy on every job at that site, so documents show the corrected address.
 */
export async function PATCH(request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { workspaceId, customerId, siteId } = await context.params;
    const role = await getWorkspaceRole(auth.db, workspaceId, auth.user.email);
    if (!role || !canEdit(role)) return Response.json({ error: "Owner, Admin, or Designer access is required to change sites." }, { status: 403 });
    const current = await findCustomerSite(auth.db, workspaceId, customerId, siteId);
    if (!current) return Response.json({ error: "Site not found." }, { status: 404 });
    const payload = await request.json() as { site?: unknown; archived?: unknown };
    const now = Date.now();
    const thisSite = and(eq(customerSites.id, siteId), eq(customerSites.customerId, customerId));

    if (typeof payload.archived === "boolean") {
      if (!payload.archived && findSite((await listCustomerSites(auth.db, customerId)).filter(site => site.id !== siteId), current.name, current.address)) {
        return Response.json({ error: "Another active site has the same name and address. Edit one of them first." }, { status: 409 });
      }
      await auth.db.update(customerSites).set({ archived: payload.archived, updatedAt: now }).where(thisSite);
      return Response.json({ site: { ...current, archived: payload.archived, updatedAt: now } });
    }

    const input = cleanSite(payload.site);
    if (!input) return Response.json({ error: "Enter the site's name or address." }, { status: 400 });
    if (findSite((await listCustomerSites(auth.db, customerId)).filter(site => site.id !== siteId), input.name, input.address)) {
      return Response.json({ error: "This customer already has another site with that name and address." }, { status: 409 });
    }
    await auth.db.batch([
      auth.db.update(customerSites).set({ ...input, updatedAt: now }).where(thisSite),
      auth.db.update(projects).set({ siteName: input.name, address: input.address }).where(eq(projects.siteId, siteId)),
    ]);
    return Response.json({ site: { ...current, ...input, updatedAt: now } });
  } catch (error) { return apiError(error); }
}
