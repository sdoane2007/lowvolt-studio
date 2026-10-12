import { deviceTypes } from "./device-catalog";
import type { Placement } from "./door-package-templates";

// Shared between the AI Assist route (server) and the print editor (client).
// Coordinates exchanged with the model are normalized 0–1 across the cropped plan area, origin top-left.

export const AI_MAX_INSTRUCTIONS = 4000;
export const AI_MAX_DOCUMENT_CHARS = 60_000;
export const AI_MAX_DOCUMENTS = 5;
export const AI_MAX_IMAGES = 4;
export const AI_MAX_IMAGE_BYTES = 3_500_000;
export const AI_MAX_PRINT_TEXT = 1500;
export const AI_MAX_SUGGESTIONS = 500;

export type AiPrintText = { t: string; x: number; y: number };
export type AiDocument = { name: string; text: string };
export type AiImage = { name: string; mediaType: "image/png" | "image/jpeg" | "image/webp"; data: string };
export type AiAssistRequest = {
  instructions: string;
  documents: AiDocument[];
  images: AiImage[];
  printText: AiPrintText[];
  printSnapshot: boolean;
  existingLabels: string[];
};
export type AiSuggestion = {
  typeId: string;
  subtypeId: string;
  label: string;
  locationName: string;
  x: number | null;
  y: number | null;
  quantity: number;
  manufacturer: string;
  model: string;
  reason: string;
};
export type AiAssistResponse = { devices: AiSuggestion[]; notes: string; error?: string };

const IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
const clean = (value: unknown, max: number) => typeof value === "string" ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim().slice(0, max) : "";
const unit = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : null;

