import type { Metadata } from "next";
import { AppHeader } from "@/app/components/app-header";
import { requireProductUser } from "@/app/lib/product-user";
import { NetworkPlanEditor } from "./network-plan-editor";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Network plan" };

export default async function NetworkPlanPage({ params }: { params: Promise<{ projectId: string; planId: string }> }) {
  const { projectId, planId } = await params;
  const user = await requireProductUser(`/projects/${projectId}/network/${planId}`);
  return <main className="app-shell"><AppHeader user={user} /><NetworkPlanEditor projectId={projectId} planId={planId} /></main>;
}
