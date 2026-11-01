"use client";

import { useEffect, useState } from "react";
import {
  CONTEXT_BUDGET_DEFAULT,
  CONTEXT_BUDGET_MAX,
  CONTEXT_BUDGET_MIN,
  DEFAULT_BASE_URL,
  FONT_SCALE_DEFAULT,
  FONT_SCALE_MAX,
  FONT_SCALE_MIN,
} from "@/lib/llm";
import { SCHEMES, themeName } from "@/lib/themes";

interface Props {
  open: boolean;
  onClose: () => void;
  baseUrl: string;
  onBaseUrlChange: (url: string) => void;
  // API key (the Settings field): empty = none. The callback fires on Enter
  // in the field or the Save button; Chat.tsx stores it and the proxy routes
  // then send it upstream as a Bearer Authorization header.
  apiKey: string;
  onApiKeyChange: (key: string) => void;
  model: string;
  models: string[];
  onModelChange: (model: string) => void;
  // Chat text size as a multiplier of the default: the slider reports percent,
  // and the reset button sends FONT_SCALE_DEFAULT back.
  fontScale: number;
  onFontScaleChange: (scale: number) => void;
  // Context budget (the Settings context slider): the character cap
  // runStream's trimForWire puts on each REQUEST — state and chat files
  // keep the whole thread. The slider reports thousands of chars; the
  // callback gets plain characters.
  contextBudget: number;
  onContextBudgetChange: (chars: number) => void;
  // Colour scheme (the Settings picker): the id of the scheme currently
  // applied, shown in the heading and ringed in the grid; the callback a
  // clicked cell fires, which Chat.tsx then persists and repaints with.
  theme: string;
  onThemeChange: (id: string) => void;
  connected: "ok" | "err" | null;
  onTest: () => Promise<void>;
  testing: boolean;
  onClearChat: () => void;
}

