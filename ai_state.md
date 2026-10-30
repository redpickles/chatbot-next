# AI Project State

## Project Overview
Chatbot Next — Next.js 15 / React 19 chat UI for any local OpenAI-compatible LLM server. The browser talks only to same-origin `/api/*` routes that proxy `{base}/v1/chat/completions` with `stream: true`; that proxy is what dodges local-server CORS. Port 3001 (`npm run dev`; `chatbot_next.bat` starts it and opens the browser). State = `chatbox.*` localStorage keys + chat files in `data/storage/` (git-ignored); no login, no server-side app state.

## Stack & Architecture
- Entrypoints: `app/page.tsx`, `app/layout.tsx` (Share Tech Mono, self-hosted by next/font), `app/globals.css` (single stylesheet; `//` comments are illegal). Routes: `app/api/chat/route.ts`, `app/api/models/route.ts`, `app/api/chats/route.ts` ↔ `lib/storage.ts` (`node:fs`/`node:zlib` → a `"use client"` component must never import it). Shared: `lib/llm.ts` (types, keys, `chatUrl`/`modelsUrl` never append `/v1` twice), `lib/themes.ts` (20 schemes × 13 CSS vars). UI: `components/Chat.tsx` — the ONLY stateful component (three equal window thirds, composers, streaming, dives) — plus `SettingsModal`, `ChatList`, `ContextMenu`, `WindowPicker`, `Message`, `Markdown`.
- Chats on disk: one gzipped file per TOP-LEVEL chat, `data/storage/<id>.json.gz` = `{v, chat, dives[]}`; a dive stores only `sideSlot` and `loadAll` re-derives `parentChatId`, so the client only ever sees a flat newest-first `Chat[]`.
- Chat.tsx globals mirror localStorage: `baseUrl`, `model`, `fontScale` (`--chat-scale` on the root element), `theme`, `thinkMode` (ON default), `webSearch` (OFF — opt-in), `apiKey` (empty = key REMOVED, so keyless requests carry no `Authorization` header).

## Reference files
- `docs/implementation-notes.md` — non-obvious decisions and traps; `docs/testing.md` — mock-LLM recipes and browser/CDP traps, read before testing.

## Status & Constraints
- Verified now: `npx tsc --noEmit` exits 0 and `GET http://localhost:3001/` → 200. Dirty: `app/globals.css`, `components/Chat.tsx`, README.md, ai_state.md, docs/testing.md (all this fix).
- README documents every shipped feature; `git log` is its index — never re-implement.
- NEVER commit/stage/amend. Bump the version only for a real release, in `lib/version.ts` only; hand the user a plain-text commit message (no git commands).
- Never `npm run build` while the user's `next dev` owns :3001 — both read `.next`, and rebuilding makes its pages 500 and lose CSS.
- Version single-source: `lib/version.ts` is the only place a version literal exists; `package.json` has no `version` field. Details: `docs/implementation-notes.md`.

## Decisions & gotchas
The invariants that break silently if touched; everything deeper lives in `docs/implementation-notes.md`.
- Themes are CSS custom properties ONLY — no theme-aware rules. The chosen scheme's vars are written onto the root element by an effect, and globals.css's `:root` block is the "next" scheme verbatim, so first paint is correct. `--on-accent` pairs a dark ink with bright accents; `--lit` is defined in all 20 schemes but UNUSED (both ON toggles wear `--accent`).
- Any `useEffect` must sit ABOVE `SettingsModal`'s `if (!open) return null`, or hook counts differ between renders → Next's "Application error" page. React's `style` attribute cannot carry custom properties (csstype) → set them with `el.style.setProperty` in an effect.
- Menu geometry stays in step: `.context-menu` 226px, `ContextMenu.tsx` clamps `calc(100vw - 234px)`/`calc(100vh - 282px)`; change the width and BOTH follow.
- Markers are raw bytes from the route (`\0` reasoning, `\u0001` search evidence) that Chat.tsx strips with `replaceAll` — neither is ever model text.
- The chats-save effect bails on `!loaded || isStreaming` with `isStreaming` in its deps → ONE POST per reply; reloading mid-reply drops the half-written reply.
- Empty windows must share the module constant `noMessages`, and scroll is one effect per window keyed on that window's own messages.
- `resizeComposer` must clear the textarea's `placeholder` while measuring (Chrome paints it inside an empty box) and keep its inline 375px cap in step with the stylesheet.
- `system` doubles as the error channel (`⚠ …` message, rendered `.msg.error`); the first message or first attachment name titles a chat at 40 chars.
- Top bar: `.title` is the constant wordmark — never interpolate the model into it. The model sits in `.conn-chip`, a fixed 280px pill left of ⚙: `overflow:hidden` + `text-overflow:ellipsis` + `nowrap`, full name in its `title` tooltip, always rendered (`Not connected` while `model` is null). Never reuse the class `.status` — Settings owns it.

## Session delta
- **Top-bar bug (user asked)**: the model name moved out of the wordmark into `.conn-chip` (their spec: fixed box, `Connected: <name>`, clipped tail, tooltip). Chat.tsx top bar, one globals.css block, README bullet, testing.md recipe.
- Verified with tsc, the served DOM and a headless measure of the real page; the tooltip itself is not observable, so only its `title` attribute was asserted.

## Immediate next actions
1. Code + README + ai_state + docs/testing.md are dirty for the user to commit; plain-text message: `Keep the top-bar wordmark fixed and show the connected model in its own chip`.
2. Never observed the one-POST-per-reply saving on a real streamed reply — confirm in the user's console before claiming the spam is gone.
3. Still open: cancelling an in-flight stream, chat rename, delete-all; legacy `Deep dive: …` chats clutter the sidebar.
