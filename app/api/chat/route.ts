import { chatUrl, mcpUrl, CHARS_PER_TOKEN } from "@/lib/llm";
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
// EVIDENCE the server actually ran the search. Three proofs, one per server
// family. On llama-server hosts (Unsloth Studio…) the tool loop emits nothing,
// so the reference app detects two indirect things: a custom `event: tool_result`
// SSE line, and the prompt-token jump in the usage chunk that `stream_options:
// {include_usage: true}` unlocks (the scraped results are injected as context,
// so usage.prompt_tokens explodes far above what we sent) — the jump heuristic
// exists at all BECAUSE those servers are silent. PolyStrata is not silent: it
// writes its tool loop's progress as extra chunks, and that is the third and
// most direct proof. `expectedTokens > 0` means the globe was on and this
// turn's request carried the search fields; 0 turns the two indirect proofs
// off. `mcpEvidence` turns the direct one off the same way, so a Studio server
// never reads a chunk shape it does not have and vice versa.
const searchMarker = "\u0001";

// What a stream turned out to hold, reported back to the caller (the stream
// itself only ever yields deltas and markers). A reply can end without a
// single visible character: the model emits an OpenAI-style tool call, the
// server stops with finish_reason "tool_calls" and expects the caller to run
// it, and there is nothing here to run — see the replay below. `reasoningText`
// keeps a bounded copy of the thinking so such a turn can still show something
// honest instead of an empty bubble.
interface StreamOutcome {
  textChars: number;
  toolCall: boolean;
  reasoningText: string;
}

// Enough to read as an answer, small enough that a model thinking out loud for
// pages cannot grow a response without limit.
const reasoningCap = 4000;

async function* streamContent(
  body: ReadableStream<Uint8Array> | null,
  expectedTokens: number,
  mcpEvidence: boolean,
  outcome?: StreamOutcome,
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
            delta?: {
              content?: string;
              reasoning?: string;
              reasoning_content?: string;
              tool_calls?: unknown[];
            };
          }[];
          usage?: { prompt_tokens?: number };
          strata_mcp?: { event?: string; ok?: boolean };
        };
        // PolyStrata reports every MCP call as extra SSE chunks with a
        // TOP-LEVEL strata_mcp field (start/call/result/limit, never model
        // text): an `event:"result"` that came back `ok` is that server's own
        // proof a tool ran. Its activity is otherwise invisible here — the
        // waits between rounds arrive as `: keep-alive` comment lines, which
        // the data:-only parser skips, and the tool names never reach text.
        if (mcpEvidence && json.strata_mcp?.event === "result" && json.strata_mcp.ok)
          yield searchedEvidence();
        const promptTokens = json.usage?.prompt_tokens;
        // The jump heuristic: we sent roughly expectedTokens of prompt; scraped
        // search results pushed in by the server inflate prompt_tokens far
        // beyond it. Mirrors the reference app's 1.35x + 400 threshold.
        if (expectedTokens > 0 && promptTokens && promptTokens > expectedTokens * 1.35 + 400) yield searchedEvidence();
        const delta = json.choices?.[0]?.delta;
        if (!delta) continue;
        if (outcome && !outcome.toolCall && delta.tool_calls?.length)
          outcome.toolCall = true;
        const reasoning = delta.reasoning || delta.reasoning_content;
        if (reasoning) {
          if (outcome && outcome.reasoningText.length < reasoningCap)
            outcome.reasoningText += reasoning;
          yield thinkingMarker;
        }
        if (delta.content) {
          if (outcome) outcome.textChars += delta.content.length;
          yield delta.content;
        }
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
// the thinking knobs alive for it. PolyStrata is not this shape's customer at
// all — see probeMcp below — and never receives these fields.
const searchRejected = new Set<string>();

// A second search dialect exists, and neither dialect's fields do anything on
// the other's server: PolyStrata (a llama.cpp host with a tool loop of its own)
// wants a top-level `strata_mcp: true` and runs whatever MCP servers its
// config names — on the user's box, the DuckDuckGo search server — resuming
// generation with the results already in context. Measured on that server: it
// takes the Studio fields with a 200 and IGNORES them, so a reply there would
// read as a plain-memory answer while the user waits for a search that never
// ran; the fields therefore go to exactly one dialect, never both. `GET
// {base}/mcp` answers on no other host, so it is both the fingerprint and the
// source of the real tool names (`duckduckgo__search`) the note above quotes.
// Probed once per (base URL, key) while the globe is on; a probe that does not
// answer is simply "not PolyStrata", and the Studio path continues untouched.
// A NO answer is re-probed after a minute — the only way to attach an MCP
// server is a config edit plus a restart of POLYSTRATA, never of this app —
// while a found server is kept for the lifetime of the route module.
interface McpInfo {
  servers: string[];
  tools: string[];
}
const mcpProbed = new Map<string, { info: McpInfo | null; at: number }>();
const mcpProbeTimeoutMs = 3000;
const mcpNegativeTtlMs = 60_000;

