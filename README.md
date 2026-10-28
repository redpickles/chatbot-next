# Chatbot Next

A chat UI for any **local, OpenAI-compatible LLM**. It runs a Next.js web app
that proxies requests to your local model server, so you never deal with
browser CORS issues.

## Features

- Streaming chat responses (token by token)
- Configurable base URL — works with Ollama, LM Studio, vLLM, llama.cpp, etc.
- Automatic model listing from your server
- Base URL & model saved in your browser (localStorage)
- Multiple conversations, also saved in your browser (nothing stored on a server)
- Server-side proxy to avoid CORS on local servers
- Assistant replies rendered as sanitized markdown (GitHub-flavored)
- Right-click in a chat window opens an app context menu (Copy / Paste)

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

Double-click `launch.bat`. It starts the dev server and opens
<http://localhost:3001> in your browser automatically.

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
  browser.
- `app/api/models/route.ts` — lists available models from `/v1/models`.
- `components/Chat.tsx` — the chat UI, conversation management, and streaming logic (client-side).
- `components/ChatList.tsx` — sidebar: new/select/delete chats.
- `components/ContextMenu.tsx` — right-click menu over the chat window: Copy puts the **highlighted (selected) text** (or the whole bubble if nothing is selected) onto the clipboard; Paste appends the clipboard to the message box. Menu clicks never flicker the composer's accent border.
- `components/SettingsModal.tsx` — ⚙ modal: base URL, model picker, connection test.
- `components/Message.tsx` / `components/Markdown.tsx` — message bubbles; assistant replies rendered as sanitized markdown.
- `lib/llm.ts` — shared types, localStorage keys, and `/v1` URL helpers.
- `app/layout.tsx` — app shell: page metadata + Share Tech Mono logo font (self-hosted at build time via `next/font`; no Google Fonts at runtime).
