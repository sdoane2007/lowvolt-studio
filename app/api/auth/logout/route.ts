import { clearSessionCookie } from "@/app/lib/firebase-auth";

export async function POST(request: Request) {
  const response = new Response(null, {
    status: 303,
    headers: {
      location: new URL("/login?signed_out=1", request.url).toString(),
      "cache-control": "no-store",
    },
  });
  clearSessionCookie(response);
  return response;
}
