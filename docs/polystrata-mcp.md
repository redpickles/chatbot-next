# PolyStrata web search via MCP

Notes from wiring live web search to a PolyStrata server (`http://10.0.0.35:8080`,
single-model build `gemma-4-26b-a4b-ud-q4_k_m`). Everything under "PolyStrata does" is read from
[`simplexai-labs/PolyStrata`](https://github.com/simplexai-labs/PolyStrata) `main` source
(`serve/server.py`, `serve/mcp.py`), not inferred.

## Why search does not work today

PolyStrata has a real server-side tool loop, but an API request must **opt in**:

```python
use_mcp = req.get("strata_mcp") is True and svc.mcp is not None   # server.py:6626
```

`svc.mcp` exists only when the run config declares `"mcp_servers"`. So a `/v1/chat/completions`
client that sends neither gets no tools at all — and the served Gemma template still lets the
model emit a `google_search:search` call from its own weights, which nothing can run. That is the
blank reply the proxy used to stream (see `ai_state.md`, empty-turn gotcha).

Other facts that matter here:

- `tool_choice: "none"` sets `tools = None` server-side (server.py:6617) — the proxy's toolless
  replay is honoured, not ignored.
- MCP tools are merged into the prompt's tool list as `<serverName>__<toolName>` (`mcp.py:526`,
  `_clean` keeps `A-Za-z0-9_-`), so a config entry named `web` with a `search` tool is offered as
  `web__search`.
- Loop shape: the model's MCP call runs on the server, results are appended, generation resumes —
  up to `"mcp": {"max_rounds": N}` per answer. A tool that errors gives the model `error: ...` text
  instead of ending the turn.
- The stream carries activity as extra SSE chunks with a **top-level** `strata_mcp` field
  (`server.py:5498-5501`), e.g. `{event:"start"|"call"|"result"|"limit", id, name, server, tool,
  arguments, round, ok, text, chars, truncated, ms}`. While a tool runs, the server writes SSE
  comment keep-alives (`": keep-alive\n\n"`), which our `data:`-only parser skips safely.
- `GET /mcp` (needs the API key) returns `{servers:[{name,transport,status,error,tools:[{name,
  tool,description}]}], tools:N, settings:{timeout_s,max_result_chars,max_rounds}}` — a clean
  PolyStrata fingerprint, and the source of real tool names for the search note.

## Security gate the proxy passes

MCP calls are refused for a foreign browser origin (`_own_page`, server.py:6474) unless the config
lists `trusted_origins`. A request with `Content-Type: application/json` and **no `Origin` header**
is treated as "a client that is no browser" and allowed (server.py:6523) — our Node proxy sends no
Origin, so it passes without any config change.

## Configuring a search server

In the model's `strata-<model>.json` under `"mcp_servers"` (or a separate
`--mcp-config file.json` with an `mcpServers` block). Restart PolyStrata after a change; the server
window prints `MCP server 'web': 3 tools (search, ...)`, and the Monitor tab shows status.

| Option | Install | Key needed | Notes |
|---|---|---|---|
| **DuckDuckGo MCP** (recommended start) | `uvx duckduckgo-mcp-server` | none | Verified working from this PC in Nov 2026 (`search`, `fetch_content`, `expand_link`; real results). **Blocked from this network since ~Dec 2026 — see "DuckDuckGo is blocked from this network" below.** Built-in limits (`DDG_SEARCH_RPM` 30/min, `DDG_SAFE_SEARCH`, `DDG_REGION`). Scrapes DDG, so it can rate-limit. |
| **Brave Search** | `npx -y @brave/brave-search-mcp-server@latest` | Brave API key (free tier) | Official, structured API results rather than scraping. v2.1.4 (Sep 2026). |
| **open-webSearch** | `npx -y open-websearch@latest` | none | `MODE=stdio DEFAULT_SEARCH_ENGINE=duckduckgo`; verified stdio handshake, tool `web-search` plus per-site fetchers. Multi-engine, active (2.2.0, Sep 2026). |
| **SearXNG + mcp-searxng** | `uvx mcp-searxng` + own SearXNG with JSON output | none | Best privacy/control; needs a running SearXNG (no Docker on this PC). |
| **Tavily / Exa / Firecrawl (hosted)** | Tavily also works as `"url": "https://mcp.tavily.com/mcp/?tavilyApiKey=…"` | paid/free API key | **Chosen 2026-12-14** — hosted, no card (1,000 credits/mo), live-verified. Exa `exa-mcp-server`, Firecrawl `firecrawl-mcp` are the alternatives. |

