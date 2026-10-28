"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import ChatList from "./ChatList";
import SettingsModal from "./SettingsModal";
import Message from "./Message";
import ContextMenu from "./ContextMenu";
import {
  DEFAULT_BASE_URL,
  loadBaseUrl,
  loadModel,
  loadChats,
  Message as MessageType,
  saveBaseUrl,
  saveChats,
  saveModel,
  type Chat,
} from "@/lib/llm";

// App version shown in the top bar; bump on release.
const appVersion = "0.1.0.2";

// The proxy marks reasoning deltas with this NUL byte (see app/api/chat); it
// is never part of model text, so it only drives the waiting indicator.
const thinkingMarker = "\u0000";

export default function Chat() {
  const [baseUrl, setBaseUrl] = useState<string>(DEFAULT_BASE_URL);
  const [model, setModel] = useState<string | null>(null);
  const [models, setModels] = useState<string[]>([]);
  const [chats, setChats] = useState<Chat[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [composerFocused, setComposerFocused] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  // Whether the model is currently streaming reasoning deltas: that's what
  // makes the waiting reply bubble show "Thinking..." instead of dots.
  const [thinking, setThinking] = useState(false);
  const [connected, setConnected] = useState<"ok" | "err" | null>(null);
  const [testing, setTesting] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // Right-click menu over the chat window (null = closed) and the reason a
  // clipboard action was blocked by the browser.
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; text: string } | null>(null);
  const [menuNote, setMenuNote] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Load saved config on mount.
  useEffect(() => {
    setBaseUrl(loadBaseUrl());
    setModel(loadModel());
    setChats(loadChats());
  }, []);

  // Persist chats and settings whenever they change.
  useEffect(() => {
    saveChats(chats);
  }, [chats]);
  useEffect(() => {
    saveBaseUrl(baseUrl);
  }, [baseUrl]);
  useEffect(() => {
    if (model) saveModel(model);
  }, [model]);

  // Fetch the model list whenever the base URL changes.
  useEffect(() => {
    let cancelled = false;
    setModels([]);

    fetch("/api/models", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseUrl }),
    })
      .then(async (res) => {
        const data = (await res.json()) as { models: string[] };
        if (!cancelled) setModels(data.models);
      })
      .catch(() => {
        if (!cancelled) setModels([]);
      });

    return () => {
      cancelled = true;
    };
  }, [baseUrl]);

  const activeChat = chats.find((c) => c.id === activeChatId) ?? null;
  const messages = activeChat?.messages ?? [];

  // Scroll to the bottom whenever messages change.
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSaveBaseUrl = useCallback((url: string) => {
    setBaseUrl(url);
    saveBaseUrl(url);
  }, []);

  const handleModelChange = useCallback((next: string) => {
    setModel(next);
    saveModel(next);
  }, []);

  const handleTest = useCallback(async () => {
    setTesting(true);
    try {
      const res = await fetch("/api/models", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ baseUrl }),
      });
      setConnected(res.ok ? "ok" : "err");
    } catch {
      setConnected("err");
    } finally {
      setTesting(false);
    }
  }, [baseUrl]);

  const handleNewChat = useCallback(() => {
    setActiveChatId(null);
  }, []);

  const handleSelectChat = useCallback((id: string) => {
    setActiveChatId(id);
  }, []);

  const handleDeleteChat = useCallback((id: string) => {
    setChats((prev) => prev.filter((c) => c.id !== id));
    setActiveChatId((prev) => (prev === id ? null : prev));
  }, []);

  const handleClearChat = useCallback(() => {
    if (!activeChatId) return;
    setChats((prev) =>
      prev.map((c) => (c.id === activeChatId ? { ...c, messages: [] } : c)),
    );
  }, [activeChatId]);

  const sendMessage = useCallback(async () => {
    const text = input.trim();
    if (!text || isStreaming) return;

    let chatId = activeChatId;
    if (!chatId) {
      const newChat: Chat = {
        id: crypto.randomUUID(),
        title: text.slice(0, 40),
        messages: [],
        createdAt: Date.now(),
      };
      setChats((prev) => [newChat, ...prev]);
      setActiveChatId(newChat.id);
      chatId = newChat.id;
    }

    const userMessage: MessageType = { role: "user", content: text };
    const currentMessages = chats.find((c) => c.id === chatId)?.messages ?? [];
    const upcomingMessages = [...currentMessages, userMessage];

    // Record the user message (and set the title from the first message).
    setChats((prev) =>
      prev.map((c) =>
        c.id === chatId
          ? {
              ...c,
              messages: upcomingMessages,
              title: c.messages.length === 0 ? text.slice(0, 40) : c.title,
            }
          : c,
      ),
    );

    setInput("");
    setIsStreaming(true);
    setConnected(null);
    setThinking(false);

    // Placeholder for the streaming assistant reply: while its content is still
    // empty, Message renders the waiting indicator inside this bubble.
    const assistantMessage: MessageType = { role: "assistant", content: "" };
    setChats((prev) =>
      prev.map((c) =>
        c.id === chatId
          ? { ...c, messages: [...c.messages, assistantMessage] }
          : c,
      ),
    );

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: upcomingMessages,
          baseUrl,
          model: model || undefined,
        }),
      });

      if (!res.ok || !res.body) {
        const errorText = await res.text().catch(() => "");
        throw new Error(errorText || `Request failed (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        // The proxy marks reasoning deltas with NUL bytes, which are rendered
        // nowhere: while one is seen the reply has no content yet, so the
        // bubble shows "Thinking..."; once text arrives it stops.
        const hasMarker = buffer.includes(thinkingMarker);
        const visible = hasMarker ? buffer.replaceAll(thinkingMarker, "") : buffer;
        if (hasMarker || visible !== "") setThinking(hasMarker && visible === "");

        setChats((prev) =>
          prev.map((c) =>
            c.id === chatId
              ? {
                  ...c,
                  messages: c.messages.map((m, i) =>
                    i === c.messages.length - 1 ? { ...m, content: visible } : m,
                  ),
                }
              : c,
          ),
        );
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      // Replace the empty assistant bubble with an error message.
      setChats((prev) =>
        prev.map((c) => {
          if (c.id !== chatId) return c;
          const withoutPlaceholder = c.messages.slice(0, -1);
          return {
            ...c,
            messages: [...withoutPlaceholder, { role: "system", content: `⚠ ${message}` }],
          };
        }),
      );
    } finally {
      setThinking(false);
      setIsStreaming(false);
      inputRef.current?.focus();
    }
  }, [input, isStreaming, chats, activeChatId, baseUrl, model]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Keystrokes reach the textarea only when it already has focus, so a
    // keydown is the app's own "user is composing" signal — that drives the
    // accent border via a class (see globals.css). DOM :focus churns while
    // the right-click menu is used, so it can't drive the border.
    setComposerFocused(true);
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  // Fit the composer box exactly to its current text. A textarea's intrinsic
  // box is the UA 2-row minimum, which shows a phantom blank line under a
  // single line of text; pinning to 0px first makes scrollHeight measure the
  // CONTENT (padding + lines), independent of the previous box. +2 adds the
  // borders since the stylesheet uses border-box.
  const resizeComposer = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(Math.max(el.scrollHeight, 22), 200) + 2}px`;
  };

  // Re-fit the composer box after its text changes (Paste sets the value
  // without a user `change` event). Effects run after React has flushed the
  // new textarea content, so scrollHeight measurements here are accurate.
  useEffect(() => {
    resizeComposer(inputRef.current);
  }, [input]);

  const autoResize = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    resizeComposer(e.target);
    setInput(e.target.value);
  };

  // Right-click menu for the chat window. The browser's own menu is suppressed
  // because this app has its own (Copy / Paste).
  const handleContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    // Copy is based on the highlighted (selected) text: if the user drag-selected
    // part of a message, that selection is what Copy should put on the clipboard.
    // With no selection, fall back to the whole bubble under the cursor.
    const selected = document.getSelection()?.toString() ?? "";
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      text: selected !== "" ? selected : (bubbleAt(e.clientX, e.clientY)?.innerText ?? ""),
    });
    setMenuNote(null);
  };

  // The bubble the right-click landed on, or the last one when it landed on
  // padding or a gap. Copy puts that text on the clipboard.
  const bubbleAt = (x: number, y: number) => {
    const bubbles = document.querySelectorAll(".bubble");
    let last: HTMLElement | null = null;
    for (let i = 0; i < bubbles.length; i++) {
      const bubble = bubbles[i] as HTMLElement;
      last = bubble;
      const box = bubble.getBoundingClientRect();
      if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) return bubble;
    }
    return last;
  };

  // Both clipboard handlers stay synchronous on the click: the Clipboard API
  // needs the transient user activation that the click carries, and React 19
  // defers async event handlers to a later task (which drops that activation).
  const handleCopy = useCallback(() => {
    if (!contextMenu) return;
    const text = contextMenu.text.trim();
    if (!text) {
      setContextMenu(null);
      return;
    }
    navigator.clipboard
      .writeText(text)
      // Clicking a menu button blurs the composer's DOM focus (React 19
      // unfocuses clicked buttons), so restore it for the typing flow.
      // Invisible: the accent border is class-driven, not :focus-driven.
      .then(() => {
        inputRef.current?.focus();
        setContextMenu(null);
      })
      .catch(() => setMenuNote("The browser refused the clipboard write — select the text and use Ctrl+C."));
  }, [contextMenu]);

  const handlePaste = useCallback(() => {
    if (!contextMenu) return;
    if (isStreaming) {
      setMenuNote("A reply is still streaming — paste once it finishes.");
      return;
    }
    navigator.clipboard
      .readText()
      .then((clip) => {
        const text = clip.trim();
        setContextMenu(null);
        if (!text) return;
        // Append like Ctrl+V at the caret: never invent a separator newline.
        setInput((inputRef.current?.value ?? "") + text);
        // The Paste button click moved DOM focus off the composer (React 19
        // unfocuses clicked buttons). Restore focus so the typing flow keeps
        // working; the border stays put because it is class-driven.
        inputRef.current?.focus();
      })
      .catch(() => setMenuNote("This page cannot read the clipboard — press Ctrl+V in the box instead."));
  }, [contextMenu, isStreaming]);

  const handleMenuDismiss = useCallback(() => {
    setContextMenu(null);
    setMenuNote(null);
    // The dismissing click also blurs the composer's DOM focus — restore it.
    inputRef.current?.focus();
  }, []);

  return (
    <div className="app">
      {/* Full-width top bar, above everything. */}
      <div className="topbar">
        <button
          className="menu-btn"
          onClick={() => setSidebarOpen((v) => !v)}
          aria-label="Toggle chat list"
        >
          ☰
        </button>
        <span className="title">
          {activeChat ? (model || "CHATBOT_NEXT") : "CHATBOT_NEXT"}
        </span>
        <span className="version">{appVersion}</span>
        <div className="spacer" />
        <button
          className="icon-btn"
          onClick={() => setSettingsOpen(true)}
          aria-label="Open settings"
          title="Settings"
        >
          ⚙
        </button>
      </div>

      {/* Body row: sidebar + chat-container */}
      <div className="body">
        <ChatList
          chats={chats}
          activeChatId={activeChatId}
          onSelect={handleSelectChat}
          onNew={handleNewChat}
          onDelete={handleDeleteChat}
        />

        {/* Holds chat windows side by side; each .main is 1/3 of this container. */}
        <div className="windows">
          <div
            className="main"
            onContextMenu={handleContextMenu}
          >
            {messages.length === 0 ? (
              <div className="empty">
                <div>
                  <h2>Welcome to Chatbot Next</h2>
                  <p>
                    Click <strong>New chat</strong>, then type a message. Your
                    conversations are saved locally.
                  </p>
                  <p style={{ marginTop: 0 }}>
                    Open <strong>⚙</strong> to configure your local LLM.
                  </p>
                </div>
              </div>
            ) : (
              <div className="messages">
                {messages.map((m, i) => (
                  <Message
                    key={i}
                    message={m}
                    waiting={isStreaming && i === messages.length - 1}
                    thinking={isStreaming && thinking && i === messages.length - 1}
                  />
                ))}
                <div ref={messagesEndRef} />
              </div>
            )}

            <div className="composer">
              <div className="composer-inner">
                <textarea
                  ref={inputRef}
                  className={composerFocused ? "focused" : undefined}
                  placeholder="Send a message… (Enter to send, Shift+Enter for newline)"
                  value={input}
                  onChange={autoResize}
                  onKeyDown={handleKeyDown}
                  disabled={isStreaming}
                />
                <button
                  className="send-btn"
                  onClick={sendMessage}
                  disabled={isStreaming || !input.trim()}
                  aria-label="Send"
                >
                  ➤
                </button>
              </div>
              <div className="footer">
                Responses are streamed from your local model. Nothing leaves your machine except the proxy request.
              </div>
            </div>
          </div>
        </div>
      </div>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        baseUrl={baseUrl}
        onBaseUrlChange={handleSaveBaseUrl}
        model={model ?? ""}
        models={models}
        onModelChange={handleModelChange}
        connected={connected}
        onTest={handleTest}
        testing={testing}
        onClearChat={handleClearChat}
      />

      {/* Right-click menu: an overlay that only exists while one is open. */}
      <ContextMenu
        menu={contextMenu}
        note={menuNote}
        onCopy={handleCopy}
        onPaste={handlePaste}
        onDismiss={handleMenuDismiss}
      />
    </div>
  );
}
