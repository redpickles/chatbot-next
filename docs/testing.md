# Testing the app (recipes that are expensive to rediscover)

Read this before driving the app in a browser or against a fake LLM. It complements the
code comments; it does not restate them.

## Servers

- The user's `next dev` server usually owns **:3001** (`chatbot_next.bat`). Reuse it —
  never start a second `next dev` or run `next build` while it lives: both read the same
  `.next`, so rebuilding makes the running server 500 and lose CSS.
- Nothing serves **:11434**. For tests, run a throwaway mock under
  `C:\Users\hanze\AppData\Local\Temp\opencode` on its own port and repoint the app.

## Mock LLMs

- A plain SSE mock that replies `Mock reply (N msgs): …` proves streaming, the message
  count the client actually sends, and the waiting/"Thinking…" indicator.
- **Stop/abort checks** need a mock that streams SLOWLY (e.g. ~10 deltas 300ms apart;
  put a NUL byte before the first token to hold "Thinking…"): pressing ⏹/Esc mid-stream
  must leave the half reply with a "⏹ stopped" chip and exactly ONE `POST /api/chats/save`
  log line, composer refocused, no ⚠ bubble; Esc/⏹ before any visible token DROPS the
  empty placeholder (chat ends on the user turn). Stop is client-side only — the mock
  finishes its SSE regardless; that is expected (see impl notes "Stopping a reply").
- For **wire-shape** checks write an echo mock that answers with the request it received
  (byte count, parsed top-level keys, the whole `messages` array) as SSE — that is how the
  thinking knobs, the search fields and the OpenAI `image_url` content parts were confirmed.
- To exercise the **knob-rejection replay cascade**, make the mock 400 knobbed requests for
  models named `strict*`, and 400 requests carrying `tools`/`enabled_tools` for models named
  `strict*` and requests carrying `think` for models named `knob*`. Models must be NAMED to
  hit those triggers — an unnamed model silently takes the 200 path. Prove: a capable model
  pays ONE POST with all knobs; a strict pair pays 400 → replay → memo, then ONE POST
  per later message; a knob-only server ends up asking for tools without think knobs.
- Reasoning deltas arrive as a single NUL byte and search evidence as a single `\u0001` byte
  from `app/api/chat/route.ts`; the client strips both, so a mock never needs to invent them.
- **Trap that cost time:** a mock whose SSE `data:` line is one closing brace short looks
  healthy — every `JSON.parse` falls into the parse-fail catch, so the proxy answers 200 with
  length 0 while the upstream body arrived fine. Bisect with a throwaway probe route
  (raw fetch / `Response(stream)` / clone / count) before blaming the app.

## Repointing the app at a mock

- `chatbox.base_url` in localStorage is what the app posts to. Write the old value back
  afterwards: **removing** the key silently falls back to `http://localhost:11434`.
- Skip the repoint entirely when you only care about the wire: `POST /api/chat` straight
  from the page with the mock's URL in the `baseUrl` field. Nothing user-visible changes and
  no `data/storage/` byte moves.
- A `window.fetch` stub armed with `Page.addScriptToEvaluateOnNewDocument` MUST be an `async`
  arrow returning a `Response`. A plain function that returns a Response breaks `.catch(...)`
  and renders "Application error: a client-side exception" plus a `POST /__nextjs_original-stack-frames`.

## Driving a browser without a browser tool (plain CDP)

Launch headless Chrome with a **throwaway profile** against the already-running :3001, so the
user's real profile and settings stay untouched:

```
"C:/Program Files/Google/Chrome/Application/chrome.exe" --headless=new \
  --remote-debugging-port=9223 \
  --user-data-dir=C:\Users\hanze\AppData\Local\Temp\opencode\cdp-profile \
  http://localhost:3001/
```

Drive it from Node 24's global `WebSocket`: `GET /json/list` (it returns `{targets:[…]}`) →
connect to the page target's `webSocketDebuggerUrl` → wait for the ws `"open"` event before
any `send` → give every `send` a 15 s timeout → `Runtime.evaluate` with `returnByValue` to read
DOM/localStorage → `Page.enable` + `Page.reload({ignoreCache: true})` for a fresh mount (that
is the "app restart" path) → kill the child with `child.kill("SIGKILL")`. `.cjs` files have no
top-level `await`.

