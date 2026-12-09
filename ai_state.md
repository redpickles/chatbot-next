# AI Project State

## Project Overview
Chatbot Next — Next.js 15 / React 19 chat UI for any local OpenAI-compatible LLM server. Dev port 3001. State = `chatbox.*` localStorage keys + gzipped chat files in `data/storage/` (git-ignored); no login, no server-side app state.

## Stack & Architecture
- By location: `app/globals.css` is ONE stylesheet and `//` comments are illegal in it; `lib/storage.ts` must NEVER be imported by a `"use client"` component; `components/Chat.tsx` is the ONLY stateful component (thirds, composers, streaming, dives) — other `components/*` hold none.
- Chats on disk: one `.json.gz` per TOP-LEVEL chat = `{v, chat, dives[]}`; a dive stores only `sideSlot`, `loadAll` re-derives `parentChatId` and returns a flat newest-first `Chat[]`.
- Chat.tsx globals mirror localStorage; `baseUrl`/`apiKey` are the **active** `Connection`'s (each Connection owns its `apiKey`), and mirroring that pair is what keeps proxy / `runStream` / Test connection / model load unchanged.

## Status & Constraints
- UNCOMMITTED (user commits): the "Connected but no model id" fix — `app/api/models/route.ts`, `components/Chat.tsx`, `components/SettingsModal.tsx`, BOTH plugin ports (core + example proxies) + README + impl notes + this file. HEAD `0cfc995`; leave the user's committed `README.txt` and `llm-connection-manager-backup.7z` in `plugins/` alone.
- Connections (0.1.3.0) still **never hand-clicked live**.
- Version lives ONLY in `lib/version.ts`; bump for real releases, never routine fixes.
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
`plugins/` holds two ports of the Settings → LLM Connection panel, independent of the Next build and of `lib/llm.ts` (change the app there; these only when porting). Each folder is self-documenting — read its `.md` (same name as the code) for API, attributes, storage schema, proxy contract and test recipe.
- `llm-connection-manager/`: dependency-free custom element `<llm-connection-manager>` (shadow DOM, own localStorage under prefix `chatbox`); needs a proxy or CORS-open server to list models.
- `llm-connection-manager-python/`: stdlib-only `LlmConnectionManager` core + optional tkinter `ConnectionPanel` + CLI demo (`LLM_CM_HEADLESS=1`). Same schema — camelCase JSON in one prefixed bucket file, so both read the same config; direct fetch, since Python has no CORS.
- **Keep them in sync.** Driving two fake servers with *different* model lists through the same scenario catches drift — it found a Python auto-reload miss and a JS `<datalist>` built but never appended (silent, no console error). Both verified against Unsloth Studio `http://10.0.0.35:8888`: its key is required (no/bad → 401 → unreachable); it lists downloaded-but-unloaded models and 404s chat for them — a model list is not a list of chatable models.

## Session delta
Uncommitted now: the "Test connects but no model id" fix, app + BOTH plugin ports. App root cause: `/api/models` parsed ONLY the OpenAI `{data:[{id}]}` shape — any other 2xx body silently became an empty list — and Test never refilled the dropdown. Fix: lenient `extractModels` (`data`/`models`/bare arrays, `id` then `name`, dedupe+sort); ONE shared `fetchModels` behind listing effect and `handleTest` (success refills, failure leaves alone); status "● Connected — the server listed no models" when empty. Plugins synced identically: module-level `extractModels` (JS) / `_extract_models` (Python); successful Test refills the dropdown, token-guarded (JS `_modelLoadToken`, Python `_load_token`); failed Test leaves the list; any 2xx — even non-JSON — counts as connected with an empty list. All 3 example proxies updated; the Next.js example's 3 old implicit-any errors are fixed, so tsc is fully green. Verified: node + python harnesses (9 shapes + Test-refill semantics, identical outputs = parity), `py_compile`, `node --check`, stdlib-proxy smoke. Strata server (RYZEN5800X) offline — never hand-clicked. Invariant: impl notes → "Saved connections".

Committed earlier: web search `e32320a` (v0.1.6.0, `docs/polystrata-mcp.md`) — live-verified through `/api/chat`, never hand-clicked in the UI. Racing all search-knob variants was REJECTED: the no-search variant answers first and silently disables search (`8146518`). Model-name footnote `fc88fea` (v0.1.6.1). tok/s readout traps: impl notes "Streaming speed readout".

## Tests
No test framework, no scripts, no test files. Verification is `npx tsc --noEmit` plus throwaway harnesses under `C:\Users\hanze\AppData\Local\Temp\opencode` — recipes, harness traps, and how to exercise both plugins (including hidden-`Tk()` GUI coverage) are in `docs/testing.md` "Verifying without a test framework". `npm run lint` can't run here (broken `.next/server` cache).
