import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AccountForm } from "@/app/components/account-form";
import { AuthShell } from "@/app/components/auth-shell";
import { isAccountServiceConfigured } from "@/app/lib/firebase-auth";
import { getAuthorizedProductUser } from "@/app/lib/product-user";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const returnTo = safeReturnTo(single(params.return_to));
  if (await getAuthorizedProductUser()) redirect(returnTo);
  const notice = params.created
    ? params.verification === "resend"
      ? "Account created. Log in once below to send a fresh verification email."
      : "Account created. Check your email to verify it, then log in."
    : params.verified
      ? "Email verified. You can log in now."
      : params.reset
        ? "Password updated. Log in with your new password."
        : params.signed_out
          ? "You’re signed out of LowVolt Studio."
          : "";

  return (
    <AuthShell eyebrow="Welcome back" title="Log in to LowVolt Studio" intro="Use the LowVolt Studio account created for your company—not a ChatGPT account.">
      <AccountForm mode="login" configured={isAccountServiceConfigured()} returnTo={returnTo} notice={notice} />
    </AuthShell>
  );
}

function single(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

function safeReturnTo(value: string | undefined) {
  return value?.startsWith("/") && !value.startsWith("//") ? value : "/dashboard";
}
