"use client";

import { useState } from "react";
import {
  DEFAULT_BASE_URL,
  FONT_SCALE_DEFAULT,
  FONT_SCALE_MAX,
  FONT_SCALE_MIN,
} from "@/lib/llm";

interface Props {
  open: boolean;
  onClose: () => void;
  baseUrl: string;
  onBaseUrlChange: (url: string) => void;
  model: string;
  models: string[];
  onModelChange: (model: string) => void;
  // Chat text size as a multiplier of the default: the slider reports percent,
  // and the reset button sends FONT_SCALE_DEFAULT back.
  fontScale: number;
  onFontScaleChange: (scale: number) => void;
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
  model,
  models,
  onModelChange,
  fontScale,
  onFontScaleChange,
  connected,
  onTest,
  testing,
  onClearChat,
}: Props) {
  const [localUrl, setLocalUrl] = useState(baseUrl);

  if (!open) return null;

  const statusClass =
    connected === "ok"
      ? "status ok"
      : connected === "err"
        ? "status err"
        : "status";

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal"
        onClick={(e) => e.stopPropagation()}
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

          <div className="divider" />

          <button className="btn danger-secondary" onClick={onClearChat}>
            Clear current chat
          </button>

          <p style={{ fontSize: 11, color: "var(--muted)", lineHeight: 1.5, margin: 0 }}>
            Works with any OpenAI-compatible server (Ollama, LM Studio, vLLM, llama.cpp).
            Requests are proxied through this app to avoid CORS.
          </p>
        </div>
      </div>
    </div>
  );
}
