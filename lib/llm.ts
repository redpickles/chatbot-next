// Shared types and helpers for talking to an OpenAI-compatible local LLM.

export type Role = "system" | "user" | "assistant";

export interface Message {
  role: Role;
  content: string;
  // Pictures the user attached, as base64 data URLs (already downscaled by the
  // client). Optional and kept next to content rather than inside it so old
  // chat files load unchanged; the chat route turns it into the OpenAI
  // multimodal form only for the request, never in storage or the UI.
  images?: string[];
  // Set on an assistant reply when the proxy saw hard evidence its web-search
  // request actually ran on the server (a `tool_result` event or a usage
  // chunk whose prompt tokens jumped far above what we sent): the bubble then
  // wears a small "searched the web" chip. Optional, so old chats load
  // untouched and the chip only rides searched turns.
  searched?: boolean;
}

// LocalStorage keys for user configuration.
export const STORAGE_KEYS = {
  baseUrl: "chatbox.base_url",
  model: "chatbox.model",
  fontScale: "chatbox.font_scale",
  thinking: "chatbox.thinking",
  theme: "chatbox.theme",
  webSearch: "chatbox.web_search",
  apiKey: "chatbox.api_key",
  contextBudget: "chatbox.context_budget",
} as const;

// Thinking mode (the lightbulb next to Send): asking for it is what makes
// reasoning models reason, so it starts enabled — a server that cannot be
// told to think just ignores or bounces the knob (see app/api/chat).
export const THINKING_DEFAULT = true;

// Web search (the globe button right of the + control): off by default, since
// turning it on makes the server fetch the live web for the answer — an
// explicit opt-in per model that supports it, not something every message
// silently pays. See app/api/chat for the knob it puts on the wire.
export const WEB_SEARCH_DEFAULT = false;

// Chat text size as a multiplier of the default (1 = as the stylesheet is
// written). Range is deliberately narrow: much below 0.7 is unreadable, much
// above 1.7 makes bubbles overflow their window.
export const FONT_SCALE_MIN = 0.7;
export const FONT_SCALE_MAX = 1.7;
export const FONT_SCALE_DEFAULT = 1;

export function clampFontScale(scale: number): number {
  if (!Number.isFinite(scale)) return FONT_SCALE_DEFAULT;
  return Math.min(FONT_SCALE_MAX, Math.max(FONT_SCALE_MIN, scale));
}

// Character budget for what goes on the wire: runStream trims every request to
// this many characters of content (storage and chat files keep the FULL thread
// — only the request is cut, see trimForWire in Chat.tsx). Local servers have
// fixed context windows (Ollama and llama.cpp default to 4096 tokens ≈ 14k
// chars at the ≈3.5 chars/token rule the chat route already uses), so the
// default sits at roughly HALF a default window, leaving the rest for the
// reply; bigger-window servers slide it up, tiny ones down.
export const CONTEXT_BUDGET_DEFAULT = 12_000;
export const CONTEXT_BUDGET_MIN = 2_000;
export const CONTEXT_BUDGET_MAX = 128_000;

export function clampContextBudget(budget: number): number {
  if (!Number.isFinite(budget)) return CONTEXT_BUDGET_DEFAULT;
  return Math.min(CONTEXT_BUDGET_MAX, Math.max(CONTEXT_BUDGET_MIN, budget));
}

export const DEFAULT_BASE_URL = "http://localhost:11434";

/**
 * Build the chat completions endpoint for a base URL.
 * Handles both `http://localhost:11434` and `http://localhost:11434/v1` style
 * base URLs by appending `/v1/chat/completions` unless `/v1` is already present.
 */
export function chatUrl(baseUrl: string): string {
  const base = baseUrl.trim().replace(/\/+$/, "");
  if (base.endsWith("/v1")) return `${base}/chat/completions`;
  return `${base}/v1/chat/completions`;
}

export function modelsUrl(baseUrl: string): string {
  const base = baseUrl.trim().replace(/\/+$/, "");
  if (base.endsWith("/v1")) return `${base}/models`;
  return `${base}/v1/models`;
}

export function loadBaseUrl(): string {
  if (typeof window === "undefined") return DEFAULT_BASE_URL;
  return window.localStorage.getItem(STORAGE_KEYS.baseUrl) ?? DEFAULT_BASE_URL;
}

