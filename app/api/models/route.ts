import { modelsUrl } from "@/lib/llm";

// List available models from the configured local LLM so the user can pick one.
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

export async function POST(request: Request) {
  let body: { baseUrl: string };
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
      headers: { "Content-Type": "application/json" },
    });

    if (!res.ok) {
      return Response.json({ models: [] }, { status: res.status });
    }

    const data = (await res.json()) as {
      data?: { id: string }[];
    };

    const models = (data.data ?? [])
      .map((m) => m.id)
      .filter(Boolean)
      .sort();

    return Response.json({ models });
  } catch {
    return Response.json({ models: [] });
  }
}
