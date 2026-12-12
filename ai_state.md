# AI Project State

## Project Overview
Chatbot Next — Next.js 15 / React 19 chat UI for any local OpenAI-compatible LLM server. Dev port 3001. State = `chatbox.*` localStorage keys + gzipped chat files in `data/storage/` (git-ignored); no login, no server-side app state.

## Stack & Architecture
- By location: `app/globals.css` is ONE stylesheet and `//` comments are illegal in it; `lib/storage.ts` must NEVER be imported by a `"use client"` component; `components/Chat.tsx` is the ONLY stateful component (thirds, composers, streaming, dives) — other `components/*` hold none.
- Chats on disk: one `.json.gz` per TOP-LEVEL chat = `{v, chat, dives[]}`; a dive stores only `sideSlot`, `loadAll` re-derives `parentChatId` and returns a flat newest-first `Chat[]`.
- Chat.tsx globals mirror localStorage; `baseUrl`/`apiKey` are the **active** `Connection`'s (each Connection owns its `apiKey`), and mirroring that pair is what keeps proxy / `runStream` / Test connection / model load unchanged.

## Status & Constraints
- HEAD `3fc845b`; uncommitted: Python-plugin `read_connections()` static (+ version 0.1.0.1) and both plugin folders' doc files renamed to `README.md` (source docstrings, Files: tables and the plugin pointer below updated). Leave the user's committed `README.txt` and `llm-connection-manager-backup.7z` in `plugins/` alone.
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
`plugins/` holds two ports of the Settings → LLM Connection panel, independent of the Next build and of `lib/llm.ts` (change the app there; these only when porting). Each folder is self-documenting — read its `README.md` for API, attributes, storage schema, proxy contract and test recipe.
- `llm-connection-manager/`: dependency-free custom element `<llm-connection-manager>` (shadow DOM, own localStorage under prefix `chatbox`); needs a proxy or CORS-open server to list models.
- `llm-connection-manager-python/`: stdlib-only `LlmConnectionManager` core + optional tkinter `ConnectionPanel` + CLI demo (`LLM_CM_HEADLESS=1`). Same schema — camelCase JSON in one prefixed bucket file, so both read the same config; direct fetch, since Python has no CORS.
- **Keep them in sync.** Driving two fake servers with *different* model lists through the same scenario catches drift — it found a Python auto-reload miss and a JS `<datalist>` built but never appended (silent, no console error). Both verified against Unsloth Studio `http://10.0.0.35:8888`: its key is required (no/bad → 401 → unreachable); it lists downloaded-but-unloaded models and 404s chat for them — a model list is not a list of chatable models.

## Session delta
Uncommitted now: `chatbot_next.bat` runs `npm install` first when `node_modules` is missing (aborts on install failure); README "One-click launch" updated to match. Python plugin gains a static `LlmConnectionManager.read_connections(store, prefix)` (plugin version → 0.1.0.1) mirroring the JS `LlmConnectionManager.readConnections(prefix)` — the one API gap found in the port audit (both ports were already behaviorally synced at `3fc845b`). Reads only `<prefix>.connections` (no legacy seeding), drops entries without string `id`/`baseUrl`, repairs missing name/key, returns `[]` on absent/corrupt/non-array. Verified: `py_compile`, cross-port harness (valid+repair / missing / corrupt / non-array — identical outputs), main parity harness re-run (no regression), headless demo. Known intentional difference: JS keeps an empty-string `name` as `""`; Python `Connection.from_dict` repairs it to the hostname — user opted to leave this as-is. Also renamed each plugin folder's doc file to `README.md` (was `llm-connection-manager.md` / `llm_connection_manager.md`), updating the source docstrings, Files: tables and the pointer in "Current work". Committed before this: "Test connects but no model id" fix (`41d423f`, `3fc845b`) — lenient `extractModels`/`_extract_models`, Test refill, all example proxies. Strata server (RYZEN5800X) offline — never hand-clicked. Invariant: impl notes → "Saved connections".

Committed earlier: web search `e32320a` (v0.1.6.0, `docs/polystrata-mcp.md`) — live-verified through `/api/chat`, never hand-clicked in the UI. Racing all search-knob variants was REJECTED: the no-search variant answers first and silently disables search (`8146518`). Model-name footnote `fc88fea` (v0.1.6.1). tok/s readout traps: impl notes "Streaming speed readout".

## Tests
No test framework, no scripts, no test files. Verification is `npx tsc --noEmit` plus throwaway harnesses under `C:\Users\hanze\AppData\Local\Temp\opencode` — recipes, harness traps, and how to exercise both plugins (including hidden-`Tk()` GUI coverage) are in `docs/testing.md` "Verifying without a test framework". `npm run lint` can't run here (broken `.next/server` cache).
