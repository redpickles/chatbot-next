# AI Project State

## Project Overview
Chatbot Next: a Next.js web UI that chats with any local OpenAI-compatible LLM server (Ollama, LM Studio, vLLM, llama.cpp). Users set a base URL + model in the browser; responses stream token-by-token. Runs on port 3001 (`npm run dev`, `launch.bat` on Windows auto-opens the browser).

## Stack & Architecture
- Next.js 15.5 "canonical" app template (not classic `app/` routes): `app/` = entrypoints, `components/` = UI pieces, `lib/` = shared code. Cross-dir imports use `@/lib/llm` style; components import siblings as `import X from "./X"`. `"use client"` marks browser components.
- Data flow: `components/Chat.tsx` (main stateful UI) → `fetch /api/chat` (server-side proxy `app/api/chat/route.ts`) → upstream `{base}/v1/chat/completions` with `stream:true`; route parses upstream SSE and pipes plain-text deltas back; client reads them with `res.body.getReader()` and updates the last assistant message in state.
- `app/api/models/route.ts` lists models via `/v1/models`, returns `{models: string[]}` (empty array on any failure, never throws).
- `lib/llm.ts`: `Message`/`Chat` types, localStorage helpers, `chatUrl`/`modelsUrl` helpers.

## Status & Constraints
- Working & build-verified (`npm run build` OK, types checked). Runtime behavior against a live LLM server not re-verified this session.
- No tests, no git repo, no auth/API-key support, no cancellation of in-flight streams.

## Decisions & Gotchas
- All state (base URL, model, chat list) lives in browser localStorage: keys `chatbox.base_url`, `chatbox.model`, `chatbox.chats` (legacy `chatbox.` prefix kept despite the app rename to "Chatbot Next", so old settings survive). `lib/llm.ts` guards `window` so it stays server-inert.
- `chatUrl`/`modelsUrl` accept base URLs with or without a trailing `/v1`; never append `/v1` twice.
- The `system` role doubles as the error-message channel: on fetch failure the empty assistant placeholder is replaced with `{role:"system", content:"⚠ …"}`; `Message.tsx` styles system messages as errors ("sys"). Only assistant content is rendered as sanitized markdown (`rehype-sanitize` + `remark-gfm` in `components/Markdown.tsx`).
- One chat auto-created per first message; title = first user message truncated to 40 chars. `handleClearChat` empties messages but keeps the chat entry.
- Chat.tsx persists via `useEffect` on state refs (`saveChats(chats)` runs on every `chats` change, including each streaming chunk — intentional but chatty).
- React 19 + Next 15.5 works here because the canonical template doesn't pin `next/react`.

## Latest Session Delta
- Renamed the app "Chatbox Next" → "Chatbot Next" in `package.json`/`package-lock.json` (name `chatbot-next`), `app/layout.tsx`, `components/Chat.tsx` (topbar + welcome), `launch.bat`, README.
- localStorage keys intentionally keep the `chatbox.*` prefix (renaming would wipe user settings). Project folder renamed to `chatbot-next` (now at `D:\Han\Apps\Chat\chatbot-next`).
- Created `ai_state.md`; verified `npm run build` passes after the rename.
- Fixed topbar/content overlap: `.body` in `app/globals.css` got `min-height: 0` (its auto min-size kept it at 100% viewport when message content was tall, so it started at top 0 and scrolled under the sticky topbar; descendants inherit the correct chain once `.body` shrinks). Verified in-browser at multiple scroll offsets + short container; build passes.
- Hid the Next.js dev-tools badge: `devIndicators: false` added to `next.config.ts` (only ever shown by `next dev`; production never had it). Verified `data-nextjs-dev-tools-button` absent on the live dev page; build passes.
- Top-bar wordmark now literal "CHATBOT_NEXT" (still shows model name when a chat+model is active) in `components/Chat.tsx`, styled with Share Tech Mono: classic `next/font/google` import in `app/layout.tsx` (`weight: "400"` string required by can's metadata), family referenced literally in `app/globals.css` `.topbar .title` — canonical serves `@font-face` "Share Tech Mono" + "Share Tech Mono Fallback", NOT a `--font-*` CSS var. Verified loaded + rendered on dev; build passes; font self-hosted (`/_next/static/media/*.woff2`). Logo later enlarged to 19px (+~25%).
- Version tag in topbar: `const appVersion = "0.1.0.2"` in `components/Chat.tsx` rendered as `.topbar .version` span (muted 11px mono) after the wordmark; bump the constant on release. Verified live; build passes.

## Immediate Next Actions
1. Feature work starts in `components/Chat.tsx` (sendMessage flow) or `app/api/chat/route.ts` (proxy/params like temperature, stop token).
2. To test live: `npm run dev` (port 3001) + Ollama at `http://localhost:11434`; check `Test connection` in SettingsModal.
3. Possible easy wins: stream cancellation button, chat rename, delete-all — none started.
