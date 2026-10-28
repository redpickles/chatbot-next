# AI Project State

## Project Overview
Chatbot Next: a Next.js web UI that chats with any local OpenAI-compatible LLM server (Ollama, LM Studio, vLLM, llama.cpp). Users set base URL + model in the browser; responses stream token-by-token. Runs on port 3001 (`npm run dev`; `launch.bat` on Windows).

## Stack & Architecture
- Next.js 15.5 "canonical" template: `app/` = entrypoints, `components/` = UI pieces, `lib/` = shared code. Cross-dir imports `@/lib/llm`; components import siblings as `import X from "./X"`; `"use client"` marks browser components.
- Data flow: `components/Chat.tsx` (main stateful UI) → `fetch /api/chat` (server-side proxy `app/api/chat/route.ts`) → upstream `{base}/v1/chat/completions` with `stream:true`; route parses upstream SSE and pipes plain-text deltas back; client reads them with `res.body.getReader()` and updates the last assistant message. `app/api/models/route.ts` lists models (never throws). `lib/llm.ts`: `Message`/`Chat` types, localStorage helpers, `chatUrl`/`modelsUrl`.

## Status & Constraints
- Feature-complete & build-verified; thinking-indicator verified in-browser against the mock SSE server. No tests, no auth/API-key, no cancellation of in-flight streams.
- Port 3001 currently has NO server running (test instance was killed) — user must double-click `launch.bat` to start.

## Decisions & Gotchas
- All state in localStorage keys `chatbox.base_url`/`chatbox.model`/`chatbox.chats` (legacy `chatbox.` prefix kept — renaming wipes user settings). `lib/llm.ts` guards `window` to stay server-inert.
- `chatUrl`/`modelsUrl` accept bases with/without trailing `/v1`; never append `/v1` twice.
- The `system` role doubles as the error-message channel: on fetch failure the empty assistant placeholder becomes `{role:"system"}` styled "sys". Only assistant content is sanitized markdown (`Markdown.tsx`, rehype-sanitize/remark-gfm). One chat auto-created per first message; title = first user message ≤ 40 chars.
- Thinking-indicator protocol: route forwards upstream `reasoning`/`reasoning_content` deltas as one NUL byte each (`thinkingMarker`); Chat.tsx strips NULs from content and sets `thinking` state while visible text is empty; Chat.tsx passes `waiting`/`thinking` props to the last bubble; Message.tsx renders the indicator ONLY when `waiting && isAssistant && content === ""` — otherwise the indicator covers already-streamed partial text (this was the bug). CSS in `app/globals.css`: `.waiting` clips "..." one 1ch dot at a time (`steps(1,end)` width keyframes, monospace), `.thinking` pulses opacity, `prefers-reduced-motion` static fallback. `.msg .bubble` uses `overflow-wrap: anywhere` — `.waiting` MUST set `white-space: nowrap` + `overflow-wrap: normal`, else the dots break one-per-line (vertically stacked) inside the 1ch clip. Next/postcss chokes on `//` comments in globals.css — use `/* */`.
- Bubble width: `.msg` is a flex row (avatar+bubble), so the bubble is a flex ITEM whose automatic min-size = its longest unbreakable line (a `pre code` with `white-space: pre` = a whole code line) → bubble grew past the chat window and `.messages` grew a horizontal scrollbar (spec: `overflow-y: auto` promotes visible `overflow-x` to auto). Fix: `min-width: 0` on `.msg .bubble` (same idiom as `.body`/`.windows`) — bubble fits the window, code blocks scroll sideways inside their own box (`pre` has `overflow-x: auto`).
- `launch.bat` (rewritten): server runs in the launcher window itself (close window / Ctrl+C = stop server); port guard `netstat -ano | findstr ":3001 " | findstr LISTENING` prints the holding PID + pause + exit; browser opened ~10s after start via `start /min cmd /c "timeout /t 10 /nobreak >nul & explorer URL"` helper. OLD pattern was `start "title" cmd /c "npm run dev"` — on Win10/11 `start` makes a MINIMIZED window, and a re-run silently died EADDRINUSE, so servers lingered invisibly and windows "disappeared".
- `npm run build` rewrites `.next` shared with a live `next dev` server → that server 500s and CSS/chunks 404 (unstyled page) until restarted. `next build` has no output-dir option in Next 15. Kill stale :3001 servers via taskkill + recent-start-time cmd lookup (`Get-Process` here lacks ParentProcessId; `[pscustom_object]` unsupported on this PS).
- Right-click menu (`ContextMenu.tsx`, in HEAD): overlay z-60 above modal z-50, clamp()-positioned; Copy = selection else bubble fallback; composer accent border is class `.focused` set on `onKeyDown` (not `:focus` — React 19 unfocuses clicked buttons); composer box re-fit in `useEffect` keyed on `input` (click-handler measurement reads pre-render box).
- In-app browser harness: Clipboard API permission-denied; real drag-selection unsimulatable; patch page globals to test dependent paths. `browser.press` key events may silently never reach React 19 delegated handlers (probe with a raw DOM listener), and React 19 ignores script-`dispatchEvent`ed events too — to test visual/state code, inject DOM nodes with the exact app classes (e.g. `.msg.assistant .bubble.markdown > span.waiting`) and measure, instead of forcing a live stream.
- Wordmark Share Tech Mono via `next/font/google` in `app/layout.tsx` — `weight: "400"` must be a **string**. Version tag `appVersion` in Chat.tsx → topbar span; `package.json` stays semver `0.1.0`.

