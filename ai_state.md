# AI Project State

## Project Overview
Chatbot Next: a Next.js web UI that chats with any local OpenAI-compatible LLM server (Ollama, LM Studio, vLLM, llama.cpp). Users set a base URL + model in the browser; responses stream token-by-token. Runs on port 3001 (`npm run dev`, `launch.bat` on Windows auto-opens the browser).

## Stack & Architecture
- Next.js 15.5 "canonical" app template (not classic `app/` routes): `app/` = entrypoints, `components/` = UI pieces, `lib/` = shared code. Cross-dir imports use `@/lib/llm` style; components import siblings as `import X from "./X"`. `"use client"` marks browser components.
- Data flow: `components/Chat.tsx` (main stateful UI) → `fetch /api/chat` (server-side proxy `app/api/chat/route.ts`) → upstream `{base}/v1/chat/completions` with `stream:true`; route parses upstream SSE and pipes plain-text deltas back; client reads them with `res.body.getReader()` and updates the last assistant message in state.
- `app/api/models/route.ts` lists models via `/v1/models`, returns `{models: string[]}` (empty array on any failure, never throws).
- `lib/llm.ts`: `Message`/`Chat` types, localStorage helpers, `chatUrl`/`modelsUrl` helpers.

## Status & Constraints
- Working & build-verified; live-LLM runtime not re-verified this session.
- No tests, no git repo, no auth/API-key support, no cancellation of in-flight streams.

## Decisions & Gotchas
- All state (base URL, model, chat list) lives in browser localStorage: keys `chatbox.base_url`/`chatbox.model`/`chatbox.chats` (legacy `chatbox.` keys kept — renaming would wipe user settings). `lib/llm.ts` guards `window` so it stays server-inert.
- `chatUrl`/`modelsUrl` accept base URLs with or without a trailing `/v1`; never append `/v1` twice.
- The `system` role doubles as the error-message channel: on fetch failure the empty assistant placeholder becomes a `{role:"system"}` error; `Message.tsx` styles system messages as errors ("sys"). Only assistant content is rendered as sanitized markdown (`Markdown.tsx`, rehype-sanitize/remark-gfm).
- One chat auto-created per first message; title = first user message truncated to 40 chars. `handleClearChat` empties messages but keeps the chat entry.
- Chat.tsx persists via `useEffect` (`saveChats` fires on every `chats` change incl. streaming chunks).
- React 19 + Next 15.5 works here because the canonical template doesn't pin `next/react`.

## Latest Session Delta
- Renamed "Chatbox Next" → "Chatbot Next" / `chatbot-next` across package/lockfile/layout/Chat/launch.bat/README + folder `D:\Han\Apps\Chat\chatbot-next`. Build passes.
- Topbar/content overlap: `min-height: 0` on `.body` in `app/globals.css` (auto min-size pinned it full-height under the sticky topbar). Verified in-browser at multiple scroll offsets; build passes.
- Dev badge hidden: `devIndicators: false` in `next.config.ts` (only `next dev` ever showed it); verified `data-nextjs-dev-tools-button` absent. Build passes.
- Wordmark Share Tech Mono: classic `next/font/google` import in `app/layout.tsx` (`weight: "400"` **string** required); CSS `.topbar .title` uses literal families "Share Tech Mono" + "Share Tech Mono Fallback"; 19px (+~25%), weight 400, `letter-spacing: 0.04em`; woff2 self-hosted; verified via `document.fonts.check`.
- Version tag `const appVersion = "0.1.0.2"` in `components/Chat.tsx` → `.topbar .version` span (11px muted mono); `package.json` stays `0.1.0` (4-segment isn't valid npm semver). Verified live; build passes.
- Right-click menu: `ContextMenu.tsx` fixed full-viewport `.context-overlay` (z-index 60, above modal's 50) + `.context-menu` box (Copy/Paste) clamp()-positioned from the right-click point; Chat.tsx `contextMenu` state `{x,y,text}` + `onContextMenu` on `.main` (`preventDefault()` kills native menu). Copy text is **selection-based**: `document.getSelection()?.toString()` if the user drag-selected, else `bubbleAt(x,y)` (last-bubble fallback); writes `text.trim()` — clipboard never has a trailing newline. Paste appends clipboard → composer textarea (clipboard trimmed, appended with no invented separator — like Ctrl+V at the caret). Composer accent border = class `.focused` (textarea `className`, set on `onKeyDown` — keystrokes imply DOM focus) replaces the `:focus` rule: React 19 unfocuses clicked buttons, so menu clicks blur the composer; Paste/Copy/dismiss re-`focus()` it invisibly (typing stays alive; no flicker). Composer box re-fits after paste: `resizeComposer` pins height 0px then measures `scrollHeight` (+2 border-box) from a `useEffect` keyed on `input` (effects run post-render; click-handler measurement reads the pre-render box) — else a textarea's UA 2-row min shows a phantom blank line under one line. Clipboard failures show `.context-note`, keep menu open; click-outside-menu or second right-click dismisses. Verified in-app: open/close/dismiss/reopen, no menu outside `.main`, selection Copy (bubble fallback), box fit 45px/87px, border stayed neutral (never-typed user) and stayed accent (typing user) across menu flows.
- Gotcha (in-app browser testing): real drag-selection over bubbles is impossible (a11y snapshot hides `.messages`; cross-world `evaluate` `Range`s collapse to empty `#document`). Verify selection code by patching `document.getSelection` from the page — page-global patches affect app handlers; harness Clipboard API is permission-denied too.
- Gotcha: `npm run build` rewrites `.next` shared with the user's live `next dev` (3001) → that server 500s `GET /` ("Cannot find module './NNN.js'", undefined 'call' TypeError); only a source edit forces recompile, else restart it. `next build` has no output-dir option in Next 15; my test dev servers used separate ports, killed after.

## Immediate Next Actions
1. Feature work starts in `components/Chat.tsx` (sendMessage flow) or `app/api/chat/route.ts` (temperature/stop params).
2. To test live: `npm run dev` (port 3001) + Ollama at `http://localhost:11434`; check `Test connection`.
3. Possible easy wins: stream cancellation button, chat rename, delete-all — none started.
