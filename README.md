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
- Multiple conversations, also saved in your browser (nothing stored on a server)
- Server-side proxy to avoid CORS on local servers
- Assistant replies rendered as sanitized markdown (GitHub-flavored)
- Right-click in a chat window opens an app context menu (Copy / Paste / Deep dive)
- Deep dive: right-click with some text highlighted, choose "Deep dive", then press 2 or 3 on the keyboard to pick a chat window — the numbers 1/2/3 overlay every window third while you choose (Esc cancels). The dive opens in a fresh chat window (up to three, each 1/3 of the row) that carries the current chat as context and asks the model to explore the chosen text in depth; the main window can't be replaced, occupied side windows are replaced with fresh ones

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
- `components/Chat.tsx` — the chat UI, conversation management, and streaming logic (client-side).
- `components/ChatList.tsx` — sidebar: new/select/delete chats.
- `components/ContextMenu.tsx` — right-click menu over the chat window: Copy puts the **highlighted (selected) text** (or the whole bubble if nothing is selected) onto the clipboard; Paste appends the clipboard to the message box. Menu clicks never flicker the composer's accent border.
- `components/WindowPicker.tsx` — deep-dive chooser overlay: big 1/2/3 watermarks over each window third plus a line prompting you to press 2 or 3 on the keyboard (Esc cancels); Chat.tsx streams the dive — the current chat's messages plus a request to explore the chosen text in depth — into a fresh chat in the chosen side window.
- `components/SettingsModal.tsx` — ⚙ modal: base URL, model picker, connection test.
- `components/Message.tsx` / `components/Markdown.tsx` — message bubbles (with the waiting/"Thinking…" indicator while a reply hasn't started); assistant replies rendered as sanitized markdown.
- `lib/llm.ts` — shared types, localStorage keys, and `/v1` URL helpers.
- `app/layout.tsx` — app shell: page metadata + Share Tech Mono logo font (self-hosted at build time via `next/font`; no Google Fonts at runtime).
