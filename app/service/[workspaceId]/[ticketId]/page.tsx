import type { Metadata } from "next";
import { AppHeader } from "@/app/components/app-header";
import { requireProductUser } from "@/app/lib/product-user";
import { TicketClient } from "./ticket-client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Service ticket" };

export default async function TicketPage({ params }: { params: Promise<{ workspaceId: string; ticketId: string }> }) {
  const { workspaceId, ticketId } = await params;
  const user = await requireProductUser(`/service/${workspaceId}/${ticketId}`);
  return <main className="app-shell"><div className="no-print"><AppHeader user={user} active="service" /></div><TicketClient workspaceId={workspaceId} ticketId={ticketId} userName={user.displayName} /></main>;
}
