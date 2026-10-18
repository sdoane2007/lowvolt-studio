"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { SignaturePad } from "@/app/components/signature-pad";
import styles from "./public.module.css";

export function PrintButton({ label }: { label: string }) {
  return <button type="button" className="action-button secondary" onClick={() => window.print()}>{label}</button>;
}

/** Title, terms checkbox, and the signature pad. On success the page reloads to show the signed proposal. */
export function ApproveProposal({ token, defaultName, company }: { token: string; defaultName: string; company: string }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [agree, setAgree] = useState(false);
  return <SignaturePad defaultName={defaultName} prompt="Sign with your finger or mouse in the box." submitLabel="Approve and sign" ready={agree}
    onSign={async (name, image) => {
      const response = await fetch(`/api/p/${token}/approve`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, title, image, agree }) });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "Your approval could not be saved. Try again.");
      router.refresh();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }}>
    <div className={styles.approveFields}>
      <label><span>Your title (optional)</span><input value={title} maxLength={120} placeholder="e.g. Facilities Manager" onChange={(event) => setTitle(event.target.value)} /></label>
      <label className={styles.agree}><input type="checkbox" checked={agree} onChange={(event) => setAgree(event.target.checked)} /><span>I have read this proposal and accept it, including its terms, on behalf of my organization, and I authorize {company} to proceed.</span></label>
    </div>
  </SignaturePad>;
}