Run the server **on the PolyStrata box** (that is where `uvx`/`npx` must be on `PATH`). If that
machine has no Python/Node, run it here and point PolyStrata at it over the LAN:

```json
"mcp_servers": { "web": { "url": "http://10.0.0.61:7070/mcp" } }
```

started with `uvx duckduckgo-mcp-server --transport streamable-http --host 0.0.0.0 --port 7070`
(Streamable HTTP only; PolyStrata rejects the old SSE transport). **Verified**: started this on
`127.0.0.1:7070` on this PC and a raw JSON-RPC `POST /mcp` `initialize` returned HTTP 200 with
`serverInfo:{name:"ddg-search"}`. Binding `0.0.0.0` lets anything on the LAN run tools on that PC —
bind `127.0.0.1` and tunnel, or run on the PolyStrata box instead.

## What the app does now (shipped, v0.1.6.0)

All four items below are implemented in `app/api/chat/route.ts`; this file stays as the research
record, and the wire contract lives in `docs/implementation-notes.md` ("Wire details").

1. `probeMcp` GETs `{base}/mcp` (key included, `mcpUrl` in `lib/llm.ts` strips a trailing `/v1`),
   once per base URL + key while the globe is on. A JSON body with a `servers` array ⇒ PolyStrata.
   A no/timeout/404 ⇒ "not PolyStrata" and the Studio fields go out unchanged; negatives are
   retried after a minute, positives kept.
2. The probe's `servers[].tools[].name` list is quoted INSIDE the search note. The real server is
   named `duckduckgo`, not `web`, so the model is told `duckduckgo__search`,
   `duckduckgo__fetch_content` and `duckduckgo__expand_link` — and told that any other name,
   including the template's own `google_search:search`, cannot run.
3. The chip lights on `strata_mcp` chunks with `event:"result"` and `ok:true`. The `tool_result`
   line and the token-jump heuristic stay as second proofs for the other dialect.
4. `strata_mcp` is never sent on the toolless replay.

Measured on `10.0.0.35:8080` (`gemma-4-26b-a4b-ud-q4_k_m`) on 2026-11-22, all through the app's own
`/api/chat`:

- `GET /mcp` → `duckduckgo`, transport `http`, status `ready`, `serverInfo ddg-search`, 3 tools,
  `settings {timeout_s:60, max_result_chars:20000, max_rounds:8}`.
- A one-line weather question with `strata_mcp: true` ran 4 rounds (`search` → `fetch_content` →
  `search` → `fetch_content`), prompt_tokens 1,822 → 5,156, `finish_reason:"stop"`, and the answer
  quoted The Weather Network with an observation time. The same question without the flag ends on a
  bare tool call with no text.
- `strata_mcp: true` coexists with all three thinking knobs (200), and the Studio fields get a 200
  but are IGNORED — hence probing instead of sending both dialects.
- The route emits the search marker at byte ~26, before any answer text, so the chip lights during
  the tool rounds rather than at the end.

Known rough edges, not bugs: the DuckDuckGo server's `fetch_content` sometimes returns
`Showing characters 0-0 of 0 total` (a scrape that came back empty); the model then searches again,
which costs a round. `max_rounds` is the server's, and a turn that exhausts it answers from what it
has.

## DuckDuckGo is blocked from this network (diagnosed 2026-12-14)

Symptom: globe on, PolyStrata logs `tool duckduckgo__search: ok, 417 characters` on every
call, and the model replies that the search tool has a technical error. The tool is not
failing — it is succeeding with a canned block message:

