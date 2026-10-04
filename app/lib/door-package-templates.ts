import type { DeviceInstallStatus } from "./device-status";

import type { DeviceWire } from "./wire-estimate";

export type Placement = { quantity?: number; wireEstimate?: DeviceWire; locationName?: string; pageNumber?: number; id: string; typeId: string; subtypeId: string; x: number; y: number; label: string; manufacturer: string; model: string; iconScale: number; installStatus: DeviceInstallStatus; statusUpdatedAt?: number; statusUpdatedBy?: string; fovEnabled: boolean; fovAngle: number; fovRange: number; fovRotation: number; fovColor: string; fov2Enabled?: boolean; fov2Angle?: number; fov2Range?: number; fov2Rotation?: number; fov2Color?: string; customName?: string; customAbbreviation?: string; customPhoto?: string; customHasFov?: boolean; doorPackageId?: string };
export type PackageTemplateDevice = Omit<Placement, "wireEstimate" | "locationName" | "pageNumber" | "id" | "label" | "doorPackageId" | "installStatus" | "statusUpdatedAt" | "statusUpdatedBy">;
export type DoorPackageTemplate = { id: string; name: string; displayMode: "package" | "devices"; iconScale: number; devices: PackageTemplateDevice[] };

// Explicit fields prevent project labels, progress, photos and identifiers leaking into new instances.
export function templateDevice(value: unknown): PackageTemplateDevice | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const text = (key: string, max = 200) => typeof v[key] === "string" ? (v[key] as string).slice(0, max) : "";
  const num = (key: string, fallback: number, min: number, max: number) => typeof v[key] === "number" && Number.isFinite(v[key]) ? Math.min(max, Math.max(min, v[key] as number)) : fallback;
  if (!text("typeId") || !text("subtypeId")) return null;
  const color = (key: string, fallback: string) => /^#[0-9a-f]{6}$/i.test(text(key)) ? text(key) : fallback;
  const result: PackageTemplateDevice = {
    quantity: Math.floor(num("quantity", 1, 1, 10000)),
    typeId: text("typeId"), subtypeId: text("subtypeId"), manufacturer: text("manufacturer"), model: text("model"),
    x: num("x", 0, -100000, 100000), y: num("y", 0, -100000, 100000), iconScale: num("iconScale", 100, 20, 200),
    fovEnabled: v.fovEnabled === true, fovAngle: num("fovAngle", 90, 1, 360), fovRange: num("fovRange", 30, 1, 10000),
    fovRotation: num("fovRotation", 0, -360, 360), fovColor: color("fovColor", "#00aee8"),
    fov2Enabled: v.fov2Enabled === true, fov2Angle: num("fov2Angle", 90, 1, 360), fov2Range: num("fov2Range", 30, 1, 10000),
    fov2Rotation: num("fov2Rotation", 180, -360, 360), fov2Color: color("fov2Color", "#8b5cf6"),
  };
  if (result.typeId === "custom") {
    result.customName = text("customName", 80); result.customAbbreviation = text("customAbbreviation", 12) || "CST";
    result.customHasFov = v.customHasFov === true;
    const photo = text("customPhoto", 300000);
    if (/^data:image\/(png|jpeg|webp|gif);base64,[a-z0-9+/=]+$/i.test(photo) || photo.startsWith("/device-library/") || photo.startsWith("/brand/")) result.customPhoto = photo;
  }
  return result;
}

export function instantiatePackageDevices(template: DoorPackageTemplate, packageId: string, point: { x: number; y: number }, existing: Placement[], abbreviation: (device: PackageTemplateDevice) => string): Placement[] {
  const used = new Set(existing.map(item => item.label));
  return template.devices.map(device => {
    const prefix = abbreviation(device);
    let number = 1;
    while (used.has(`${prefix}-${String(number).padStart(2, "0")}`)) number++;
    const label = `${prefix}-${String(number).padStart(2, "0")}`;
    used.add(label);
    return { ...device, id: crypto.randomUUID(), label, doorPackageId: packageId, x: point.x + device.x, y: point.y + device.y, installStatus: "NOT_STARTED" };
  });
}
