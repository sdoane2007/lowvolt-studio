import type { Metadata } from "next";
import { AppHeader } from "@/app/components/app-header";
import { requireProductUser } from "@/app/lib/product-user";
import { InstallsClient } from "./installs-client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Installs" };

export default async function InstallsPage() {
  const user = await requireProductUser("/installs");
  return <main className="app-shell"><AppHeader user={user} active="installs" /><InstallsClient userEmail={user.email} /></main>;
}
