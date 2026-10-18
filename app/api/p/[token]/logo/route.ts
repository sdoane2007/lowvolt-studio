import { apiError } from "@/app/lib/api";
import { workspaceBranding } from "@/app/lib/email-server";
import { getDb, getRuntimeBindings } from "@/db";
import { loadPublicProposal } from "@/app/lib/public-proposal";

type RouteContext = { params: Promise<{ token: string }> };

export const dynamic = "force-dynamic";

/** The shop's logo for a customer's proposal link (the normal logo route needs a signed-in member). */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const { token } = await context.params;
    const loaded = await loadPublicProposal(token);
    if (!loaded?.hasLogo) return Response.json({ error: "Logo not found." }, { status: 404 });
    const bindings = await getRuntimeBindings();
    const branding = await workspaceBranding(getDb(bindings.DB), loaded.organizationId);
    const object = branding.logoStorageKey ? await bindings.BUCKET.get(branding.logoStorageKey) : null;
    if (!object || !branding.logoMimeType) return Response.json({ error: "Logo not found." }, { status: 404 });
    return new Response(object.body, { headers: { "content-type": branding.logoMimeType, "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff" } });
  } catch (error) { return apiError(error); }
}
