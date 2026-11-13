import { chatUrl, CHARS_PER_TOKEN } from "@/lib/llm";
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
  // The composer's globe: ask the server to answer with a live web search.
  // Only true asks — false/absent keep the plain wire shape.
  webSearch?: boolean;
  // The Settings API key: forwarded upstream as a Bearer Authorization
  // header only when present — absent means no header at all.
  apiKey?: string;
}

// Parse an OpenAI-style SSE stream and yield only the text content deltas.
// Reasoning deltas (Ollama's `reasoning`, DeepSeek/OpenRouter's
// `reasoning_content`) carry no visible text: they are forwarded as a single
// NUL byte so the client can show "Thinking..." while it waits.
const thinkingMarker = "\u0000";

// The web-search counterpart: one \x01 byte yielded as soon as the stream shows
// EVIDENCE the server actually ran the search — the reference app (its Chat
// tab, same servers) detects exactly two things: a custom `event: tool_result`
// SSE line, and the prompt-token jump in the usage chunk that `stream_options:
// {include_usage: true}` unlocks (the scraped results are injected as context,
// so usage.prompt_tokens explodes far above what we sent). The tool loop
// itself emits no markers on these servers, which is WHY the jump heuristic
// exists at all. `expectedTokens > 0` means the globe was on and this turn's
// request carried the search fields; 0 turns the evidence off.
const searchMarker = "\u0001";