## Environment Notes
- localhost:11434 is currently a **mock replay** SSE server (canned `reasoning` deltas then "Hello world!") — verify via `/v1/models` before live-LLM testing (real Ollama returns list JSON).

## Latest Session Delta
- Implemented waiting/"Thinking…" indicator (`app/api/chat/route.ts`, `components/Chat.tsx`, `components/Message.tsx`, `app/globals.css`) — committed as e45c91f along with the dots fix and launch.bat; fixed indicator hiding streamed partial text; verified in-app-browser (… → Thinking… → incremental text, no NUL in saved content) and build passes.
- Diagnosed "window disappears / page loads but no CSS": old minimized `start cmd /c` server (PID 11128) lingered after 13:12; test build rewrote `.next` → its CSS 404'd; re-running launch.bat died silently EADDRINUSE.
- Killed PID 11128; rewrote `launch.bat` (server-in-launcher-window + port guard + browser helper); verified fresh run serves root/css/main-app all 200; then killed the test server too — nothing runs on :3001 now.
- README + ai_state updated for both features.
- Fixed waiting-dots multi-line bug: `overflow-wrap: anywhere` on `.msg .bubble` let the dots stack vertically inside the 1ch clip; added `white-space: nowrap` + `overflow-wrap: normal` to `.waiting` (measured in-browser: fixed bubble 28.5px = 1 line vs control 85.5px = 3 lines). Note: had to use `/* */` comment — `//` broke Next/postcss. Verified via test dev server on :3002, then killed it.
- Fixed AI-bubble horizontal overflow (user report: bubble wider than chat window, horizontal scrollbar): reproduced via DOM injection on fresh :3002 dev server — window content 230px but bubble forced to 1108px by a 1078px pre line, `.messages` scrollWidth 1174 → h-scrollbar. Fix = `min-width: 0` in `.msg .bubble` rule (app/globals.css); re-measured: bubble 140px, scrollWidth == clientWidth 230 (no h-scroll), pre scrolls internally (1078 in 110). UNCOMMITTED, awaiting user review. `npm run build` passes.

## Immediate Next Actions
1. User: double-click `launch.bat` (port free) — the launcher window IS the server console; closing it stops the server.
2. Possible follow-up: bump `appVersion` in Chat.tsx (still 0.1.0.2; feature shipped in e45c91f without a bump).
3. Easy wins, none started: stream cancellation, chat rename, delete-all.
