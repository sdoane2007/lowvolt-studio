import type { Metadata } from "next";
import { AppHeader } from "@/app/components/app-header";
import { requireProductUser } from "@/app/lib/product-user";
import { TimesheetClient } from "./timesheet-client";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Time" };

export default async function TimePage() {
  const user = await requireProductUser("/time");
  return <main className="app-shell"><AppHeader user={user} active="time" /><TimesheetClient /></main>;
}
