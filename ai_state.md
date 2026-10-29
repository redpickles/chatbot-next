# AI Project State

## Project Overview
Chatbot Next: Next.js UI chatting with any local OpenAI-compatible LLM server (Ollama, LM Studio, vLLM, llama.cpp). Base URL + model are set in-browser; replies stream token by token. Port 3001 (`npm run dev`; `launch.bat` on Windows). State = settings in localStorage plus chat files in `data/storage/` (git-ignored); no server-side app state.

## Stack & Architecture
- Next.js 15.5 App-style template: `app/` entrypoints, `components/` UI, `lib/` shared code; import `@/lib/llm` across dirs, siblings as `./Name`, `"use client"` on browser components.
- `components/Chat.tsx` is the only stateful component; it POSTs to `/api/chat`, whose route proxies `{base}/v1/chat/completions` (`stream:true`), parses upstream SSE and pipes plain-text deltas that the client's `getReader()` loop appends to the last assistant message. `/api/models` lists models. `lib/llm.ts`: types, localStorage keys, `chatUrl`/`modelsUrl`.
- Settings stay in localStorage (`chatbox.base_url`/`chatbox.model`); chats are files under `data/storage/` written by `lib/storage.ts` (server-side, imports `node:fs`/`node:zlib`) through `app/api/chats/route.ts`. `lib/llm.ts` keeps the legacy `chatbox.chats` key ONLY to migrate old installs: Chat.tsx reads it on mount, POSTs the merged list, and clears the key once the server says `ok`.
- File format: one gzipped JSON file per TOP-LEVEL chat, `<id>.json.gz` = `{ v:1, chat, dives:[…] }`; a dive keeps `sideSlot` but its `parentChatId` is implied by containment. `loadAll` flattens back to `Chat[]` (newest first) so client code needs no new shape.

## Status & Constraints
- Done and type-clean: streaming, thinking indicator, sanitized bubbles, right-click menu, nested deep dives. Missing: tests, auth, cancelling an in-flight stream.
- The user's `next dev` server usually owns :3001. Never `npm run build` while it lives (shared `.next` → it 500s and loses CSS); test in the in-app browser on that server.

