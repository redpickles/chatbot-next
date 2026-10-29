import { chatUrl } from "@/lib/llm";
import type { Message } from "@/lib/llm";

// Proxy the chat request to the configured local LLM and stream back the
// assistant's content deltas. Running this server-side avoids browser CORS
// issues when talking to a local server and lets us parse SSE cleanly.
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

interface ChatRequest {
  messages: Message[];
  baseUrl: string;
  model?: string;
}

// Parse an OpenAI-style SSE stream and yield only the text content deltas.
// Reasoning deltas (Ollama's `reasoning`, DeepSeek/OpenRouter's
// `reasoning_content`) carry no visible text: they are forwarded as a single
// NUL byte so the client can show "Thinking..." while it waits.
const thinkingMarker = "\u0000";

async function* streamContent(
  body: ReadableStream<Uint8Array> | null,
): AsyncGenerator<string> {
  if (!body) return;
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const data = trimmed.slice(5).trim();
      if (data === "[DONE]") return;
      try {
        const json = JSON.parse(data) as {
          choices?: {
            delta?: { content?: string; reasoning?: string; reasoning_content?: string };
          }[];
        };
        const delta = json.choices?.[0]?.delta;
        if (!delta) continue;
        const reasoning = delta.reasoning || delta.reasoning_content;
        if (reasoning) yield thinkingMarker;
        if (delta.content) yield delta.content;
      } catch {
        // Ignore non-JSON or partial lines.
      }
    }
  }
}

export async function POST(request: Request) {
  let body: ChatRequest;
  try {
    body = await request.json();
  } catch {
    return new Response("Invalid request body", { status: 400 });
  }

  const { messages, baseUrl, model } = body;

  if (!baseUrl || !Array.isArray(messages) || messages.length === 0) {
    return new Response("Missing messages or base URL", { status: 400 });
  }

  const endpoint = chatUrl(baseUrl);

  // Vision-capable OpenAI-compatible servers want pictures as content PARTS,
  // so the multimodal form is built here and only here: storage, the UI and
  // older chats keep the plain content string plus a sibling `images` field.
  // A message with no images goes over the wire untouched.
  const outbound = messages.map((m) =>
    m.images?.length
      ? {
          role: m.role,
          content: [
            ...(m.content ? [{ type: "text", text: m.content }] : []),
            ...m.images.map((url) => ({ type: "image_url", image_url: { url } })),
          ],
        }
      : { role: m.role, content: m.content },
  );

  try {
    const upstream = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: model || undefined,
        messages: outbound,
        stream: true,
      }),
    });

    if (!upstream.ok || !upstream.body) {
      const detail = await upstream.text().catch(() => "");
      return new Response(
        detail || `Local LLM responded with status ${upstream.status}`,
        {
          status: upstream.status,
          headers: { "Content-Type": "text/plain" },
        },
      );
    }

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          for await (const delta of streamContent(upstream.body)) {
            controller.enqueue(encoder.encode(delta));
          }
          controller.close();
        } catch (err) {
          controller.error(
            err instanceof Error ? err : new Error(String(err)),
          );
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        // Let chunked streaming pass through unchanged.
        "X-Accel-Buffering": "no",
      },
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : String(err);
    return new Response(
      `Could not reach local LLM at ${endpoint}. Is it running? (${message})`,
      {
        status: 502,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      },
    );
  }
}
