# Implementation notes — non-obvious decisions and traps

Deeper than the code comments; each item names the file it governs. Read alongside
`docs/testing.md`, which covers mocks and browser harnesses.

## Cross-cutting invariants (check before editing)

The couplings that fail SILENTLY — no build error, no console error, often no visible
change until data is lost. Each expands in the section named after it.

- Themes are CSS custom properties ONLY — never theme-aware rules. Vars are written on the
  root from an effect, and only via `el.style.setProperty` (React's `style` object cannot set
  custom properties). `globals.css`'s `:root` is the "next" scheme verbatim.
- `useEffect`s in `SettingsModal.tsx` sit ABOVE its early `return null`, or hook counts differ
  between renders → Next's "Application error" blank page.
- Menu geometry stays in step: the 226px `.context-menu` width must match `ContextMenu.tsx`'s
  `100vw - 234px` / `100vh - 356px` clamps. Change the width, change BOTH.
- Route markers `\0` (reasoning) and `\u0001` (search evidence) are raw bytes, stripped with
  `replaceAll`. They must never appear in model text or leak to the UI.
- An EMPTY streamed turn is recovered, never rendered blank: a chat template may advertise a
  tool the server cannot run (Gemma's still advertises `google_search:search`), so a
  current-facts question can stop at `finish_reason: "tool_calls"` with zero content.
  `route.ts`'s `pump` counts `textChars` and replays the request ONCE toolless; NEVER memoize
  per (url, model) — the replay must actually re-hit the server.
- Web search has TWO dialects, and sending the wrong one fails SILENTLY (200, an answer from
  model memory, no search chip): PolyStrata wants ONLY top-level `strata_mcp: true`,
  llama-server/Unsloth Studio want ONLY `enable_tools`/`enabled_tools`/`permission_mode`.
  `route.ts` chooses by probing `GET {base}/mcp` — a `servers` array is a PolyStrata-only
  fingerprint. Never send both.
- Bubble footnotes (`.searched` / `.stopped` / `.speed`) are metadata, not answer text: Copy and
  dive read the `.markdown` child, and CSS sets `user-select: none` so they cannot be selected
  into a copy.
- Chats-save POSTs ONLY dirty parent-group ids plus deleted ids, marked at every mutation site.
  A DIVE marks its PARENT; loading marks nothing; an unmarked change is silently lost on reload.
  It bails on `!loaded || isStreaming`, so there is exactly ONE POST per reply (Stop included);
  `pagehide` flushes anything pending.
- `trimForWire` copies before dropping, because its elements ARE the persisted `chats` objects —
  mutating them corrupts the save. It stays client-side so the route's `sentTextChars`
  calibration keeps matching what the server receives.
- `system` role is also the app's error channel (`⚠ …` renders as `.msg.error`); a first message
  or an attachment's name titles a chat, cut at 40 characters.
- `model` is ONE global choice, so switching servers (or a server that swaps which model is
  loaded) can leave it naming an id the active server never serves. The reconcile effect in
  `Chat.tsx` (after `handleModelChange`) jumps to `models[0]`, and MUST short-circuit when the
  list is empty. The top bar model rides in `.conn-chip`; never reuse `.status` (Settings owns it).
- Math: sanitizing BEFORE katex IS the safety contract. Only `$` / `$$` delimiters are recognised,
  so a paired `$` in prose silently becomes rendered math. KaTeX assets live at `public/katex/`
  and are LINKED from `layout.tsx`, never `@import`ed (the url() base rule). `layout.tsx` keeps
  EXACTLY ONE `export default`.
- `lib/llm.ts` is the OpenAI client (SSE, jittered-backoff retry, context-window overflow retry:
  compress history, then trim image parts, `max_tokens` floor 16). A reasoning model can stream
  only `reasoning_content`; the reply renders empty unless the caller falls back to it.

## Version (`lib/version.ts`, `components/Chat.tsx`, `package.json`)

- The version literal lives in exactly one place: `lib/version.ts` exports `appVersion`. `components/Chat.tsx` imports it (`import { appVersion } from "@/lib/version"`) and renders it in the top bar. Nothing else in the tree states a version — not the README, not `ai_state.md`, not any UI string.
- `package.json` used to carry `"version"` beside the Chat.tsx constant, and the two had already drifted (the npm field lagged the shipped tag). The field is DELETED rather than kept in step: a browser component cannot read it (`Chat.tsx` is a `"use client"` module, so `node:fs`/`require` there breaks the client/server boundary), nothing in the app reads it, and a hand-synced second copy is exactly what the single-source rule forbids. `package.json` keeps `"private": true`, so nothing npm-facing depends on it.
- `package-lock.json` is TRACKED here (not ignored) and mirrored the removed field. `npm install` treats an unchanged dep graph as up to date and did NOT rewrite it, so the stale top-level `"version"` mirror was removed by hand — the per-package `""` entry had already dropped it. Nothing reads a version from the lock, and the next full lock rewrite drops it anyway.
- `lib/version.ts` is deliberately a plain exported constant with no Node dependency, so it is importable from `"use client"` code. Do not read the version from `package.json`, `process.env`, or a request header at runtime: the tag must be correct in the FIRST paint of the client bundle.
- Bump ONLY for a significant release (new feature or breaking change) — never for fixes, refactors, docs or routine work. Bumping means editing `lib/version.ts` alone; then mention in the commit message that the tag moved, so `git log` stays the release index.
- History (read off `git log -S appVersion`): `0.1.0.2` added the top-bar tag itself, then `0.1.1.0` (per-window context menu) → `0.1.1.1`/`0.1.1.2` (dive chooser, any window) → `0.1.1.4` (footer note dropped) → `0.1.1.5` (equal composer heights) → `0.1.2.0` (Settings colour schemes). Those bumps are history, not an instruction to keep bumping.

## Colour schemes (`lib/themes.ts`, `app/globals.css`, `components/Chat.tsx`)

- Themes are ONLY CSS custom properties — there are no theme-aware rules anywhere. A scheme
  is a 13-var map, and the chosen one is written onto the root element by a Chat.tsx effect.
  The `:root` block in globals.css is the "next" scheme verbatim, so the page paints correctly
  before that effect runs.
- Rules every scheme must keep (and any new scheme must obey): `--text` strong on `--bg`,
  `--muted` legible, `--border` readable on panel AND bg, `--user-bubble` distinct yet still
  holding `--text`.
- `--on-accent` exists because bright signature accents (Dracula #bd93f9, Material/Slack/Modern
  cyans, Monokai Pro orange, Mono gray) fail white button ink, so those schemes pair a DARK ink.
- `--lit` stays defined in all 20 schemes but is now UNUSED: the ON lightbulb and the ON web globe
  both take `--accent`, so the near-white-on-dark / deep-on-light split that once prevented
  white-on-white no longer drives anything. The var is kept so the scheme maps and the picker
  markup need not change.
- Every former hardcoded colour in globals.css became a var or `color-mix()`: washes are
  `color-mix(in srgb, var(--text) N%, <the panel it floats on>)`, danger washes mix `--danger`
  with transparent, error text is `color-mix(in srgb, var(--danger) 45%, var(--text))`. One wash
  rule therefore reads correctly for light and dark schemes alike.
- globals.css forbids `//` comments (CSS has none).

## Modals and effects (`components/SettingsModal.tsx`)

- Any `useEffect` must be called ABOVE the component's `if (!open) return null` guard, and the
  effect body early-returns `if (!open)`. Hooks after that guard change hook ORDER between the
  closed and open render → "Rendered more hooks than during the previous render" → Next shows its
  client-exception page.
- Per-cell colour previews are set with `cell.style.setProperty` on the `data-scheme={id}` buttons
  inside a `useEffect` — React's `style` attribute is typed with csstype and cannot carry custom
  properties (same reason `style={{'--chat-scale': …}}` is a TS error).
- THE FIELDS LIE AFTER A RESTART: `localUrl`/`localKey` must MIRROR the props, not only seed from
  them. This component first renders on the app's very first paint while Settings is still CLOSED,
  so `useState(baseUrl)`/`useState(apiKey)` latch Chat.tsx's hard defaults (`DEFAULT_BASE_URL`, `""`)
  for the whole page load — after a restart the URL box painted `http://localhost:11434` and the key
  box was empty even though state and localStorage held the saved values, so Test connection used the
  REAL server while the box displayed a lie, and clicking Save URL re-saved the DEFAULT over the real
  URL. Fix: a `useEffect` above the guard copies the props into both fields when they change.
- Overflow safety: `.modal` got `max-height: calc(100vh - 48px)` — a PERCENT max-height would not
  clamp, because an over-tall grid item grows its implicit row and overflows, so the cap must be
  viewport-relative (the overlay's padding is 24px per side). `.modal` is a `display: flex` column,
  `.modal-header` has `flex-shrink: 0` (the ✕ is the only close control, so that is what keeps it
  reachable when everything below scrolls), and `.modal-body` has `overflow-x: hidden; overflow-y: auto`
  plus its own themed `::-webkit-scrollbar`.
- The ✕ is the ONLY way to close Settings: `.modal-overlay` has no click handler at all, so outside
  clicks are swallowed and the page under Settings (top bar, sidebar, chats, even the ⚙) stays
  unreachable while the modal is open. There is no keyboard path that closes it (the Escape
  handlers in Chat.tsx — the deep-dive chooser's cancel and the while-streaming stop listener —
  never close the modal; Esc while Settings is open mid-reply stops the reply instead).

## Deep dives (`components/Chat.tsx`, `ContextMenu.tsx`, `WindowPicker.tsx`)

- The six flavours are the SAME route on purpose: same guards, same chooser, same side-slot
  bookkeeping, same "filed inside the chat you are reading" rule; they differ only in what the model
  is asked and how long it may answer. So `DiveMode = "deep" | "kid" | "define" | "search" | "compare" | "discuss"`
  sits at module scope next to the word caps (`diveWordLimit` 500, `kidWordLimit` 300 — a child-sized
  retelling is shorter on purpose, `defineWordLimit` 150 — a definition is compact, `searchWordLimit`
  350 — a researched answer is a handful of sourced findings, `compareWordLimit` 400 — a side-by-side
  of two things, `discussWordLimit` 350 — a discussion turn reads like conversation), the guard notes (streaming reply /
  no chat open) live in one module-scope `guardNotes` map keyed by mode (three ternaries per guard
  site would have sprawled), `mode` rides inside `picker` (`{text, note, from, mode}`), `openChooser(mode)`
  holds the shared guards and `handleDeepDive`/`handleExplainKid`/`handleDefineThis`/`handleCheckWeb`/`handleCompareTo`/`handleDiscuss`
  are one-line wrappers named so the menu markup reads the label it shows. `deepDiveToSlot(slotIndex, text, context, mode)`
  only swaps the prompt and the chat title (`Deep dive: …`/`Explain like I'm 10: …`/`Define: …`/`Check the web: …`/
  `Compare to: …`/`Discuss: …`, all `text.slice(0, 40)`), plus — for "search" only — a third arg to `runStream`
  that forces the web-search fields onto THAT request. "compare" and "discuss" are the exceptions: their picks
  STREAM NOTHING (`deepDiveToSlot` seeds `[diveRequest]` and returns before `runStream`) because the asks must
  not be answered before the user has sent their next message — the comparison text for "compare", the
  question/thoughts that OPEN the discussion for "discuss". Only the compare chat carries the one-shot
  `comparePending` flag (lib/llm.ts Chat, absent elsewhere — including on a discuss seed, whose first real
  request just follows the composer's globe — JSON drops the `undefined` key) and `sendToSide` forces
  `runStream`'s search arg for exactly THAT chat's first request (`comparePending && messages.length === 1`).
  The streamed four also keep their context only on the first request; both seeds' asks already embed the
  quoted text so their first real turn needs no thread.
  `mode` is read by the keyboard pick below and passed through, and WindowPicker's note line follows
  `picker.mode`.
- Nesting: dives carry `parentChatId` + `sideSlot` and live INSIDE the parent chat's file (`saveAll`
  puts them in its `dives` array), so deleting or replacing a chat reclaims its dives' space by
  construction; Chat.tsx still derives an open chat's two windows from those fields, which is what
  restores a dive to its slot on reopen. The sidebar shows only parentless chats; choosing an occupied
  window deletes the earlier dive; `handleDeleteChat` deletes a chat's dives; a dive needs an open chat.
  Side drafts are memory-only. Dives saved by older builds had no parent → they migrate as ordinary
  top-level chats (own file, listed in the sidebar). This is why legacy `Deep dive: …` rows still clutter
  the sidebar in some installs.
- Side drafts and staged files are keyed by SLOT, not chat, so without care a half-typed draft (or
  staged files) from chat A's dive showed up — and on Enter/Send fired INTO — chat B's dive in the SAME
  slot. Hence `handleSelectChat` clears both arrays on every REAL switch (guard `activeChatId !== id`:
  `ChatList` fires `onSelect` even when the ACTIVE row is clicked, and an unguarded clear would wipe
  that chat's in-flight drafts, while fresh array identities churn the effects keyed on them);
  `handleDeleteChat` clears them only when the DELETED chat is the ACTIVE one — after the switch-clears
  above, drafts can only belong to the active chat, so deleting an inactive chat must not touch slots
  its old dives shared with the dive windows in view. The composer send that adopts a NEW chat switches
  active chat WITHOUT clearing, leaving stale residue, but it can never be read: a composer renders only
  for a dive under the ACTIVE chat, and `deepDiveToSlot` clears the slot it takes on creation. Clear-on-
  switch matches the "replaced slot starts with a clean draft" precedent; key drafts by chat id instead
  only if drafts should ever ride across chats.
- Diving FROM a side window: the chooser still offers only 2/3, so press the number of the window you
  want to push into (pressing the same number as the source window replaces that window's dive while the
  model still sees its old thread, because the listener reads `chats` before `setChats` writes the new dive;
  both dives coexist only when the target is the OTHER slot, and only the target slot's occupant is replaced).
- The chooser's keyboard pick is a document-level `keydown` listener added by an effect; the composer is
  `disabled` while choosing and re-focused by an effect after close. Esc cancels, "1" only shows a note
  (the main window cannot be replaced), "2"/"3" pick. The listener `preventDefault`s EVERY plain key
  while the chooser is open (modifier combos excepted, so Alt+2/§ keeps its browser default) — the pick
  itself happens mid-keystroke: the state flush re-enables and re-focuses the textarea before the
  character's default action lands, and browsers that never blur a focused `disabled` textarea still
  hold its caret at keydown, so without the cancel the picked digit types itself into the draft
  (the reported bug: 2/3 showing up in the current message box).

## Composer geometry (`app/globals.css`, `components/Chat.tsx`)

- Controls are built ONCE in Chat.tsx (plain element objects reused in three places are safe for raw JSX,
  and it keeps the three copies identical by construction): `sendButtonLabel`, `thinkButton`, `webButton`,
  `stopButtonLabel`/`stopButton`. `.composer-inner` is `position: relative`; `.composer-actions` (absolute
  right/bottom 14px, flex row, `align-items: center`, gap 10) holds the lightbulb, then the ⏹ stop square,
  then the send pill, which is why `.send-btn` LOST its own `position: absolute; right/bottom`; being out
  of the flex flow also gives the textarea the full inner width and DOM order paints the pill on top.
  The stop square holds a PERMANENT slot (`disabled={!isStreaming}`, the mirror of the send pill's
  `disabled={isStreaming …}`): the bulb moves 40px left (30px square + 10px gap) in ALL THREE composers in
  step, the pill stays anchored right/bottom, so a conditional control could never jump the row mid-reply.
  Expected geometry (re-baselined when stop shipped; hand-verify): bulb 30×30, stop 30×30, pill 82×35,
  equal vertical centres (offset 0.00) in all three composers.
- `.attach-btn` is absolute at left/bottom 14px; `.web-btn` at `left: 54px` — the + box owns 14..44 and a
  10px gap puts the globe at 54..84. All three squares are 30px with a 10px radius.
- The "+" and the plane and the bulb and the globe are DRAWN svgs on a 24-unit (or 16-unit) grid centred
  by their own ink, because a typed "+" sits on the font's baseline and looked a few px low. Bulb rays and
  the globe strokes use `currentColor`, so the ON ink is one property; `.think-rays` stays in the DOM with
  `display: none` when off so a click never re-renders the icon.
- The bulb's `title` always names the state ("Thinking is on — click to turn it off") because the icon alone
  cannot show which state it is; the globe's `title` does the same.

## Right-click menu (`components/ContextMenu.tsx`, `app/globals.css`)

- The SAME menu serves every chat window: side `.main` divs also carry `onContextMenu`, and `contextMenu`
  state gained `slot` (1 = main — `closest(".main")`'s `data-slot`, which only side windows have). Paste writes
  into that window's own composer (side textarea found via `.windows [data-slot="N"] .composer textarea`, DOM
  `.value` set directly and mirrored into `sideDrafts`) and `bubbleAt` searches only the clicked window's
  bubbles (the document-wide fallback used to copy a bubble from another window).
- Copy/Paste handlers must stay SYNCHRONOUS inside the click: the Clipboard API needs that activation and
  React 19 defers async handlers. Menu clicks never flicker the composer's accent border — that border is
  class `.focused` from `focusedComposer` state, since `:focus` cannot work (React 19 unfocuses clicked buttons).
- Geometry must stay in step. `.context-menu` is 226px: the longest label ("Check the web for current info",
  30 chars) measures 174.2px of text at 13px, and an item in a 200px box has only 154px of content (20px item
  padding + 24px box padding + 2px border), so it wrapped to a 48px row; measured live, 220px still wraps and
  222px fits, so 226px is slack. "Compare to" and "Discuss this" (added later — both now drawn with a
  13px speech bubble; each icon + label measures far less than the longest) are nowhere near that longest label, so the width
  never moved. The EIGHT-item box measures 312px (8×31 + 7 gaps of 6 + 22 chrome) and the tallest (eight items
  + 6px gaps + padding + a 30px two-line guard note) 348px, hence the inline clamps `calc(100vw - 234px)` for
  `left` (box width + the 8px margin) and `calc(100vh - 356px)` for `top` (the speech-bubble icons are 13px and
  `vertical-align: -2px` keeps them inside their items' line boxes, so those items are still the 31px the geometry
  assumes). Bottom-clamp history for orientation:
  the OLD 200px box ran `100vh - 170px` → `200px` → `232px` → `299px`, then the 226px six-item box used
  `100vh - 282px`, the seven-item one `100vh - 319px`; the 356px value belongs to the 226px eight-item box.

- **Copy text is the bubble's ANSWER only** (`bubbleText` in `Chat.tsx`): reading `bubbleAt(...).innerText`
  also captured the footnote lines — 🌐 searched, ⏹ stopped and the tok/s readout — so a right-click with no
  selection put them on the clipboard, and a dive filed that way sent them to the model as part of the ask.
  An assistant bubble nests its text in Markdown's own `.markdown` element, which is what `bubbleText` reads;
  a user bubble has none and keeps plain `innerText` (picture alt text included, as before). `app/globals.css`
  gives all three footnote classes `user-select: none` so the DRAG-SELECTION path (the other way a dive is
  filed) skips them too. Both proved live against a saved searched reply: `bubble.innerText` contains
  "Searched the web" while the intercepted `clipboard.writeText` text and the whole-bubble selection do not.

## Attachments and pictures (`components/Chat.tsx`, `lib/llm.ts`, `app/api/chat/route.ts`)

- A web page cannot list local files, so the control is an invisible `<input type="file">` (`.attach-input`,
  `opacity: 0` — NOT `visibility:hidden`, which would drop hit-testing) stretched over the visible 30px square.
  Clicking opens the browser's native browse dialog and OS drag-drop lands files on it too; both fire its `change`
  event, which React surfaces as the component's `onChange` with `e.target.files` = the WHOLE selection, which can
  fire more than once → `mergeFiles` dedupes by `fileKey` = name+size and returns the SAME array identity when
  nothing new came in, so dependent effects do not churn.
- Files stage per composer (`attachments`, `sideAttachments[]`) and show as clickable `.attach-chip` pills floating
  at `left: 12px; bottom: 52px` (click unstages). `resizeComposer` reserves 30px per chip found via
  `el.parentElement.querySelectorAll` AFTER the 1.875× fit but still inside the 375px cap, and the fit effects' deps
  now include `attachments`/`sideAttachments` because staging changes chips without changing draft text.
- Caps: `attachByteCap` 64KB of inlined text (over-cap or NUL-containing files keep only the `Attached file: name (size)`
  header), `imageByteCap` 4MB input, `imageMaxSide` 1024px longest edge re-encoded `toDataURL("image/jpeg", 0.9)` onto
  a WHITE fill (JPEG has no alpha). `isImage()` trusts the browser type OR the extension — a dropped file keeps its type
  from its name. HEIC or undecodable → header note only.
- Pictures persist as `Message.images?: string[]` base64 data URLs — an OPTIONAL sibling of `content`, so old chat files
  load unchanged and `lib/storage.ts` needs nothing (it serializes messages as they are). ONLY the chat route turns them
  into the OpenAI multimodal form (`content: [{type:"text"},{type:"image_url",image_url:{url}}]`) right before the upstream
  fetch, so storage/UI/older chats never see the array shape. `Message.tsx` renders each data URL as
  `<img className="attached-image">` capped at `max-width: 100%; max-height: 280px` (safe because the URL is ours, never
  model markup).
- The re-encode is what bounds everything downstream: saving re-posts the WHOLE chat list, so a raw screenshot's base64
  would ride every persist — a 1.4MB PNG came back as 34KB JPEG at 1024×768. Images already sent inside an older message
  can never be recovered (those bytes were never stored). `sendMessage`/`sendToSide` became async, send when text is empty
  but files are staged, clear staged files after sending, and title a new chat from `attachments[0].name` when there is no text.

## Context budget and wire trim (`components/Chat.tsx`, `lib/llm.ts`)

- Why it exists: every send used to re-ship the WHOLE thread (every turn, every attachment's inlined text, and every
  image ever attached — a 1024px JPEG is tens of KB of base64, re-sent forever). Fixed-context servers (Ollama/llama.cpp
  default 4096 tokens) then 400 "prompt too long" — and because the FAILED user turn stays in state, every later send
  overflows again, so the chat was bricked permanently; some other servers silently truncate instead and the model
  answers with amnesia. This was the big "worked yesterday, broken today" failure mode.
- The trim runs in Chat.tsx `runStream`, ONLY on the copy handed to `fetch("/api/chat")` (module-level `trimForWire` +
  `trimNote` + `wireImageCharAllowance`). Deliberately NOT in the route: the route's `sentTextChars` (searched-evidence
  threshold, "Wire details") counts the messages that ARRIVE, so trimming client-side keeps it calibrated for free.
  Trap if you ever move the trim server-side: recompute `sentTextChars` from the TRIMMED messages, or long chats
  quietly lose their "searched" chip (actual prompt tokens land far below a stale-high expectation).
- NEVER MUTATE `upcomingMessages`: its elements are the SAME message objects `chats` state holds and the persist
  effect writes to `data/storage/`. Dropping an older message's pictures means a SHALLOW COPY (`const { images:
  _dropped, ...plain } = m`); mutating would silently rewrite the saved chat file — "wire-only" means exactly that.
- Rules (all cheap, predictable, newest-first):
  - The NEWEST message never drops or clips, even when it alone exceeds the budget — silently cutting the user's own
    text would change their question, so an over-budget single turn rides as-is and the server's own error surfaces.
  - Older turns drop from the OLDEST end (contiguous tail walk).
  - Only the NEWEST image-bearing message keeps its `images` on the wire; older pictures ride zero cost. "What's in
    that screenshot from last week?" loses the picture — an accepted trade-off, documented in README.
  - `⚠ ` `system` bubbles (the app's error channel) never ride the wire at all: they used to be replayed upstream as
    `system` instructions forever. State keeps them so the window still shows what failed.
  - When ACTUAL turns fell out (not merely error bubbles), `trimNote` heads the prompt: the model learns its history
    was cut (honest amnesia instead of guessing) AND the trimmed prompt never starts on an assistant turn, which
    strict chat templates reject. The route may prepend its own searchNote BEFORE this one — two system messages
    read fine on llama-family templates.
  - Short chats ride the EXACT SAME array (identity fast path): nothing dropped, no older pictures, no error bubbles.
- Budget unit: CONTENT characters (`m.content.length`), not request JSON size. `wireImageCharAllowance` = 8000 budget-
  chars per KEPT image — vision-token cost is nowhere near base64-chars/3.5, and raw URL length would let one picture
  eat the whole budget. `CONTEXT_BUDGET_DEFAULT` 12k ≈ 3.5k tokens ≈ HALF the default 4096-token window the chat route's
  own ≈3.5 chars/token rule of thumb implies, leaving the rest for the reply. The originally proposed 24k–48k was too
  high: alone it overflows the default context.
- Settings: a real `<input type="range">` in k-chars units (2–128, step 1 → `onContextBudgetChange(Number×1000)`),
  "↺ Default context" button, `clampContextBudget` guards state, localStorage key `chatbox.context_budget`
  (`loadContextBudget`/`saveContextBudget` in lib/llm.ts), Chat.tsx `contextBudget` state + `handleContextBudgetChange`,
  and `runStream`'s useCallback deps gained `contextBudget`.
- Deliberately NO auto-learned per-(base, model) cap guess yet: pattern-matching "context too long" 400 texts is brittle
  per server, and Ollama — the app's default — usually truncates SILENTLY rather than 400s, so a memo would fire rarely.
  The slider covers the whole range instead.
- Still unaddressed by design: storage bloat (data URLs still persist, chat files keep growing), single turns alone
  over budget, and servers truncating BELOW the chosen budget. A "trimmed this send" UI chip is the natural follow-up.

## Wire details (`app/api/chat/route.ts`)

- Thinking: `ChatRequest.thinking?: boolean`; when present the upstream body gains `think: <bool>` (Ollama's OpenAI-compat
  knob), `reasoning_effort: "high"|"none"` (llama-server/Unsloth Studio, and Ollama's shim), and `chat_template_kwargs:
  {enable_thinking: <bool>}` (vLLM/Qwen3) — all three ride together because servers disagree and strict ones 400 an unknown
  knob. Sending `false` explicitly is what qwen3-style servers need, so "off" is not the same as "absent".
- The rejection memos are keyed `baseUrl + " " + (model ?? "")`: a server that refuses the knobs for ONE model still has to
  be asked about them for another. `thinkingRejected` and `searchRejected` are siblings, so a strict server keeps thinking
  alive and a knob-server keeps the search tool asked for.
- The cascade is stepwise: replays drop one knob KIND at a time in the order without-tools → without-think-knobs → plain
  (`askUpstream(withThinking, withSearch)`); the FIRST replay that works names what to forget for that pair, so a later message
  pays ONE POST. A pair that rejects every knob is remembered as rejecting both at once. Only an all-knobs-dropped bounce is a
  real error, and the FIRST rejection's text is what the user sees (it usually names the offending parameter; a replayed failure
  only repeats that the model is unhappy).
- Evidence for the cascade came from throwaway echo mocks, not the user's server: a mock that 400s `tools` for models named
  `strict*` and `think` for models named `knob*` proved capable → ONE POST with all knobs; strict → tools+think 400 → think-only
  200 → memo → every later message ONE POST still carrying think knobs; knob-server → both 400 → think-only 400 → tools-only
  200 → think memo → next message ONE tools-only POST.
- Web search has TWO dialects, and the route picks one per turn: `probeMcp` GETs `{base}/mcp`
  (`mcpUrl` in `lib/llm.ts` strips a trailing `/v1`; probed once per base URL + key, and only while
  the globe is on) and a reply carrying a `servers` array is PolyStrata's fingerprint — no other
  host answers that route. PolyStrata then gets ONLY `strata_mcp: true` plus `stream_options`,
  every other host ONLY the Studio trio. Sending both is NOT a safe superset: PolyStrata returns a
  200 for the Studio fields and ignores them, so the turn lands as an unsearched memory answer
  while the user waits (measured on `10.0.0.35:8080`).
- `searchNote(tools)` quotes the server's real tool names (`duckduckgo__search`) when the probe
  listed any: PolyStrata merges each MCP tool into the prompt as `<server>__<tool>`, and the served
  template advertises a dead `google_search:search` right beside them. `searchNoteText` is built
  ONCE per turn because both the wire note and the `expectedTokens` estimate read it.
- A negative probe is retried after `mcpNegativeTtlMs` (attaching an MCP server means editing
  PolyStrata's config and restarting POLYSTRATA, never this app); a positive one lives for the
  route module's lifetime. A probe that times out, 404s or refuses never fails the TURN — it just
  means "not PolyStrata".
- PolyStrata's own evidence is extra SSE chunks with a TOP-LEVEL `strata_mcp` field (`start` /
  `call` / `result` / `limit`); `event:"result"` + `ok:true` is the chip trigger. It lands BEFORE
  the first text byte, so the chip lights during the wait. Between rounds that server writes
  `: keep-alive` comment lines, which the `data:`-only parser skips. `mcpEvidence` gates that
  detector, `expectedTokens` gates the llama-server ones, so neither server is tested with the
  other server's proof.
- The empty-turn replay never carries `strata_mcp`: PolyStrata treats `tool_choice:"none"` as
  "no tools", then adds its MCP tools back anyway, so the ask would come off the wire exactly as
  it died.
- `streamContent`'s `expectedTokens` is `(searchNoteText.length + sentTextChars) / CHARS_PER_TOKEN` (`lib/llm.ts`; characters ≈ 3.5
  tokens is the reference app's rule of thumb) — and only when the WINNING request carried the search fields, so a plain turn is
  never mistaken for a searched one. Counting the stored messages can only bias the threshold upward (pictures ride a sibling field
  and would inflate the server's count in a different unit), never downward.

## Chats on disk (`lib/storage.ts`, `app/api/chats/route.ts`)

- One file per TOP-LEVEL chat; the parent's nesting fields are absent because living in the file already says them, and a dive keeps only its `sideSlot` (0/1). `loadAll` flattens back to `Chat[]` (newest first) so client code needs no new shape.
- localStorage keys keep the legacy `chatbox.` prefix — renaming them wipes a user's settings. `chatbox.chats` survives ONLY as the migration source (`loadLegacyChats`/`clearLegacyChats`).
- `saveGroups` is the normal save path (`POST /api/chats/save`): the client sends ONLY the touched top-level chat GROUPS (each the
  head plus ALL its current dives) and the top-level ids to delete, so a save costs O(one chat) instead of shipping the whole corpus
  every send. `saveAll` (whole list, `POST /api/chats`) is kept ONLY for the one-time localStorage migration. Both share
  `writeGroupFile` (tmp→rename) + the `written` memo, and both delete a file only after `readGroup` can read it (a misread can never
  destroy chats); ids are matched against `ID` before becoming a path (no traversal).
- TRAP — send the WHOLE group, never a partial: a dive lives inside its PARENT's file, so rewriting the parent with just its head
  would wipe every dive in that chat. `saveGroups` skips any group whose head is gone (chat deleted mid-save) and reclaims a
  replaced/superseded dive simply because it is absent from the complete group the client sent — a dive is NEVER listed in `removed`.
- Chat.tsx never POSTs on load now: the persist effect sends only what the dirty/removed refs say changed, and the load effect marks
  nothing, so opening the app saves nothing. Same effect bails while `isStreaming` — see "Persist" below.

## Persist and streaming (`components/Chat.tsx`)

- The chats-persist effect bails on `!loaded || isStreaming` and takes `isStreaming` in its deps, so a reply costs exactly ONE
  POST. It now POSTs ONLY the dirty parent-group ids (`dirtyRef`) and deleted top-level ids (`removedRef`) that the mutation sites
  accumulate — each group reassembled from `chats` as head + all its dives. A site marks its group BEFORE `runStream` flips
  `isStreaming`, so the streamed commits never trigger a POST; the flag's `finally` flip (finished/failed/STOPPED — all commit final
  text first) is what sends the accumulated group, once. Refs are cleared optimistically before the fetch and put BACK on a failed
  save so the next change retries them.
  - TRAP: dirty-tracking removed the old always-save-everything SELF-HEALING, so every `setChats` that touches persisted data MUST
    mark its parent group id (a DIVE marks its PARENT, since dives live in the parent's file). Enumerated sites (grep `setChats(`):
    load (must NOT mark — that is why loading no longer POSTs), runStream's five commits (covered by the sending site, no mark),
    sendMessage (the chat id), sendToSide (the dive's `parentChatId`), deepDiveToSlot (the PARENT — the replaced dive is reclaimed by
    the rewrite, not by `removed`), handleClearChat, and handleDeleteChat (fills `removedRef`, not `dirtyRef`). Miss one → silent loss
    on reload.
  - NET: a `pagehide` listener flushes still-pending groups + removals with `fetch(keepalive:true)`, so a close/reload mid-reply now
    best-effort SAVES what streamed (previously dropped outright) and a failed-save retry is not lost on close. Keepalive bodies are
    capped by the browser, so a group with a big image can still be dropped — this is a net, not the per-turn path.
  - Verified by `npx tsc` clean only; NOT yet observed on a real streamed reply or a real close-mid-reply.
- `runStream` (shared with `sendMessage`/`sendToSide`) sets `streamingChatId` so the waiting/"Thinking…" indicator shows in the
  RIGHT window; its deps gained `thinkMode`, `webSearch`, `apiKey` and `contextBudget`, and `sendMessage`/`sendToSide` already depend on it so they
  follow. Thinking mode is state named `thinkMode`, NOT `thinking` — `thinking` is the existing per-stream "reasoning in flight"
  flag that drives "Thinking…".
- Streaming commits are BATCHED (module constant `commitEveryMs` = 100 in Chat.tsx): deltas accumulate in
  locals (`visible`, latched `seenThinking`/`seenSearch`) and only `flush()` pushes them into `chats`
  + `setThinking`, ~10/s instead of per chunk. Two traps make this more than "just throttle setChats":
  (1) the old `setThinking(hasMarker || …)` guard fired EVERY chunk once any marker was seen (the
  includes/replaceAll scans ran over the WHOLE accumulated buffer, so `hasMarker` was sticky) and ANY
  Chat state change re-renders every plain Markdown component — throttling only setChats left that churn
  intact; (2) the flush at loop exit must sit INSIDE the try, before `finally` flips `isStreaming` —
  both land in one batch, so the chats-save effect still posts exactly ONCE per reply WITH the full
  text; flushing after the flip would first POST a truncated reply. Indicator transitions (first
  Thinking, first visible text, first searched marker) flush immediately, so nothing visual lags;
  nothing flushes when nothing changed. Per-delta marker strip ≡ whole-buffer scan: both markers are
  single raw bytes and TextDecoder `{stream:true}` only holds back incomplete MULTIBYTE sequences.
  Mid-reply tab-close trade-off unchanged.
- `Markdown.tsx` is now a HOOK component memoizing its subtree on `content` (one `useState` pair per
  bubble): react-markdown 9.x has NO factory to hoist a configured pipeline once — the module only
  exports the render function, and it rebuilds the remark→rehype→sanitize processor inside EVERY call
  (verified in the installed lib). Without the memo, every unrelated Chat re-render (every streamed
  commit, composer keystrokes, theme/context-menu state) re-parsed EVERY displayed assistant reply.
  With it, a bubble rebuilds+parses only when its own text changed — during streaming ≈ once per
  throttled commit, while typing 0×. `Message.tsx` swaps placeholder↔Markdown children on `content
  === ""`, so a streaming bubble's first parse gets a FRESH instance — fine; the hook-count gotcha is
  Chat.tsx's SettingsModal early return, not this file (hooks here are unconditional, count 2).
- Window scroll: side windows used to share one scroll effect keyed on `chats`, which changes for every streamed token in ANY
  window, re-pinning idle windows to the bottom and trapping their scroll. Now one effect per window keyed on that window's own
  messages (`sideMessages` derived with the same dive lookup as `sideWindows`); a streaming reply replaces only its own chat
  object, so the other window's array identity is stable. Empty windows MUST share the module constant `noMessages` — a fresh
  `[]` literal per render would fire the effect on every render.
- Composer height: `resizeComposer` pins at 0px and measures `scrollHeight` (+2 borders). Two old mismatch sources, both fixed:
  side textareas only resized via onChange (so a never-typed side box kept the UA 2-row intrinsic height) → there is now a fit
  effect keyed `[sideDrafts, sideMessages[0], sideMessages[1]]`; and Chrome lays an EMPTY textarea's PLACEHOLDER text inside the
  box, which inflated the empty main box to 66px while side boxes measured 45 → resizeComposer clears the `placeholder` attribute
  during the measurement and restores it synchronously. The box is then 1.875× the exact fit with the inline cap and the
  stylesheet `.composer textarea` max-height both at 375px in step (text capacity unchanged); empty = 84px, 2-line draft = 124px,
  longer drafts clip/scroll at the cap.
- `.msg .bubble` needs `min-width: 0`: as a flex ITEM its min-size was a long `pre` line, which overflowed the window and added a
  horizontal scrollbar (overflow-y promotes overflow-x); `pre` scrolls inside itself. It also carries `flex: 1` and the shorthand
  radius `0 var(--radius) var(--radius) var(--radius)` (top-left square, other three rounded) — added when the user asked to drop
  the You/AI chips and stretch the bubbles; measured live 0px/12px/12px/12px on every bubble in all three windows. `.msg`'s
  `gap: 12px` and the three `.avatar` rules were deleted, and `Message.tsx` no longer emits the chip or `roleLabels`; the
  `.msg.user`/`.msg.assistant`/`.msg.error` classes still identify the speaker for colour/typography rules.
- `.waiting` needs `white-space: nowrap` + `overflow-wrap: normal`, and `Message.tsx` shows the waiting/"Thinking…" indicator
  ONLY while `content === ""` — otherwise it hid streamed text.
- The user's `launch.bat` window IS the server console: the old `start "title" cmd /c npm run dev` minimized the window, so re-runs
  died EADDRINUSE unseen → "page has no CSS". It was renamed `chatbot_next.bat`.

## Stopping a reply (`components/Chat.tsx`, `lib/llm.ts`, `components/Message.tsx`)

- The user regret "the model took a wrong path — stop and rephrase". `runStream` builds one `AbortController`
  per reply, passes its `signal` to the browser `fetch` (so a Stop even before the first byte cancels the
  request itself), and parks it in `abortRef` (component-level `useRef`; `finally` clears it when it is still
  that signal). The ⏹ square in all three composers and the Esc document-listener are one action each:
  `abortRef.current?.abort()`. One controller suffices because exactly one stream runs at a time (every send
  path guards on `isStreaming`).
- **A Stop is not an error.** Aborting mid-body rejects the pending `reader.read()` with a browser-dependent
  error, and aborting before headers rejects the fetch itself — the message text is NEVER inspected, the test
  is `signal.aborted`. The catch's Stop branch commits the half-reply through the SAME `flush()` the loop
  uses, then stamps `stopped: true` on the bubble (rendered as a quiet "⏹ stopped" chip in `Message.tsx`,
  never the red `⚠` channel). Nothing streamed yet (Stop during "Thinking…" or before the first token): the
  empty placeholder is DROPPED — a bubble only wearing the chip would hide the ask it answers, and the chat
  simply ends on the user's turn.
- **Stream locals hoisted above the `try`** (`visible`, seen/pushed latches, `flush()`): the catch needs them,
  and the Stop commit must land BEFORE `finally` flips `isStreaming` — same batch discipline as the loop-end
  flush — so the chats-save effect still posts exactly ONCE per reply, partial text and stamp included. The
  one-POST contract now names three exits: finished, failed, stopped. Never flush after the flip (that would
  POST a truncated reply first).
- **Esc must be a document-level listener** (effect keyed on `isStreaming`, listener exists exactly while
  a reply streams): the composer textarea is `disabled` mid-reply so its own `keydown` never fires — the
  picker's listener is the precedent, and the two listeners never coexist (the picker only opens while NOT
  streaming; a pick starts streaming with the picker already closed). Nothing is `preventDefault`ed (Escape
  has no typing default to swallow). Accepted edges, documented: Esc while Settings is open mid-reply stops
  the reply and leaves the modal open; Esc with a right-click menu open stops but does not close the menu.
- **Don't stamp on natural completion:** abort landing exactly at the stream's end changes nothing visible —
  the loop exits normally, so the Stop branch (and the chip) only ever runs from the catch.
- Cosmetic, accepted: an abort mid-multibyte drops the held-back partial character (TextDecoder stream mode
  holds incomplete sequences back and nothing flushes the decoder at the cut).
- The stopped half **rides later requests as ordinary history**: `stopped` is UI metadata on `Message`
  (`lib/llm.ts`, optional — old chat files load untouched, like `images`/`searched`), `trimForWire` sees a
  normal assistant turn ("keep the useful half"), and `lib/storage.ts` passes the field through as-is.
- **Server-side caveat (documented, not promised):** the abort cuts the browser's read. `app/api/chat`
  eagerly drains the upstream SSE inside the `async start(controller)` loop — no cancel propagates
  upstream — so whether the local server halts generation depends on its own broken-pipe handling
  (llama-server-family does; Ollama has historically kept computing), and llama-family servers answer
  one sequence at a time, so a fast re-ask can still queue behind a generation finishing server-side.
  Do NOT build a server-cancel path on that assumption without probing the user's actual servers.

## Streaming speed readout (`components/Chat.tsx`, `components/Message.tsx`, `lib/llm.ts`)

- The user regret this answers: "how fast is my machine actually answering?" The upstream `usage` chunk reaches `app/api/chat`
  only (it is what the searched-evidence heuristic reads) and is never forwarded, so the browser holds text deltas and a clock —
  every figure shown is an ESTIMATE through `CHARS_PER_TOKEN`, never a token count. Do not "fix" this by asking the server for
  counts: llama-family servers report `prompt_tokens` jumps mid-stream, and the readout would then disagree with its own unit.
- **The window is the first to the last VISIBLE character** (`firstTextAt`/`lastTextAt`, set in the delta loop only when
  `visible.length` actually GREW after the `\0`/`\u0001` markers were stripped). That excludes all three overheads a naive clock
  charges: time-to-first-byte, a reasoning model's whole "Thinking…" phase (its deltas are markers, so they never grow
  `visible`), and the tail between the last delta and `[DONE]`. Both ends must come from visible text — starting the clock at the
  first DELTA (or stopping it at the loop's end) makes the number measure server overhead instead of decoding, which is exactly
  what a tok/s figure is supposed to mean.
- **Cumulative, not instantaneous**: `visible.length` over the whole measured span, never the last chunk's gap. A per-chunk
  figure swings wildly (a burst, then a stall) and the bubble would shuffle numbers every 100ms commit; the cumulative readout
  only drifts toward the reply's average and ends on it.
- **`speedMinMs = 200` gates on the measured SPAN** (`lastTextAt - firstTextAt`), not on time since the send: over a few ms the
  figure is pure chunk-boundary noise (one delta in 8ms reads as 400 tok/s), and commits land every `commitEveryMs`, so the floor
  guarantees the FIRST number shown comes from a real sample. A server that buffers the whole answer into one burst has no span
  at all and shows no readout — "nothing to measure" beats inventing a number. Keep the gate on the span: gating on elapsed-since-
  send would happily print one token measured across a long thinking pause.
- **The readout rides `flush()`** — it is computed inside the existing batched commit and stamped with
  `...(speed > 0 ? { speed } : {})`, so there is no separate state, no extra render, and no second save path. The LAST flush of a
  reply leaves its average on the bubble, and it lands before `finally` flips `isStreaming`, so the one-POST-per-reply contract
  still holds (finished, failed, stopped alike — a stopped half reply keeps the speed it ran at alongside `⏹ stopped`).
  `speed > 0` rather than `!== undefined` so an unmeasurable reply stores NO field instead of `0`.
- `speed?: number` on `Message` is UI metadata only, exactly like `stopped`/`searched`: `lib/storage.ts` passes it through, old
  chat files load untouched, and `app/api/chat` rebuilds every wire message as `{ role, content }` (plus image parts), so the
  number never travels to the model server and cannot change an answer.
- Display: `speedLabel` gives one decimal below 100 (8.7 is not 9) and whole numbers at/above it (no local server holds 143.6
  steady). `.speed` is 12px `--muted`, `text-align: right`, monospace + `font-variant-numeric: tabular-nums` — the right edge
  keeps a measurement ABOUT the answer out of the left-aligned searched/stopped footnotes, and tabular figures stop the ticking
  digits from shuffling sideways while the reply streams.
- **Verified against a deadline-paced mock** (recipe in `docs/testing.md`): 32 chars every 100ms = 91.4 tok/s expected; the live
  readout ticked down from ~116 and settled at 93.6, a stopped half reply kept both the chip and 99.1 tok/s, each reply cost
  exactly ONE `POST /api/chats/save`, and the figure came back off disk after a reload. The mock paces with absolute deadlines;
  a naive `setTimeout(tick, EVERY_MS)` drifts and made the first attempt's number unverifiable.

## Math rendering (`components/Markdown.tsx`, `app/layout.tsx`, `public/katex/`)

- LaTeX an LLM writes (`$…$`, `$$…$$`) used to render as literal text AND have its underscores eaten by
  gfm as `<em>` (the KV-cache reply printed "K₁*and*V*" italic runs where `$\text{K}_1$ and $\text{V}_…$`
  was meant). Fixed by adding `remark-math` 6.0.0 + `rehype-katex` 7.0.1 — the pair for react-markdown
  9.1.0 (version pairing matters: remark-math 5 / rehype-katex 6 are the react-markdown 8 generation).
- `micromark-extension-math/lib/syntax.js` registers the construct on the `$` character ONLY
  (`flow: {36: mathFlow}, text: {36: mathText}`), so the bracket forms `\(…\)` / `\[…\]` that some
  models emit are NOT math and stay literal text. Supporting them would mean a second, custom math
  construct; not worth the risk today — the fix is the `$` form, which is what `$…$`-style models send.
- PLUGIN ORDER IS THE SAFETY CONTRACT: `rehypePlugins={[sanitize, [katex, katexOptions]]}`. sanitize
  whitelists everything the model wrote, THEN katex replaces the still-marked math nodes with its own
  markup. Reversing the order breaks rendering — KaTeX's output needs `<svg>` and `style` attributes
  that `rehype-sanitize`'s allowlist strips. Sanitizing after katex would therefore be a silent
  correctness bug, not a security win: KaTeX emits a fixed vocabulary (spans + class names), so there
  is nothing for model text to smuggle through that side door.
- KaTeX's html spans DO carry inline `style="height: 0.8333em; vertical-align: -0.15em;"` attributes,
  and the math only lays out because React passes a string `style` straight through to the DOM
  (it only converts an object `style`). Verified in the live DOM, where the subscripts sit at the
  KaTeX-computed offsets.
- `katexOptions = { output: "html", strict: "ignore" }`: `output: "html"` drops KaTeX's MathML twin
  (its own stylesheet hides it anyway, and React would have built those `<math>`/`<semantics>` tags
  in the HTML namespace, so keeping it is dead DOM); `strict: "ignore"` stops KaTeX logging a
  warning per ad-hoc macro the models emit — one console line per throttled stream commit otherwise.
- Stylesheet + fonts are VENDORED at repo-root `public/katex/` — NOT `app/public/`: dev resolves
  static assets per request against `path.join(opts.dir, "public")`
  (`node_modules/next/dist/server/lib/router-utils/filesystem.js`), and `opts.dir` is this project
  root, so `app/public/…` 404s while `public/…` serves. `app/layout.tsx` adds
  `<link rel="stylesheet" href="/katex/katex.min.css">`; the CSS's own `url(fonts/…)` then resolves
  to `/katex/fonts/…`. Verified against the running dev server: CSS 200 (251 rules), font
  `KaTeX_Main-Regular.woff2` 200.
- That stylesheet is LINKED from `app/layout.tsx`, deliberately NOT `@import`ed into `app/globals.css`:
  a CSS `@font-face` `src: url(…)` resolves against the FILE THAT DECLARES IT, so pulling the copy under
  `app/public/` into Tailwind's `@import` chain rebased the urls and the browser asked for
  `/fonts/KaTeX_*.woff2` — every face 404ed and each formula silently fell back to the UI font (math
  looked typeset-ish but wore the chat font). Linked at the document head instead, the urls resolve as
  `/katex/fonts/…` and serve: confirmed live, a `.katex` span computed `KaTeX_Main` first,
  `document.fonts.load("400 1em KaTeX_Main","K")` reported `loaded`, and that woff2 came back 200 —
  while a page with no formulas requested no KaTeX font at all, only the 21 KB stylesheet.
- Regenerating the vendored copy (only needed if KaTeX is upgraded): read
  `node_modules/katex/dist/katex.min.css`, delete the two fallback src entries per `@font-face`
  with `/,\s*url\(fonts\/[^)]*\.(?:woff|ttf)\)\s*format\("[^"]*"\)/g` (minified, so the separator is
  `,url(` — a space in the pattern matches nothing), then copy each remaining `url(fonts/…)` file
  from that dist into `public/katex/fonts/`. That is 20 woff2 files / ~254 KB instead of 60 files /
  ~1.05 MB. `font-display: block` + the browser's own font matching mean a chat with no math
  downloads only the 22 KB CSS: observed in `document.fonts`, only `KaTeX_Main` was loaded and the
  other 19 faces stayed unloaded while the KV-cache reply was on screen.
- remark-math's `$…$` grammar allows SPACES and a single line break between the delimiters, so prose
  like "it costs $5 and $10" (or "5$ and 10$") DOES become one math run. That is remark-math's
  documented behavior, not a bug in our wiring: `micromark-extension-math/lib/math-text.js` `between`
  state loops over spaces/line endings. `singleDollarTextMath: false` would silence it but also turns
  off the single-`$` form LLMs use most, so the default rides.
- globals.css gives display math (`$$…$$`) its own sideways scroller, mirroring how `.markdown pre`
  already handles an over-long code line: a KaTeX display block is `white-space: nowrap`, so without
  it the bubble is pushed past the window (the same layout trap as `min-width: 0` on `.msg .bubble`).
  The padding/margin split (0.45em + 0.55em = KaTeX's own 1em) exists because `overflow-x: auto`
  makes `overflow-y` scrollable too, and tall fractions/`\\sum` limits stick out vertically.
  Inline math is left as KaTeX lays it out.

## Saved connections (`lib/llm.ts`, `components/Chat.tsx`, `components/SettingsModal.tsx`)

- One machine was one flat `chatbox.base_url` + one `chatbox.api_key`, so switching servers meant re-pasting both and the
  last-saved key leaked onto whatever URL you saved next. Fixed by a `Connection = {id, name, baseUrl, apiKey}` list under
  a single `chatbox.connections` key plus a `chatbox.active_connection` id. Each entry carries its OWN key, so switching
  never reuses another server's — the whole point of the feature.
- KEEPING `baseUrl`/`apiKey` in Chat state as a mirror of the ACTIVE connection is the load-bearing choice: the entire
  downstream path (proxy request bodies, `runStream`, the `handleTest` connection probe, model load) still reads those two
  names, so switching is just `setBaseUrl(target.baseUrl)` + `setApiKey(target.apiKey)` and nothing below `SettingsModal`
  had to change. Do NOT collapse the list into "the model picks a URL from it" everywhere — that churns the send path.
- Persistence mirrors the old single-value pattern exactly: a `saveConnections(connections)` effect keyed on `[connections]`
  and a `saveActiveConnection(activeConnectionId)` effect keyed on `[activeConnectionId]`. Handlers mutate the STATE
  (map/replace the active entry, append a new one, or filter on delete) and the effects write it — the handlers must return a
  NEW array (`map`/spread) or the `[connections]` dep never re-fires and the edit is lost on reload.
- `nameForUrl` (exported from `lib/llm.ts`) derives a seeded label ("10.0.0.35", "localhost"). `loadConnections` seeds ONE
  connection from the legacy `chatbox.base_url`/`api_key` when no list key exists yet (a first load writes the list, so the
  seed runs once); a brand-new install gets `[]` and creates its first connection in Settings (both the Save and Add handlers
  make one when there is no active entry yet, so a fresh user's first Save or Add still works).
- The modal shows three fields for the connection you are working on — **Connection name** (required), **Base URL**, **API
  key** — above two buttons, so the reading order matches doing things. **Save changes to this connection** calls
  `handleSaveConnection(name,url,key)`: it writes all three into the ACTIVE entry of the list at once (a blank URL keeps the
  existing one, a blank key means "none"), or creates an entry when none exists — this is how you edit a saved server.
  **+ Add a new connection** calls `handleAddConnection(name,url,key)`: it appends a brand-new Connection and makes it active.
  Both refuse a blank/whitespace name (`trim()` empty → no-op), so a connection is never nameless, and Add never touches the
  previously active entry's saved URL+key. The old per-field **Save URL/Save key** and the fields' Enter-to-save were removed:
  editing is whole-connection only, so a stray keystroke in one field cannot overwrite that server until you click Save.
- The active connection's real key is editable in the field; the LIST rows only ever show a key through `maskKey` in
  `SettingsModal`, so several servers' keys can sit on screen at once without pasting any of them back out.
- TEST AND THE MODEL DROPDOWN SHARE ONE CODE PATH: `fetchModels(baseUrl, apiKey)` in Chat.tsx is the only caller of
  `POST /api/models` — the `[baseUrl, apiKey]` listing effect AND `handleTest` both go through it (same pattern as the
  `llm-connection-manager` plugin), so they can never disagree about what the server offers. A successful Test therefore
  REFILLS the dropdown (`if (ok) setModels(listed)` — the reconciliation effect then lands `models[0]`), which also
  repairs a dropdown left empty by a transient listing failure; a failed Test leaves the list alone (wiping it on a
  broken connection only loses the last good one). `fetchModels` must be declared ABOVE the listing effect — the dep
  array is evaluated during render, before a later `const` exists (TDZ).
- `/api/models` PARSING IS DELIBERATELY LENIENT (the "● Connected but no model id" trap): the route only trusts
  `res.ok`-worthy 2xx bodies shaped `{data: [{id}]}`, so a reachable server answering anything else (Ollama-native
  `{models: [{name}]}`, `{models: ["id"]}`, a bare array, or 200 HTML that fails `res.json()`) used to yield a silent
  empty list — Test said Connected, the dropdown stayed empty, nothing said why. `extractModels` now accepts all of
  those shapes (`id` then `name` from objects, plain strings, dedupe + sort). When a server STILL lists nothing, the
  Settings status says "● Connected — the server listed no models" instead of a bare "● Connected", so the empty
  dropdown is never a silent failure.
- Both standalone plugin ports mirror all of this: `extractModels` (JS) / `_extract_models` (Python) do the same
  lenient parse, a successful Test refills the dropdown on both ports (token-guarded against a late refresh), a
  failed Test leaves the list alone, and any 2xx — even non-JSON — counts as connected with an empty list.
