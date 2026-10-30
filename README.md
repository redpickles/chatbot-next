# Chatbot Next

A chat UI for any **local, OpenAI-compatible LLM**. It runs a Next.js web app
that proxies requests to your local model server, so you never deal with
browser CORS issues.

## Features

- Streaming chat responses (token by token)
- Waiting indicator in a not-yet-started reply: animated `…`, or a pulsing "Thinking…" when your server streams reasoning deltas
- Configurable base URL — works with Ollama, LM Studio, vLLM, llama.cpp, etc.
- Automatic model listing from your server
- Base URL & model saved in your browser (localStorage)
- The ⚙ Settings window closes **only** when you click its ✕. Clicking anywhere outside it (the top bar, the sidebar, the chat area) does nothing at all, so you can never shut Settings away by accident — and the page underneath stays unusable until you close it
- Chat text size: a slider in the ⚙ Settings lets you make the conversation text smaller or bigger (70%–170%, in steps of 5%); the current size is the default, a "↺ Default size" button snaps it back, and whatever you pick is remembered across reloads
- Multiple conversations, saved in `data/storage/`: one gzipped JSON file per conversation, and a file also holds the deep dives filed inside that conversation (the folder is created on demand and git-ignored). The first time a page loads, conversations still sitting under the browser's old localStorage key are moved into those files.
- Server-side proxy to avoid CORS on local servers
- Assistant replies rendered as sanitized markdown (GitHub-flavored)
- Right-click opens the app context menu (Copy / Paste / Deep dive / Explain this like I'm 10 / Define this / Check the web for current info) in **every** chat window — main and both side windows alike, with the menu box sitting right at the cursor. Copy takes the highlighted selection or, with none, the whole bubble clicked. Paste writes into the clicked window's own message box. A second right-click (or a click anywhere) closes the menu, and the browser's own menu is never shown in a chat window.
- Deep dive: right-click with some text highlighted, choose "Deep dive", then press 2 or 3 on the keyboard to pick a chat window — the numbers 1/2/3 overlay every window third while you choose (Esc cancels; "1" only shows a note, since the main window can't be replaced). The dive runs in that side window as its own conversation that carries the current chat as context and asks the model to explore the chosen text in depth **in under 500 words** (the cap also appears in the dive's own message, so follow-up turns in that window keep to it). Side windows have their own message box + send button, so you can reply and keep discussing the dive right there — the main window's conversation is untouched. Diving from inside a side window works the same way: the chooser still offers only 2/3, so press the number of the window you want to push the dive into (pressing the same number as the window you right-clicked dives deeper in that window, replacing its dive; the new dive also carries the source window's own thread, so the model can see the text it is diving into).
- Deep dives stay inside the chat they came from: they are **not** listed in the sidebar, they are saved along with that chat, and reopening it later (even after closing the tab) puts every dive back in the same side window with its full thread. Choosing a window that already holds a dive replaces — and deletes — the earlier one, and deleting a chat also deletes the dives inside it. Each chat has its own pair of side windows.
- The other three dive items are the same dive in different flavours: "Explain this like I'm 10" retells the highlighted text in words a child could follow (**under 300 words**), "Define this" says what the highlighted word or phrase means (**under 150 words**), and "Check the web for current info" has that window search the live web for the newest information about it (**under 350 words**). Each opens the same 1/2/3 chooser and files a dive titled after itself (`Explain like I'm 10: …` / `Define: …` / `Check the web: …`) in the same chat with the same context, so the only differences are what the model is asked for and how long it may answer. "Check the web for current info" turns web search ON **for that dive alone** — your 🌐 globe stays exactly as it was, and only the dive carries the search tools plus the note that its answer needs live facts, while the conversation you right-clicked in keeps answering from the model alone. Turn the globe on if you want the main window to search too.

## Requirements

A running local LLM server that speaks the OpenAI chat-completions API.

**Ollama** (simplest):

```bash
ollama serve            # runs http://localhost:11434
ollama pull qwen2.5     # download a model
```

**LM Studio**: start a local server (default `http://localhost:1234`) and load a model.

## Setup

```bash
npm install
npm run dev
```

The app runs on <http://localhost:3001>.

### One-click launch (Windows)

Double-click `launch.bat`. The dev server runs **in that window** — it is the
server console: keep it open while you use the app, and to stop the server
close the window (or press Ctrl+C in it). About 10 seconds after the
double-click the browser opens <http://localhost:3001> automatically; refresh
it if the page errors before the server is ready. If an older Chatbot Next
server still holds port 3001, the window prints its PID and asks you to stop
it first.

