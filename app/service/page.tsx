import type { Metadata } from "next";
import { AppHeader } from "@/app/components/app-header";
import { requireProductUser } from "@/app/lib/product-user";
import { ServiceClient } from "./service-client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Service" };

export default async function ServicePage() {
  const user = await requireProductUser("/service");
  return <main className="app-shell"><AppHeader user={user} active="service" /><ServiceClient userEmail={user.email} /></main>;
}
