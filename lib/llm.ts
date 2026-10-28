// Shared types and helpers for talking to an OpenAI-compatible local LLM.

export type Role = "system" | "user" | "assistant";

export interface Message {
  role: Role;
  content: string;
}

// LocalStorage keys for user configuration.
export const STORAGE_KEYS = {
  baseUrl: "chatbox.base_url",
  model: "chatbox.model",
} as const;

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

// A saved conversation.
export interface Chat {
  id: string;
  title: string;
  messages: Message[];
  createdAt: number;
}

export const CHATS_STORAGE_KEY = "chatbox.chats";

export function loadChats(): Chat[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(CHATS_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Chat[]) : [];
  } catch {
    return [];
  }
}

export function saveChats(chats: Chat[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CHATS_STORAGE_KEY, JSON.stringify(chats));
  } catch {
    // Ignore quota / serialization errors.
  }
}
