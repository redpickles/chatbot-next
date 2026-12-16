# AI Project State

## Project Overview
Chatbot Next — Next.js 15 / React 19 chat UI for any local OpenAI-compatible LLM server. Dev port 3001. State = `chatbox.*` localStorage keys + gzipped chat files in `data/storage/` (git-ignored); no login, no server-side app state.

## Stack & Architecture
- By location: `app/globals.css` is ONE stylesheet and `//` comments are illegal in it; `lib/storage.ts` must NEVER be imported by a `"use client"` component; `components/Chat.tsx` is the ONLY stateful component (thirds, composers, streaming, dives) — other `components/*` hold none.
- Chats on disk: one `.json.gz` per TOP-LEVEL chat = `{v, chat, dives[]}`; a dive stores only `sideSlot`, `loadAll` re-derives `parentChatId` and returns a flat newest-first `Chat[]`.
- Chat.tsx globals mirror localStorage; `baseUrl`/`apiKey` are the **active** `Connection`'s (each Connection owns its `apiKey`), and mirroring that pair is what keeps proxy / `runStream` / Test connection / model load unchanged.

## Status & Constraints
- HEAD `20fabe4`, tree clean. Leave the user's committed `README.txt` and `llm-connection-manager-backup.7z` in `plugins/` alone.
- Connections (0.1.3.0) still **never hand-clicked live**.
- Version lives ONLY in `lib/version.ts`; bump for real releases, never routine fixes.
- Launcher `chatbot_next.bat` is single-instance: node.exe already listening on :3001 → opens the browser and exits (switches to the running app); a foreign port holder still fails loudly with its PID; free port → normal start.
- NEVER commit/stage/amend — the user commits; I suggest plain-text commit messages only.
- Never `npm run build` while the user's `next dev` owns :3001 — both read `.next`, and rebuilding 500s its pages and drops CSS.

## Decisions & gotchas
The full "fails silently" invariant list lives in `docs/implementation-notes.md` →
**Cross-cutting invariants** (read it before touching `Chat.tsx`, `globals.css`,
`ContextMenu.tsx`, `api/chat/route.ts`, `llm.ts` or `layout.tsx`). The highest-risk couplings:
themes are CSS custom properties only (never theme-aware rules); effects must sit above
`SettingsModal`'s early `return null`; the 226px menu width is mirrored in `ContextMenu.tsx`'s
clamp math; an empty streamed turn is replayed toolless once and never memoized; search dialects
are chosen by probing `GET {base}/mcp`; save posts only dirty parent-group ids; `model` is one
global choice reconciled to `models[0]`; sanitize BEFORE katex is the XSS contract.

## Current work: standalone plugins
`plugins/` holds two ports of the Settings → LLM Connection panel, independent of the Next build and of `lib/llm.ts` (change the app there; these only when porting). Each folder is self-documenting — read its `README.md` for API, attributes, storage schema, proxy contract and test recipe.
- `llm-connection-manager/`: dependency-free custom element `<llm-connection-manager>` (shadow DOM, own localStorage under prefix `chatbox`); needs a proxy or CORS-open server to list models.
- `llm-connection-manager-python/`: stdlib-only `LlmConnectionManager` core + optional tkinter `ConnectionPanel` + CLI demo (`LLM_CM_HEADLESS=1`). Same schema — camelCase JSON in one prefixed bucket file, so both read the same config; direct fetch, since Python has no CORS.
- **Keep them in sync.** Driving two fake servers with *different* model lists through the same scenario catches drift — it found a Python auto-reload miss and a JS `<datalist>` built but never appended (silent, no console error). Both verified against Unsloth Studio `http://10.0.0.35:8888`: its key is required (no/bad → 401 → unreachable); it lists downloaded-but-unloaded models and 404s chat for them — a model list is not a list of chatable models.

## Session delta
Diagnosed the PolyStrata web-search failure (globe on → model says "technical error with the search tool"; server logs `tool duckduckgo__search: ok, 417 characters` every call). Reproduced locally: DDG returns HTTP 202 anomaly pages to httpx, and duckduckgo-mcp-server reports that block as `isError:false` zero results — a canned message exactly **417 chars** on a plain install (191 base + 226 advice), **191** with the `[browser]` extra. **Topology confirmed:** A (chatbot-next) → B (PolyStrata 10.0.0.35, `mcp_servers.duckduckgo.url=http://10.0.0.85:7070/mcp`) → C (10.0.0.85, DDG MCP). Tested C's MCP **directly** (initialize + 4 searches): all log `HTTP 202 block signal to httpx` → curl backend needs curl_cffi (not installed) → canned 417-char message, `isError:false`. **VPN off on C did NOT fix it** — DDG fingerprint-blocks httpx regardless of IP (not a VPN ban; this box's WireGuard egress is Toronto Datacamp, curl 200 vs httpx 202 from same IP; curl_cffi chrome131 got 1/4). DDG-side option: `[browser]` extra on C. **Fix chosen: Tavily** — hosted MCP over streamable-http, no server process, no card (1,000 credits/mo; Brave's free tier now needs a card). Live-verified pre-wiring: initialize→200, `tavily-mcp 4.2.4`, 5 tools, real search 4,088 chars. Swap done + **confirmed working** via app (globe on) after restarting both. Zero app code changes (note quotes probed tool names; key lives only in B's config). Full record: `docs/polystrata-mcp.md` → "DuckDuckGo is blocked from this network". Prior commits: web search `e32320a` (v0.1.6.0), footnote `fc88fea` (v0.1.6.1), icons `20fabe4`; racing REJECTED (`8146518`). Invariant: impl notes → "Saved connections".

## Tests
No test framework, no scripts, no test files. Verification is `npx tsc --noEmit` plus throwaway harnesses under `C:\Users\hanze\AppData\Local\Temp\opencode` — recipes, harness traps, and how to exercise both plugins (including hidden-`Tk()` GUI coverage) are in `docs/testing.md` "Verifying without a test framework". `npm run lint` can't run here (broken `.next/server` cache).
