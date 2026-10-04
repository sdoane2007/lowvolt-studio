import type { Metadata } from "next";
import { AppHeader } from "@/app/components/app-header";
import { requireProductUser } from "@/app/lib/product-user";
import { TeamClient } from "./team-client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Company workspaces" };

export default async function TeamPage() {
  const user = await requireProductUser("/team");
  return <main className="app-shell"><AppHeader user={user} active="team" /><TeamClient /></main>;
}