async function* streamContent(
  body: ReadableStream<Uint8Array> | null,
  expectedTokens: number,
): AsyncGenerator<string> {
  if (!body) return;
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let searchedYielded = false;
  const searchedEvidence = () => {
    if (searchedYielded) return "";
    searchedYielded = true;
    return searchMarker;
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) {
        // Unsloth's server-side tools stream custom `event: tool_result`
        // SSE lines; one is proof a live search ran.
        if (expectedTokens > 0 && trimmed.startsWith("event:") && /tool/i.test(trimmed)) yield searchedEvidence();
        continue;
      }
      const data = trimmed.slice(5).trim();
      if (data === "[DONE]") return;
      try {
        const json = JSON.parse(data) as {
          choices?: {
            delta?: { content?: string; reasoning?: string; reasoning_content?: string };
          }[];
          usage?: { prompt_tokens?: number };
        };
        const promptTokens = json.usage?.prompt_tokens;
        // The jump heuristic: we sent roughly expectedTokens of prompt; scraped
        // search results pushed in by the server inflate prompt_tokens far
        // beyond it. Mirrors the reference app's 1.35x + 400 threshold.
        if (expectedTokens > 0 && promptTokens && promptTokens > expectedTokens * 1.35 + 400) yield searchedEvidence();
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
// llama-server/Unsloth Studio (and Ollama's shim) a reasoning_effort high/none
// — all three spellings go over together, and, if the server bounces that
// request, the SAME request is replayed without them (the turn still streams)
// — and the (base URL, model) pair is remembered
// so a server that cannot be told later stops paying that extra round trip per
// message. A server that ignores the knobs still streams its own reasoning,
// which the Thinking… indicator shows just as well.
const thinkingRejected = new Set<string>();

// Same idea for the globe button. The wire shape that actually runs a search
// (proven by the knowledge-bits reference app against Unsloth Studio, a llama-
// server host): top-level `enable_tools: true, enabled_tools: ["web_search"]`
// — the same server-side tool switch Studio's own Chat tab enables — plus
// `permission_mode: "off"`, REQUIRED because Studio defaults to tool
// CONFIRMATION, which 400-rejects a streaming tool call and leaves the model
// writing tool markup on paper instead of one running. Studio silently IGNORES
// the older top-level `tools: [{type: "web_search"}]` spelling (a 200 with no
// search — the answer would misleadingly come from memory), so it is not sent.
// Servers that reject the new fields 400, and the retry cascade below drops the
// tool first and remembers this (base URL, model) pair cannot search, keeping
// the thinking knobs alive for it.
const searchRejected = new Set<string>();

export async function POST(request: Request) {
  let body: ChatRequest;
  try {
    body = await request.json();
  } catch {
    return new Response("Invalid request body", { status: 400 });
  }

  const { messages, baseUrl, model, thinking, webSearch, apiKey } = body;

  if (!baseUrl || !Array.isArray(messages) || messages.length === 0) {
    return new Response("Missing messages or base URL", { status: 400 });
  }

  const endpoint = chatUrl(baseUrl);
  // Keyed by base URL AND model: a server that refuses the knobs for one model
  // still has to be asked about them for another.
  const key = `${baseUrl} ${model ?? ""}`;
  const askThinking = thinking !== undefined && !thinkingRejected.has(key);
  // The web-search tool is asked for only while the globe is on, and only for
  // as long as this (base URL, model) pair has not been seen to reject it.
  const askSearch = webSearch === true && !searchRejected.has(key);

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

  // Roughly how much prompt text we send, in characters. Counting the stored
  // messages (content is always a plain string there; pictures ride a
  // sibling field and would inflate the server's own token count in a
  // different unit entirely) can only bias the jump threshold upward via the
  // omitted pictures, never downward.
  const sentTextChars = messages.reduce((n, m) => n + (m.content?.length ?? 0), 0);

  // The globe's request also carries a system-prompt override: without it,
  // models keep insisting they cannot browse the live internet even when the
  // search tools are offered (the knowledge-bits reference app documents this
  // note as REQUIRED). Today's date rides along, because "latest AI news"
  // otherwise reads to the model as future data. The note only goes on
  // requests that actually carry the search fields.
  const searchNote =
    "LIVE WEB SEARCH IS ENABLED for this conversation. Real search tools run on " +
    "the server; when you call one, you get fresh web results in your next turn. " +
    "Rules:\n" +
    "- Never say you cannot search or browse - you can, via these tools. Today is " +
    `${new Date().toISOString().slice(0, 10)}; anything at or before that date is NOT the future, so "latest"/"as of"/recent months need a search, never a refusal.\n` +
    "- For recent/current things (events, prices, dates, rankings, \"latest\", \"as of\", \"still true\"), " +
    "call the search tool and answer from its results, naming the source and its date.\n" +
    "- For timeless background, answer from your own knowledge without searching.";

  // One POST upstream, with or without the thinking knobs and with or without
  // the web-search fields — the retries below replay exactly the same request
  // with fewer knobs, so only the knobs (and the search note) differ.
  const askUpstream = (
    withThinking: boolean,
    withSearch: boolean,
  ): Promise<Response> =>
    fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        // The Settings API key, if any: the OpenAI convention every
        // OpenAI-compatible server accepts (Ollama-style auth, vLLM/llama.cpp
        // --api-key, Moonshot…). Absent key = no header at all.
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: model || undefined,
        messages: withSearch
          ? [{ role: "system", content: searchNote }, ...outbound]
          : outbound,
        stream: true,
        ...(withThinking
          ? {
              think: thinking,
              reasoning_effort: thinking ? "high" : "none",
              chat_template_kwargs: { enable_thinking: thinking },
            }
          : {}),
        ...(withSearch
          ? {
              enable_tools: true,
              enabled_tools: ["web_search"],
              permission_mode: "off",
              // The usage chunk this unlocks is the ONLY evidence llama-server
              // hosts (Unsloth Studio…) give that their server-side tool loop
              // ran: scraped search results are injected as context, so
              // usage.prompt_tokens explodes far above what we sent (direct
              // probe on the user's server: 5,776 prompt tokens for a ~180-
              // token prompt, and the answer quoted Environment Canada with
              // an observation timestamp). The reference app relies on this
              // exact chunk; without it, a ran-or-not search is invisible.
              stream_options: { include_usage: true },
            }
          : {}),
      }),
    });

  try {
    let upstream = await askUpstream(askThinking, askSearch);

    // A knob request the server bounced is replayed one knob kind at a time,
    // the retry the ONLY difference: first the request WITHOUT the search
    // tool (the newer feature — a server that can reason but not search
    // keeps its thinking knobs and its turn), then the request WITHOUT the
    // thinking knobs, then the plain request. The FIRST replay that works
    // names which knob(s) this server cannot be given, and that is
    // remembered for the (base URL, model) pair so a later message pays one
    // request again — a pair that rejects every knob is remembered as
    // rejecting both at once. Only a request left with no knobs to drop that
    // still bounced is a real error, and the FIRST rejection's text is what
    // the user sees: it usually names the parameter the server complained
    // about, while a replayed-without-knobs failure only repeats that the
    // model itself is unhappy.
    let rejectText = "";
    if (!upstream.ok) rejectText = await upstream.text().catch(() => "");
    // Which knob combination actually reached the server: the evidence
    // detector below needs to know whether the winning request carried the
    // search fields (and with them the search note), so a plain turn is never
    // mistaken for a searched one.
    let attemptedSearch = askSearch;
    const replays: [boolean, boolean][] = [];
    if (askSearch) replays.push([askThinking, false]);
    if (askThinking) replays.push([false, askSearch]);
    if (askSearch && askThinking) replays.push([false, false]);
    for (const [withThinking, withSearch] of replays) {
      if (upstream.ok && upstream.body) break;
      const retry = await askUpstream(withThinking, withSearch);
      if (retry.ok && retry.body) {
        if (askSearch && !withSearch) searchRejected.add(key);
        if (askThinking && !withThinking) thinkingRejected.add(key);
        upstream = retry;
        attemptedSearch = withSearch;
      } else {
        await retry.text().catch(() => "");
      }
    }

    if (!upstream.ok || !upstream.body) {
      return new Response(
        rejectText || `Local LLM responded with status ${upstream.status}`,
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
          // Feed the searched-evidence detector what the winning request
          // actually sent: the search note only rode along when the fields
          // did, and the ≈3.5 chars/token rule is the shared CHARS_PER_TOKEN.
          const expectedTokens = attemptedSearch
            ? (searchNote.length + sentTextChars) / CHARS_PER_TOKEN
            : 0;
          for await (const delta of streamContent(upstream.body, expectedTokens)) {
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
