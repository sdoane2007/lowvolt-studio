import { validWire } from "@/app/lib/wire-estimate";
import { and, eq } from "drizzle-orm";
import { prints, projects } from "@/db/schema";
import { apiError, getProjectRole, requireApiUser } from "@/app/lib/api";
import { canEdit, canEditSystemInfo, canUpdateDeviceStatus } from "@/app/lib/access";
import { isDeviceInstallStatus } from "@/app/lib/device-status";

type RouteContext = { params: Promise<{ projectId: string; printId: string }> };

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { projectId, printId } = await context.params;
    const role = await getProjectRole(auth.db, projectId, auth.user.email);
    if (!role) return Response.json({ error: "Project access is required." }, { status: 403 });
    const payload = await request.json() as { quotedHours?: unknown; name?: unknown; setup?: unknown; setupPage?: unknown; layout?: unknown; statusUpdate?: unknown; document?: unknown };

    if (payload.quotedHours !== undefined) {
      if (!canEdit(role)) return Response.json({ error: "Designer access is required to edit quoted hours." }, { status: 403 });
      if (Object.keys(payload).some(key => key !== "quotedHours")) return Response.json({ error: "Save quoted hours separately." }, { status: 400 });
      const hours = payload.quotedHours;
      if (hours !== null && (typeof hours !== "number" || !Number.isFinite(hours) || hours < 0 || hours > 100000)) return Response.json({ error: "Enter quoted hours between 0 and 100,000, or leave blank." }, { status: 400 });
      const quotedHours = hours === null ? null : Math.round(hours * 100) / 100;
      const result = await auth.db.update(prints).set({ quotedHours }).where(and(eq(prints.id, printId), eq(prints.projectId, projectId))).returning({ id: prints.id });
      if (!result.length) return Response.json({ error: "Print not found." }, { status: 404 });
      const updatedAt = Date.now();
      await auth.db.update(projects).set({ updatedAt }).where(eq(projects.id, projectId));
      return Response.json({ print: { id: printId, quotedHours }, updatedAt });
    }

    if (payload.name !== undefined) {
      if (!canEdit(role)) return Response.json({ error: "Designer access is required to rename prints." }, { status: 403 });
      if (Object.keys(payload).some(key => key !== "name")) return Response.json({ error: "Save the print name separately." }, { status: 400 });
      if (typeof payload.name !== "string" || !payload.name.trim() || payload.name.trim().length > 120) return Response.json({ error: "Enter a print name of 1–120 characters." }, { status: 400 });
      const name = payload.name.trim();
      const result = await auth.db.update(prints).set({ name }).where(and(eq(prints.id, printId), eq(prints.projectId, projectId))).returning({ id: prints.id });
      if (!result.length) return Response.json({ error: "Print not found." }, { status: 404 });
      const updatedAt = Date.now();
      await auth.db.update(projects).set({ updatedAt }).where(eq(projects.id, projectId));
      return Response.json({ print: { id: printId, name }, updatedAt });
    }

    if (payload.document !== undefined) {
      if (payload.setup !== undefined || payload.layout !== undefined || payload.statusUpdate !== undefined) return Response.json({ error: "Save print documents separately." }, { status: 400 });
      const document = validatePrintDocument(payload.document);
      if (!document) return Response.json({ error: "The print document is invalid." }, { status: 400 });
      const canEditDocument = document.kind === "systemInfo" ? canEditSystemInfo(role) : canEdit(role);
      if (!canEditDocument) return Response.json({ error: document.kind === "systemInfo" ? "Technician access is required to edit print notes." : "Designer access is required to edit the scope of work." }, { status: 403 });
      const now = Date.now();
      const savedDocument = { title: document.title, content: document.content, updatedAt: now, updatedBy: auth.user.email };
      const changes = document.kind === "scopeOfWork"
        ? { scopeOfWorkJson: JSON.stringify(savedDocument) }
        : { systemInfoJson: JSON.stringify(savedDocument) };
      const result = await auth.db.update(prints).set(changes).where(and(eq(prints.id, printId), eq(prints.projectId, projectId))).returning({ id: prints.id });
      if (!result.length) return Response.json({ error: "Print not found." }, { status: 404 });
      await auth.db.update(projects).set({ updatedAt: now }).where(eq(projects.id, projectId));
      return Response.json({ print: { id: printId, documentKind: document.kind, document: savedDocument } });
    }

    if (payload.statusUpdate !== undefined) {
      if (payload.setup !== undefined || payload.layout !== undefined) return Response.json({ error: "Device status must be updated separately." }, { status: 400 });
      if (!canUpdateDeviceStatus(role)) return Response.json({ error: "Technician access is required." }, { status: 403 });
      const statusUpdate = validateStatusUpdate(payload.statusUpdate);
      if (!statusUpdate) return Response.json({ error: "The device status update is invalid." }, { status: 400 });
      const [print] = await auth.db.select({ layoutJson: prints.layoutJson }).from(prints).where(and(eq(prints.id, printId), eq(prints.projectId, projectId))).limit(1);
      if (!print) return Response.json({ error: "Print not found." }, { status: 404 });
      const currentLayout = parseStoredLayout(print.layoutJson);
      if (!currentLayout) return Response.json({ error: "The saved device layout could not be read." }, { status: 409 });
      const placementIndex = currentLayout.placements.findIndex((placement) => placement.id === statusUpdate.placementId);
      if (placementIndex < 0) return Response.json({ error: "Device not found on this print." }, { status: 404 });
      const statusUpdatedAt = Date.now();
      const statusUpdatedBy = auth.user.email;
      currentLayout.placements[placementIndex] = {
        ...currentLayout.placements[placementIndex],
        installStatus: statusUpdate.status,
        statusUpdatedAt,
        statusUpdatedBy,
      };
      const encoded = JSON.stringify(currentLayout);
      if (encoded.length > 900_000) return Response.json({ error: "The device layout is too large." }, { status: 400 });
      await auth.db.update(prints).set({ layoutJson: encoded }).where(and(eq(prints.id, printId), eq(prints.projectId, projectId)));
      return Response.json({ ok: true, status: statusUpdate.status, statusUpdatedAt, statusUpdatedBy });
    }

    if (!canEdit(role)) return Response.json({ error: "Designer access is required." }, { status: 403 });
    const changes: { setupJson?: string; layoutJson?: string } = {};
    if (payload.setup !== undefined || payload.layout !== undefined) {
      const [stored] = await auth.db.select({ setupJson: prints.setupJson, layoutJson: prints.layoutJson }).from(prints).where(and(eq(prints.id, printId), eq(prints.projectId, projectId))).limit(1);
      if (!stored) return Response.json({ error: "Print not found." }, { status: 404 });
      if (payload.setup !== undefined) {
        const setup = validateSetup(payload.setup);
        if (!setup) return Response.json({ error: "The print setup is invalid." }, { status: 400 });
        const page = payload.setupPage === undefined ? 1 : Number(payload.setupPage);
        if (!Number.isInteger(page) || page < 1 || page > 10000) return Response.json({ error: "Invalid print page." }, { status: 400 });
        const previous = parseStoredSetup(stored.setupJson);
        changes.setupJson = JSON.stringify({ ...previous, ...(page === 1 ? setup : {}), pages: { ...(previous.pages as object | undefined), [page]: setup } });
      }
      if (payload.layout !== undefined) {
        if (!validLayout(payload.layout)) return Response.json({ error: "The device layout is invalid." }, { status: 400 });
        // A designer's open editor can hold stale install statuses. Keep any status a
        // technician saved after the designer's copy so field updates aren't overwritten.
        const merged = preserveNewerStatuses(payload.layout, parseStoredLayout(stored.layoutJson));
        const encoded = JSON.stringify(merged);
        if (encoded.length > 900_000) return Response.json({ error: "The device layout is too large." }, { status: 400 });
        changes.layoutJson = encoded;
      }
    }
    if (!Object.keys(changes).length) return Response.json({ error: "Nothing to update." }, { status: 400 });
    const result = await auth.db.update(prints).set(changes).where(and(eq(prints.id, printId), eq(prints.projectId, projectId))).returning({ id: prints.id });
    if (!result.length) return Response.json({ error: "Print not found." }, { status: 404 });
    return Response.json({ ok: true });
  } catch (error) { return apiError(error); }
}

