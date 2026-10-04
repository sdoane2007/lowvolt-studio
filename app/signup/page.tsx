import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AccountForm } from "@/app/components/account-form";
import { AuthShell } from "@/app/components/auth-shell";
import { isAccountServiceConfigured } from "@/app/lib/firebase-auth";
import { getAuthorizedProductUser } from "@/app/lib/product-user";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Activate account" };

export default async function SignupPage() {
  if (await getAuthorizedProductUser()) redirect("/dashboard");
  return (
    <AuthShell eyebrow="Invitation required" title="Activate your account" intro="Use the exact email address your LowVolt Studio workspace owner invited.">
      <AccountForm mode="signup" configured={isAccountServiceConfigured()} />
    </AuthShell>
  );
}
