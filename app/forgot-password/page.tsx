import type { Metadata } from "next";
import { AccountForm } from "@/app/components/account-form";
import { AuthShell } from "@/app/components/auth-shell";
import { isAccountServiceConfigured } from "@/app/lib/firebase-auth";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Reset password" };

export default function ForgotPasswordPage() {
  return (
    <AuthShell eyebrow="Account recovery" title="Reset your password" intro="Enter your account email and we’ll send a secure password-reset link.">
      <AccountForm mode="recover" configured={isAccountServiceConfigured()} />
    </AuthShell>
  );
}