## Measuring layout without a live page (headless dump)

- `--headless=new --dump-dom` printed NOTHING (0 bytes) on this Chrome build, and every
  `--headless=new --remote-debugging-port=…` launch here exits on its own, so `/json/list`
  never had a page target to drive. The classic `--headless --dump-dom --virtual-time-budget=4000`
  DOES print the post-`load` DOM — add a plain `<script>` that writes measurements into a
  `<pre id="readout">` on the `load` event, then grep that out of the dump.
- To measure the REAL page: fetch `/`, strip every `<script>` tag, make the stylesheet href
  absolute (`href="/_next/…` → `href="http://localhost:3001/_next/…`), swap in the markup variant
  under test, save the copy and dump-dom it from a `file:///…` path. It keeps the app's own CSS
  and its sibling elements, so `getBoundingClientRect` answers are the app's real ones.
- A `title` attribute is a native tooltip: neither CDP nor a dump can show it being rendered, so
  assert the ATTRIBUTE is there and trust the browser.

## Harness traps

- `element.click()` in JS **does** fire React 19's delegated handlers. Raw-CDP
  `Input.dispatchMouseEvent` **LEFT** clicks do **not**; right clicks DO reach `onContextMenu`,
  and `Input.dispatchKeyEvent` `keyDown` DOES fire the document listener that the deep-dive
  chooser uses (send `text: "2"` + `windowsVirtualKeyCode: 50`). So an item-then-keyboard dive
  needs no JS fallback at all.
- Settings labels render UPPERCASE (`text-transform`), so `browser.find`/`wait` on their text
  must use the upper-case form.
- While Settings is open, the overlay covers the top bar, so clicking the ⚙ there does nothing:
  only ✕ closes it. An immediate snapshot after a click can miss the modal's render, and
  `span: "focused"` scopes a snapshot to the focused subtree — use the default span to see the
  Settings modal at all.
- `browser.fill` fires an `onChange`; setting `textarea.value` from a script does not. A range
  input is fine either way: clicking the track JUMPS the thumb to the click point, arrow keys
  nudge by `step`, both fire `onChange`. `browser.press` may skip React handlers.
- Snapshots need `depth: 20`. Never inject DOM into the React tree; sidebar `.chat-item`/`.chat-delete`
  are plain divs with no snapshot refs.
- `.main .bubble` rects can sit far outside the viewport (y ≈ −7240) because older messages
  auto-scroll: filter `top > 0 && bottom < innerHeight` before choosing a point to click over.
- To check a CSS size before editing the file, set it INLINE on the real open element
  (`menu.style.width = "226px"`) and re-measure that element's real children — no clone needed.
  One right-click at `innerWidth - 12, innerHeight - 12` exercises both clamps at once; append a
  real `.context-note` `<p>` to the open menu to measure the tallest box, then remove it.
- `Runtime.evaluate` + `returnByValue` hands back the raw JS value: only `JSON.parse` a string
  that actually starts like JSON (`localStorage.getItem` results are bare strings).
- React's mount effects run a beat after `evaluate` can read the DOM — re-read after an
  interaction rather than trusting the first read.
- A range input's thumb and a `clamp()`'d fixed box cannot be verified by reading the stylesheet:
  measure the live element, and for a short-screen check set an inline `max-height` on `.modal`
  (a PERCENT max-height would not clamp — an over-tall grid item grows its implicit row).

## Chat storage on disk

- `data/storage/` is relative to `process.cwd()` (= project root for the dev server) and is
  shared by every origin, so switching ports does not lose chats.
- The user deletes chats, so re-check the file count with a throwaway gunzip inspector
  (`zlib.inflate` + `JSON.parse` each `<id>.json.gz`) instead of trusting any count written in notes.
- A file whose FILENAME id differs from its internal `chat.id` loads (`loadAll` spreads
  `group.chat`) but is unknown to the delete sweep, which keys on the filename id, so it is
  unlinked at the next save — that is how throwaway fixtures self-clean.
- Kill a mock after use: `netstat -ano | Select-String ":4143 " | Select-String LISTENING` →
  `taskkill` that PID. A bare `Select-String ':4143 '` also matches header rows whose last column
  is 0, which `taskkill` refuses.