- `POST https://html.duckduckgo.com/html` answers **HTTP 202 with an anomaly page** to the
  server's httpx client from this network (reproduced locally with current `uvx
  duckduckgo-mcp-server`; the same war is documented in ddgs #498 and MCP #46/#78). The
  server parses the block page as zero results and returns a fixed message with
  `isError: false`, so PolyStrata logs `ok`, feeds it to the model, which retries and then
  reports the failure.
- The message length pins the install: **417 chars** = 191 base + 226 browser-backend
  advice (the advice is suppressed when curl_cffi is installed), **191 chars** with the
  `[browser]` extra. The 417 in the log proves the PolyStrata box runs plain
  `uvx duckduckgo-mcp-server` without the extra.
- The IP is not hard-banned, but it is a **VPN/datacenter egress**: this PC routes its
  traffic through a WireGuard tunnel (`wgpia0`) that exits at a datacenter IP (178.93.201.237,
  Toronto, AS212238 Datacamp). From that *same* IP, native `curl.exe` with a Chrome UA got
  HTTP 200 and real results while httpx got 202 — so DDG is combining **datacenter/VPN IP
  reputation with the non-browser TLS fingerprint**, not banning the IP outright.
- The `[browser]` extra is not a fix from this network either: curl_cffi's hardcoded
  `chrome131` impersonation (`_request_curl`) got through **1 of 4 attempts** (200, then
  three 202 anomaly pages, 2 s apart) — the same pattern as MCP #78.

Deployment topology (confirmed 2026-12-14): **A** runs chatbot-next → **B** runs PolyStrata
(10.0.0.35, whose `mcp_servers.duckduckgo.url` is `http://10.0.0.85:7070/mcp`) → **C**
(10.0.0.85) runs the DDG MCP. Tested C's MCP **directly** (initialize + four `search` calls,
bypassing PolyStrata): every call logs `DuckDuckGo returned a block signal (HTTP 202) to
httpx`, then tries the curl backend which needs curl_cffi (not installed) → the canned
417-char "no results" with `isError:false`. **Turning C's VPN off did NOT fix it** — DDG is
fingerprint-blocking the httpx client regardless of IP, not banning the VPN exit. C runs the
plain install (no curl_cffi). Remaining DDG-side option: run C with the `[browser]` extra
(`uvx --from "duckduckgo-mcp-server[browser]" duckduckgo-mcp-server --transport streamable-http
--host 0.0.0.0 --port 7070`) — measured ~1/4 from a datacenter IP, may do better on C's
residential line. The robust fix — move to an authenticated API — is Tavily, chosen below.

The fix that avoids the fingerprint war: switch to **Tavily** (chosen 2026-12-14; Brave's
free tier now requires a credit card, Tavily's 1,000 credits/month does not, and its hosted
MCP needs no server process anywhere). Tavily runs its own MCP over streamable-http, so
replace the `duckduckgo` entry under `mcp_servers` with
`"tavily": {"url": "https://mcp.tavily.com/mcp/?tavilyApiKey=<key>"}` (the key lives only
in B's config, never in this repo), restart PolyStrata — and restart this app's dev server
too, because a FOUND `/mcp` probe is cached for the route module's lifetime and the stale
`duckduckgo__*` names in the search note would keep steering the model to tools that no
longer exist. The app itself needs no code change: the note always quotes whatever
`GET /mcp` lists. **Verified live from this PC before wiring** (2026-12-14): `initialize`
→ HTTP 200 with `serverInfo tavily-mcp 4.2.4` over streamable-http, tools
`tavily_search/extract/crawl/map/research`, and a real `tavily_search` returning 4,088 chars
of genuine results (`isError:false`) — the opposite of DDG's canned block message.
**Confirmed working end-to-end** through the app (globe on) after the config swap and
restarting both servers, 2026-12-14.

## Picking a model that actually calls tools

- A model whose chat template emits `<tool_call>` XML (Qwen3.5 base, Mistral Small 3.2) writes the
  call as raw text instead of using native tool calls, so the server's loop never sees it and the
  answer comes back containing markup. Use an `instructions` variant instead
  (`Unsloth/Qwen3.5-35B-A3B`).
- Tool JSON can be truncated mid-array at the default output limit. `extra_body`'s string
  `max_tokens` is IGNORED — raise it through `params.max_tokens`.
- Keep `"thinking": false`. With thinking on, the first streamed line is swallowed and the tool
  round looks like a stall.
