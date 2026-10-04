import type { Metadata } from "next";
import { requireProductUser } from "@/app/lib/product-user";
import { PrintEditor } from "./print-editor";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Blueprint editor" };

export default async function PrintEditorPage({ params }: { params: Promise<{ projectId: string; printId: string }> }) {
  const { projectId, printId } = await params;
  const user = await requireProductUser(`/projects/${projectId}/prints/${printId}`);
  return <PrintEditor projectId={projectId} printId={printId} userName={user.displayName} />;
}
