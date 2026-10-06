import type { Metadata } from "next";
import { AppHeader } from "@/app/components/app-header";
import { requireProductUser } from "@/app/lib/product-user";
import { CustomersClient } from "./customers-client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Customers" };

export default async function CustomersPage() {
  const user = await requireProductUser("/customers");
  return <main className="app-shell"><AppHeader user={user} active="customers" /><CustomersClient /></main>;
}