function parseStoredSetup(value: string | null): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(value || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  } catch { return {}; }
}

function preserveNewerStatuses(incoming: unknown, stored: ReturnType<typeof parseStoredLayout>) {
  if (!stored) return incoming;
  const saved = new Map(stored.placements.map((placement) => [placement.id, placement]));
  const merge = (item: unknown) => {
    if (!item || typeof item !== "object") return item;
    const placement = item as Record<string, unknown>;
    const previous = typeof placement.id === "string" ? saved.get(placement.id) : undefined;
    if (!previous) return item;
    const savedAt = typeof previous.statusUpdatedAt === "number" ? previous.statusUpdatedAt : 0;
    const incomingAt = typeof placement.statusUpdatedAt === "number" ? placement.statusUpdatedAt : 0;
    if (savedAt <= incomingAt) return item;
    return { ...placement, installStatus: previous.installStatus, statusUpdatedAt: previous.statusUpdatedAt, statusUpdatedBy: previous.statusUpdatedBy };
  };
  if (Array.isArray(incoming)) return incoming.map(merge);
  const layout = incoming as Record<string, unknown>;
  return { ...layout, placements: (layout.placements as unknown[]).map(merge) };
}

function validatePrintDocument(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;
  if (input.kind !== "scopeOfWork" && input.kind !== "systemInfo") return null;
  if (typeof input.title !== "string" || !input.title.trim() || input.title.trim().length > 120) return null;
  if (typeof input.content !== "string" || input.content.length > 100_000) return null;
  return { kind: input.kind, title: input.title.trim(), content: input.content };
}

