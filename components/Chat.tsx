"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import ChatList from "./ChatList";
import SettingsModal from "./SettingsModal";
import Message from "./Message";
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

export default function Chat() {
  const [baseUrl, setBaseUrl] = useState<string>(DEFAULT_BASE_URL);
  const [model, setModel] = useState<string | null>(null);
  const [models, setModels] = useState<string[]>([]);
  const [chats, setChats] = useState<Chat[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [connected, setConnected] = useState<"ok" | "err" | null>(null);
  const [testing, setTesting] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);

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

    // Placeholder for the streaming assistant reply.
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
        setChats((prev) =>
          prev.map((c) =>
            c.id === chatId
              ? {
                  ...c,
                  messages: c.messages.map((m, i) =>
                    i === c.messages.length - 1 ? { ...m, content: buffer } : m,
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
      setIsStreaming(false);
      inputRef.current?.focus();
    }
  }, [input, isStreaming, chats, activeChatId, baseUrl, model]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const autoResize = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const el = e.target;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
    setInput(el.value);
  };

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
          <div className="main">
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
                  <Message key={i} message={m} />
                ))}
                <div ref={messagesEndRef} />
              </div>
            )}

            <div className="composer">
              <div className="composer-inner">
                <textarea
                  ref={inputRef}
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
    </div>
  );
}