export default function SettingsModal({
  open,
  onClose,
  baseUrl,
  onBaseUrlChange,
  apiKey,
  onApiKeyChange,
  model,
  models,
  onModelChange,
  fontScale,
  onFontScaleChange,
  contextBudget,
  onContextBudgetChange,
  theme,
  onThemeChange,
  connected,
  onTest,
  testing,
  onClearChat,
}: Props) {
  // What the two text fields show and what their Enter/Save buttons send. They
  // start from the incoming prop, and are re-synced with it by the hook below as
  // well — useState alone is not enough here, see that hook's note.
  const [localUrl, setLocalUrl] = useState(baseUrl);
  const [localKey, setLocalKey] = useState(apiKey);

  // Paint every preview cell with its OWN scheme: the vars are custom
  // properties, which React's style attribute is typed away from (see the
  // --chat-scale note in Chat.tsx), so they are written straight onto the
  // cell elements here — the CSS then resolves that cell's background,
  // window mock and name label from it, whatever scheme the app itself is
  // using. The hook sits ABOVE the open-guard so the hook order never
  // changes between closed and open renders (React's rules of hooks).
  useEffect(() => {
    if (!open) return;
    for (const scheme of SCHEMES) {
      for (const cell of document.querySelectorAll<HTMLButtonElement>(
        `.scheme-cell[data-scheme="${scheme.id}"]`,
      )) {
        for (const [name, value] of Object.entries(scheme.vars)) {
          cell.style.setProperty(name, value);
        }
      }
    }
  }, [open, theme]);

  // Show the CURRENT prop, not the one that created this hook. Chat.tsx loads
  // the saved base URL and API key in its own mount effect, which runs AFTER
  // this component has already rendered for the first time (Settings is closed
  // on the app's very first paint, so the props it saw then were Chat.tsx's
  // hard defaults). A useState-only field therefore paints DEFAULT_BASE_URL and
  // an empty key for the whole page load even though Chat.tsx's state holds the
  // saved values — that is the "box says http://localhost:11434 while Test
  // connection reaches my real server" symptom, and it also made the Save
  // buttons resend the default instead of what was actually saved. Mirroring
  // the prop fixes both. Like the hook above, this one stays ABOVE the open
  // guard, so the hook order is identical between closed and open renders.
  useEffect(() => {
    if (localUrl !== baseUrl) setLocalUrl(baseUrl);
    if (localKey !== apiKey) setLocalKey(apiKey);
  }, [baseUrl, apiKey]);

  if (!open) return null;

  const statusClass =
    connected === "ok"
      ? "status ok"
      : connected === "err"
        ? "status err"
        : "status";

  // Closing is the ✕ ONLY: the overlay deliberately has no click handler, so a
  // mis-click anywhere outside the window (the top bar, the sidebar, the chat
  // area) can never shut the Settings away. The overlay is still a real fixed
  // element over the page, so those clicks land on it and are simply swallowed
  // — the UI underneath stays unreachable while Settings is open. With no
  // overlay handler there is nothing to stop bubbling, so the modal div needs
  // no stopPropagation of its own.
  return (
    <div className="modal-overlay">
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
      >
        <div className="modal-header">
          <h2>Settings</h2>
          <button className="modal-close" onClick={onClose} aria-label="Close settings">
            ✕
          </button>
        </div>

        <div className="modal-body">
          <div className="field">
            <label htmlFor="baseUrl">Local LLM base URL</label>
            <input
              id="baseUrl"
              type="text"
              placeholder={DEFAULT_BASE_URL}
              value={localUrl}
              onChange={(e) => setLocalUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") onBaseUrlChange(localUrl);
              }}
            />
          </div>

          <button className="btn" onClick={() => onBaseUrlChange(localUrl)}>
            Save URL
          </button>

          <div className="field">
            <label htmlFor="apiKey">API key (optional)</label>
            <input
              id="apiKey"
              type="text"
              placeholder="No key — leave empty"
              value={localKey}
              onChange={(e) => setLocalKey(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") onApiKeyChange(localKey);
              }}
            />
          </div>

          <button className="btn" onClick={() => onApiKeyChange(localKey)}>
            Save key
          </button>

          <div className="field">
            <label htmlFor="model">Model</label>
            <select id="model" value={model} onChange={(e) => onModelChange(e.target.value)}>
              {models.length === 0 ? (
                <option value="">Type a model id</option>
              ) : (
                models.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))
              )}
            </select>
          </div>

          <button className="btn secondary" onClick={onTest} disabled={testing}>
            {testing ? "Testing…" : "Test connection"}
          </button>

          <div className={statusClass} data-connected={connected}>
            {connected === "ok"
              ? "● Connected"
              : connected === "err"
                ? "○ Could not connect"
                : "Set a URL and test."}
          </div>

          <div className="field">
            <label htmlFor="fontScale">
              {`Chat text size — ${Math.round(fontScale * 100)}%`}
            </label>
            <input
              id="fontScale"
              type="range"
              min={`${FONT_SCALE_MIN * 100}`}
              max={`${FONT_SCALE_MAX * 100}`}
              step="5"
              value={`${Math.round(fontScale * 100)}`}
              onChange={(e) =>
                onFontScaleChange(Number(e.target.value) / 100)}
            />
          </div>

          <button
            className="btn"
            onClick={() => onFontScaleChange(FONT_SCALE_DEFAULT)}
            aria-label="Reset chat text size to the default"
          >
            ↺ Default size
          </button>

          <div className="field">
            <label htmlFor="contextBudget">
              {`Context budget — ${Math.round(contextBudget / 1000)}k chars`}
            </label>
            <input
              id="contextBudget"
              type="range"
              min={`${CONTEXT_BUDGET_MIN / 1000}`}
              max={`${CONTEXT_BUDGET_MAX / 1000}`}
              step="1"
              value={`${Math.round(contextBudget / 1000)}`}
              onChange={(e) =>
                onContextBudgetChange(Number(e.target.value) * 1000)}
            />
          </div>

          <button
            className="btn"
            onClick={() => onContextBudgetChange(CONTEXT_BUDGET_DEFAULT)}
            aria-label="Reset the context budget to the default"
          >
            ↺ Default context
          </button>

          <p className="scheme-heading">{`Colour scheme — ${themeName(theme)} (click a cell to switch)`}</p>

          <div className="scheme-grid">
            {SCHEMES.map((scheme) => (
              <button
                key={scheme.id}
                className={
                  scheme.id === theme
                    ? "scheme-cell current"
                    : "scheme-cell"
                }
                data-scheme={scheme.id}
                onClick={() => onThemeChange(scheme.id)}
                aria-label={`Use the ${scheme.name} colour scheme`}
              >
                <span className="scheme-window">
                  <span className="scheme-chip" />
                  <span className="scheme-text-line" />
                  <span className="scheme-muted-line" />
                  <span className="scheme-bubble" />
                </span>
                <span className="scheme-name">{scheme.name}</span>
              </button>
            ))}
          </div>

          <div className="divider" />

          <button className="btn danger-secondary" onClick={onClearChat}>
            Clear current chat
          </button>

          <p style={{ fontSize: 11, color: "var(--muted)", lineHeight: 1.5, margin: 0 }}>
            Works with any OpenAI-compatible server (Ollama, LM Studio, vLLM, llama.cpp).
            Requests are proxied through this app to avoid CORS. An API key stays in
            this browser and is sent only to the server you configured.
          </p>
        </div>
      </div>
    </div>
  );
}
