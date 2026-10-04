"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";

type Mode = "login" | "signup" | "recover";

export function AccountForm({
  mode,
  configured,
  returnTo = "/dashboard",
  notice = "",
}: {
  mode: Mode;
  configured: boolean;
  returnTo?: string;
  notice?: string;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [complete, setComplete] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setComplete("");
    const form = event.currentTarget;
    const fields = Object.fromEntries(new FormData(form));

    if (mode === "signup" && fields.password !== fields.confirmPassword) {
      setError("Passwords do not match.");
      setSaving(false);
      return;
    }

    try {
      const response = await fetch(`/api/auth/${mode === "recover" ? "recover" : mode}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(fields),
      });
      const payload = await response.json() as { error?: string; verificationSent?: boolean };
      if (!response.ok) throw new Error(payload.error || "The request could not be completed.");

      if (mode === "login") {
        window.location.assign(returnTo);
        return;
      }
      if (mode === "signup") {
        window.location.assign(payload.verificationSent ? "/login?created=1" : "/login?created=1&verification=resend");
        return;
      }
      form.reset();
      setComplete("If an account exists for that email, a password-reset link is on its way.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The request could not be completed.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="auth-form" onSubmit={submit}>
      {!configured && (
        <div className="auth-alert warning" role="status">
          Account activation is being finished. Please check back shortly.
        </div>
      )}
      {notice && <div className="auth-alert success" role="status">{notice}</div>}
      {error && <div className="auth-alert error" role="alert">{error}</div>}
      {complete && <div className="auth-alert success" role="status">{complete}</div>}

      {mode === "signup" && (
        <label>
          <span>Full name</span>
          <input name="displayName" autoComplete="name" required maxLength={90} placeholder="Shaun Doane" />
        </label>
      )}

      <label>
        <span>Email address</span>
        <input name="email" type="email" autoComplete="email" required placeholder="name@company.com" />
      </label>

      {mode !== "recover" && (
        <label>
          <span>Password</span>
          <input
            name="password"
            type="password"
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            minLength={10}
            required
            placeholder="At least 10 characters"
          />
        </label>
      )}

      {mode === "signup" && (
        <label>
          <span>Confirm password</span>
          <input name="confirmPassword" type="password" autoComplete="new-password" minLength={10} required />
        </label>
      )}

      {mode === "login" && <Link className="auth-forgot" href="/forgot-password">Forgot password?</Link>}

      <button className="auth-submit" disabled={saving || !configured}>
        {saving ? "Please wait…" : mode === "login" ? "Log in" : mode === "signup" ? "Activate account" : "Send reset link"}
        <span>→</span>
      </button>

      <p className="auth-switch">
        {mode === "login" ? (
          <>Have an invitation? <Link href="/signup">Activate your account</Link></>
        ) : mode === "signup" ? (
          <>Already have an account? <Link href="/login">Log in</Link></>
        ) : (
          <><Link href="/login">Return to login</Link></>
        )}
      </p>
    </form>
  );
}
