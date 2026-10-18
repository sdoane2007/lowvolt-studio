import { getDb, getRuntimeBindings } from "@/db";
import { apiError } from "@/app/lib/api";
import { approvalSignatureResponse } from "@/app/lib/approval-signature";
import { loadPublicProposal } from "@/app/lib/public-proposal";

type RouteContext = { params: Promise<{ token: string }> };

export const dynamic = "force-dynamic";

/** The customer's own approval signature, shown back on their link after they sign. */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const { token } = await context.params;
    const loaded = await loadPublicProposal(token);
    if (!loaded?.approval) return Response.json({ error: "Signature not found." }, { status: 404 });
    const bindings = await getRuntimeBindings();
    return approvalSignatureResponse(getDb(bindings.DB), bindings.BUCKET, loaded.projectId, loaded.revision);
  } catch (error) { return apiError(error); }
}