async function probeMcp(baseUrl: string, apiKey?: string): Promise<McpInfo | null> {
  const key = `${baseUrl}\u0000${apiKey ?? ""}`;
  const seen = mcpProbed.get(key);
  if (seen && (seen.info || Date.now() - seen.at < mcpNegativeTtlMs)) return seen.info;
  // A server with no /mcp answers in milliseconds with a 404; the timeout only
  // guards against one that accepts the connection and never replies.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), mcpProbeTimeoutMs);
  let info: McpInfo | null = null;
  try {
    const res = await fetch(mcpUrl(baseUrl), {
      headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {},
      signal: controller.signal,
    });
    if (res.ok) {
      const json: { servers?: { name?: string; tools?: { name?: string }[] }[] } =
        await res.json();
      // The `servers` array is the fingerprint: no other server answers /mcp
      // with one, and its presence — even empty — means this is PolyStrata.
      if (Array.isArray(json.servers))
        info = {
          servers: json.servers
            .map((s) => s?.name)
            .filter((n): n is string => typeof n === "string" && n.length > 0),
          tools: json.servers
            .flatMap((s) => (Array.isArray(s?.tools) ? s.tools.map((t) => t?.name) : []))
            .filter((n): n is string => typeof n === "string" && n.length > 0),
        };
    }
  } catch {
    // No answer at all: refused, missing, or unreachable — "not PolyStrata".
  } finally {
    clearTimeout(timer);
  }
  mcpProbed.set(key, { info, at: Date.now() });
  return info;
}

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
  // Which search dialect this turn speaks, decided once per turn by the probe
  // above: `null` = Studio/llama-server fields, an object = PolyStrata's
  // `strata_mcp`. A turn with the globe off never probes.
  const mcp = askSearch ? await probeMcp(baseUrl, apiKey) : null;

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
  //
  // When the server told us its real tool names (PolyStrata's GET /mcp), the
  // note QUOTES them: that server merges each MCP tool into the prompt as
  // `<serverName>__<toolName>`, and the served template still advertises its
  // own dead `google_search:search` besides, so naming `duckduckgo__search` is
  // what stops the model calling a tool nothing here can run.
  const searchNote = (tools?: string[]) => {
    const nameRule = tools?.length
      ? `- Use ONLY these tool names, exactly as written: ${tools.map((t) => `\`${t}\``).join(", ")}. Any other name ("search", "google_search:search") is NOT a tool here; calling one ends your turn with nothing sent.\n`
      : "";
    return (
      "LIVE WEB SEARCH IS ENABLED for this conversation. Real search tools run on " +
      "the server; when you call one, you get fresh web results in your next turn. " +
      "Rules:\n" +
      "- Never say you cannot search or browse - you can, via these tools. Today is " +
      `${new Date().toISOString().slice(0, 10)}; anything at or before that date is NOT the future, so "latest"/"as of"/recent months need a search, never a refusal.\n` +
      nameRule +
      "- For recent/current things (events, prices, dates, rankings, \"latest\", \"as of\", \"still true\"), " +
      "call the search tool and answer from its results, naming the source and its date.\n" +
      "- For timeless background, answer from your own knowledge without searching."
    );
  };
  // Built ONCE per turn, because the request body and the token estimate below
  // both read it, and the two must never disagree about what went on the wire.
  const searchNoteText = searchNote(mcp?.tools);

  // The counterpart to the search note, for the replay below: the search note
  // pushes the model TOWARD calling a tool, so a turn that has to come back as
  // prose instead needs the opposite instruction. Measured on the user's
  // server: with this note (or the plain `tool_choice: "none"` knob) the model
  // answers in 3-5 s where the same question had died on a tool call.
  const noToolsNote =
    "Answer in plain text only. You may NOT call a tool or function for this " +
    "request: none is available here, and a tool call would reach the user as " +
    "an empty reply. If the answer needs live data you do not have, say so and " +
    "answer as well as you can from what you know.";

  // One POST upstream, with or without the thinking knobs, with or without the
  // web-search fields, and optionally as the NO-TOOL recovery ask — each
  // variant differs only by those knobs (and the note that goes with them), so
  // the retries below replay the same turn with fewer knobs.
  const askUpstream = (
    withThinking: boolean,
    withSearch: boolean,
    noTools = false,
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
        messages:
          withSearch || noTools
            ? [
                {
                  role: "system",
                  content: withSearch ? searchNoteText : noToolsNote,
                },
                ...outbound,
              ]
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
          ? mcp
            ? {
                // The PolyStrata dialect: its server-side loop runs the MCP
                // tools its config names (here DuckDuckGo search/fetch/expand),
                // appends the results, and resumes generation — up to its own
                // max_rounds per answer. This one flag is all it takes; the
                // Studio fields above mean nothing here and are left off,
                // because PolyStrata would answer from memory while the user
                // waited (a 200 that looks exactly like an unsearched turn).
                strata_mcp: true,
                // The usage chunk is still asked for as a SECOND proof: this
                // server also inflates prompt_tokens with the injected results
                // (measured 1.9k→5.2k for a one-line question), so the chip
                // survives even if a future build stops writing strata_mcp.
                stream_options: { include_usage: true },
              }
            : {
                // The Studio / llama-server dialect: top-level
                // `enable_tools: true, enabled_tools: ["web_search"]` — the
                // same server-side tool switch Studio's own Chat tab enables
                // — plus `permission_mode: "off"`, REQUIRED because Studio
                // defaults to tool CONFIRMATION, which 400-rejects a streaming
                // tool call and leaves the model writing tool markup on paper
                // instead of one running. Studio silently IGNORES the older
                // top-level `tools: [{type: "web_search"}]` spelling (a 200
                // with no search — the answer would misleadingly come from
                // memory), so it is not sent.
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
        ...(noTools
          ? {
              // The OpenAI-standard "talk, don't call tools" switch, alongside
              // the note because strict servers drop unknown fields and one of
              // the two lands on every shape we have measured.
              tool_choice: "none",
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
    // mistaken for a searched one — and the no-tool replay has to reuse the
    // SAME thinking knobs this server already accepted, not the ones a replay
    // had to drop.
    let attemptedSearch = askSearch;
    let attemptedThinking = askThinking;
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
        attemptedThinking = withThinking;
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
        const enqueue = (text: string) => controller.enqueue(encoder.encode(text));
        // One pass over an upstream stream, markers and all, reporting what it
        // turned out to hold.
        const pump = async (
          res: Response,
          expectedTokens: number,
          mcpEvidence: boolean,
        ): Promise<StreamOutcome> => {
          const outcome: StreamOutcome = {
            textChars: 0,
            toolCall: false,
            reasoningText: "",
          };
          for await (const delta of streamContent(
            res.body,
            expectedTokens,
            mcpEvidence,
            outcome,
          )) {
            enqueue(delta);
          }
          return outcome;
        };
        try {
          // Feed the searched-evidence detectors what the winning request
          // actually sent: the search note only rode along when the fields
          // did, and the ≈3.5 chars/token rule is the shared CHARS_PER_TOKEN.
          const expectedTokens = attemptedSearch
            ? (searchNoteText.length + sentTextChars) / CHARS_PER_TOKEN
            : 0;
          // The chunk-based detector only makes sense on the dialect that
          // writes those chunks; on a Studio server it would just sit unused.
          const mcpEvidence = attemptedSearch && mcp !== null;
          let outcome = await pump(upstream, expectedTokens, mcpEvidence);

          // A turn that streamed any reply at all is done. A turn that streamed
          // NOTHING is not the model having nothing to say: measured against
          // the user's PolyStrata server, the chat template baked into the
          // served model advertises a `google_search:search` of its own (it is
          // in the template — GET /mcp lists only the DuckDuckGo server), so on
          // a turn without the search fields a current-facts question answers
          // with a bare tool call, the engine stops at finish_reason
          // "tool_calls" waiting for a client
          // that does not exist, and the user sees an empty bubble. Asking the
          // same turn again with the tools taken away answers in 3-5 s, so
          // replay it ONCE that way: the thinking knobs this server already
          // accepted stay, the search fields and their note go, since a search
          // is exactly what cannot be honoured here. Deliberately not
          // remembered per server: a host whose search loop really does run
          // needs this only when the model goes off-script, and never asking
          // again is the price of never disabling a working search.
          if (outcome.textChars === 0) {
            const retry = await askUpstream(
              attemptedThinking,
              false,
              true,
            ).catch(() => null);
            if (retry && retry.ok && retry.body)
              outcome = await pump(retry, 0, false);
          }

          // Last resort, so a reply cannot come back as an empty bubble: if the
          // replay had no answer either, the model's own thinking is the only
          // text that came back, and showing it beats showing nothing.
          if (outcome.textChars === 0) {
            const thinking = outcome.reasoningText.trim();
            enqueue(
              thinking ||
                (outcome.toolCall
                  ? "The reply ended in a tool call, and this server does not run tools, so there was no text to show."
                  : "The server returned no text for this reply."),
            );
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
