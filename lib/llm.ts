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
}

// LocalStorage keys for user configuration.
export const STORAGE_KEYS = {
  baseUrl: "chatbox.base_url",
  model: "chatbox.model",
  fontScale: "chatbox.font_scale",
  thinking: "chatbox.thinking",
  theme: "chatbox.theme",
} as const;

// Thinking mode (the lightbulb next to Send): asking for it is what makes
// reasoning models reason, so it starts enabled — a server that cannot be
// told to think just ignores or bounces the knob (see app/api/chat).
export const THINKING_DEFAULT = true;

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

