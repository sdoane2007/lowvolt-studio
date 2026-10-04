import { hasAccountInvitation } from "@/app/lib/account-access";
import {
  AccountServiceError,
  createFirebaseAccount,
} from "@/app/lib/firebase-auth";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const displayName = clean(body.displayName, 90);
    const email = clean(body.email, 254).toLowerCase();
    const password = typeof body.password === "string" ? body.password : "";

    if (displayName.length < 2) return invalid("Enter your full name.");
    if (!validEmail(email)) return invalid("Enter a valid email address.");
    if (password.length < 10) {
      return invalid("Use a password with at least 10 characters.");
    }
    if (!(await hasAccountInvitation(email))) {
      return Response.json(
        { error: "This email has not been invited to LowVolt Studio." },
        { status: 403 },
      );
    }

    const account = await createFirebaseAccount({
      email,
      password,
      displayName,
    });

    return Response.json({ ok: true, email: account.email, verificationSent: account.verificationSent }, { status: 201 });
  } catch (error) {
    return authError(error);
  }
}

function clean(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function validEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function invalid(message: string) {
  return Response.json({ error: message }, { status: 400 });
}

function authError(error: unknown) {
  if (error instanceof AccountServiceError) {
    return Response.json({ error: error.message, code: error.code }, { status: error.status });
  }
  return Response.json({ error: "Your account could not be created." }, { status: 500 });
}
