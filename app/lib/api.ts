import { and, eq, isNull } from "drizzle-orm";
import { getDb, getRuntimeBindings } from "@/db";
import { organizationMembers, organizations, pendingSignups, projectMembers, projects, users } from "@/db/schema";
import { getAccountAccess } from "./account-access";
import { isProjectRole, type ProjectRole } from "./access";
import { getProductUser } from "./product-user";

/** An error whose message is safe to show to the user. */
export class UserError extends Error {
  constructor(message: string, public readonly status = 400) {
    super(message);
  }
}

// The user row and workspace setup only need refreshing occasionally, not on every request.
const USER_SYNC_INTERVAL_MS = 5 * 60 * 1000;

export async function requireApiUser() {
  const user = await getProductUser();
  if (!user) return null;

  const now = Date.now();
  const access = await getAccountAccess(user.email);
  if (!access.invited) return null;
  const { bindings, db } = access;
  const [existing] = await db
    .select({ displayName: users.displayName, lastSeenAt: users.lastSeenAt })
    .from(users)
    .where(eq(users.email, user.email))
    .limit(1);
  const recentlySynced = !!existing
    && existing.displayName === user.displayName
    && now - existing.lastSeenAt < USER_SYNC_INTERVAL_MS;
  if (!recentlySynced) {
    await db
      .insert(users)
      .values({
        email: user.email,
        displayName: user.displayName,
        createdAt: now,
        lastSeenAt: now,
      })
      .onConflictDoUpdate({
        target: users.email,
        set: { displayName: user.displayName, lastSeenAt: now },
      });
    await ensureUserOrganization(db, user.email, user.displayName, now);
  }

  return { user, db, bindings };
}

async function ensureUserOrganization(db: ReturnType<typeof getDb>, email: string, displayName: string, now: number) {
  const memberships = await db.select({ organizationId: organizationMembers.organizationId }).from(organizationMembers).where(eq(organizationMembers.userEmail, email)).limit(1);
  let organizationId = memberships[0]?.organizationId;
  const [pending] = await db.select({ companyName: pendingSignups.companyName }).from(pendingSignups).where(eq(pendingSignups.email, email)).limit(1);
  if (!organizationId) {
    organizationId = crypto.randomUUID();
    const organizationName = pending?.companyName || workspaceName(displayName, email);
    await db.batch([
      db.insert(organizations).values({ id: organizationId, name: organizationName, slug: `${slugify(organizationName)}-${organizationId.slice(0, 8)}`, createdBy: email, createdAt: now, updatedAt: now }),
      db.insert(organizationMembers).values({ organizationId, userEmail: email, role: "OWNER", addedAt: now }),
    ]);
  }
  if (pending) await db.delete(pendingSignups).where(eq(pendingSignups.email, email));
  await db.update(projects).set({ organizationId }).where(and(eq(projects.ownerEmail, email), isNull(projects.organizationId)));

  const sharedOrganizations = await db.select({ organizationId: projects.organizationId, role: projectMembers.role }).from(projectMembers).innerJoin(projects, eq(projectMembers.projectId, projects.id)).where(eq(projectMembers.userEmail, email));
  for (const shared of sharedOrganizations) {
    if (!shared.organizationId || !isProjectRole(shared.role)) continue;
    await db.insert(organizationMembers).values({ organizationId: shared.organizationId, userEmail: email, role: shared.role, addedAt: now }).onConflictDoNothing({ target: [organizationMembers.organizationId, organizationMembers.userEmail] });
  }
}

export async function getMembership(projectId: string, userEmail: string) {
  const bindings = await getRuntimeBindings();
  const db = getDb(bindings.DB);
  const [membership] = await db
    .select()
    .from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userEmail, userEmail)))
    .limit(1);
  return membership ?? null;
}

export async function getProjectRole(db: ReturnType<typeof getDb>, projectId: string, userEmail: string): Promise<ProjectRole | null> {
  const [project] = await db.select({ organizationId: projects.organizationId }).from(projects).where(eq(projects.id, projectId)).limit(1);
  if (!project) return null;
  const [direct] = await db.select({ role: projectMembers.role }).from(projectMembers).where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userEmail, userEmail))).limit(1);
  const [organization] = project.organizationId ? await db.select({ role: organizationMembers.role }).from(organizationMembers).where(and(eq(organizationMembers.organizationId, project.organizationId), eq(organizationMembers.userEmail, userEmail))).limit(1) : [];
  const roles = [direct?.role, organization?.role].filter(isProjectRole);
  return roles.sort((left, right) => roleRank(right) - roleRank(left))[0] || null;
}

function roleRank(role: ProjectRole) { return { OWNER: 5, ADMIN: 4, DESIGNER: 3, TECHNICIAN: 2, VIEWER: 1 }[role]; }
function workspaceName(displayName: string, email: string) { const name = displayName && !displayName.includes("@") ? displayName : email.split("@")[0]; return `${name.slice(0, 70)}'s Workspace`; }
function slugify(value: string) { return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "workspace"; }

export function apiError(error: unknown) {
  if (error instanceof UserError) {
    return Response.json({ error: error.message }, { status: error.status });
  }
  const message = error instanceof Error ? error.message : String(error);
  console.error("API request failed.", error);
  const schemaMissing = message.includes("no such table");
  return Response.json(
    {
      error: schemaMissing
        ? "The project database is being prepared. Please try again shortly."
        : "Something went wrong. Please try again.",
    },
    { status: 500 },
  );
}

export async function getWorkspaceRole(db: ReturnType<typeof getDb>, workspaceId: string, email: string): Promise<ProjectRole | null> {
  const [membership] = await db.select({ role: organizationMembers.role }).from(organizationMembers).where(and(eq(organizationMembers.organizationId, workspaceId), eq(organizationMembers.userEmail, email))).limit(1);
  return isProjectRole(membership?.role) ? membership.role : null;
}
