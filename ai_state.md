# AI Project State

## Project Overview
Chatbot Next — Next.js 15 / React 19 chat UI for any local OpenAI-compatible LLM server. The browser talks only to same-origin `/api/*` routes that proxy `{base}/v1/chat/completions` with `stream: true`; that proxy is what dodges local-server CORS. Port 3001 (`npm run dev`; `chatbot_next.bat` starts it and opens the browser). State = `chatbox.*` localStorage keys + chat files in `data/storage/` (git-ignored); no login, no server-side app state.

## Stack & Architecture
- Entrypoints: `app/page.tsx`, `app/layout.tsx`, `app/globals.css` (single stylesheet; `//` comments illegal). Routes `app/api/{chat,models,chats}/route.ts` ↔ `lib/storage.ts` (`node:fs`/`node:zlib` — a `"use client"` component must never import it). Shared: `lib/llm.ts` (types/keys; `chatUrl`/`modelsUrl` never double `/v1`), `lib/themes.ts` (20 schemes × 13 CSS vars). UI: `components/Chat.tsx` — the ONLY stateful component (window thirds, composers, streaming, dives) — plus `SettingsModal`, `ChatList`, `ContextMenu`, `WindowPicker`, `Message`, `Markdown`.
- Chats on disk: one gzipped file per TOP-LEVEL chat, `data/storage/<id>.json.gz` = `{v, chat, dives[]}`; a dive stores only `sideSlot` and `loadAll` re-derives `parentChatId`, so the client only ever sees a flat newest-first `Chat[]`.
- Chat.tsx globals mirror localStorage: `baseUrl`, `model`, `fontScale` (`--chat-scale` on the root), `theme`, `thinkMode` (ON default), `webSearch` (OFF — opt-in), `apiKey` (empty = key REMOVED, keyless = no `Authorization` header), `contextBudget` (wire-trim cap, default 12k chars).

## Reference files
`docs/implementation-notes.md` — non-obvious decisions and traps; `docs/testing.md` — mock-LLM recipes and browser/CDP traps, read before testing.

## Status & Constraints
- Status verified now: streaming-perf + leak fixes + context-budget wire trim type-check clean (`npx tsc -p tsconfig.json` 0). Dirty now: `components/Chat.tsx`, `components/Markdown.tsx`, `components/SettingsModal.tsx`, `lib/llm.ts`, `docs/implementation-notes.md`, README, ai_state.md.
- README documents every shipped feature; `git log` is its index — never re-implement.
- NEVER commit/stage/amend. Bump the version only for a real release, in `lib/version.ts` only; hand the user a plain-text commit message (no git commands).
- Never `npm run build` while the user's `next dev` owns :3001 — both read `.next`, and rebuilding makes its pages 500 and lose CSS.
- Version single-source: `lib/version.ts` is the only place a version literal exists; `package.json` has no `version` field. Details: `docs/implementation-notes.md`.

## Decisions & gotchas
The invariants that break silently if touched; everything deeper lives in `docs/implementation-notes.md`.
- Themes are CSS custom properties ONLY — no theme-aware rules. The chosen scheme's vars are written onto the root element by an effect; globals.css's `:root` block is the "next" scheme verbatim so first paint is right. `--on-accent` = dark ink for bright accents; `--lit` is defined but UNUSED (both ON toggles wear `--accent`).
- Any `useEffect` must sit ABOVE `SettingsModal`'s `if (!open) return null`, or hook counts differ between renders → Next's "Application error" page. React's `style` attribute cannot carry custom properties (csstype) → set them with `el.style.setProperty` in an effect.
- Menu geometry stays in step: `.context-menu` 226px with `ContextMenu.tsx` clamps `calc(100vw - 234px)`/`calc(100vh - 356px)` (eight 31px items); change the width and BOTH follow.
- Markers are raw bytes from the route (`\0` reasoning, `\u0001` search evidence) that Chat.tsx strips with `replaceAll` — neither is ever model text.
- The chats-save effect bails on `!loaded || isStreaming` with `isStreaming` in its deps → ONE POST per reply; reloading mid-reply drops the half-written reply.
- WIRE TRIM (`trimForWire` in Chat.tsx) never mutates `upcomingMessages`: its elements ARE the `chats` state objects the save effect persists — dropping older `images` needs a SHALLOW COPY. Trim lives client-side so the route's `sentTextChars` (searched-evidence threshold) stays calibrated for free; a route-side trim would have to recompute it or long searched turns lose their chip. Deep dives ride the same trim (their context concat is trimmed too).
- Empty windows must share the module constant `noMessages`, and scroll is one effect per window keyed on that window's own messages.
- `resizeComposer` must clear the textarea's `placeholder` while measuring (Chrome paints it inside an empty box) and keep its inline 375px cap in step with the stylesheet.
- `system` doubles as the error channel (`⚠ …` message, rendered `.msg.error`); the first message or first attachment name titles a chat at 40 chars.
- Top bar: `.title` is a constant wordmark — never interpolate the model. The model shows in `.conn-chip` (fixed 280px pill left of ⚙, ellipsis clip, `title` tooltip, `Not connected` while null). Never reuse the class `.status` — Settings owns it.

