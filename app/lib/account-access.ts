import { eq } from "drizzle-orm";
import { getDb, getRuntimeBindings } from "@/db";
import { organizationMembers, projectMembers } from "@/db/schema";

export async function getAccountAccess(email: string) {
  const normalizedEmail = email.trim().toLowerCase();
  const bindings = await getRuntimeBindings();
  const db = getDb(bindings.DB);

  const [organizationMembership, projectMembership] = await Promise.all([
    db
      .select({ email: organizationMembers.userEmail })
      .from(organizationMembers)
      .where(eq(organizationMembers.userEmail, normalizedEmail))
      .limit(1),
    db
      .select({ email: projectMembers.userEmail })
      .from(projectMembers)
      .where(eq(projectMembers.userEmail, normalizedEmail))
      .limit(1),
  ]);

  return {
    invited: Boolean(organizationMembership[0] || projectMembership[0]),
    bindings,
    db,
  };
}

export async function hasAccountInvitation(email: string) {
  return (await getAccountAccess(email)).invited;
}