## Using it

1. In the sidebar, set the **Local LLM base URL**:
   - Ollama: `http://localhost:11434`
   - LM Studio: `http://localhost:1234`
   - Any OpenAI-compatible server (add `/v1` if your server uses that prefix)
2. Click **Save URL**, then **Test connection**.
3. Pick a model from the dropdown (or type a model id).
4. Send a message. Responses stream in.
5. Optional: the **Chat text size** slider in the ⚙ modal makes the conversation text in all three chat windows smaller or bigger (70%–170%); it stays put when you reload, and "↺ Default size" returns to the original size.

> The app appends `/v1/chat/completions` to your base URL automatically. If your
> server already uses `/v1`, include it in the URL (e.g. `http://localhost:1234/v1`).

## Production build

```bash
npm run build
npm start
```

> **Note:** `next build` rewrites `.next`, which `next dev` (e.g. your `launch.bat`
> server) also reads — rebuilding while a dev server is running can break its
> pages until it recompiles. If that happens, restart the dev server.

## How it works

- `app/api/chat/route.ts` — forwards your messages to the local LLM with
  `stream: true`, parses the SSE stream, and pipes the text deltas back to the
  browser. Reasoning deltas (`reasoning` / `reasoning_content` from thinking
  models) never show as text: they become the bubble's "Thinking…" indicator.
- `app/api/models/route.ts` — lists available models from `/v1/models`.
- `app/api/chats/route.ts` + `lib/storage.ts` — where conversations live on disk: `GET` hands the saved chats back (flattened, a dive still tagged with its parent + slot) and `POST` writes them out again as one gzipped JSON file per top-level chat, each file also holding that chat's deep dives. Files sit under `data/storage/` (created when needed), are named `<chat-id>.json.gz`, and are written atomically; a file for a chat the browser no longer has is deleted, which is how replacing a window or deleting a chat reclaims space. Only chat ids matching a safe pattern are ever used as file names.
- `components/Chat.tsx` — the chat UI, conversation management, and streaming logic (client-side). Chats are read from and written back through `/api/chats` (the browser cannot touch `data/storage/` itself), and a chats-only-once guard means the first load never posts an empty list that would erase the files; a copy still sitting in localStorage is migrated into those files on the first load. Deep dives are saved as chats carrying `parentChatId` + `sideSlot`, so the sidebar gets only the parent chats and each open chat's two side windows are looked up from the saved chats — that is what makes a dive come back where it left off when you reopen the chat. Replacing a window drops the superseded dive from storage, and deleting a chat drops its dives. The same file also holds the chat text size: the Settings slider's percent is kept as `fontScale` state, saved under its own localStorage key, and written back as the `--chat-scale` custom property on the root element, which `.messages` in `app/globals.css` multiplies the default 16px by (only text inside the chat windows scales; the sidebar and top bar keep their own sizes).
- `components/ChatList.tsx` — sidebar: new/select/delete chats.
- `components/ContextMenu.tsx` — right-click menu over the chat window: Copy puts the **highlighted (selected) text** (or the whole bubble if nothing is selected) onto the clipboard; Paste appends the clipboard to the message box. Menu clicks never flicker the composer's accent border.
- `components/WindowPicker.tsx` — deep-dive chooser overlay: big 1/2/3 watermarks over each window third plus a line prompting you to press 2 or 3 on the keyboard (Esc cancels); Chat.tsx streams the dive — the current chat's messages plus a request to explore the chosen text in depth — into a fresh chat in the chosen side window. A side window that holds a chat also gets its own composer (message box + send button) whose draft is kept per window, so follow-up turns happen inside that window's chat.
- `components/SettingsModal.tsx` — ⚙ modal: base URL, model picker, connection test, and a **Chat text size** slider (a real `<input type="range">` at 70–170%, in steps of 5%, whose label shows the current percent) with a "↺ Default size" button under it. The ✕ in its header is the only way to close the modal: the dim overlay behind it has no click handler, so outside clicks are swallowed rather than treated as a close.
- `components/Message.tsx` / `components/Markdown.tsx` — message bubbles (with the waiting/"Thinking…" indicator while a reply hasn't started); assistant replies rendered as sanitized markdown.
- `lib/llm.ts` — shared types, localStorage keys (base URL, model, chat text size) and `/v1` URL helpers.
- `app/layout.tsx` — app shell: page metadata + Share Tech Mono logo font (self-hosted at build time via `next/font`; no Google Fonts at runtime).