## Decisions & Gotchas
- localStorage keys keep the legacy `chatbox.` prefix — renaming them wipes user settings. `lib/llm.ts` guards `window` to stay server-inert.
- File storage: `saveAll` rewrites only the files whose JSON differs from the `written` memo (streaming re-posts the whole list per delta, so this matters), and deletes a stale file only after `readGroup` can read it, so a misread can never destroy chats. Chat ids are matched against `ID` before becoming a path (no traversal) and files are written tmp→rename. Chat.tsx gates the persist effect on `loaded`: the first load must not POST the empty initial list, which would delete every file.
- `chatUrl`/`modelsUrl` accept a trailing `/v1`; never append it twice.
- `system` doubles as the error channel: a failed fetch turns the empty assistant bubble into `system`, styled "sys". Only assistant text is sanitized markdown. First message makes the chat (title ≤40 chars).
- Reasoning deltas travel as single NUL bytes (`thinkingMarker`) from the route; Chat strips them. `Message.tsx` shows the waiting/"Thinking…" indicator only while `content === ""`, else it hid streamed text. `.waiting` needs `white-space: nowrap` + `overflow-wrap: normal`, and `globals.css` forbids `//` comments.
- `.msg .bubble` needs `min-width: 0`: as a flex ITEM its min-size was a long `pre` line, overflowing the window and adding a horizontal scrollbar (overflow-y promotes overflow-x); `pre` scrolls inside itself.
- Deep dive: menu → `picker` {text, note} → document keydown listener added by an effect; the composer is `disabled` while choosing and re-focused by an effect after close. Esc cancels, "1" only notes (main can't be replaced), "2"/"3" → `deepDiveToSlot`. A dive chat starts as `[diveRequest]`; the request also carries the current chat as context. `runStream` (shared with sendMessage) sets `streamingChatId` so waiting/"Thinking…" shows in the right window. Capped by `diveWordLimit` (500 words in the prompt).
- Dive nesting: dives carry `parentChatId` + `sideSlot` and live INSIDE the parent chat's file (`saveAll` puts them in its `dives` array), so deleting/replacing a chat reclaims its dives' space by construction; Chat.tsx still derives an open chat's two windows from those fields (loadAll hands them back), which is what restores a dive to its slot on reopen. Sidebar shows only parentless chats; takeover deletes the old dive; `handleDeleteChat` deletes a chat's dives; a dive needs an open chat. Side drafts are memory-only. Dives saved by older builds had no parent → migration makes them ordinary top-level chats (own file, listed in the sidebar).
- `.windows` renders three equal-thirds `.main` divs (side ones `data-slot="2|3"`, hidden when empty) so picker numbers align; side composer CSS reuses main's classes; the accent border is class `.focused` set from `focusedComposer` — `:focus` fails because React 19 unfocuses clicked buttons.
- Copy/Paste in ContextMenu must stay synchronous inside the click (Clipboard needs that activation; React 19 defers async handlers). Menu overlay is z-60 over the z-50 modal.
- `launch.bat` window IS the server console. Old `start "title" cmd /c npm run dev` minimized the window, so re-runs died EADDRINUSE unseen → "page has no CSS".
- `app/layout.tsx`: font `weight: "400"` must be a string. Visible version tag is `appVersion` (Chat.tsx, `0.1.0.2`).
- Browser harness: `element.click()` in `evaluate` does fire React 19's delegated click — sidebar `.chat-item`/`.chat-delete` are plain divs with no snapshot refs; `browser.fill` fires onChange but script-set `textarea.value` does not; `browser.press` may skip React handlers; snapshot needs `depth: 20`; never inject DOM into the React tree.

## Environment Notes
- Nothing serves :11434; for tests run `node C:\Users\hanze\AppData\Local\Temp\opencode\mock-llm.mjs` (SSE mock replying "Mock reply (N msgs): …", N = messages it was sent).
- `data/storage/` (relative to `process.cwd()`, so dev server = project root) currently holds 8 gzipped files ≈2.5–3× smaller than the JSON. Inspect with `node C:\Users\hanze\AppData\Local\Temp\opencode\inspect-storage.mjs`. Chats are per-file, so a build/dev port switch does NOT lose them (unlike the old localStorage-per-origin store) — the folder is shared by every origin.

## Latest Session Delta
- Deep dives stay inside their origin chat (`lib/llm.ts` `Chat` gained optional `parentChatId`/`sideSlot`; `Chat.tsx` derives each open chat's windows, filters the sidebar, deletes superseded dives on takeover and cascades deletion, refuses a dive with no open chat, `diveWordLimit` = 500 words in the prompt). `ChatList.tsx` untouched.
- Chats moved from localStorage to files (user request): `lib/storage.ts` writes one gzipped `<id>.json.gz` per top-level chat under `data/storage/` (file also holds that chat's dives), reached by `app/api/chats/route.ts` GET/POST; Chat.tsx loads via GET and posts behind a `loaded` gate, migrating a `chatbox.chats` localStorage copy once. `.gitignore` excludes `/data/storage`.
- HAZARD (fixed): a POST with an empty chat list deletes every file. A raw `chats: []` test wiped the user's 8 chat files; they were rebuilt from the still-open tab's in-memory state, and my probe "zz" messages were trimmed out of "Explain to me what LLM Rag is?" by a node script. The app's `loaded` gate prevents this, but calling `/api/chats` directly stays destructive.
- Verified on the user's live :3001 server with their real 8 chats: seeding a fake localStorage copy migrated it (key dropped), reopening "Explain to me what LLM Rag is?" returned its two dives to windows 2/3 with threads + composers, a reloaded page kept 8 files at the same byte sizes, and raw POSTs showed takeover replaces a dive, dive-less parents keep their file, and an absent chat deletes its file. `npx tsc --noEmit` clean.
- Uncommitted: `components/Chat.tsx`, `lib/llm.ts`, `lib/storage.ts`, `app/api/chats/route.ts`, `.gitignore`, README, ai_state — this storage work plus the dive nesting and side-window composers. Committed: f2ac511, da2d8cf, e45c91f.

## Immediate Next Actions
1. Have the user try the new dive behavior, then commit `components/Chat.tsx`, `lib/llm.ts`, `lib/storage.ts`, `app/api/chats/route.ts` (+ docs).
2. Optional: bump `appVersion` in `Chat.tsx` (still `0.1.0.2`) once the user accepts the storage + dive work.
3. Dives saved by pre-nesting builds migrated into ordinary top-level chats titled "Deep dive: …" — they clutter the sidebar and own a file each; adopt them by title/`sideSlot` heuristic on load, or let the user delete them.
