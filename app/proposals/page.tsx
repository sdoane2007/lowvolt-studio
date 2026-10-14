import type { Metadata } from "next";
import { AppHeader } from "@/app/components/app-header";
import { requireProductUser } from "@/app/lib/product-user";
import { ProposalsClient } from "./proposals-client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Proposals" };

export default async function ProposalsPage() {
  const user = await requireProductUser("/proposals");
  return <main className="app-shell"><AppHeader user={user} active="proposals" /><ProposalsClient /></main>;
}
