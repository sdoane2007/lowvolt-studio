import type { Metadata } from "next";
import { AppHeader } from "@/app/components/app-header";
import { requireProductUser } from "@/app/lib/product-user";
import { ProjectClient } from "./project-client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Project" };

export default async function ProjectPage({ params, searchParams }: { params: Promise<{ projectId: string }>; searchParams: Promise<{ tab?: string | string[] }> }) {
  const { projectId } = await params;
  const query = await searchParams;
  const requestedTab = typeof query.tab === "string" ? query.tab : "";
  const initialTab = requestedTab === "reports" || requestedTab === "users" || requestedTab === "install" || requestedTab === "network" ? requestedTab : "prints";
  const user = await requireProductUser(`/projects/${projectId}`);
  return <main className="app-shell"><AppHeader user={user} /><ProjectClient projectId={projectId} initialTab={initialTab} /></main>;
}
