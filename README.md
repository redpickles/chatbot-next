# Chatbot Next

A chat UI for any **local, OpenAI-compatible LLM**. It runs a Next.js web app
that proxies requests to your local model server, so you never deal with
browser CORS issues.

## Features

- Streaming chat responses (token by token)
- Waiting indicator in a not-yet-started reply: animated `…`, or a pulsing "Thinking…" when your server streams reasoning deltas
- Configurable base URL — works with Ollama, LM Studio, vLLM, llama.cpp, etc.
- **Saved connections**: keep several base URLs (one per machine) in your browser, each with its **own** API key. Switching between them in Settings is one click — you never re-paste a URL or key, and every server keeps its own key
- **Automatic model listing from your server**: when you switch to a connection (or that server loads a different model), your selected model is checked against what the server actually serves. If it no longer matches, the app switches to the first model the server offers, so the Settings dropdown, the top-bar chip and your requests always agree. A server that lists no models leaves your hand-typed id alone
- Base URL, the active connection's model, and every saved connection are remembered in your browser (localStorage)
- The ⚙ Settings window closes **only** when you click its ✕. Clicking anywhere outside it (the top bar, the sidebar, the chat area) does nothing at all, so you can never shut Settings away by accident — and the page underneath stays unusable until you close it
- Chat text size: a slider in the ⚙ Settings lets you make the conversation text smaller or bigger (70%–170%, in steps of 5%); the current size is the default, a "↺ Default size" button snaps it back, and whatever you pick is remembered across reloads
- **Context budget**: a slider in the ⚙ Settings (2k–128k characters in 1k steps, default 12k, with a "↺ Default context" button) caps how much of the conversation each message **sends** to your model server. Without a cap, long chats re-send their entire history every turn — old turns, attached file text, and every picture ever attached — and eventually overflow the server's fixed context window (Ollama and llama.cpp default to 4096 tokens ≈ 14k characters): the request errors out, the failed turn stays in the chat, and every later send overflows too, so the chat stops working. With the cap, each send instead ships the **newest turns that fit**: the message you are sending is never dropped or cut, older turns fall off the oldest end, only the most recent picture in the chat rides the wire, and when turns fell out a short note tells the model its history was trimmed — so it answers honestly about what it can see instead of hallucinating. Nothing is ever deleted: the stored chat and its file keep the FULL thread, browsing old chats stays perfect, and the choice is remembered in the browser
- Multiple conversations, saved in `data/storage/`: one gzipped JSON file per conversation, and a file also holds the deep dives filed inside that conversation (the folder is created on demand and git-ignored). The first time a page loads, conversations still sitting under the browser's old localStorage key are moved into those files.
- Server-side proxy to avoid CORS on local servers
- Assistant replies rendered as sanitized markdown (GitHub-flavored), **including LaTeX math**: what your model writes as
  `$…$` or `$$…$$` becomes real typeset formulas (subscripts, fractions, roots, Greek letters) instead of
  literal `$\text{K}_1$` text whose underscores got eaten as italics. KaTeX renders it from a stylesheet vendored in
  this repo (`public/katex/`), so math needs no internet and is never fetched from a CDN: a 21 KB local stylesheet
  arrives with the page and each of its 20 fonts is downloaded only once a reply uses it, so a chat with no formulas
  downloads none of them. Two things to know: the bracket forms `\(…\)` and `\[…\]` are not math and stay literal
  text (only `$` delimiters count), and a single `$` OPENS math — prose that pairs two dollar signs in one paragraph,
  "it costs $5 and $10", becomes one formula. Write `\$5 and \$10` (which shows as plain `$5 and $10`) or keep the
  amounts in separate paragraphs if that bites you
