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
  // Set on an assistant reply the user stopped mid-generation (the composer's
  // ⏹ control or Esc): the streamed text so far becomes this whole message and
  // the bubble wears a quiet "⏹ stopped" chip instead of an error. Optional,
  // so old chats load untouched and only stopped turns wear the chip.
  stopped?: boolean;
  // The model that produced this reply (the global selected model at send
  // time). Optional, so old chats load untouched; the bubble shows it next to
  // the tok/s readout.
  model?: string;
  // How fast an assistant reply streamed, in estimated tokens per second
  // (CHARS_PER_TOKEN below). runStream re-stamps it on every streamed commit,
  // so the bubble shows a live readout that settles into the reply's average,
  // and the final value rides the chat file so a finished or stopped reply still
  // says what it ran at. Optional, so old chats load untouched and a reply that
  // streamed too little to measure carries no number.
  speed?: number;
}

// LocalStorage keys for user configuration.
//
// A "connection" (a.k.a. endpoint) is one base URL plus its own API key: the
// user has several machines (Ollama / LM Studio / vLLM servers) they connect to
// and wants a fast way to switch between them. Each remembers its OWN key, so
// switching never loses or reuses another server's key. We store the whole list
// under one key and remember which id is currently active; the two legacy
// single-value keys below stay so an existing user's one URL+key seeds a first
// connection the first time they load with no list yet (see loadConnections).
export const STORAGE_KEYS = {
  connections: "chatbox.connections", // JSON array of Connection
  activeConnection: "chatbox.active_connection", // id of the active one
  // Legacy single-server keys, read only to seed a first connection.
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

// The app's one estimate of how many characters a model token costs. The chat
// route measures the searched-evidence prompt jump in these units, the context
// budget is sized from it (12k characters ≈ half a default 4096-token window),
// and the reply's tok/s readout converts streamed characters with it — the
// proxy reads the upstream usage chunk for its own heuristic and forwards only
// text, so a real token count never reaches the browser. ≈3.5 is the rule of
// thumb the reference app's heuristic is built on: English prose sits close to
// it, code and CJK do not — good enough for a budget and a footnote, not a meter.
export const CHARS_PER_TOKEN = 3.5;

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
// chars at CHARS_PER_TOKEN), so the default sits at roughly HALF a default
// window, leaving the rest for the reply; bigger-window servers slide it up,
// tiny ones down.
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

// PolyStrata's MCP status endpoint (`GET /mcp`), which exists on no other
// OpenAI-compatible server — so probing it is how the chat route tells that
// server's search dialect apart without guessing. Unlike the two above it
// serves at the SERVER ROOT even when a base URL carries the `/v1` prefix.
export function mcpUrl(baseUrl: string): string {
  const base = baseUrl.trim().replace(/\/+$/, "");
  return `${base.endsWith("/v1") ? base.slice(0, -3) : base}/mcp`;
}

// One named connection: a base URL and the API key that belongs to it.
export interface Connection {
  id: string;
  name: string;
  baseUrl: string;
  apiKey: string;
}

// Short human label for a connection seeded from a bare URL: its host, so
// "http://10.0.0.5:11434" becomes "10.0.0.5" and localhost stays "localhost".
export function nameForUrl(url: string): string {
  try {
    const host = new URL(url).hostname;
    return host || url;
  } catch {
    return url;
  }
}

// The saved connections, newest last. With no list yet, seed one from the
// legacy single URL+key so an existing user keeps their setup; a brand-new
// user gets an empty list (they add their first connection in Settings).
export function loadConnections(): Connection[] {
  if (typeof window === "undefined") return [];
  const raw = window.localStorage.getItem(STORAGE_KEYS.connections);
  if (raw) {
    try {
      const list = JSON.parse(raw);
      if (Array.isArray(list)) {
        return list
          .filter((c) => c && typeof c.id === "string" && typeof c.baseUrl === "string")
          .map((c) => ({
            id: c.id,
            name: typeof c.name === "string" ? c.name : nameForUrl(c.baseUrl),
            baseUrl: c.baseUrl,
            apiKey: typeof c.apiKey === "string" ? c.apiKey : "",
          }));
      }
    } catch {
      // Corrupt JSON falls through to the seed below.
    }
  }
  const legacyUrl = window.localStorage.getItem(STORAGE_KEYS.baseUrl);
  if (!legacyUrl) return [];
  return [
    {
      id: crypto.randomUUID(),
      name: nameForUrl(legacyUrl),
      baseUrl: legacyUrl,
      apiKey: window.localStorage.getItem(STORAGE_KEYS.apiKey) ?? "",
    },
  ];
}

export function saveConnections(connections: Connection[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEYS.connections, JSON.stringify(connections));
}

export function loadActiveConnection(): string {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem(STORAGE_KEYS.activeConnection) ?? "";
}

export function saveActiveConnection(id: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEYS.activeConnection, id);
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
// The active connection's key lives inside its Connection entry (see
// saveConnections), so there is no separate key to store here.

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

