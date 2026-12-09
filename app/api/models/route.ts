import { modelsUrl } from "@/lib/llm";

// List available models from the configured local LLM so the user can pick one.
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

export async function POST(request: Request) {
  let body: { baseUrl: string; apiKey?: string };
  try {
    body = await request.json();
  } catch {
    return new Response("Invalid request body", { status: 400 });
  }

  if (!body.baseUrl) {
    return new Response("Missing base URL", { status: 400 });
  }

  try {
    const res = await fetch(modelsUrl(body.baseUrl), {
      headers: {
        "Content-Type": "application/json",
        // Same Bearer convention as the chat route: the Settings API key is
        // forwarded only when saved — a keyed server 401s the listing
        // without it, which is why Chat.tsx re-fetches models on key edits.
        ...(body.apiKey ? { Authorization: `Bearer ${body.apiKey}` } : {}),
      },
    });

    if (!res.ok) {
      return Response.json({ models: [] }, { status: res.status });
    }

    const data: unknown = await res.json();

    return Response.json({ models: extractModels(data) });
  } catch {
    return Response.json({ models: [] });
  }
}

// Pull model ids out of whatever shape the server answered with. OpenAI's
// `{data: [{id}]}` is the contract, but local servers drift: Ollama's native
// API answers `{models: [{name}]}`, some custom builds answer `{models: ["id"]}`
// or a bare array of strings/objects. Take `id` (then `name`) from objects,
// accept plain strings, dedupe and sort — a listing route that silently yields
// NOTHING for a reachable server is the "● Connected but no model id" trap, so
// be generous about the shape here.
function extractModels(data: unknown): string[] {
  let entries: unknown[] = [];
  if (Array.isArray(data)) {
    entries = data;
  } else if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    if (Array.isArray(obj.data)) entries = obj.data;
    else if (Array.isArray(obj.models)) entries = obj.models;
  }

  const ids: string[] = [];
  for (const entry of entries) {
    if (typeof entry === "string") {
      if (entry) ids.push(entry);
    } else if (entry && typeof entry === "object") {
      const { id, name } = entry as { id?: unknown; name?: unknown };
      if (typeof id === "string" && id) ids.push(id);
      else if (typeof name === "string" && name) ids.push(name);
    }
  }

  return [...new Set(ids)].sort();
}
