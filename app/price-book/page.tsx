import type { Metadata } from "next";
import { AppHeader } from "@/app/components/app-header";
import { requireProductUser } from "@/app/lib/product-user";
import { PriceBookClient } from "./price-book-client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Price book" };

export default async function PriceBookPage() {
  const user = await requireProductUser("/price-book");
  return <main className="app-shell"><AppHeader user={user} active="price-book" /><PriceBookClient /></main>;
}
