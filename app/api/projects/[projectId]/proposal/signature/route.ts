import { apiError, getProjectRole, requireApiUser } from "@/app/lib/api";
import { canViewPricing } from "@/app/lib/access";
import { approvalSignatureResponse } from "@/app/lib/approval-signature";

type RouteContext = { params: Promise<{ projectId: string }> };

export const dynamic = "force-dynamic";

/** The customer's online approval signature, for the office. */
export async function GET(_request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { projectId } = await context.params;
    const role = await getProjectRole(auth.db, projectId, auth.user.email);
    if (!role || !canViewPricing(role)) return Response.json({ error: "Signature not found." }, { status: 404 });
    return approvalSignatureResponse(auth.db, auth.bindings.BUCKET, projectId);
  } catch (error) { return apiError(error); }
}
