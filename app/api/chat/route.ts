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
  // The composer's lightbulb: ask the upstream server to reason (true) or
  // explicitly not to (false). Absent = nothing to say, so the request keeps
  // its plain shape.
  thinking?: boolean;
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

// Servers disagree on how thinking is asked for, and strict ones reject a knob
// they do not know: Ollama's OpenAI-compatible endpoint takes a top-level
// `think`, vLLM/Qwen-style servers a chat_template_kwargs enable_thinking,
// OpenAI-style validators answer 400 for both. So the knobs go over together
// and, if the server bounces that request, the SAME request is replayed without
// them (the turn still streams) — and the (base URL, model) pair is remembered
// so a server that cannot be told later stops paying that extra round trip per
// message. A server that ignores the knobs still streams its own reasoning,
// which the Thinking… indicator shows just as well.
const thinkingRejected = new Set<string>();

export async function POST(request: Request) {
  let body: ChatRequest;
  try {
    body = await request.json();
  } catch {
    return new Response("Invalid request body", { status: 400 });
  }

  const { messages, baseUrl, model, thinking } = body;

  if (!baseUrl || !Array.isArray(messages) || messages.length === 0) {
    return new Response("Missing messages or base URL", { status: 400 });
  }

  const endpoint = chatUrl(baseUrl);
  // Keyed by base URL AND model: a server that refuses the knobs for one model
  // still has to be asked about them for another.
  const key = `${baseUrl} ${model ?? ""}`;
  const askThinking = thinking !== undefined && !thinkingRejected.has(key);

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

  // One POST upstream, with or without the thinking knobs — the retry below
  // replays exactly the same request without them, so only the knobs differ.
  const askUpstream = (
    withThinking: boolean,
  ): Promise<Response> =>
    fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: model || undefined,
        messages: outbound,
        stream: true,
        ...(withThinking
          ? { think: thinking, chat_template_kwargs: { enable_thinking: thinking } }
          : {}),
      }),
    });

  try {
    let upstream = await askUpstream(askThinking);

    // A rejected knob request must never lose the turn: replay it plain and
    // remember that this server cannot be told, so the user's next message
    // goes over in one request again.
    if (!upstream.ok && askThinking) {
      const detail = await upstream.text().catch(() => "");
      const plain = await askUpstream(false);
      if (plain.ok && plain.body) {
        thinkingRejected.add(key);
        upstream = plain;
      } else {
        return new Response(
          // The knob-rejection text is the useful one: it usually names the
          // parameter the server complained about.
          detail || `Local LLM responded with status ${upstream.status}`,
          {
            status: upstream.status,
            headers: { "Content-Type": "text/plain" },
          },
        );
      }
    }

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