function validateStatusUpdate(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;
  if (typeof input.placementId !== "string" || !input.placementId || input.placementId.length > 100 || !isDeviceInstallStatus(input.status)) return null;
  return { placementId: input.placementId, status: input.status };
}

function parseStoredLayout(value: string | null) {
  try {
    const parsed: unknown = JSON.parse(value || "[]");
    if (Array.isArray(parsed)) return { version: 9, placements: parsed.filter(isStoredPlacement), doorPackages: [], fovWalls: [], lineRuns: [], showFovWalls: true, showDeviceLabels: true };
    if (!parsed || typeof parsed !== "object") return null;
    const layout = parsed as Record<string, unknown>;
    if (!Array.isArray(layout.placements)) return null;
    return { ...layout, version: 9, placements: layout.placements.filter(isStoredPlacement) } as Record<string, unknown> & { placements: Record<string, unknown>[] };
  } catch {
    return null;
  }
}

function isStoredPlacement(value: unknown): value is Record<string, unknown> & { id: string } {
  return !!value && typeof value === "object" && typeof (value as Record<string, unknown>).id === "string";
}

function validLayout(value: unknown) {
  if (Array.isArray(value)) return value.length <= 3000 && value.every(item => item && typeof item === "object" && (item.wireEstimate === undefined || validWire(item.wireEstimate)) && (item.quantity === undefined || (Number.isInteger(item.quantity) && item.quantity >= 1 && item.quantity <= 10000)));
  if (!value || typeof value !== "object") return false;
  const layout = value as Record<string, unknown>;
  if (!Array.isArray(layout.placements) || layout.placements.length > 3000) return false;
  if (!layout.placements.every(item => item && typeof item === "object" && (item.wireEstimate === undefined || validWire(item.wireEstimate)) && (item.quantity === undefined || (Number.isInteger(item.quantity) && item.quantity >= 1 && item.quantity <= 10000)))) return false;
  for (const key of ["placements", "doorPackages", "fovWalls", "lineRuns"]) {
    const items = layout[key];
    if (Array.isArray(items) && !items.every(item => item && typeof item === "object" && (item.pageNumber === undefined || (Number.isInteger(item.pageNumber) && item.pageNumber >= 1 && item.pageNumber <= 10000)))) return false;
  }
  if (layout.doorPackages !== undefined && (!Array.isArray(layout.doorPackages) || layout.doorPackages.length > 1000 || !layout.doorPackages.every(validDoorPackage))) return false;
  if (!Array.isArray(layout.fovWalls) || layout.fovWalls.length > 1000) return false;
  if (layout.lineRuns !== undefined && (!Array.isArray(layout.lineRuns) || layout.lineRuns.length > 500 || !layout.lineRuns.every(validLineRun))) return false;
  if (layout.showFovWalls !== undefined && typeof layout.showFovWalls !== "boolean") return false;
  return layout.showDeviceLabels === undefined || typeof layout.showDeviceLabels === "boolean";
}

