import { and, eq } from "drizzle-orm";
import type { getDb } from "@/db";
import { networkPlans, projects } from "@/db/schema";
import { getProjectRole, requireApiUser } from "./api";
import { cleanDesign, emptyDesign, type NetworkDesign } from "./network-design";

export const cleanPlanName = (value: unknown) => typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, 80) : "";

export function parseDesign(json: string): NetworkDesign {
  try { return cleanDesign(JSON.parse(json)); } catch { return emptyDesign(); }
}

/** Signs in and resolves the caller's role on the project; returns a ready error response otherwise. */
export async function requireProjectAccess(projectId: string) {
  const auth = await requireApiUser();
  if (!auth) return { response: Response.json({ error: "Sign in is required." }, { status: 401 }) } as const;
  const role = await getProjectRole(auth.db, projectId, auth.user.email);
  if (!role) return { response: Response.json({ error: "Project not found or not shared with you." }, { status: 404 }) } as const;
  return { ...auth, role } as const;
}

export const planScope = (projectId: string, planId: string) => and(eq(networkPlans.id, planId), eq(networkPlans.projectId, projectId));
export const touchProject = (db: ReturnType<typeof getDb>, projectId: string, updatedAt: number) => db.update(projects).set({ updatedAt }).where(eq(projects.id, projectId));