/** Validates the editor's request body. Returns null when it cannot be used. */
export function parseAiAssistRequest(value: unknown): AiAssistRequest | null {
  if (!value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;
  const instructions = clean(input.instructions, AI_MAX_INSTRUCTIONS);
  let budget = AI_MAX_DOCUMENT_CHARS;
  const documents: AiDocument[] = [];
  for (const item of Array.isArray(input.documents) ? input.documents.slice(0, AI_MAX_DOCUMENTS) : []) {
    if (!item || typeof item !== "object" || budget <= 0) continue;
    const text = typeof (item as AiDocument).text === "string" ? (item as AiDocument).text.slice(0, budget) : "";
    if (!text.trim()) continue;
    budget -= text.length;
    documents.push({ name: clean((item as AiDocument).name, 180) || "Document", text });
  }
  const images: AiImage[] = [];
  for (const item of Array.isArray(input.images) ? input.images.slice(0, AI_MAX_IMAGES) : []) {
    if (!item || typeof item !== "object") continue;
    const image = item as AiImage;
    if (!IMAGE_TYPES.has(image.mediaType) || typeof image.data !== "string" || !/^[a-z0-9+/=]+$/i.test(image.data) || image.data.length * 0.75 > AI_MAX_IMAGE_BYTES) return null;
    images.push({ name: clean(image.name, 180) || "Image", mediaType: image.mediaType, data: image.data });
  }
  const printText: AiPrintText[] = [];
  for (const item of Array.isArray(input.printText) ? input.printText.slice(0, AI_MAX_PRINT_TEXT) : []) {
    if (!item || typeof item !== "object") continue;
    const text = item as AiPrintText, t = clean(text.t, 80), x = unit(text.x), y = unit(text.y);
    if (t && x !== null && y !== null) printText.push({ t, x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 });
  }
  const existingLabels = (Array.isArray(input.existingLabels) ? input.existingLabels.slice(0, 3000) : []).map(label => clean(label, 30)).filter(Boolean);
  const printSnapshot = input.printSnapshot === true && images.length > 0;
  if (!instructions && !documents.length && !images.length && !printText.length) return null;
  return { instructions, documents, images, printText, printSnapshot, existingLabels };
}

/** A compact device catalog the model must choose from. */
export function catalogForPrompt() {
  return deviceTypes.map(type => `${type.id} [${type.abbreviation}] ${type.name} (${type.system}): ${type.subtypes.map(subtype => `${subtype.id}=${subtype.name}`).join("; ")}`).join("\n");
}

export function aiSystemPrompt() {
  return `You are the AI Assist inside LowVolt Studio, a takeoff and design tool for low-voltage contractors (access control, video, intrusion, fire alarm, network, power, AV and specialty systems). You turn a designer's instructions, uploaded documents (device schedules, door hardware schedules, camera lists, scopes of work, spreadsheets) and the text printed on the floor plan into a list of devices to place on the plan.

DEVICE CATALOG — every device must use a typeId and subtypeId from this list exactly (format: typeId [ABBREVIATION] Name (system): subtypeId=Subtype name; ...):
${catalogForPrompt()}

COORDINATES
- The plan area is normalized: x and y run from 0 to 1, origin at the top-left.
- "printText" lists text found on the plan (room names, room numbers, door tags, device tags, notes) with the normalized position of each text.
- When a device's location matches printed text (its room name, room or door number, or an existing device tag), set x and y near that text, offset by about 0.01–0.02 so the icon does not cover the text. Spread several devices in the same room so they do not stack.
- If an image of the plan is provided, positions you read from it are relative to that whole image.
- If you cannot place a device with reasonable confidence, set x and y to null. Never invent a location.

LABELS
- Reuse device tags from the documents or the plan when they exist (for example "CAM-12", "CR-101A").
- Otherwise leave label empty; the app numbers devices itself.
- Skip any device whose label is already in "existingLabels".

RULES
- One entry per physical device. Use quantity > 1 only for identical devices at one point (for example several data jacks at one outlet).
- Put the room, door or area the device belongs to in locationName.
- Fill manufacturer and model only when the source names them.
- reason: under 15 words on where the device came from (for example "Door hardware schedule, door 104").
- Do not add devices the sources do not support. If the request is unclear, return fewer devices and explain in notes.

Respond with one JSON object and nothing else:
{"devices":[{"typeId":"","subtypeId":"","label":"","locationName":"","x":0.5,"y":0.5,"quantity":1,"manufacturer":"","model":"","reason":""}],"notes":"short summary for the designer, including anything you could not place"}`;
}

export function aiUserText(request: AiAssistRequest) {
  const parts = [`Designer instructions:\n${request.instructions || "(none — build the device list from the documents and the plan)"}`];
  for (const document of request.documents) parts.push(`Uploaded document "${document.name}":\n${document.text}`);
  if (request.images.length) parts.push(`Attached images: ${request.images.map(image => image.name).join(", ")}.${request.printSnapshot ? " The first image is the floor plan itself (the cropped plan area)." : ""}`);
  parts.push(`printText (text on the plan with normalized x,y):\n${request.printText.length ? JSON.stringify(request.printText) : "[] (no machine-readable text on this plan)"}`);
  parts.push(`existingLabels (already on the print):\n${JSON.stringify(request.existingLabels)}`);
  return parts.join("\n\n");
}

/** Reads the model's reply and keeps only devices that exist in the catalog. */
export function parseAiReply(text: string): { devices: AiSuggestion[]; notes: string } {
  const start = text.indexOf("{"), end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("The AI reply could not be read.");
  const parsed = JSON.parse(text.slice(start, end + 1)) as { devices?: unknown; notes?: unknown };
  const devices: AiSuggestion[] = [];
  for (const raw of Array.isArray(parsed.devices) ? parsed.devices : []) {
    if (!raw || typeof raw !== "object" || devices.length >= AI_MAX_SUGGESTIONS) continue;
    const item = raw as Record<string, unknown>;
    const type = deviceTypes.find(entry => entry.id === item.typeId);
    if (!type) continue;
    const subtype = type.subtypes.find(entry => entry.id === item.subtypeId) || type.subtypes[0];
    const x = unit(item.x), y = unit(item.y);
    const quantity = typeof item.quantity === "number" && Number.isFinite(item.quantity) ? Math.min(10000, Math.max(1, Math.round(item.quantity))) : 1;
    devices.push({
      typeId: type.id, subtypeId: subtype.id,
      label: clean(item.label, 30), locationName: clean(item.locationName, 80),
      x: x !== null && y !== null ? x : null, y: x !== null && y !== null ? y : null,
      quantity, manufacturer: clean(item.manufacturer, 80), model: clean(item.model, 80), reason: clean(item.reason, 160),
    });
  }
  return { devices, notes: clean(parsed.notes, 2000) };
}

/** Turns accepted suggestions into placements, numbering labels the same way the editor does. */
export function placementsFromSuggestions(
  suggestions: AiSuggestion[],
  existing: Placement[],
  area: { left: number; top: number; width: number; height: number },
  iconScale: number,
): Placement[] {
  const used = new Set(existing.map(item => item.label));
  const inset = 20, step = Math.max(34, 0.52 * iconScale);
  const columns = Math.max(1, Math.floor((area.width - inset * 2) / step));
  let parked = 0;
  return suggestions.map(suggestion => {
    const type = deviceTypes.find(entry => entry.id === suggestion.typeId)!;
    const subtype = type.subtypes.find(entry => entry.id === suggestion.subtypeId) || type.subtypes[0];
    let label = suggestion.label && !used.has(suggestion.label) ? suggestion.label : "";
    if (!label) {
      let number = 1;
      while (used.has(`${type.abbreviation}-${String(number).padStart(2, "0")}`)) number++;
      label = `${type.abbreviation}-${String(number).padStart(2, "0")}`;
    }
    used.add(label);
    // Devices without a location are parked in rows along the top of the plan to be dragged into place.
    let x: number, y: number;
    if (suggestion.x !== null && suggestion.y !== null) {
      x = area.left + suggestion.x * area.width;
      y = area.top + suggestion.y * area.height;
    } else {
      x = area.left + inset + (parked % columns) * step;
      y = area.top + inset + Math.floor(parked / columns) * step;
      parked++;
    }
    x = Math.min(area.left + area.width - inset, Math.max(area.left + inset, x));
    y = Math.min(area.top + area.height - inset, Math.max(area.top + inset, y));
    const dualFov = subtype.fovCount === 2;
    return {
      id: crypto.randomUUID(), typeId: type.id, subtypeId: subtype.id, x, y, label,
      manufacturer: suggestion.manufacturer || subtype.manufacturer || "", model: suggestion.model || subtype.model || "",
      iconScale, installStatus: "NOT_STARTED",
      fovEnabled: !!subtype.fov, fovAngle: subtype.angle || 90, fovRange: subtype.range || 30, fovRotation: 0, fovColor: "#00aee8",
      ...(dualFov ? { fov2Enabled: true, fov2Angle: subtype.angle || 90, fov2Range: subtype.range || 30, fov2Rotation: 180, fov2Color: "#8b5cf6" } : {}),
      ...(suggestion.locationName ? { locationName: suggestion.locationName } : {}),
      ...(suggestion.quantity > 1 ? { quantity: suggestion.quantity } : {}),
    } satisfies Placement;
  });
}