export function saveBaseUrl(url: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEYS.baseUrl, url);
}

export function loadModel(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(STORAGE_KEYS.model);
}

export function saveModel(model: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEYS.model, model);
}

// Chat text size: a number, so it is stored as text and re-parsed on load.
// Absent or garbage means the default.
export function loadFontScale(): number {
  if (typeof window === "undefined") return FONT_SCALE_DEFAULT;
  const raw = window.localStorage.getItem(STORAGE_KEYS.fontScale);
  return raw === null ? FONT_SCALE_DEFAULT : clampFontScale(Number(raw));
}

export function saveFontScale(scale: number): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEYS.fontScale, String(clampFontScale(scale)));
}

// Thinking mode is a boolean, so it is stored as "1"/"0" and only an absent
// key means the default; anything but "0" counts as on.
export function loadThinking(): boolean {
  if (typeof window === "undefined") return THINKING_DEFAULT;
  const raw = window.localStorage.getItem(STORAGE_KEYS.thinking);
  return raw === null ? THINKING_DEFAULT : raw !== "0";
}

export function saveThinking(thinking: boolean): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEYS.thinking, thinking ? "1" : "0");
}

// Web search mode is a boolean too, stored as "1"/"0"; only an absent key
// means the default, anything but "0" counts as on.
export function loadWebSearch(): boolean {
  if (typeof window === "undefined") return WEB_SEARCH_DEFAULT;
  const raw = window.localStorage.getItem(STORAGE_KEYS.webSearch);
  return raw === null ? WEB_SEARCH_DEFAULT : raw !== "0";
}

export function saveWebSearch(webSearch: boolean): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEYS.webSearch, webSearch ? "1" : "0");
}

// Context budget is a number, so it is stored as text and re-parsed on load;
// absent or garbage means the default.
export function loadContextBudget(): number {
  if (typeof window === "undefined") return CONTEXT_BUDGET_DEFAULT;
  const raw = window.localStorage.getItem(STORAGE_KEYS.contextBudget);
  return raw === null ? CONTEXT_BUDGET_DEFAULT : clampContextBudget(Number(raw));
}

export function saveContextBudget(budget: number): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEYS.contextBudget, String(clampContextBudget(budget)));
}

// API key for OpenAI-compatible servers that want one (llama.cpp/vLLM
// --api-key, LM Studio auth, …). Stored plainly in localStorage: this app
// runs on the user's own machine and the key only ever travels to the
// server the user configured, as a Bearer header added by the proxy routes.
// An empty key means "none" AND is stored as an ABSENT key, so requests
// without a key keep the plain wire shape with no empty header.
export function loadApiKey(): string {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem(STORAGE_KEYS.apiKey) ?? "";
}

export function saveApiKey(key: string): void {
  if (typeof window === "undefined") return;
  if (key === "") {
    window.localStorage.removeItem(STORAGE_KEYS.apiKey);
  } else {
    window.localStorage.setItem(STORAGE_KEYS.apiKey, key);
  }
}

// A saved conversation.
export interface Chat {
  id: string;
  title: string;
  messages: Message[];
  createdAt: number;
  // Deep-dive chats only: the chat they were started from, and which of that
  // chat's side windows they sit in (0/1). Absent = a top-level chat, which is
  // the only kind the sidebar lists — a dive is kept inside its parent chat
  // (saved with it, redisplayed when that chat is reopened).
  parentChatId?: string;
  sideSlot?: number;
  // Compare-to dives only: the chat is SEEDED with its ask but the model was
  // never asked yet (the comparison text is still coming), so sendToSide turns
  // the web-search fields on for this chat's first real request. Absent = any
  // other chat.
  comparePending?: boolean;
}

export const CHATS_STORAGE_KEY = "chatbox.chats";

// Chats no longer live here: they are files in data/storage/ (see lib/storage).
// This key is read ONCE so an install that still has chats in localStorage
// migrates them into those files, after which the key is removed and the
// migration never runs again.
export function loadLegacyChats(): Chat[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(CHATS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Chat[]) : [];
  } catch {
    return [];
  }
}

// Forget the legacy key once its chats have been written to data/storage, so
// the migration does not run on every reload.
export function clearLegacyChats(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(CHATS_STORAGE_KEY);
}

