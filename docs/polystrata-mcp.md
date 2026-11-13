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
| **DuckDuckGo MCP** (recommended start) | `uvx duckduckgo-mcp-server` | none | Verified working from this PC: `search`, `fetch_content`, `expand_link`; real results returned. Built-in limits (`DDG_SEARCH_RPM` 30/min, `DDG_SAFE_SEARCH`, `DDG_REGION`). Scrapes DDG, so it can rate-limit. |
| **Brave Search** | `npx -y @brave/brave-search-mcp-server@latest` | Brave API key (free tier) | Official, structured API results rather than scraping. v2.1.4 (Sep 2026). |
| **open-webSearch** | `npx -y open-websearch@latest` | none | `MODE=stdio DEFAULT_SEARCH_ENGINE=duckduckgo`; verified stdio handshake, tool `web-search` plus per-site fetchers. Multi-engine, active (2.2.0, Sep 2026). |
| **SearXNG + mcp-searxng** | `uvx mcp-searxng` + own SearXNG with JSON output | none | Best privacy/control; needs a running SearXNG (no Docker on this PC). |
| **Tavily / Exa / Firecrawl (hosted)** | Tavily also works as `"url": "https://mcp.tavily.com/mcp/?tavilyApiKey=…"` | paid/free API key | Highest result quality; Tavily `tavily-mcp`, Exa `exa-mcp-server`, Firecrawl `firecrawl-mcp`. |

Run the server **on the PolyStrata box** (that is where `uvx`/`npx` must be on `PATH`). If that
machine has no Python/Node, run it here and point PolyStrata at it over the LAN:

```json
"mcp_servers": { "web": { "url": "http://10.0.0.61:7070/mcp" } }
```

started with `uvx duckduckgo-mcp-server --transport streamable-http --host 0.0.0.0 --port 7070`
(Streamable HTTP only; PolyStrata rejects the old SSE transport).

## What still needs doing in the app

Nothing upstream of the model works until the globe's request carries `"strata_mcp": true`.
Planned, not yet implemented:

1. Probe `GET {baseUrl}/mcp` once per base URL (with the API key). JSON with a `servers` array ⇒
   PolyStrata; remember per base URL. Send `strata_mcp: true` only there, so llama-server / Unsloth
   Studio keep getting exactly the fields they understand.
2. Feed the real `servers[].tools[].name` values into `searchNote` so the model is told the exact
   names it can call (`web__search`), not "the search tool".
3. Light the searched chip on `strata_mcp` chunks with `event:"result"` (`ok: true`), instead of
   relying on the `prompt_tokens` jump for these servers.
4. Do **not** add `strata_mcp` to the toolless replay — `tool_choice:"none"` plus MCP tools would
   re-offer the tools (server.py:6617 zeroes the request's tools, then :6634 adds the MCP ones).
