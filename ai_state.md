# AI Project State

## Project Overview
Chatbot Next — Next.js 15 / React 19 chat UI for any local OpenAI-compatible LLM server. Dev port 3001. State = `chatbox.*` localStorage keys + gzipped chat files in `data/storage/` (git-ignored); no login, no server-side app state.

## Stack & Architecture
- By location: `app/globals.css` is ONE stylesheet and `//` comments are illegal in it; `lib/storage.ts` must NEVER be imported by a `"use client"` component; `components/Chat.tsx` is the ONLY stateful component (thirds, composers, streaming, dives) — other `components/*` hold none.
- Chats on disk: one `.json.gz` per TOP-LEVEL chat = `{v, chat, dives[]}`; a dive stores only `sideSlot`, `loadAll` re-derives `parentChatId` and returns a flat newest-first `Chat[]`.
- Chat.tsx globals mirror localStorage; `baseUrl`/`apiKey` are the **active** `Connection`'s (each Connection owns its `apiKey`), and mirroring that pair is what keeps proxy / `runStream` / Test connection / model load unchanged.

## Status & Constraints
- UNCOMMITTED (user commits): PolyStrata web search v0.1.6.0 (`route.ts`, `llm.ts`, `version.ts`, README, impl notes, `docs/polystrata-mcp.md`) + model-name footnote v0.1.6.1 (`llm.ts`, `Chat.tsx`, `Message.tsx`, `version.ts`) + the user's `AGENTS.md` edit. HEAD `6d49a8c`.
- Connections (0.1.3.0) still **never hand-clicked live**.
- Version lives ONLY in `lib/version.ts`; bump for real releases, never routine fixes.
- NEVER commit/stage/amend — the user commits; I suggest plain-text commit messages only.
- Never `npm run build` while the user's `next dev` owns :3001 — both read `.next`, and rebuilding 500s its pages and drops CSS.

## Decisions & gotchas
Invariants that break silently; rationale lives in `docs/implementation-notes.md`.
- Themes are CSS custom properties ONLY — no theme-aware rules. Vars go on the root from an effect; globals.css's `:root` is the "next" scheme verbatim.
- `useEffect`s sit ABOVE `SettingsModal`'s early `return null`, or hook counts differ → Next's "Application error". Custom properties need `el.style.setProperty`, never React's `style`.
- Menu geometry stays in step: 226px `.context-menu` ↔ `ContextMenu.tsx`'s `100vw - 234px`/`100vh - 356px` clamps — change width, change BOTH.
- Route markers `\0` (reasoning) and `\u0001` (search evidence) are raw bytes stripped with `replaceAll`, never model text.
- An EMPTY streamed turn is recovered, never blank: a template may advertise a tool the server cannot run (Gemma's still advertises `google_search:search`), so current-facts questions can stop at `finish_reason: "tool_calls"` with zero content. `route.ts`'s `pump` counts `textChars` and replays it ONCE toolless; NEVER memoize per (url, model).
- Web search has TWO dialects, and the wrong one fails SILENTLY (200, answer from memory, no chip): PolyStrata wants ONLY top-level `strata_mcp: true`, llama-server/Studio ONLY `enable_tools`/`enabled_tools`/`permission_mode`. `route.ts` picks by probing `GET {base}/mcp` — a `servers` array is a PolyStrata-only fingerprint. Never send both. Its tools are named `<server>__<tool>` (`duckduckgo__search`), so the search note quotes the probe's names.
- Bubble footnotes (`.searched`/`.stopped`/`.speed`) are metadata, not answer text: Copy/dive text reads the `.markdown` child, and CSS sets `user-select: none` (impl notes "Right-click menu").
- Chats-save POSTs ONLY dirty parent-group ids + deleted ids, marked at every mutation site (a DIVE marks its PARENT; load marks nothing; a missing mark loses it on reload); bails on `!loaded || isStreaming` → ONE POST/reply incl. Stop; `pagehide` flushes pending. Sites: impl notes "Persist".
- `trimForWire` copies before dropping (its elements ARE the persisted `chats` objects) and stays client-side so the route's `sentTextChars` stays calibrated.
- `system` is also the error channel (`⚠ …` → `.msg.error`); first message or attachment name titles a chat at 40 chars.
- `model` is ONE global choice: a server switch or model-swap can name an id the active server never serves, so the reconcile effect (`Chat.tsx`, after `handleModelChange`) jumps to `models[0]`; `models.length === 0` MUST short-circuit. Top bar model rides in `.conn-chip`; never reuse `.status` (Settings owns it).
- Math (contract in impl notes "Math rendering"): sanitize BEFORE katex IS the safety contract; only `$`/`$$` delimiters, so a paired `$` in prose becomes math; assets at `public/katex/` LINKED from `layout.tsx`, never `@import` (url() base rule); `layout.tsx` keeps EXACTLY ONE `export default`.

## Session delta
- **PolyStrata web search** IMPLEMENTED (v0.1.6.0), UNCOMMITTED, LIVE-VERIFIED through the app's own `/api/chat` vs `10.0.0.35:8080` (marker + live answer + thinking markers; fallbacks fast; `tsc` clean). NOT yet hand-clicked in the UI. Details: `docs/polystrata-mcp.md`; wire contract: impl notes "Wire details".
- **Blank reply on web-search turns** COMMITTED (`8146518`). Racing all knob variants was REJECTED: the no-search variant answers first, silently disabling search.
- **Model-name footnote** IMPLEMENTED (v0.1.6.1), UNCOMMITTED: assistant messages carry `model` (stamped at send time); the `.speed` footnote prints `model · N tok/s`. Old chats show only tok/s.
- tok/s readout traps: impl notes "Streaming speed readout".

## Immediate next actions
1. **Hand-click the new search**: globe on + a current question → the `🌐 Searched the web` chip; globe off → a memory answer with no chip.
2. Live-test connections (never hand-clicked): add 2 with own keys, switch, Test connection, Forget, edit.
3. Still unverified: side-DIVE save semantics (dive send rewrites the parent; slot-replace reclaims the old dive), compare/discuss seed save, ⏹ not jumping the composer row.
4. Still open: chat rename, delete-all; legacy `Deep dive: …` chats clutter the sidebar.
