import { apiError, getProjectRole, requireApiUser } from "@/app/lib/api";
import { canEdit } from "@/app/lib/access";
import { templateDevice } from "@/app/lib/door-package-templates";

type Context = { params: Promise<{ projectId: string }> };
type TemplateRow = { id: string; name: string; template_json: string };
async function scope(context: Context) {
  const auth = await requireApiUser();
  if (!auth) return { error: Response.json({ error: "Sign in is required." }, { status: 401 }) };
  const { projectId } = await context.params;
  const role = await getProjectRole(auth.db, projectId, auth.user.email);
  if (!role || !canEdit(role)) return { error: Response.json({ error: "Designer access is required." }, { status: 403 }) };
  const project = await auth.bindings.DB.prepare("SELECT organization_id FROM projects WHERE id = ?").bind(projectId).first<{ organization_id: string | null }>();
  if (!project?.organization_id) return { error: Response.json({ error: "This project needs a workspace before packages can be saved." }, { status: 400 }) };
  return { auth, organizationId: project.organization_id };
}
export async function GET(_request: Request, context: Context) {
  try {
    const access = await scope(context);
    if (access.error) return access.error;
    const { results } = await access.auth!.bindings.DB.prepare("SELECT id, name, template_json FROM door_package_templates WHERE organization_id = ? ORDER BY created_at DESC").bind(access.organizationId).all<TemplateRow>();
    // Skip any unreadable row instead of failing the whole list.
    const templates = results.flatMap((row: TemplateRow) => {
      try { return [{ ...JSON.parse(row.template_json), id: row.id, name: row.name }]; }
      catch { console.error("Skipping unreadable door package template.", { id: row.id }); return []; }
    });
    return Response.json({ templates }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return apiError(error); }
}
export async function POST(request: Request, context: Context) {
  try {
    const access = await scope(context);
    if (access.error) return access.error;
    const raw = await request.text();
    if (raw.length > 500000) return Response.json({ error: "Package is too large. Use smaller custom device images." }, { status: 400 });
    let value;
    try { value = JSON.parse(raw); } catch { return Response.json({ error: "Invalid package." }, { status: 400 }); }
    if (!value || typeof value.name !== "string" || !value.name.trim() || value.name.trim().length > 80 || !Array.isArray(value.devices) || !value.devices.length || value.devices.length > 100) return Response.json({ error: "Enter a package name and include between 1 and 100 devices." }, { status: 400 });
    const devices = value.devices.map(templateDevice);
    if (devices.some((device: unknown) => !device)) return Response.json({ error: "A package device is invalid." }, { status: 400 });
    const template = { id: crypto.randomUUID(), name: value.name.trim(), displayMode: value.displayMode === "devices" ? "devices" : "package", iconScale: typeof value.iconScale === "number" && Number.isFinite(value.iconScale) ? Math.max(20, Math.min(200, value.iconScale)) : 100, devices };
    await access.auth!.bindings.DB.prepare("INSERT INTO door_package_templates (id, organization_id, name, template_json, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)").bind(template.id, access.organizationId, template.name, JSON.stringify(template), access.auth!.user.email, Date.now()).run();
    return Response.json({ template }, { status: 201 });
  } catch (error) { return apiError(error); }
}
