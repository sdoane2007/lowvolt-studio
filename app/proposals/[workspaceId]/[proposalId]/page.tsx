import type { Metadata } from "next";
import { AppHeader } from "@/app/components/app-header";
import { requireProductUser } from "@/app/lib/product-user";
import { ProposalEditor } from "./proposal-editor";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Proposal" };

export default async function ProposalPage({ params }: { params: Promise<{ workspaceId: string; proposalId: string }> }) {
  const { workspaceId, proposalId } = await params;
  const user = await requireProductUser(`/proposals/${workspaceId}/${proposalId}`);
  return <main className="app-shell"><AppHeader user={user} active="proposals" /><ProposalEditor workspaceId={workspaceId} proposalId={proposalId} /></main>;
}