- **Thinking** toggle: a lightbulb square just left of the Send pill in every composer. On = an accent bulb with light rays, off = a muted outline. It asks the server to reason (or explicitly not to) for every later message, and its state is remembered in the browser; it starts **ON**. Turning thinking on/off is always allowed, even mid-reply — the "Thinking…" indicator shows whenever your server streams reasoning
- **Web search** toggle: a globe square next to the + control, same two states (on = the same accent ink the lit lightbulb wears, so the two lit controls read as one family). Its state is remembered in the browser too, and it starts **OFF** — turning it on makes your server fetch the live web for the answer. When a search actually ran, the reply wears a "🌐 Searched the web" chip that is kept with the chat; when it didn't, no chip is shown, so you can tell live answers from remembered ones
- **Stop a reply** mid-generation: press **Esc** or click the **⏹ square** (between the lightbulb and the Send pill in every composer — it sits in the row always, ghosted when nothing is streaming, and works only while a reply is, the mirror image of the send pill which works only while none is). The reply ends where the model has reached: the text streamed so far stays in the chat as a real answer wearing a quiet "⏹ stopped" chip — never an error — the composer frees up, and you can re-ask in seconds. E.g. you asked for a code listing and mid-stream see the model went down the wrong path: stop, keep the useful half, ask again. Stopping **before** any text has streamed (common while a reasoning model ponders) drops the empty reply instead, leaving the chat on your own message. One thing to know: the stop cuts the stream to the browser — whether your model server also halts its computation depends on how it handles the cut connection, and llama-style servers answer one sequence at a time, so a fast re-ask can still wait for a generation that finished server-side
- **Streaming speed**: while a reply is coming, the bottom-right corner of its bubble shows how fast the answer is arriving, in estimated tokens per second (`93.6 tok/s`), counting up as the text streams; when the reply ends the finished figure stays on the bubble and is kept with the chat, so a reply you read next week still says what it ran at. It times the **answer's text only** — the wait for your server to start talking, a reasoning model's thinking pause, and the short lag after the last word are not counted — so it says how fast the model decodes rather than how fast the exchange felt. E.g. a reply crawling at 4 tok/s is usually the machine running out of memory; the same question at 90 tok/s on another **connection** is the same answer, only arriving faster. Your server sends no token counts to the browser, so this is an estimate from character count (≈3.5 characters per token): good for comparing machines and models, not for measuring anything absolutely. A reply that arrives in one burst has nothing to time and shows no number at all
- **Attachments**: the + control in each composer adds files to that message. Click it to open the browser's own file picker, or drag files from the OS straight onto it. Staged files float as clickable pills above the + (click a pill to unstage it); sending with only files staged still sends. Readable text files are quoted into the message under an `Attached file: name (size)` header; **pictures** are downscaled and re-encoded (max 1024px on the longest edge, JPEG) and sent to vision-capable servers as real images, then shown back under your own message
- **Colour schemes**: 20 IDE-style palettes (Next default, Visual Studio, Dracula, Monokai Pro, Gruvbox, Solarized, Sakura, Matrix, Nebula Pandas…). ⚙ Settings shows them as a grid of live preview cells; clicking a cell switches the whole app and the choice is remembered in the browser
- **API key** field in ⚙ Settings for servers that want one (`llama.cpp`/vLLM `--api-key`, LM Studio auth…); every **connection** keeps its own key, it stays in your browser, and it is sent only to that connection's server
- The top bar shows the app's version tag. It is defined **once**, in `lib/version.ts`, and imported wherever needed — bump it only for a real release, and never repeat the number in another file, doc or UI string (it drifts otherwise). `package.json` deliberately carries no `version` field so there is no second source to disagree with
- The top bar's **wordmark is always `CHATBOT_NEXT`** — picking or switching a chat never changes it. The model you are talking to shows instead in a chip at the right end of the top bar, left of ⚙: `Connected: <model name>`, or `Not connected` when no model is selected (it follows the model you pick in Settings, and is set automatically once a connection that lists models is loaded — see *Automatic model listing*, above). That chip has a fixed width, so a name longer than the box is cut off with an `…` and the whole name appears as a tooltip while the mouse is over it — the ⚙ never gets pushed around by a long model name
- Right-click opens the app context menu (Copy / Paste / Deep dive / Explain this like I'm 10 / Define this / Check the web for current info / Compare to / Discuss this — the last two drawn with a speech-bubble icon) in **every** chat window — main and both side windows alike, with the menu box sitting right at the cursor. Copy takes the highlighted selection or, with none, the whole bubble clicked — either way it takes only the text of the answer itself, never the small footnote lines under a reply (the 🌐 searched chip, the ⏹ stopped chip, the tok/s readout). Paste writes into the clicked window's own message box. A second right-click (or a click anywhere) closes the menu, and the browser's own menu is never shown in a chat window.
- Deep dive: right-click with some text highlighted, choose "Deep dive", then press 2 or 3 on the keyboard to pick a chat window — the numbers 1/2/3 overlay every window third while you choose (Esc cancels; "1" only shows a note, since the main window can't be replaced; and **nothing you press while choosing ever types into a message box**, so the 2/3 digits never pollute a draft). The dive runs in that side window as its own conversation that carries the current chat as context and asks the model to explore the chosen text in depth **in under 500 words** (the cap also appears in the dive's own message, so follow-up turns in that window keep to it). Side windows have their own message box + send button, so you can reply and keep discussing the dive right there — the main window's conversation is untouched. Diving from inside a side window works the same way: the chooser still offers only 2/3, so press the number of the window you want to push the dive into (pressing the same number as the window you right-clicked dives deeper in that window, replacing its dive; the new dive also carries the source window's own thread, so the model can see the text it is diving into).
- Deep dives stay inside the chat they came from: they are **not** listed in the sidebar, they are saved along with that chat, and reopening it later (even after closing the tab) puts every dive back in the same side window with its full thread. Choosing a window that already holds a dive replaces — and deletes — the earlier one, and deleting a chat also deletes the dives inside it. Each chat has its own pair of side windows.
- The other three dive items are the same dive in different flavours: "Explain this like I'm 10" retells the highlighted text in words a child could follow (**under 300 words**), "Define this" says what the highlighted word or phrase means (**under 150 words**), and "Check the web for current info" has that window search the live web for the newest information about it (**under 350 words**). Each opens the same 1/2/3 chooser and files a dive titled after itself (`Explain like I'm 10: …` / `Define: …` / `Check the web: …`) in the same chat with the same context, so the only differences are what the model is asked for and how long it may answer. "Check the web for current info" turns web search ON **for that dive alone** — your 🌐 globe stays exactly as it was, and only the dive carries the search tools plus the note that its answer needs live facts, while the conversation you right-clicked in keeps answering from the model alone. Turn the globe on if you want the main window to search too.
- **Compare to** (the speech-bubble icon) is a dive that WAITS instead of answering: right-click with some text highlighted, choose it, press 2 or 3 — the chosen window files a `Compare to: <highlighted text>` dive but **nothing is sent to the model yet**: the window just shows the ask, which quotes the highlighted text and tells the model to compare it, side by side with pros and cons of each, against the text you will send NEXT (and to look up facts on the live web when it needs them). Type the text to compare it to into **that window's** box and press send there — the comparison then streams into that side window, with web search switched on **for that one request** whatever your globe says. E.g. highlight "Bitcoin" in the main window, press 2, then send "Ethereum" from window 2: the model lines Bitcoin and Ethereum up — what each is, what each does well and where it falls short, which suits which use. Follow-up turns in that window keep discussing the two, and from then on the globe decides whether searches run.

