# AI Project State

## Project Overview
Chatbot Next — Next.js 15 / React 19 chat UI for any local OpenAI-compatible LLM server (README has the details). Dev port 3001. State = `chatbox.*` localStorage keys + gzipped chat files in `data/storage/` (git-ignored); no login, no server-side app state.

## Stack & Architecture
- Entrypoints `app/page.tsx`, `app/layout.tsx`, `app/globals.css` (ONE stylesheet; `//` comments illegal). Routes `app/api/{chat,models,chats}/route.ts` ↔ `lib/storage.ts` (`node:fs`/`node:zlib` — a `"use client"` component must NEVER import it). Shared `lib/llm.ts`, `lib/themes.ts`. UI: `components/Chat.tsx` is the ONLY stateful component (window thirds, composers, streaming, dives); other `components/*` hold none.
- Chats on disk: one `.json.gz` per TOP-LEVEL chat = `{v, chat, dives[]}`; a dive stores only `sideSlot`, `loadAll` re-derives `parentChatId`, so the client only ever sees a flat newest-first `Chat[]`.
- Chat.tsx globals mirror localStorage: `baseUrl`/`apiKey` (the **active** `Connection`'s values), `model`, `fontScale` (`--chat-scale`), `theme`, `thinkMode` (ON), `webSearch` (OFF), `contextBudget` (12k default), `connections: Connection[]`, `activeConnectionId`. Mirroring the active pair keeps every downstream path (proxy, `runStream`, Test connection, model load) unchanged; each Connection owns its `apiKey`, so switching never reuses another's.

## Status & Constraints
- Verified earlier (committed): KaTeX typesets offline at `/katex/…`, no 4xx/5xx; Connections (0.1.3.0) **never hand-clicked live**.
- Uncommitted NOW (user commits): Stop feature (0.1.4.0) — `components/Chat.tsx`, `components/Message.tsx`, `lib/llm.ts`, `lib/version.ts`, `app/globals.css`, README, impl + testing notes, ai_state. `npx tsc` clean; NOT yet live-verified.
- Uncommitted NOW too (same tree): incremental chat-save (perf) — `Chat.tsx`, `lib/storage.ts`, NEW `app/api/chats/save/route.ts`, README, impl notes, ai_state. `npx tsc` clean; NOT live-verified.
- README documents every shipped feature; `git log` indexes it — never re-implement.
- Version single-source: `lib/version.ts` only; bump for real releases, not routine fixes — nothing else may carry a version.
- NEVER commit/stage/amend — the user commits; I suggest plain-text commit messages only.
- Never `npm run build` while the user's `next dev` owns :3001 — both read `.next`, and rebuilding 500s its pages and drops CSS.

## Decisions & gotchas
The invariants that break silently if touched; full rationale for each already lives in `docs/implementation-notes.md`.
- Themes are CSS custom properties ONLY — no theme-aware rules. Vars go on the root from an effect; globals.css's `:root` is the "next" scheme verbatim.
- `useEffect`s sit ABOVE `SettingsModal`'s early `return null`, or hook counts differ → Next's "Application error". Custom properties need `el.style.setProperty`, never React's `style`.
- Menu geometry stays in step: 226px `.context-menu` ↔ `ContextMenu.tsx`'s `100vw - 234px`/`100vh - 356px` clamps — change width, change BOTH.
- Route markers `\0` (reasoning) and `\u0001` (search evidence) are raw bytes stripped with `replaceAll`, never model text.
- Chats-save POSTs ONLY dirty parent-group ids + deleted ids (refs marked at every mutation site — a DIVE marks its PARENT; load marks nothing → NO POST on open); bails on `!loaded || isStreaming` with `isStreaming` in deps → ONE POST/reply incl. Stop. Replacing a slot reclaims the old dive via the rewritten parent group (dives NEVER go in `removed`). `pagehide` keepalive best-effort saves pending (incl. a mid-reply partial). Sites enumerated in impl notes "Persist"; missing a mark = silent loss on reload.
- `trimForWire` copies before dropping (its elements ARE the persisted `chats` objects) and stays client-side so the route's `sentTextChars` stays calibrated.
- Empty windows share the module constant `noMessages`; scroll is one effect per window on its own messages.
- `resizeComposer` clears the textarea's `placeholder` while measuring, and keeps its inline 375px cap in step with CSS.
- `system` is also the error channel (`⚠ …` → `.msg.error`); first message or attachment name titles a chat at 40 chars.
- Top bar `.title` is a constant wordmark; model name rides in `.conn-chip` (fixed 280px pill, ellipsis + tooltip). Never reuse class `.status` — Settings owns it.
- Math (contract in impl notes "Math rendering"): sanitize BEFORE katex IS the safety contract — reversing strips KaTeX's own markup; only `$`/`$$` delimiters, a paired `$` in prose becomes math; assets at repo-root `public/katex/` LINKED from `app/layout.tsx` (never `@import` — url() base rule), `layout.tsx` keeps EXACTLY ONE `export default … RootLayout`.

## Session delta
- **Stop a reply — 0.1.4.0 (this session, UNCOMMITTED, `npx tsc` clean, NOT live-verified)**: one `AbortController` per reply in `abortRef`; ⏹ squares in all three composers (permanent slot, mirror of send pill) + Esc document-listener (textarea `disabled` mid-reply) call `abort()`. `runStream`'s catch branches on `replyAbort.signal.aborted` not error text: commits the half reply via hoisted `flush()` + stamps `stopped: true` ("⏹ stopped" chip in `Message.tsx`, never ⚠) or DROPS an empty placeholder. Commits land BEFORE `finally` flips `isStreaming` → still ONE POST per reply (finished/failed/stopped). Full design + traps: impl notes "Stopping a reply".
- **Incremental chat-save — perf (this session, UNCOMMITTED, `npx tsc` clean, NOT live-verified)**: whole-list POST on every change → dirty **parent-group** saves. New route `POST /api/chats/save` + `saveGroups`; `saveAll` kept for migration only. Client `dirtyRef`/`removedRef` marked at every `setChats` that persists (a dive marks its PARENT; load marks nothing → no POST on open); `writeGroupFile`+`written` shared by both paths; `pagehide` keepalive net. Key traps: send the COMPLETE group (a head-only write wipes that chat's dives), dive replacement is a parent-group rewrite (never `removed`), and every site must mark or reload loses it — full rationale in impl notes "Storage"/"Persist".
- Everything else from prior sessions is COMMITTED; history and rationale live in git log + README + impl notes — don't restate here.

## Immediate next actions
1. LIVE-VERIFY Stop vs slow mock (`docs/testing.md` Stop/abort recipe): mid-stream ⏹/Esc → half reply + chip + ONE `POST /api/chats/save`, composer refocused, no ⚠; before first visible token → placeholder dropped; ⏹ must not jump the composer row (30/30/82×35).
2. LIVE-VERIFY incremental save (watch dev-network): ONE `/api/chats/save` per reply, body lists ONLY the touched group; send in a side DIVE → parent file rewritten, sibling dives survive reload; delete a chat → only its file gone (others intact); **F5 → NO `/api/chats/save` at all**; compare/discuss seed (no stream) saves on the spot; slot-replace reclaims the old dive (absent from sidebar after reload).
3. Live-test connections (committed, never hand-clicked): add 2 each with own key, switch by click, `Test connection` reuses each pair; legacy URL+key seeds the first; exercise Forget + edit.
4. Still open: chat rename, delete-all; legacy `Deep dive: …` chats clutter the sidebar.
