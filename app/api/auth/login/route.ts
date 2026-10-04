import {
  AccountServiceError,
  signInFirebaseAccount,
  writeSessionCookie,
} from "@/app/lib/firebase-auth";
import { hasAccountInvitation } from "@/app/lib/account-access";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!email || !password) {
      return Response.json({ error: "Enter your email and password." }, { status: 400 });
    }

    const result = await signInFirebaseAccount(email, password);
    if (!(await hasAccountInvitation(result.user.email))) {
      throw new AccountServiceError(
        "INVITATION_REQUIRED",
        "This email has not been invited to LowVolt Studio.",
        403,
      );
    }
    const response = Response.json({ ok: true, user: result.user });
    writeSessionCookie(response, result.refreshToken);
    return response;
  } catch (error) {
    if (error instanceof AccountServiceError) {
      return Response.json({ error: error.message, code: error.code }, { status: error.status });
    }
    return Response.json({ error: "Sign in could not be completed." }, { status: 500 });
  }
}