- **Discuss this** (the same speech-bubble icon) is a dive that WAITS as well: right-click with some text highlighted, choose it, press 2 or 3 — the chosen window files a `Discuss: <highlighted text>` dive but **nothing is sent to the model yet**: the window just shows the opener, which quotes the highlighted text and says the model will be asked to discuss it — the user starts the discussion with their own question or thoughts about it first, and the model answers after that rather than replying to the opener itself. Type your question or thoughts about the quoted text into **that window's** box and press send there — the model answers what you raise there as a real back-and-forth discussion (it answers your point, adds angles you missed or says where it sees it differently, and leaves room for your next turn), keeping each answer under **350 words**. Unlike **Compare to**, nothing is forced on that request: the 🌐 globe decides from the start. E.g. highlight "town planning" in the chat, press 3, then send "Where do locals actually get a say?" from window 3: window 3 opens the discussion of your point and keeps the exchange going.

## Requirements

A running local LLM server that speaks the OpenAI chat-completions API.

**Ollama** (simplest):

```bash
ollama serve            # runs http://localhost:11434
ollama pull qwen2.5     # download a model
```

**LM Studio**: start a local server (default `http://localhost:1234`) and load a model.

Thinking, web search and pictures depend on what your server offers, and none of them
can break the app: the lightbulb rides all three thinking knobs at once and the proxy
replays without the ones your server rejects, and pictures only reach models with vision.
Web search needs a server that really runs a search tool, and the proxy asks each kind in
its own dialect — Unsloth Studio / llama-server hosts get `enable_tools` +
`enabled_tools: ["web_search"]`, a PolyStrata server (recognized by its own `GET /mcp`
route, which also lists the search tools the model may call) gets its `strata_mcp` flag,
and a server with neither just gets the plain request and answers from memory. A server
that ignores a knob answers exactly as before. A reply
also never comes back empty: a model can end its turn by asking for a tool the server
will not run (some chat templates advertise a search tool the server has no way to use),
which used to stream nothing at all; the proxy now notices the empty turn, asks again
with the tools taken away, and you get an honest answer from the model's own knowledge —
without the "Searched the web" chip, which still appears only on proof of a real search.