## Session delta
- (committed earlier) 0.1.2.5 release: "Discuss this" dive + speech-bubble icon on "Compare to"; README, `lib/version.ts` history and impl notes carry all details; menu = 8 items, geometry untouched since.
- **Side-window draft cross-chat leak FIXED** (this session): `sideDrafts`/`sideAttachments` are slot-keyed, so chat A's half-typed dive draft (or staged files) was visible in — and Enter/Send fired it into — chat B's same-slot dive. `handleSelectChat` now clears both on a real switch (guard `activeChatId !== id`); `handleDeleteChat` clears only for the ACTIVE deleted chat; full rationale + invariants in `docs/implementation-notes.md` ("Deep dives"). NOT yet live-tested.

- **Streaming re-render batched** (this session): per-chunk `setChats`/`setThinking` re-parsed the whole growing reply via react-markdown (quadratic). Fix: runStream accumulates deltas + `flush()` (setChats AND setThinking on one ~100ms cadence, module const `commitEveryMs`) with a guaranteed final flush INSIDE the try, before `finally` flips `isStreaming` — that keeps the chats-save ONE-POST contract carrying FULL text. `Markdown.tsx` memoizes its subtree per bubble on `content` (react-markdown 9.1.0 has NO pipeline factory — verified in installed lib). Indicator transitions flush immediately. Full rationale in `docs/implementation-notes.md` ("Persist and streaming"). NOT yet live-tested.

- **Context-budget wire trim (this session)**: every send re-shipped the WHOLE thread (all turns + every picture ever attached) → fixed-context servers eventually 400 "prompt too long", the failed turn stayed in state so the chat bricked, other servers truncate silently (amnesia). Fix: `trimForWire` (Chat.tsx module level, called ONLY in `runStream` on the fetch copy) keeps the newest turn always, drops oldest turns to the budget, ships only the newest image-bearing message's pictures (each charged `wireImageCharAllowance` 8000 chars), strips `⚠` system bubbles from the wire, and heads trimmed requests with `trimNote` (only when ACTUAL turns fell out). Settings slider (2k–128k chars, default 12k) → `contextBudget` state + `chatbox.context_budget` key + clamp in lib/llm.ts. Storage/UI untouched; deep dives trimmed too (their two-chat context concat included). NOT live-tested yet. Full rationale in `docs/implementation-notes.md` ("Context budget and wire trim").

## Immediate next actions
1. Dirty for the user to commit (`Chat.tsx` + `Markdown.tsx` + `SettingsModal.tsx` + `lib/llm.ts` + impl notes + README); suggested plain-text messages: `Trim every streamed request to a Settings context budget so long chats never outgrow the server window` (wire trim + slider + llm.ts key/clamp; also carries the still-uncommitted side-draft leak fix and stream batch in Chat.tsx — its messages: `Stop side-window drafts and staged files from leaking across chats on chat switch`, `Batch streamed text into ~10/s state commits and memoize markdown rendering`).
2. Live-test (mock-LLM recipes, `docs/testing.md`): long streamed reply stays smooth; reload after reply → full text; exactly ONE `POST /api/chats` per reply; Thinking… instant with markers, searched chip stamps; multi-byte text survives streaming; scroll keeps tracking bottom.
3. Still open: cancelling an in-flight stream, chat rename, delete-all; legacy `Deep dive: …` chats clutter the sidebar.
4. Live-test (mock-LLM recipes, `docs/testing.md`): tiny `contextBudget` → request body carries the trim note + only newest turns (dev network shows the POST body); images ride only from the newest image-bearing turn; `⚠` bubbles never go upstream; state/reload still shows the FULL thread; searched chip keeps firing on a trimmed searched turn.
