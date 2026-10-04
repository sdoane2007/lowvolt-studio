import type { Metadata } from "next";
import { AppHeader } from "../components/app-header";
import { requireProductUser } from "../lib/product-user";
import { DashboardClient } from "./dashboard-client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Projects" };

export default async function DashboardPage() {
  const user = await requireProductUser("/dashboard");
  return (
    <main className="app-shell">
      <AppHeader user={user} />
      <DashboardClient />
    </main>
  );
}