## Setup

```bash
npm install
npm run dev
```

The app runs on <http://localhost:3001>.

### One-click launch (Windows)

Double-click `chatbot_next.bat`. On the first run (when `node_modules` is
missing) it runs `npm install` automatically before starting. The dev server
runs **in that window** — it is the
server console: keep it open while you use the app, and to stop the server
close the window (or press Ctrl+C in it). About 10 seconds after the
double-click the browser opens <http://localhost:3001> automatically; refresh
it if the page errors before the server is ready. Only one instance runs at a
time: if a Chatbot Next server is already running, the launcher switches to it
(opens the app in your browser) instead of starting a second one. If port 3001
is held by a different program, the window prints its PID and asks you to stop
it first.

## Using it

1. Open **⚙ Settings** (the ⚙ sits at the right end of the top bar). Give a connection a **Connection name** (required), set its **Base URL**, and — if it needs one — its **API key**:
   - Ollama: `http://localhost:11434`
   - LM Studio: `http://localhost:1234`
   - Any OpenAI-compatible server (add `/v1` if your server uses that prefix)
   - A LAN URL works too (e.g. `http://10.0.0.35:8888`) — requests are proxied, so the model server may sit on another machine
2. Press **Save changes to this connection** to keep those values, then **Test connection** (it answers ● Connected or ○ Could not connect — and if the server is reachable but lists no models, it says so). A successful Test also refills the **Model** dropdown with whatever the server lists.
3. If your server wants a key, fill the **API key** field above (leave it empty for none). It stays in this browser and travels only to that connection's server.
    - The **Connection** panel lists every saved connection (its **name**, base URL, and a masked key), with the active one ringed. Click any row to **switch** the whole app to that server in one click; each keeps its own key. The three fields below edit the active one: **Connection name** (required), **Base URL**, and **API key** — **Save changes to this connection** writes all three into it at once (this is how you edit a saved server), **+ Add a new connection** saves the name + URL + key as a brand-new connection and switches to it, and **Forget this connection** removes it. Your existing single URL+key comes back as a first connection (named after its host) automatically.
4. Pick a model from the **Model** dropdown (or type a model id).
5. Optional in the same modal: the **Chat text size** slider (70%–170% in 5% steps, "↺ Default size" snaps it back), the **Context budget** slider (2k–128k characters in 1k steps — what each message sends to your model server; see Features) with a "↺ Default context" button, and the **Colour scheme** grid — 20 live preview cells, click one to switch the whole app. There is also a **Clear current chat** button.
6. Close Settings with its **✕** — that is the only control that closes it. Clicking anywhere outside the window (the top bar, the sidebar, the chat area, even the ⚙) does nothing at all, and the page stays unusable until you close it.
7. Send a message. Responses stream in. Inside a composer, the **lightbulb** turns thinking on/off and the **globe** turns web search on/off for later messages; the **+** control stages files (incl. pictures) for that message. While a reply streams, **Esc** (or the ⏹ square) stops it and keeps whatever text had streamed.
8. The sidebar lists your chats (**New chat**, ✕ deletes one); ☰ at the left of the top bar hides and shows that sidebar. Deep dives you file stay inside the chat they came from, so they never appear in this list.

