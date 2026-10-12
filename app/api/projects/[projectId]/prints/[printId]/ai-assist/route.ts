import { and, eq } from "drizzle-orm";
import { prints } from "@/db/schema";
import { apiError, getProjectRole, requireApiUser } from "@/app/lib/api";
import { canEdit } from "@/app/lib/access";
import { aiSystemPrompt, aiUserText, parseAiAssistRequest, parseAiReply, type AiAssistRequest } from "@/app/lib/ai-takeoff";

type RouteContext = { params: Promise<{ projectId: string; printId: string }> };
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 20 * 1024 * 1024;
const AI_TIMEOUT_MS = 110_000;

// AI Assist reads the designer's instructions, uploaded documents and the plan's own text, and
// suggests devices to place. Nothing is saved here: the editor shows the suggestions for review and
// saves accepted devices through the normal layout save.
export async function POST(request: Request, context: RouteContext) {
  try {
    const auth = await requireApiUser();
    if (!auth) return Response.json({ error: "Sign in is required." }, { status: 401 });
    const { projectId, printId } = await context.params;
    const role = await getProjectRole(auth.db, projectId, auth.user.email);
    if (!role) return Response.json({ error: "Project access is required." }, { status: 403 });
    if (!canEdit(role)) return Response.json({ error: "Designer access is required to use AI Assist." }, { status: 403 });
    const [print] = await auth.db.select({ id: prints.id }).from(prints).where(and(eq(prints.id, printId), eq(prints.projectId, projectId))).limit(1);
    if (!print) return Response.json({ error: "Print not found." }, { status: 404 });
    if (Number(request.headers.get("content-length")) > MAX_BODY_BYTES) return Response.json({ error: "The documents are too large to send. Try fewer or smaller files." }, { status: 413 });

    const input = parseAiAssistRequest(await request.json().catch(() => null));
    if (!input) return Response.json({ error: "Describe what to add, or upload a document for AI Assist to read." }, { status: 400 });

    const provider = aiProvider();
    if (!provider) return Response.json({ error: "AI Assist is not set up yet. Add an ANTHROPIC_API_KEY or OPENAI_API_KEY secret to the site." }, { status: 503 });

    const reply = provider.kind === "anthropic" ? await askAnthropic(provider.key, provider.model, input) : await askOpenAi(provider.key, provider.model, input);
    let result;
    try { result = parseAiReply(reply); }
    catch { return Response.json({ error: "AI Assist returned an answer that could not be read. Try again or shorten the request." }, { status: 502 }); }
    return Response.json(result);
  } catch (error) {
    if (error instanceof AiServiceError) return Response.json({ error: error.message }, { status: error.status });
    return apiError(error);
  }
}

class AiServiceError extends Error {
  constructor(message: string, public readonly status = 502) { super(message); }
}

function aiProvider() {
  const anthropic = process.env.ANTHROPIC_API_KEY?.trim();
  const openai = process.env.OPENAI_API_KEY?.trim();
  const model = process.env.AI_ASSIST_MODEL?.trim();
  if (anthropic) return { kind: "anthropic" as const, key: anthropic, model: model || "claude-sonnet-5-5" };
  if (openai) return { kind: "openai" as const, key: openai, model: model || "gpt-4.1" };
  return null;
}

async function callAi(url: string, init: RequestInit) {
  let response: Response;
  try { response = await fetch(url, { ...init, signal: AbortSignal.timeout(AI_TIMEOUT_MS) }); }
  catch { throw new AiServiceError("AI Assist took too long to answer. Try a shorter request or fewer documents.", 504); }
  if (response.status === 401 || response.status === 403) throw new AiServiceError("AI Assist could not sign in to the AI service. Check the site's API key.", 503);
  if (response.status === 429) throw new AiServiceError("The AI service is busy right now. Wait a minute and try again.", 429);
  if (!response.ok) throw new AiServiceError("The AI service could not complete the request. Try again shortly.");
  return response.json() as Promise<unknown>;
}

async function askAnthropic(key: string, model: string, input: AiAssistRequest) {
  const content = [
    ...input.images.map(image => ({ type: "image", source: { type: "base64", media_type: image.mediaType, data: image.data } })),
    { type: "text", text: aiUserText(input) },
  ];
  const data = await callAi("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model, max_tokens: 16000, system: aiSystemPrompt(), messages: [{ role: "user", content }] }),
  }) as { content?: { type: string; text?: string }[] };
  return (data.content || []).filter(block => block.type === "text").map(block => block.text || "").join("");
}

async function askOpenAi(key: string, model: string, input: AiAssistRequest) {
  const content = [
    { type: "text", text: aiUserText(input) },
    ...input.images.map(image => ({ type: "image_url", image_url: { url: `data:${image.mediaType};base64,${image.data}` } })),
  ];
  const data = await callAi("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, max_tokens: 16000, response_format: { type: "json_object" }, messages: [{ role: "system", content: aiSystemPrompt() }, { role: "user", content }] }),
  }) as { choices?: { message?: { content?: string } }[] };
  return data.choices?.[0]?.message?.content || "";
}
