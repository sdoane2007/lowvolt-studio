import type { Metadata } from "next";
import { AppHeader } from "@/app/components/app-header";
import { requireProductUser } from "@/app/lib/product-user";
import { ProposalClient } from "./proposal-client";
import styles from "./proposal.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Proposal" };

export default async function ProposalPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const user = await requireProductUser(`/projects/${projectId}/proposal`);
  return <main className="app-shell"><div className={styles.noPrint}><AppHeader user={user} /></div><ProposalClient projectId={projectId} /></main>;
}