> The app appends `/v1/chat/completions` to your base URL automatically. If your
> server already uses `/v1`, include it in the URL (e.g. `http://localhost:1234/v1`).

## Production build

```bash
npm run build
npm start
```

> **Note:** `next build` rewrites `.next`, which `next dev` (e.g. your `chatbot_next.bat`
> server) also reads — rebuilding while a dev server is running can break its
> pages until it recompiles. If that happens, restart the dev server.

## How it works

- `app/api/chat/route.ts` — forwards your messages to the local LLM with
  `stream: true`, parses the SSE stream, and pipes the text deltas back to the
  browser. Reasoning deltas (`reasoning` / `reasoning_content` from thinking
  models) never show as text: they become the bubble's "Thinking…" indicator.
  The lightbulb adds the thinking knobs the upstream body carries — all three
  server spellings ride together (`think` for Ollama, `reasoning_effort:
  "high"|"none"` for llama-server hosts, `chat_template_kwargs.enable_thinking`
  for vLLM/Qwen-style ones), because strict servers 400 a knob they do not
  recognise; the route then replays the same request dropping one knob kind at
  a time and remembers which knob that (base URL, model) pair rejects, so a
  server that cannot be told pays one request per message from then on.
  The globe asks for a search in the dialect the server actually speaks. Which dialect that
  is comes from probing `GET {base}/mcp` once per connection while the globe is on: the
  `servers` array in that reply is PolyStrata's fingerprint (nothing else answers that route),
  and it also gives the real tool names the model must call (`duckduckgo__search`). A
  PolyStrata turn then carries the single top-level `strata_mcp: true` and nothing else — that
  server runs a tool loop of its own (search, fetch a result page, resume generation with the
  results already in context) — while every other host gets the llama-server / Unsloth Studio
  fields (`enable_tools: true`, `enabled_tools: ["web_search"]`, `permission_mode: "off"`
  — Studio defaults to tool *confirmation*, which rejects a streaming tool call —
  plus `stream_options: { include_usage: true }`). Sending the wrong dialect is worse than
  useless: measured on PolyStrata, the Studio fields return a 200 and are silently ignored, so
  the reply would come from memory while the user waited for a search that never started. Either
  dialect also carries a system note telling the model live search is enabled and naming today's
  date (without that note models refuse to browse even when the tools are offered), and on
  PolyStrata that note lists its exact tool names, because the served chat template still
  advertises a dead `google_search:search` alongside them. The proxy watches for hard
  evidence that the search really ran and stamps that reply, which is
  what the "Searched the web" chip reports: on PolyStrata the top-level `strata_mcp` chunks it
  writes for every tool call (`event:"result"` with `ok: true`), and on a silent llama-server
  host an `event: …tool…` SSE line or a usage chunk
  whose `prompt_tokens` jump far above what was sent. A turn that streams **no visible text at all** is treated as a failed turn, not an
  empty answer: PolyStrata's Gemma template advertises that dead `google_search:search` even on a
  turn that did not ask for one, and a current-facts question then ends at `finish_reason: "tool_calls"` with nothing to
  show — the engine waits for a client that will not run the tool. The route notices the empty turn
  and replays it once with the tools taken away (`tool_choice: "none"` plus a system note that no
  tool is available), which answers in a few seconds from the model's own knowledge. Only if even
  that comes back empty does it fall back to showing the reasoning that streamed, so a reply is
  never a blank bubble; the replay carries no search fields at all — not even `strata_mcp`, since
  that server takes `tool_choice: "none"` to mean "no tools" and then adds its MCP tools right
  back — so it can never light the "Searched the
  web" chip. Pictures ride as `Message.images` and are turned into the OpenAI
  multimodal `content` parts here, and only here, on the request itself.
- `app/api/models/route.ts` — lists available models from `/v1/models` (and sends the
  API key as a `Bearer` header when Settings has one). It accepts the OpenAI `{data: [{id}]}` shape
  plus the drift local servers show (`{models: [{id|name}]}`, `{models: ["id"]}`, a bare array), so a
  reachable server that isn't strictly OpenAI-shaped never comes back as a silent empty list.
