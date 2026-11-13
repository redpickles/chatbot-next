# AI Project State

## Project Overview
Chatbot Next — Next.js 15 / React 19 chat UI for any local OpenAI-compatible LLM server. Dev port 3001. State = `chatbox.*` localStorage keys + gzipped chat files in `data/storage/` (git-ignored); no login, no server-side app state.

## Stack & Architecture
- By location: `app/globals.css` is ONE stylesheet and `//` comments are illegal in it; `lib/storage.ts` (`node:fs`/`node:zlib`) must NEVER be imported by a `"use client"` component; `components/Chat.tsx` is the ONLY stateful component (window thirds, composers, streaming, dives) — other `components/*` hold none. Shared `lib/llm.ts`, `lib/themes.ts`.
- Chats on disk: one `.json.gz` per TOP-LEVEL chat = `{v, chat, dives[]}`; a dive stores only `sideSlot`, `loadAll` re-derives `parentChatId` and returns a flat newest-first `Chat[]`.
- Chat.tsx globals mirror localStorage (`baseUrl`/`apiKey` = the **active** `Connection`'s, plus `model`, `fontScale` (`--chat-scale`), `theme`, `thinkMode` (ON), `webSearch` (OFF), `contextBudget` (12k), `connections`, `activeConnectionId`); mirroring the active pair keeps proxy / `runStream` / Test connection / model load unchanged. Each Connection owns its `apiKey`.

## Status & Constraints
- Tree CLEAN at `8146518` (empty-turn fix COMMITTED, v0.1.5.0); `ai_state.md` MODIFIED + `docs/polystrata-mcp.md` NEW, UNCOMMITTED (user commits). Connections (0.1.3.0) still **never hand-clicked live**.
- Version lives ONLY in `lib/version.ts`; bump for real releases, never routine fixes.
- NEVER commit/stage/amend — the user commits; I suggest plain-text commit messages only.
- Never `npm run build` while the user's `next dev` owns :3001 — both read `.next`, and rebuilding 500s its pages and drops CSS.

## Decisions & gotchas
Invariants that break silently; rationale lives in `docs/implementation-notes.md`.
- Themes are CSS custom properties ONLY — no theme-aware rules. Vars go on the root from an effect; globals.css's `:root` is the "next" scheme verbatim.
- `useEffect`s sit ABOVE `SettingsModal`'s early `return null`, or hook counts differ → Next's "Application error". Custom properties need `el.style.setProperty`, never React's `style`.
- Menu geometry stays in step: 226px `.context-menu` ↔ `ContextMenu.tsx`'s `100vw - 234px`/`100vh - 356px` clamps — change width, change BOTH.
- Route markers `\0` (reasoning) and `\u0001` (search evidence) are raw bytes stripped with `replaceAll`, never model text.
- An EMPTY streamed turn is recovered, never blank: a template can advertise a tool the server cannot run (`google_search:search` with `GET /mcp` empty), so current-facts questions stop at `finish_reason: "tool_calls"` with zero content. `route.ts`'s `pump` counts `textChars` and replays it ONCE toolless; NEVER memoize per (url, model).
- Bubble footnotes (`.searched`/`.stopped`/`.speed`) are metadata, not answer text: Copy/dive text reads the bubble's `.markdown` child (`bubbleText`), CSS sets `user-select: none` on all three (impl notes "Right-click menu").
- Chats-save POSTs ONLY dirty parent-group ids + deleted ids, marked at every mutation site (a DIVE marks its PARENT; load marks nothing; a missing mark loses it on reload); bails on `!loaded || isStreaming` → ONE POST/reply incl. Stop; `pagehide` flushes pending. Replaced dives are reclaimed by the parent rewrite (never `removed`). Sites: impl notes "Persist".
- `trimForWire` copies before dropping (its elements ARE the persisted `chats` objects) and stays client-side so the route's `sentTextChars` stays calibrated.
- Empty windows share the constant `noMessages`; scroll is one effect per window.
- `system` is also the error channel (`⚠ …` → `.msg.error`); first message or attachment name titles a chat at 40 chars.
- `model` is ONE global choice: a server switch or model-swap can name an id the active server never serves, so the reconcile effect (`Chat.tsx`, after `handleModelChange`) jumps to `models[0]`; `models.length === 0` MUST short-circuit. Top bar model rides in `.conn-chip`; never reuse `.status` (Settings owns it).
- Math (contract in impl notes "Math rendering"): sanitize BEFORE katex IS the safety contract (reversing strips KaTeX's own markup); only `$`/`$$` delimiters, so a paired `$` in prose becomes math; assets at `public/katex/` LINKED from `layout.tsx`, never `@import` (url() base rule); `layout.tsx` keeps EXACTLY ONE `export default`.

## Session delta
- **Blank reply on web-search turns** COMMITTED (`8146518`; LIVE-VERIFIED in-app browser vs PolyStrata 10.0.0.35:8080); see the empty-turn gotcha above. Racing all knob variants was REJECTED (the no-search variant answers first, silently disabling search).
- **Connected-model chip fix** COMMITTED (`2498632`).
- Streaming tok/s readout (0.1.5.0) COMMITTED (`d1360c6`) — traps: impl notes "Streaming speed readout".
- Everything else: git log + README + impl notes.

## Immediate next actions
1. **PolyStrata web search** — researched, NOT implemented: the globe's request needs `"strata_mcp": true`, the chip should read `strata_mcp` result events, and PolyStrata needs an `mcp_servers` config. Findings + server choices: `docs/polystrata-mcp.md`.
2. Live-test connections (committed, never hand-clicked): add 2 with own keys, switch by click, `Test connection` reuses each pair; legacy URL+key seeds the first; exercise Forget + edit.
3. Still unverified: side-DIVE save semantics (send in a dive → parent file rewritten, siblings survive reload; slot-replace reclaims the old dive), compare/discuss seed save, ⏹ not jumping the composer row (30/30/82×35).
4. Still open: chat rename, delete-all; legacy `Deep dive: …` chats clutter the sidebar.