function validDoorPackage(value: unknown) {
  if (!value || typeof value !== "object") return false;
  const doorPackage = value as Record<string, unknown>;
  return typeof doorPackage.id === "string" && doorPackage.id.length > 0 && doorPackage.id.length <= 100
    && typeof doorPackage.name === "string" && doorPackage.name.length <= 80
    && typeof doorPackage.label === "string" && doorPackage.label.length <= 30
    && typeof doorPackage.x === "number" && Number.isFinite(doorPackage.x)
    && typeof doorPackage.y === "number" && Number.isFinite(doorPackage.y)
    && typeof doorPackage.iconScale === "number" && Number.isFinite(doorPackage.iconScale) && doorPackage.iconScale >= 20 && doorPackage.iconScale <= 200
    && (doorPackage.displayMode === "package" || doorPackage.displayMode === "devices");
}

function validLineRun(value: unknown) {
  if (!value || typeof value !== "object") return false;
  const run = value as Record<string, unknown>;
  if (typeof run.id !== "string" || !run.id || run.id.length > 100) return false;
  if (typeof run.name !== "string" || run.name.length > 80) return false;
  if (typeof run.color !== "string" || !/^#[0-9a-f]{6}$/i.test(run.color)) return false;
  if (typeof run.overagePercent !== "number" || !Number.isFinite(run.overagePercent) || run.overagePercent < 0 || run.overagePercent > 100) return false;
  if (!Array.isArray(run.points) || run.points.length < 2 || run.points.length > 250) return false;
  return run.points.every((point) => {
    if (!point || typeof point !== "object") return false;
    const candidate = point as Record<string, unknown>;
    return typeof candidate.x === "number" && Number.isFinite(candidate.x) && typeof candidate.y === "number" && Number.isFinite(candidate.y);
  });
}

function validateSetup(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;
  const rotation = Number(input.rotation);
  const pixelsPerFoot = input.pixelsPerFoot === null ? null : Number(input.pixelsPerFoot);
  if (![0, 90, 180, 270].includes(rotation) || (pixelsPerFoot !== null && (!Number.isFinite(pixelsPerFoot) || pixelsPerFoot <= 0))) return null;
  let crop: { x: number; y: number; w: number; h: number } | null = null;
  if (input.crop !== null) {
    if (!input.crop || typeof input.crop !== "object") return null;
    const candidate = input.crop as Record<string, unknown>;
    const x = Number(candidate.x), y = Number(candidate.y), w = Number(candidate.w), h = Number(candidate.h);
    if (![x, y, w, h].every(Number.isFinite) || x < 0 || y < 0 || w <= 0 || h <= 0 || x + w > 1.001 || y + h > 1.001) return null;
    crop = { x, y, w, h };
  }
  return { rotation, crop, pixelsPerFoot, complete: input.complete === true };
}