- `app/api/chats/route.ts`, `app/api/chats/save/route.ts` + `lib/storage.ts` — where conversations live on disk: `GET /api/chats` hands the saved chats back (flattened, a dive still tagged with its parent + slot). Saving is **incremental**: `POST /api/chats/save` receives only the top-level chat GROUPS the browser touched (each a chat plus all its deep dives) and the top-level chats it deleted, so one send updates just the file(s) it changed instead of re-uploading every conversation and picture each time. `POST /api/chats` (the whole list) is kept only for the one-time localStorage migration. Files sit under `data/storage/` (created when needed), are named `<chat-id>.json.gz`, and are written atomically; a replaced or deleted chat's dives are reclaimed because they ride inside that chat's own file. Only chat ids matching a safe pattern are ever used as file names.
- `components/Chat.tsx` — the chat UI, conversation management, and streaming logic (client-side). Chats are read from `/api/chats` and written back through `/api/chats/save` (the browser cannot touch `data/storage/` itself); the save effect posts only the top-level chats that actually changed, so opening the app saves nothing and a send touches only its own chat rather than re-shipping the whole history. Saving still happens **once per streamed reply**, not once per token: the save effect bails while a reply is still streaming, and `runStream`'s `finally` always flips that flag back (including on the error and Stop paths — a stopped reply commits its partial text with a "stopped" stamp before the flip, so the one write carries it), so the end-of-reply write cannot be skipped. A `pagehide` backstop best-effort flushes any change still waiting when the tab closes, so closing mid-reply now keeps what streamed instead of dropping it. Deep dives are saved as chats carrying `parentChatId` + `sideSlot`, so the sidebar gets only the parent chats and each open chat's two side windows are looked up from the saved chats — that is what makes a dive come back where it left off when you reopen the chat. Replacing a window drops the superseded dive from storage, and deleting a chat drops its dives. The same file also holds the chat text size and the context budget: both are kept as `fontScale`/`contextBudget` state under their own localStorage keys, and `--chat-scale` is written back onto the root element for `.messages` in `app/globals.css` to multiply the default 16px by (only text inside the chat windows scales; the sidebar and top bar keep their own sizes). Thinking and web search are global `thinkMode`/`webSearch` state, so all three composers always agree, and the lightbulb, globe, stop square, + control and send pill are each built once here and reused by all three composers; staged files live in `attachments`/`sideAttachments`, per composer. Stopping a reply goes through one `AbortController` parked in `abortRef` (the ⏹ click and the Esc document-listener both `abort()` through it; Esc needs the document listener because the composer textarea is `disabled` mid-reply), and the catch treats `signal.aborted` as the user's Stop — commit the partial text + stamp, or drop an empty placeholder — never the ⚠ error channel. What every send PUTS ON THE WIRE is a trimmed COPY of the thread (`trimForWire` + `contextBudget` state, the Settings Context budget slider): the newest turn always rides whole, older turns fall off the oldest end until the rest fits the cap, only the newest picture-bearing turn keeps its `images`, `⚠` app-error notes never ride as upstream `system` instructions, and a short system note heads a trimmed request so the model knows its history was cut. `upcomingMessages` itself — what state holds and what the one-post-per-reply save writes to `data/storage/` — is never touched, so long chats stay browsable in full while no send can outgrow the server's context (see the Features list).
- `components/ChatList.tsx` — sidebar: "New chat", select, ✕ delete. Only top-level chats are listed; the ☰ button in the top bar shows or hides the whole sidebar.
- `components/ContextMenu.tsx` — right-click menu over the chat window: Copy puts the **highlighted (selected) text** (or, with nothing selected, the answer text of the whole bubble — its footnote chips and tok/s readout are metadata, not text) onto the clipboard; Paste appends the clipboard to the message box. Menu clicks never flicker the composer's accent border.
- `components/WindowPicker.tsx` — deep-dive chooser overlay: big 1/2/3 watermarks over each window third plus a line prompting you to press 2 or 3 on the keyboard (Esc cancels); Chat.tsx streams the dive — the current chat's messages plus a request to explore the chosen text in depth — into a fresh chat in the chosen side window. A side window that holds a chat also gets its own composer (message box + send button) whose draft is kept per window, so follow-up turns happen inside that window's chat.
- `components/SettingsModal.tsx` — ⚙ modal: a **Connections** panel (each listed as name + base URL + masked key, the active one ringed; click a row to switch), then a **Connection name (required)** field, a **Base URL (this connection)** field and an **API key (this connection — optional)** field, with **Save changes to this connection** (writes name+URL+key into the active one at once), **+ Add a new connection** (saves them as a brand-new connection and switches to it), and **Forget this connection** (drops the active one), then model picker, **Test connection**, the **Chat text size** slider (a real `<input type="range">` at 70–170%, in steps of 5%, whose label shows the current percent) with a "↺ Default size" button under it, the **Context budget** slider (a real `<input type="range">` in k-characters units at 2–128, step 1, label showing the current value) with a "↺ Default context" button, and the **Colour scheme** grid — 20 live preview cells, the current one marked, clicking a cell switching the app. The URL and key boxes always mirror what is actually saved (they are re-copied by a `useEffect`, not seeded once by `useState`, because this component first renders while Settings is still closed). The modal body scrolls when its content exceeds the screen. The ✕ in its header is the only way to close the modal: the dim overlay behind it has no click handler, so outside clicks are swallowed rather than treated as a close. A successful **Test connection** also refills the **Model** dropdown (one shared fetch path with the URL-change listing effect, so the two can never disagree), and the status line reads "● Connected — the server listed no models" instead of a bare "● Connected" when the server is reachable but lists nothing.
- `components/Message.tsx` / `components/Markdown.tsx` — message bubbles (with the waiting/"Thinking…" indicator while a reply hasn't started, and the "🌐 Searched the web" chip under a reply the proxy proved came from a live search, and the quiet "⏹ stopped" chip under a reply the user cut short mid-generation); assistant replies rendered as sanitized markdown, and LaTeX math rendered with `remark-math` + `rehype-katex` — the sanitizer runs **before** katex so everything the model wrote is still whitelisted while KaTeX's own markup is inserted afterwards. There are no role chips: the bubble itself says who spoke (yours are tinted `--user-bubble`, an assistant reply is markdown, an error is red), attached pictures render as `<img>` under your own message.
- `lib/version.ts` — the app version, defined exactly once and imported by `Chat.tsx` for the top bar. Bump only for a significant release; nothing else in the repo (not even `package.json`) states a version.
- `lib/llm.ts` — shared types (`Chat`, `Message` with the optional `images`, `searched` and `stopped` fields, `Connection`), the `chatbox.*` localStorage keys (`connections` — the saved list each carrying its own `apiKey` — plus `active_connection`, model, chat text size, context budget, thinking, web search, colour scheme), the connection helpers (`loadConnections`/`saveConnections`, `loadActiveConnection`/`saveActiveConnection`, `nameForUrl`), the budget clamp (`clampContextBudget`) and the endpoint URL helpers (`chatUrl`, `modelsUrl`, and `mcpUrl` — the last is PolyStrata's status route, which exists at the server root even under a `/v1` base URL). The legacy `chatbox.chats` key survives only to migrate an older install's chats into `data/storage/`; the legacy `chatbox.base_url`/`chatbox.api_key` survive only to seed an older install's single URL+key as a first connection.
- `lib/themes.ts` — the 20 colour schemes. A scheme is nothing but a map of 13 CSS custom properties (`--bg`, `--panel`, `--text`, `--muted`, `--accent`, `--user-bubble`, `--on-accent`, …); there are no theme-aware rules anywhere, so every hardcoded colour in `app/globals.css` became a var or a `color-mix()` wash, and picking a scheme writes its vars onto the root element.
- `app/layout.tsx` — app shell: page metadata + Share Tech Mono logo font (self-hosted at build time via `next/font`; no Google Fonts at runtime), plus the `<link>` to the vendored KaTeX stylesheet at `/katex/katex.min.css` (`public/katex/`, repo root = Next's static folder), which is what lets math render offline.
