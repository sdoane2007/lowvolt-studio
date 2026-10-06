export const ROLES = ["OWNER", "ADMIN", "DESIGNER", "TECHNICIAN", "VIEWER"] as const;

export type ProjectRole = (typeof ROLES)[number];

export const roleDetails: Record<
  ProjectRole,
  { label: string; description: string; short: string }
> = {
  OWNER: {
    label: "Owner",
    short: "Full control",
    description: "Billing, project deletion, members, prints, and design access.",
  },
  ADMIN: {
    label: "Admin",
    short: "Manage company",
    description: "Creates projects, edits designs, and manages designers and field users.",
  },
  DESIGNER: {
    label: "Designer",
    short: "Design projects",
    description: "Creates projects and prints and edits blueprint designs without managing users.",
  },
  TECHNICIAN: {
    label: "Technician",
    short: "Field updates",
    description: "Updates device status, system notes, and field photos on assigned prints.",
  },
  VIEWER: {
    label: "Viewer",
    short: "View only",
    description: "Reviews shared projects and prints without changing the design.",
  },
};

export function isProjectRole(value: unknown): value is ProjectRole {
  return typeof value === "string" && ROLES.includes(value as ProjectRole);
}

export function isValidEmail(value: string) {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function canEdit(role: ProjectRole) {
  return role === "OWNER" || role === "ADMIN" || role === "DESIGNER";
}

export function canUpdateDeviceStatus(role: ProjectRole) {
  return canEdit(role) || role === "TECHNICIAN";
}

export function canEditSystemInfo(role: ProjectRole) {
  return canEdit(role) || role === "TECHNICIAN";
}

export function canManagePrintPhotos(role: ProjectRole) {
  return canEdit(role) || role === "TECHNICIAN";
}

export function canManageMembers(role: ProjectRole) {
  return role === "OWNER" || role === "ADMIN";
}

// Pricing stays hidden from field users; only office roles see cost and sell values.
export function canViewPricing(role: ProjectRole) {
  return canEdit(role);
}

export function canManagePricing(role: ProjectRole) {
  return role === "OWNER" || role === "ADMIN";
}
