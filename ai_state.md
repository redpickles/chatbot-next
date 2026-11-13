# AI Project State

## Project Overview
Chatbot Next — Next.js 15 / React 19 chat UI for any local OpenAI-compatible LLM server. Dev port 3001. State = `chatbox.*` localStorage keys + gzipped chat files in `data/storage/` (git-ignored); no login, no server-side app state.

## Stack & Architecture
- Entrypoints `app/page.tsx`, `app/layout.tsx`, `app/globals.css` (ONE stylesheet; `//` comments illegal). Routes `app/api/{chat,models,chats}/route.ts` ↔ `lib/storage.ts` (`node:fs`/`node:zlib` — a `"use client"` component must NEVER import it). Shared `lib/llm.ts`, `lib/themes.ts`. UI: `components/Chat.tsx` is the ONLY stateful component (window thirds, composers, streaming, dives); other `components/*` hold none.
- Chats on disk: one `.json.gz` per TOP-LEVEL chat = `{v, chat, dives[]}`; a dive stores only `sideSlot`, `loadAll` re-derives `parentChatId` and returns a flat newest-first `Chat[]`.
- Chat.tsx globals mirror localStorage: `baseUrl`/`apiKey` (the **active** `Connection`'s values), `model`, `fontScale` (`--chat-scale`), `theme`, `thinkMode` (ON), `webSearch` (OFF), `contextBudget` (12k default), `connections`, `activeConnectionId`. Mirroring the active pair keeps every downstream path (proxy, `runStream`, Test connection, model load) unchanged; each Connection owns its `apiKey`.

## Status & Constraints
- Live-verified vs a paced mock: Stop (`7f1e4e2`) and incremental save (`c68d7fb`) — both **COMMITTED** — plus the readout below. tsc clean. Connections (0.1.3.0) still **never hand-clicked live**.
- STAGED, not committed (user commits): the tok/s readout (0.1.5.0) + its docs; the two fixes on top are unstaged (`git diff`).
- README documents every shipped feature; `git log` indexes it — never re-implement.
- Version lives ONLY in `lib/version.ts`; bump for real releases, never routine fixes.
- NEVER commit/stage/amend — the user commits; I suggest plain-text commit messages only.
- Never `npm run build` while the user's `next dev` owns :3001 — both read `.next`, and rebuilding 500s its pages and drops CSS.

## Decisions & gotchas
Invariants that break silently; rationale lives in `docs/implementation-notes.md`.
- Themes are CSS custom properties ONLY — no theme-aware rules. Vars go on the root from an effect; globals.css's `:root` is the "next" scheme verbatim.
- `useEffect`s sit ABOVE `SettingsModal`'s early `return null`, or hook counts differ → Next's "Application error". Custom properties need `el.style.setProperty`, never React's `style`.
- Menu geometry stays in step: 226px `.context-menu` ↔ `ContextMenu.tsx`'s `100vw - 234px`/`100vh - 356px` clamps — change width, change BOTH.
- Route markers `\0` (reasoning) and `\u0001` (search evidence) are raw bytes stripped with `replaceAll`, never model text.
- Bubble footnotes (`.searched`/`.stopped`/`.speed`) are metadata, not answer text: Copy/dive text reads the bubble's `.markdown` child (`bubbleText`), CSS sets `user-select: none` on all three. Rule: impl notes "Right-click menu".
- Chats-save POSTs ONLY dirty parent-group ids + deleted ids (refs marked at every mutation site — a DIVE marks its PARENT; load marks nothing → NO POST on open); bails on `!loaded || isStreaming` → ONE POST/reply incl. Stop and the tok/s stamp (both stamped inside `flush()`, which never runs after the flip). A replaced dive is reclaimed by the rewritten parent group (dives NEVER go in `removed`); `pagehide` keepalive saves pending changes. Sites in impl notes "Persist"; a missing mark loses it on reload.
- `trimForWire` copies before dropping (its elements ARE the persisted `chats` objects) and stays client-side so the route's `sentTextChars` stays calibrated.
- Empty windows share the constant `noMessages`; scroll is one effect per window.
- `system` is also the error channel (`⚠ …` → `.msg.error`); first message or attachment name titles a chat at 40 chars.
- Top bar `.title` is a constant wordmark; model name rides in `.conn-chip` (280px pill). Never reuse `.status` — Settings owns it.
- Math (contract in impl notes "Math rendering"): sanitize BEFORE katex IS the safety contract — reversing strips KaTeX's own markup; only `$`/`$$` delimiters, so a paired `$` in prose becomes math; assets at repo-root `public/katex/` LINKED from `app/layout.tsx` (never `@import` — url() base rule); `layout.tsx` keeps EXACTLY ONE `export default`.

## Session delta
- **Streaming tok/s readout — 0.1.5.0 (STAGED, tsc clean, LIVE-VERIFIED vs a paced mock)**: `speed?: number` on `Message`; `runStream` times **first→last VISIBLE char**, divides by the new shared `CHARS_PER_TOKEN = 3.5` (`lib/llm.ts`, now also the route's search threshold), requires that span ≥ `speedMinMs = 200` (buffered burst → NO readout), is cumulative, and stamps inside the existing `flush()` — no extra state, render or POST. Traps: impl notes "Streaming speed readout".
- Everything else from prior sessions is COMMITTED; history and rationale live in git log + README + impl notes — don't restate here.

## Immediate next actions
1. Live-test connections (committed, never hand-clicked): add 2 with own keys, switch by click, `Test connection` reuses each pair; legacy URL+key seeds the first; exercise Forget + edit.
2. Still unverified: side-DIVE save semantics (send in a dive → parent file rewritten, siblings survive reload; slot-replace reclaims the old dive), compare/discuss seed save, ⏹ not jumping the composer row (30/30/82×35).
3. Still open: chat rename, delete-all; legacy `Deep dive: …` chats clutter the sidebar.
