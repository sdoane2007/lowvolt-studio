import {
  AccountServiceError,
  sendPasswordReset,
} from "@/app/lib/firebase-auth";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!email) return Response.json({ error: "Enter your email address." }, { status: 400 });
    await sendPasswordReset(email);
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof AccountServiceError) {
      return Response.json({ error: error.message, code: error.code }, { status: error.status });
    }
    return Response.json({ error: "The reset email could not be sent." }, { status: 500 });
  }
}
