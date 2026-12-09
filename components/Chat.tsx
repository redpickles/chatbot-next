"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import ChatList from "./ChatList";
import SettingsModal from "./SettingsModal";
import Message from "./Message";
import ContextMenu from "./ContextMenu";
import WindowPicker from "./WindowPicker";
import {
  DEFAULT_BASE_URL,
  FONT_SCALE_DEFAULT,
  THINKING_DEFAULT,
  WEB_SEARCH_DEFAULT,
  CONTEXT_BUDGET_DEFAULT,
  CHARS_PER_TOKEN,
  loadConnections,
  loadLegacyChats,
  loadFontScale,
  loadModel,
  loadThinking,
  loadWebSearch,
  loadContextBudget,
  loadActiveConnection,
  Message as MessageType,
  saveConnections,
  saveFontScale,
  saveModel,
  saveThinking,
  saveWebSearch,
  saveContextBudget,
  saveActiveConnection,
  clearLegacyChats,
  clampFontScale,
  clampContextBudget,
  type Chat,
  type Connection,
} from "@/lib/llm";
import { loadTheme, saveTheme, schemeVars, THEME_DEFAULT } from "@/lib/themes";
import { appVersion } from "@/lib/version";

// Send-button label: paper-plane outline (Feather "send" glyph coordinates)
// + the word Send, per the user's mockup. A fragment (not a component) so the
// main composer and the sideWindow template can both render it; the CSS puts
// stroke on the svg.
const sendButtonLabel = (
  <>
    <svg
      className="send-ico"
      viewBox="0 0 24 24"
      width="15"
      height="15"
      aria-hidden="true"
    >
      <path d="M22 2 L11 18 L2 9 L22 2" />
      <path d="M16 8 L2 9" />
    </svg>
    Send
  </>
);

// Lightbulb just before the send pill: it toggles thinking mode (thinkMode
// state below, carried to app/api/chat as `thinking`). Drawn like the send
// plane in a 24-unit grid — a round globe over a base of three shrinking lines,
// plus rays that only globals.css paints while thinking is on, so one static
// fragment serves all three composers and the two states are pure CSS. The
// drawing is centred by its INK, not its box (rays top y=3, base bottom y=20.9
// vs the grid's 0..24; x 2.2..21.8): the "+"/attach square earlier showed that
// what matters is where the strokes sit for the eye, and every stroke plus its
// 1.6 round cap stays inside the viewBox, so nothing clips at 15px.
const thinkButtonLabel = (
  <>
    <svg
      className="think-ico"
      viewBox="0 0 24 24"
      width="15"
      height="15"
      aria-hidden="true"
    >
      <circle className="think-globe" cx="12" cy="11" r="5" />
      <path className="think-base" d="M9.7 17.3H14.3M10.5 19.1H13.5M11.2 20.9H12.8" />
      <path className="think-rays" d="M12 3V4.7M4.6 6.1L6.3 7.8M19.4 6.1L17.7 7.8M2.2 11H3.9M21.8 11H20.1" />
    </svg>
  </>
);

// Globe just right of the + control: it toggles web search (webSearch state
// below, carried to app/api/chat as `webSearch`). Drawn on the same 24-unit
// grid as the bulb — a circle, its equator and a lens-shaped meridian — with
// the ink centred on the grid (circle r 8 + 1.6 stroke + round caps spans
// 3.2..20.8 in both axes), so nothing clips when globals.css draws it at 15px
// and the strokes, not the box, are what the eye centres on (the lesson of
// the "+"/attach square and the bulb). One static fragment for all three
// composers; the two states are pure CSS.
const webButtonLabel = (
  <>
    <svg
      className="web-ico"
      viewBox="0 0 24 24"
      width="15"
      height="15"
      aria-hidden="true"
    >
      <circle className="web-globe" cx="12" cy="12" r="8" />
      <path className="web-lines" d="M4 12H20" />
      <path className="web-lines" d="M12 4C8.3 8.3 8.3 15.7 12 20C15.7 15.7 15.7 8.3 12 4" />
    </svg>
  </>
);

// Stop-square label for the ⏹ control: drawn like the plane/bulb/globe rather
// than typed — a text "⏹" rides the font's baseline and sits a few px low in
// the square (the same trap the "+" showed). A solid 7-unit square centred on
// the 16-unit grid (x/y 4.5..11.5), drawn FILLED so it reads as a stop mark
// even at 15px; currentColor makes the ink follow the control.
const stopButtonLabel = (
  <>
    <svg
      className="stop-ico"
      viewBox="0 0 16 16"
      width="15"
      height="15"
      aria-hidden="true"
    >
      <rect className="stop-square" x="4.5" y="4.5" width="7" height="7" />
    </svg>
  </>
);

// Staged attachments: the composer's bottom-left "+" is a transparent input
// type=file overlay — clicking opens the browser's native browse dialog
// (a web page cannot list local files otherwise), and dragging OS files
// onto it lands them in .files too; both fire the change event. File TEXT
// is read at send time and INLINED into the user message, so attached
// content persists inside the chat file (no new storage shape) and the
// attachByteCap keeps local-model context bounded. Images take the other
// path: they are re-encoded (downscaled, JPEG) and sent as data URLs, which
// the chat route turns into the OpenAI multimodal content form, and kept in
// the chat file so the thread still shows the picture under your own message —
// though trimForWire only RE-SHIPS the newest image-bearing turn's pictures,
// so old base64 never rides every later request forever (see that comment).
// The re-encode matters because saving re-posts the whole chat list on every
// streamed delta — raw base64 of a screenshot would be re-uploaded megabyte
// by megabyte, token by token.
const attachByteCap = 64 * 1024;
const imageByteCap = 4 * 1024 * 1024;
const imageMaxSide = 1024;

const sizeLabel = (n: number) =>
  n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / (1024 * 1024)).toFixed(1)} MB`;

// Files the browser reports no image type for still often are pictures, so
// the extension has a say too (a dropped file keeps its type from the name).
const isImage = (f: File) =>
  f.type.startsWith("image/") || /\.(avif|bmp|gif|heic|heif|ico|jpe?g|png|svg|tiff?|webp)$/i.test(f.name);

const fileKey = (f: File) => `${f.name} ${f.size}`;

// Merge freshly picked files into a staged list (the picker/drag fires its
// change event with the WHOLE selection, and can fire more than once),
// deduped by name+size. Returns the same array identity when nothing new
// came in so dependent effects do not churn.
const mergeFiles = (prev: File[], picked: FileList | null): File[] => {
  const seen = new Set(prev.map(fileKey));
  const added = Array.from(picked ?? []).filter((f) => !seen.has(fileKey(f)));
  return added.length ? [...prev, ...added] : prev;
};

// Turn a staged picture into a data URL the model can see: decode, draw it at
// most imageMaxSide px on the longest edge, re-encode as JPEG. The re-encode is
// what keeps the chat file (and the per-delta save post) small — a raw
// screenshot's base64 would be re-uploaded on every streamed token. null means
// "note only": over the cap, or the browser cannot decode it (HEIC).
const encodeImage = async (f: File): Promise<string | null> => {
  if (f.size > imageByteCap) return null;
  try {
    const bitmap = await createImageBitmap(f);
    try {
      const scale = Math.min(1, imageMaxSide / Math.max(bitmap.width, bitmap.height));
      const w = Math.max(1, Math.round(bitmap.width * scale));
      const h = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      // JPEG has no alpha; flatten so a transparent cut-out does not turn black.
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(bitmap, 0, 0, w, h);
      return canvas.toDataURL("image/jpeg", 0.9);
    } finally {
      bitmap.close();
    }
  } catch {
    return null;
  }
};

// Everything a user message gains from its staged files: text files inlined
// behind their header (see attachByteCap), pictures as `images` data URLs the
// route turns into image_url parts. Over-cap, undecodable, binary or
// non-readable files keep just the header, so the thread still records what
// the user attached and the model still gets the rest of the message.
const attachParts = async (files: File[]): Promise<{ text: string; images: string[] }> => {
  if (!files.length) return { text: "", images: [] };
  const notes: string[] = [];
  const images: string[] = [];
  for (const f of files) {
    if (isImage(f)) {
      const url = await encodeImage(f);
      if (url === null) {
        notes.push(`Attached image: ${f.name} (${sizeLabel(f.size)}) — over the ${sizeLabel(imageByteCap)} cap or not decodable in the browser; the picture itself was not sent`);
      } else {
        notes.push(`Attached image: ${f.name} (${sizeLabel(f.size)})`);
        images.push(url);
      }
      continue;
    }
    const label = `Attached file: ${f.name} (${sizeLabel(f.size)})`;
    if (f.size > attachByteCap) {
      notes.push(`${label} — over the ${sizeLabel(attachByteCap)} inline cap; content not sent`);
      continue;
    }
    const body = await f.slice(0, attachByteCap).text();
    notes.push(body.includes("\u0000") ? `${label} — binary file, not readable as text` : `${label}\n${body}`);
  }
  return { text: `\n\n${notes.join("\n\n")}`, images };
};

// Deep-dive answer cap, carried in the prompt: local models get no stronger
// lever than this, and it keeps a dive readable inside its side window.
const diveWordLimit = 500;

// The "Explain this like I'm 10" cap: shorter than a deep dive on purpose, so
// a child-sized retelling stays free of long digressions.
const kidWordLimit = 300;

// The "Define this" cap: a definition is a compact thing by nature, so it gets
// the shortest cap of the six right-click asks.
const defineWordLimit = 150;

// The "Check the web for current info" cap: roomier than a definition but
// tighter than a deep dive, because a researched answer is a handful of sourced
// findings (each with its source and date) rather than an essay.
const searchWordLimit = 350;

// The "Compare to" cap: a side-by-side of two things is longer than a
// researched handful of findings but shorter than a free-form deep dive, and
// it is the user's next send that hits this cap, not a menu-click dive.
const compareWordLimit = 400;

// The "Discuss this" cap: a discussion turn should read like conversation, so
// it sits at the researched-handful size rather than at a free-form dive's,
// and — like "Compare to" — it is the user's next send in that window that
// hits it, not a menu-click dive.
const discussWordLimit = 350;

// The six right-click entries that hand highlighted text to the window chooser
// ("Deep dive", "Explain this like I'm 10", "Define this", "Check the web
// for current info", "Compare to" and "Discuss this") share the guards, the
// chooser and the side-slot bookkeeping, differing mainly in what they ask the
// model, with three extras: mode "search" forces that ONE request to carry a
// live web search, whatever the composer's globe is set to (see runStream
// below); modes "compare" and "discuss" are different further — their picks
// only SEED the side window with their ask and never stream on the pick (the
// model must wait for the user's next send in that window, and for "compare"
// sendToSide forces the search fields onto that chat's first real request;
// "discuss" needs no such flag — the globe keeps deciding). The mode rides
// through picker → keyboard pick → diveToSlot.
type DiveMode = "deep" | "kid" | "define" | "search" | "compare" | "discuss";

// The two guard notes an ask gets when it cannot open the chooser, per mode.
const guardNotes: Record<DiveMode, { streaming: string; noChat: string }> = {
  deep: {
    streaming: "A reply is still streaming — deep dive once it finishes.",
    noChat: "Open a chat first — a deep dive is kept inside a chat.",
  },
  kid: {
    streaming: "A reply is still streaming — ask for the simpler one once it finishes.",
    noChat: "Open a chat first — the explanation is kept inside a chat.",
  },
  define: {
    streaming: "A reply is still streaming — ask for the definition once it finishes.",
    noChat: "Open a chat first — a definition is kept inside a chat.",
  },
  search: {
    streaming: "A reply is still streaming — check the web once it finishes.",
    noChat: "Open a chat first — a web check is kept inside a chat.",
  },
  compare: {
    streaming: "A reply is still streaming — set up the comparison once it finishes.",
    noChat: "Open a chat first — a comparison is kept inside a chat.",
  },
  discuss: {
    streaming: "A reply is still streaming — set up the discussion once it finishes.",
    noChat: "Open a chat first — a discussion is kept inside a chat.",
  },
};

// The proxy marks reasoning deltas with this NUL byte (see app/api/chat); it
// is never part of model text, so it only drives the waiting indicator.
const thinkingMarker = "\u0000";

// The proxy's second marker: one \x01 byte yielded as soon as the upstream
// stream proves a web search actually ran (tool_result event or a prompt-
// token jump in the usage chunk, see app/api/chat). Also never model text:
// it stamps the reply bubble with the searched chip instead.
const searchMarker = "\u0001";

// Shared empty message list: the scroll effects below key on a window's
// messages value, and a fresh [] literal would change that value on every
// render, so an empty window must keep this one identity.
const noMessages: MessageType[] = [];

// The WIRE trim: storage and the UI keep the WHOLE thread (browsing a long
// chat stays perfect), but every request ships a trimmed copy — an unbounded
// history eventually 400s "prompt too long" on fixed-context servers, and
// because the failed user turn stays in state every later send overflows
// too, bricking the chat; other servers truncate silently and answer with
// amnesia. trimForWire runs ONLY on the copy handed to fetch inside runStream
// — it never touches stored state. Rules, all cheap and predictable:
// - The newest message (the turn being asked — dive asks included) is NEVER
//   dropped: a lone over-budget turn rides as-is, so the user's own text is
//   never silently clipped (their question would change) and the server's
//   error surfaces instead.
// - Older turns drop from the OLDEST end until the rest fits the budget.
// - Only the most recent image-bearing turn keeps its `images` on the wire —
//   old pictures re-sent forever are the dominant overflow (see README: a
//   1024px JPEG is tens of KB of base64). A question about an older picture
//   keeps its text but loses the picture: an accepted trade-off.
// - Each KEPT image is charged `wireImageCharAllowance` budget-characters,
//   not its base64 length: the vision encoder's cost is nowhere near chars/
//   3.5, and the raw URL length would make one picture eat the whole budget.
// - Whenever turns drop, a system note at the front says the history was cut
//   (the model must not answer with amnesia about context it cannot see), and
//   it doubles as the prompt's first message — after a head-drop a bare
//   assistant turn up front is what some strict chat templates reject. The
//   route later puts its own search-note BEFORE this one; two system
//   messages read fine on llama-family templates.
// - The budget counts CONTENT characters, a number sized through CHARS_PER_TOKEN
//   (lib/llm.ts — the same estimate app/api/chat uses for its searched-evidence
//   threshold);
//   the default sits at ~12k ≈ half of the 4096-token context Ollama and
//   llama.cpp default to, leaving the other half for the reply. Settings
//   moves it (see `contextBudget` state + `loadContextBudget` below).
// - NEVER mutate: the incoming message objects ARE the ones `chats` state
//   holds and the persist effect writes to data/storage/, so dropping an
//   image means a SHALLOW COPY. Short chats ride untouched (same array).
const wireImageCharAllowance = 8000;

const trimNote: MessageType = {
  role: "system",
  content:
    "Earlier turns of this conversation were trimmed away to fit the model's context window — only the messages below are shown, and nothing before them can be recalled. Never mention this trimming; if the answer depends on a cut turn, say you cannot see it instead of guessing.",
};

const trimForWire = (messages: MessageType[], budget: number): MessageType[] => {
  if (messages.length === 0) return messages;
  // The newest image-bearing message is the only one whose pictures ride.
  let lastImage = -1;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].images?.length) {
      lastImage = i;
      break;
    }
  }
  // Cost of message i ON THE WIRE: its text plus, only for the newest
  // image-bearing one, a flat allowance per picture.
  const cost = (i: number) =>
    messages[i].content.length +
    (i === lastImage ? (messages[i].images?.length ?? 0) * wireImageCharAllowance : 0);
  // App-error bubbles are the failure channel, never model context: state
  // keeps them (their window still shows what failed) but they must not be
  // replayed upstream as `system` instructions forever.
  const isWireOut = (i: number) =>
    i !== messages.length - 1 &&
    messages[i].role === "system" &&
    messages[i].content.startsWith("⚠");
  // Walk newest → oldest while the budget holds (reserving the note's own
  // cost, since dropping TURNS at all adds it). The newest turn always
  // rides even over budget.
  let used = 0;
  let from = messages.length; // first kept index; everything older is dropped
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (isWireOut(i)) continue;
    const c = cost(i);
    if (i === messages.length - 1 || used + c <= budget - trimNote.content.length) {
      used += c;
      from = i;
    } else {
      break; // a contiguous tail: once one turn misses, the older ones do
    }
  }
  // Nothing dropped (turns, error bubbles or older pictures) → ride the exact
  // same array: the common short-chat path pays nothing extra.
  const olderPictures = messages.some((m, i) => (m.images?.length ?? 0) > 0 && i !== lastImage);
  const errorBubbles = messages.some((m, i) => isWireOut(i));
  if (from === 0 && !olderPictures && !errorBubbles) return messages;
  // The note only speaks when ACTUAL turns fell out (a pure error-bubble
  // drop changes nothing the model could have remembered).
  const lostTurns = messages.some((m, i) => i < from && !isWireOut(i));
  const kept: MessageType[] = [];
  if (lostTurns) kept.push(trimNote);
  for (let i = from; i < messages.length; i += 1) {
    if (isWireOut(i)) continue;
    const m = messages[i];
    if (m.images?.length && i !== lastImage) {
      // Shallow copy WITHOUT the images field — never mutate the shared
      // state object (that would rewrite the saved chat file too).
      const { images: _dropped, ...plain } = m;
      kept.push(plain);
    } else {
      kept.push(m);
    }
  }
  return kept;
};

// Cadence for runStream's batched streaming commits: text deltas wait this
// long (ms) before they are committed to `chats`; see the loop's comments.
const commitEveryMs = 100;

// The minimum span, in ms, between the first and the last visible character of
// a reply before runStream reports a tok/s readout. Measured over a few
// milliseconds the number is pure chunk-boundary noise (one delta in 8ms reads
// as 400 tok/s), and commits land every commitEveryMs, so this floor guarantees
// the first figure shown comes from a real sample. A reply whose text arrives
// inside the floor — one buffered burst, or a couple of tokens — shows no
// readout at all, which is the honest answer.
const speedMinMs = 200;

export default function Chat() {
  const [baseUrl, setBaseUrl] = useState<string>(DEFAULT_BASE_URL);
  const [model, setModel] = useState<string | null>(null);
  const [models, setModels] = useState<string[]>([]);
  // Chat text size (Settings slider): a multiplier of the stylesheet default,
  // written to the page as --chat-scale on the root element so .messages in
  // globals.css can scale the chat text (and only the chat text) with it.
  const [fontScale, setFontScale] = useState(FONT_SCALE_DEFAULT);
  // Thinking mode (the lightbulb beside every send button): asking for it is
  // what makes reasoning models reason. Global, like the model and base URL,
  // so all three bulbs always agree and the click of any one of them flips
  // the whole app.
  const [thinkMode, setThinkMode] = useState(THINKING_DEFAULT);
  // Web search mode (the globe right of the + control): global like the rest
  // of the config so all three composers always agree and one click flips the
  // app; remembered across launches. Default off — searching fetches the live
  // web, so it is an opt-in (see app/api/chat for the wire knob).
  const [webSearch, setWebSearch] = useState(WEB_SEARCH_DEFAULT);
  // Colour scheme (Settings picker): the id of a scheme from lib/themes.ts.
  // Like the rest of the config it is global and remembered across launches;
  // the effect below writes its custom properties onto the root element, so
  // every --var in globals.css ( Settings modal included) repaints to it.
  const [theme, setTheme] = useState(THEME_DEFAULT);
  // Connections (the Settings "Connection" panel): named base URLs, each with
  // its OWN API key, for the several machines the user connects to. Switching
  // is one click and each server keeps its own key, so nothing is copy/pasted
  // between them. The active one's baseUrl+apiKey are mirrored into the baseUrl
  // and apiKey state below so the whole downstream path (proxy requests, run
  // Stream, Test connection, model loading) stays exactly as it was.
  const [connections, setConnections] = useState<Connection[]>([]);
  const [activeConnectionId, setActiveConnectionId] = useState<string>("");
  // API key (the active connection's): for OpenAI-compatible servers that
  // demand one. Mirrored from the active Connection so the proxy routes can
  // keep requests header-free when it is empty (see app/api/chat + models).
  const [apiKey, setApiKey] = useState("");
  // Context budget (the Settings context slider): the character cap trimForWire
  // puts on each REQUEST. Like the rest of the config it is global and
  // remembered across launches; the FULL thread always stays in state and on
  // disk, only the wire copy is cut.
  const [contextBudget, setContextBudget] = useState(CONTEXT_BUDGET_DEFAULT);
  const [chats, setChats] = useState<Chat[]>([]);
  const [activeChatId, setActiveChatId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  // 0 = main composer, 1/2 = side composer (slot + 1): which textarea gets the
  // accent "focused" border — the last one the user typed in.
  const [focusedComposer, setFocusedComposer] = useState<number | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  // Whether the model is currently streaming reasoning deltas: that's what
  // makes the waiting reply bubble show "Thinking..." instead of dots.
  const [thinking, setThinking] = useState(false);
  const [connected, setConnected] = useState<"ok" | "err" | null>(null);
  const [testing, setTesting] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // Right-click menu over any chat window (null = closed); slot is the window
  // it was opened in (1 = main, 2/3 = side windows) and decides where Paste
  // lands and how a deep dive is filed — plus the reason a clipboard action
  // was blocked by the browser.
  const [contextMenu, setContextMenu] = useState<{ slot: number; x: number; y: number; text: string } | null>(null);
  const [menuNote, setMenuNote] = useState<string | null>(null);
  // Draft text per side composer (window 2 and 3): each side window has its
  // own message box so the dive reply can be discussed there.
  const [sideDrafts, setSideDrafts] = useState<string[]>(["", ""]);

  // Staged attachment files per composer: main + the two side drafts.
  const [attachments, setAttachments] = useState<File[]>([]);
  const [sideAttachments, setSideAttachments] = useState<File[][]>([[], []]);
  // Open deep-dive chooser (see WindowPicker + the keyboard listener below):
  // the text to send, plus note = feedback shown after an unselectable key,
  // plus from = the window the right-click came from (1 = main, 2/3 = side
  // windows; a dive started from a side window also carries that window's
  // own thread as context).
  const [picker, setPicker] = useState<{ text: string; note: string | null; from: number; mode: DiveMode } | null>(null);
  // Chat currently streaming: decides which window's last bubble gets the
  // waiting/"Thinking…" flags while the reply hasn't started (deep dives
  // stream in a side window, not the main one).
  const [streamingChatId, setStreamingChatId] = useState<string | null>(null);
  // Whether the load below has filled the chat list in yet: until it has, the
  // persist effect must not post a list that could erase chat files.
  const [loaded, setLoaded] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // The AbortController of the reply currently in flight (null otherwise):
  // runStream assigns it the moment a reply starts, and the ⏹ control in
  // every composer plus the Esc listener call abort() through this ref — the
  // only handle on the controller that lives inside runStream's closure.
  const abortRef = useRef<AbortController | null>(null);

  // Which top-level chat groups have unsaved changes (dirtyRef) and which
  // top-level chats were deleted since the last save (removedRef). Every
  // mutation site below marks the PARENT group id (a dive's changes live in its
  // parent's file), and the persist effect sends only those, so a turn costs
  // O(one chat) instead of re-uploading every picture in history. The load
  // effect marks nothing, so simply opening the app saves nothing at all.
  const dirtyRef = useRef<Set<string>>(new Set());
  const removedRef = useRef<Set<string>>(new Set());
  // Always-current copy of `chats` for the unload handler below (its effect is
  // keyed only on `loaded`, so it must not read the `chats` from its own closure).
  const chatsRef = useRef<Chat[]>(chats);



  // Hand the chat list to the server, which stores it as files under
  // data/storage/ (one file per top-level chat, plus its deep dives).
  const pushChats = (list: Chat[]) =>
    fetch("/api/chats", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chats: list }),
    });

  // Send only the touched groups (each parent + all its dives) plus the top-level
  // chats to delete. Resolves true when the server accepted the write; false on
  // any network/HTTP failure, which is what lets the effect retry the ids.
  const postGroups = (groups: Chat[][], removed: string[]): Promise<boolean> =>
    fetch("/api/chats/save", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ groups, removed }),
    })
      .then((res) => res.ok)
      .catch(() => false);


  // Union of two chat lists by id, keeping whichever copy has more messages:
  // used when chats saved in localStorage meet chats already on disk.
  const mergeChats = (a: Chat[], b: Chat[]): Chat[] => {
    const byId = new Map<string, Chat>();
    for (const c of [...a, ...b]) {
      const kept = byId.get(c.id);
      if (!kept || c.messages.length > kept.messages.length) byId.set(c.id, c);
    }
    return [...byId.values()].sort((x, y) => y.createdAt - x.createdAt);
  };

  // Load saved config on mount. Chats now come from the server's data/storage
  // files; chats still sitting under the old localStorage key are written into
  // those files once and the key is dropped, so this migration never repeats.
  useEffect(() => {
    const loadedConnections = loadConnections();
    setConnections(loadedConnections);
    const savedActive = loadActiveConnection();
    const activeConn =
      loadedConnections.find((c) => c.id === savedActive) ?? loadedConnections[0];
    if (activeConn) {
      setActiveConnectionId(activeConn.id);
      setBaseUrl(activeConn.baseUrl);
      setApiKey(activeConn.apiKey);
    }
    setModel(loadModel());
    setFontScale(loadFontScale());
    setThinkMode(loadThinking());
    setTheme(loadTheme());
    setWebSearch(loadWebSearch());
    setContextBudget(loadContextBudget());

    const legacy = loadLegacyChats();
    fetch("/api/chats")
      .then(async (res) => {
        const data = (await res.json()) as { chats?: Chat[] };
        const merged = mergeChats(data.chats ?? [], legacy);
        setChats(merged);
        setLoaded(true);
        if (legacy.length === 0) return;
        // Forget the localStorage copy only once the server has accepted the
        // migrated chats, so a failed write cannot lose them.
        pushChats(merged)
          .then(async (res) => {
            const ok = ((await res.json()) as { ok?: boolean }).ok === true;
            if (ok) clearLegacyChats();
          })
          .catch(() => undefined);
      })
      .catch(() => {
        // The folder could not be read: keep whatever localStorage had in
        // memory and stay unloaded, so nothing is posted that could delete
        // the chat files.
        setChats(legacy);
      });
  }, []);

  // Persist ONLY what changed. This effect used to POST the whole chat list on
  // every identity change of `chats`, which meant re-serializing and re-uploading
  // every base64 picture in history on every send — and re-uploading the entire
  // corpus once on every page load (because the load effect flips `loaded`). Now
  // the mutation sites record the touched parent-group ids and deleted chat ids
  // into the refs above, and this effect sends just those, so a turn costs
  // O(one chat) no matter how large the history grows. The load effect marks
  // nothing, so opening the app now saves nothing.
  //
  // It still bails on `!loaded || isStreaming` and keeps `isStreaming` in its
  // deps: while a reply streams the flag is true, so no POST fires even though
  // the streaming chat is marked dirty many times; when runStream's `finally`
  // flips it back (finished, failed, or stopped — all commit their final text
  // before the flip), the accumulated dirty groups are sent exactly ONCE per
  // reply, carrying every streamed token. The normal path still never saves while
  // streaming; but a close or reload mid-reply is caught by the keepalive
  // backstop below, which best-effort saves what streamed so far (a group whose
  // request is too big for the browser's keepalive budget is dropped, losing the
  // half reply as before).
  //
  // The refs are cleared optimistically before the fetch so a save in flight
  // cannot double-send its own groups; on failure the ids go back so the next
  // change retries them. A dirty group is only sent while it still contains its
  // top-level chat, so a chat deleted between marking and saving is dropped.
  useEffect(() => {
    if (!loaded || isStreaming) return;
    const dirtyIds = [...dirtyRef.current];
    const removedIds = [...removedRef.current];
    const groups = dirtyIds
      .map((pid) => chats.filter((c) => c.id === pid || c.parentChatId === pid))
      .filter((group) => group.some((c) => !c.parentChatId));
    if (!groups.length && !removedIds.length) return;
    for (const id of dirtyIds) dirtyRef.current.delete(id);
    for (const id of removedIds) removedRef.current.delete(id);
    void postGroups(groups, removedIds).then((ok) => {
      if (ok) return;
      for (const id of dirtyIds) dirtyRef.current.add(id);
      for (const id of removedIds) removedRef.current.add(id);
    });
  }, [chats, loaded, isStreaming]);

  // Keep the latest chat list reachable from the unload handler below.
  useEffect(() => {
    chatsRef.current = chats;
  });

  // Session-boundary backstop. Dirty-tracking no longer self-heals the way the
  // old "always save everything" path did, so this flushes any changes still
  // waiting when the tab is hidden or closed (e.g. those marked while a reply was
  // streaming) — turning a quick close from "dropped" into "saved". Best-effort:
  // keepalive lets the request outlive unload, and it is only a net, not the
  // per-turn save path.
  useEffect(() => {
    const flushPending = () => {
      if (!loaded) return;
      const dirtyIds = [...dirtyRef.current];
      const removedIds = [...removedRef.current];
      const groups = dirtyIds
        .map((pid) => chatsRef.current.filter((c) => c.id === pid || c.parentChatId === pid))
        .filter((group) => group.some((c) => !c.parentChatId));
      if (!groups.length && !removedIds.length) return;
      void fetch("/api/chats/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ groups, removed: removedIds }),
        keepalive: true,
      }).catch(() => undefined);
    };
    window.addEventListener("pagehide", flushPending);
    return () => window.removeEventListener("pagehide", flushPending);
  }, [loaded]);

  useEffect(() => {
    saveConnections(connections);
  }, [connections]);
  useEffect(() => {
    if (model) saveModel(model);
  }, [model]);
  useEffect(() => {
    saveFontScale(fontScale);
  }, [fontScale]);
  useEffect(() => {
    saveThinking(thinkMode);
  }, [thinkMode]);
  useEffect(() => {
    saveWebSearch(webSearch);
  }, [webSearch]);
  useEffect(() => {
    saveTheme(theme);
  }, [theme]);
  useEffect(() => {
    saveActiveConnection(activeConnectionId);
  }, [activeConnectionId]);
  useEffect(() => {
    saveContextBudget(contextBudget);
  }, [contextBudget]);
  // The slider's value reaches the page as a CSS custom property: React's
  // style attribute is typed without custom properties, so it is set on the
  // root element here and `.messages` in globals.css scales bubbles with it.
  useEffect(() => {
    document.documentElement.style.setProperty(
      "--chat-scale",
      String(fontScale),
    );
  }, [fontScale]);
  // Same route as the slider for the colour scheme: the chosen scheme is a
  // map of custom properties, written over globals.css's :root defaults so
  // the whole page repaints to it (THEME_DEFAULT just restates those, so the
  // choice stays visible even before this effect runs).
  useEffect(() => {
    for (const [name, value] of Object.entries(schemeVars(theme))) {
      document.documentElement.style.setProperty(name, value);
    }
  }, [theme]);

  // ONE code path for both the model listing below and the Test button, so
  // they can never disagree about what the active server offers (the same
  // pattern the llm-connection-manager plugin uses). Reports the proxy's own
  // ok flag too, so Test can tell "unreachable" from "reachable but listed
  // nothing". Must be declared ABOVE the listing effect: its dependency array
  // is evaluated during render, before a const declared later would exist.
  const fetchModels = useCallback(async (url: string, key: string) => {
    const res = await fetch("/api/models", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ baseUrl: url, apiKey: key || undefined }),
    });
    const data = (await res.json().catch(() => null)) as { models?: string[] } | null;
    return { ok: res.ok, models: data?.models ?? [] };
  }, []);

  // Fetch the model list whenever the base URL or the API key change — a
  // server that wants a key answers /v1/models 401 without one, so the
  // listing has to be re-paid after the key is entered.
  useEffect(() => {
    let cancelled = false;
    setModels([]);

    fetchModels(baseUrl, apiKey)
      .then(({ models: listed }) => {
        if (!cancelled) setModels(listed);
      })
      .catch(() => {
        if (!cancelled) setModels([]);
      });

    return () => {
      cancelled = true;
    };
  }, [baseUrl, apiKey, fetchModels]);

  const activeChat = chats.find((c) => c.id === activeChatId) ?? null;
  const messages = activeChat?.messages ?? noMessages;

  // Deep dives live inside the chat they were started from (they carry their
  // parent's id and their side-window slot), so the sidebar lists only the
  // top-level chats and this chat's side windows are read back from the saved
  // chats — reopen the chat later and the dives are exactly where left off.
  const sidebarChats = chats.filter((c) => !c.parentChatId);
  const sideWindows = [0, 1].map((slot) =>
    chats.find(
      (c) => c.parentChatId === activeChatId && c.sideSlot === slot,
    )?.id ?? null,
  );
  // Each side window's own messages: a streaming reply replaces only that
  // window's chat object in `chats`, so the other window's messages array
  // keeps its identity. The scroll effects key on these per window.
  const sideMessages = [0, 1].map((slot) =>
    chats.find(
      (c) => c.parentChatId === activeChatId && c.sideSlot === slot,
    )?.messages ?? noMessages,
  );

  // Scroll to the bottom whenever messages change.
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Save the SELECTED connection in one action: write the name, base URL and
  // API key currently in the fields straight into that entry of the list, and
  // mirror the pair into the baseUrl/apiKey state the rest of the app sends to
  // the proxy. The name is required (a blank name is ignored, the field stays
  // filled with the connection's current name). A blank URL keeps the existing
  // one; a blank key means "none". If somehow no active entry exists (fresh app,
  // user hit Save before any Add), create one so the values still land.
  const handleSaveConnection = useCallback((name: string, url: string, key: string) => {
    const trimmedName = name.trim();
    if (!trimmedName) return;
    const target = connections.find((c) => c.id === activeConnectionId);
    // Resolve the effective URL ONCE so the live mirror and the saved entry
    // can never disagree: this same value feeds setBaseUrl AND the entry below.
    // (Splitting them was a real trap: defaulting only the mirror let a field
    // blanked mid-rename reset the live app to localhost while the entry kept
    // its real URL — SettingsModal's mirror effect then repainted the field
    // with the default, and the next Save baked localhost into the saved list.)
    // `||` on target?.baseUrl also defaults it when a hand-edited saved entry
    // somehow holds an empty URL, so baseUrl state can never end up empty.
    const next = url.trim() || target?.baseUrl || DEFAULT_BASE_URL;
    setBaseUrl(next);
    setApiKey(key);
    if (target) {
      setConnections(
        connections.map(
          (c) =>
            c.id === activeConnectionId ? { ...c, name: trimmedName, baseUrl: next, apiKey: key } : c,
        ),
      );
    } else {
      const created = { id: crypto.randomUUID(), name: trimmedName, baseUrl: next, apiKey: key };
      setConnections([...connections, created]);
      setActiveConnectionId(created.id);
    }
  }, [connections, activeConnectionId]);

  const handleModelChange = useCallback((next: string) => {
    setModel(next);
    saveModel(next);
  }, []);

  // Keep the selected model valid for the server currently connected. `model`
  // is one GLOBAL choice (STORAGE_KEYS.model, see lib/llm.ts), so pointing the
  // app at another machine — or that machine swapping which model it has loaded
  // (PolyStrata can change between installed models while running) — leaves it
  // holding an id this server does not serve: the Settings dropdown then shows
  // nothing matched and the top-right chip says "Connected" to a model that isn't
  // there, while sends go to that dead id. Once the active connection's list
  // arrives, if the current choice is NOT in it, jump to the first model the
  // server actually offers (the same one the dropdown would default to) and save
  // it, so chip, dropdown and requests agree again. A valid choice is left
  // untouched, and a server that returns NO list leaves the choice alone, so a
  // hand-typed id (models.length === 0) survives and the fetch's own
  // setModels([]) never clears the selection.
  useEffect(() => {
    if (models.length === 0) return;
    if (model !== null && models.includes(model)) return;
    handleModelChange(models[0]);
  }, [models, model, handleModelChange]);

  // Fast switch: repoint the whole app at another saved connection in one click.
  // Its baseUrl and key become the active pair; every other connection keeps its
  // own key untouched, so nothing is copy/pasted between machines.
  const handleSwitchConnection = useCallback((id: string) => {
    const target = connections.find((c) => c.id === id);
    if (!target) return;
    setActiveConnectionId(id);
    setBaseUrl(target.baseUrl);
    setApiKey(target.apiKey);
  }, [connections]);

  // Add a NEW connection from the name/URL/key currently in the fields and make
  // it active. The name is required — a blank name is ignored (no nameless
  // connections). The previously active connection keeps its OWN saved values
  // untouched, so Add never overwrites a machine you already added.
  const handleAddConnection = useCallback((name: string, url: string, key: string) => {
    const trimmedName = name.trim();
    if (!trimmedName) return;
    const baseUrl = url.trim() || DEFAULT_BASE_URL;
    const created = { id: crypto.randomUUID(), name: trimmedName, baseUrl, apiKey: key };
    setConnections([...connections, created]);
    setActiveConnectionId(created.id);
    setBaseUrl(created.baseUrl);
    setApiKey(created.apiKey);
  }, [connections]);

  // Forget a connection (drop its saved URL+key). If it was the active one, fall
  // back to whatever connection remains so the app always has one pointed at.
  const handleDeleteConnection = useCallback((id: string) => {
    const rest = connections.filter((c) => c.id !== id);
    if (rest.length === connections.length) return;
    setConnections(rest);
    if (id === activeConnectionId) {
      const nextActive = rest[0];
      setActiveConnectionId(nextActive ? nextActive.id : "");
      setBaseUrl(nextActive ? nextActive.baseUrl : DEFAULT_BASE_URL);
      setApiKey(nextActive ? nextActive.apiKey : "");
    }
  }, [connections, activeConnectionId]);

  // The slider already lands inside the allowed range, but clamp anyway so a
  // dragged value or a hand-edited localStorage key cannot skew the layout.
  const handleFontScaleChange = useCallback((scale: number) => {
    setFontScale(clampFontScale(scale));
  }, []);

  // The context slider reports thousands of characters; clamp so a dragged
  // value or a hand-edited localStorage key can never push an absurd budget
  // (below it, every send would trim to nothing; above it, no local server
  // could ever fit the request anyway).
  const handleContextBudgetChange = useCallback((chars: number) => {
    setContextBudget(clampContextBudget(chars));
  }, []);

  const handleTest = useCallback(async () => {
    setTesting(true);
    try {
      const { ok, models: listed } = await fetchModels(baseUrl, apiKey);
      setConnected(ok ? "ok" : "err");
      // A successful Test hands the dropdown the list the server just gave —
      // the same fetchModels path the URL-change effect uses, so pressing Test
      // also repairs a dropdown left empty by a failed or transient listing
      // fetch. A failed Test leaves the list alone: the connection is broken,
      // and wiping it would only lose the last good one.
      if (ok) setModels(listed);
    } catch {
      setConnected("err");
    } finally {
      setTesting(false);
    }
  }, [baseUrl, apiKey, fetchModels]);

  const handleNewChat = useCallback(() => {
    setActiveChatId(null);
  }, []);

  const handleSelectChat = useCallback((id: string) => {
    // Side drafts and staged files belong to the chat you were on: leave for
    // another chat and its dive windows would show (and send into) THAT chat,
    // so switching clears them. Re-clicking the already-active chat keeps the
    // in-flight drafts, and only a real switch re-sets the arrays, so the
    // effects keyed on sideDrafts don't churn pointlessly.
    if (activeChatId !== id) {
      setSideDrafts(["", ""]);
      setSideAttachments([[], []]);
    }
    setActiveChatId(id);
  }, [activeChatId]);

  // Deleting a chat also drops the deep dives inside it: they are hidden from
  // the sidebar, so nothing else could ever reach (or save space for) them.
  const handleDeleteChat = useCallback((id: string) => {
    setChats((prev) =>
      prev.filter((c) => c.id !== id && c.parentChatId !== id),
    );
    // A top-level chat lives in its own file (dives included), so deleting it is
    // a file removal, not a rewrite — record it in removedRef and let the save
    // route unlink exactly that file. Its dives vanish with it, never listed.
    removedRef.current.add(id);
    setActiveChatId((prev) => (prev === id ? null : prev));
    // The dives of the chat you were reading are gone, so the drafts staged
    // in their side windows are orphaned: clear them too. Only for the
    // ACTIVE chat — after a switch clears, drafts can only belong to the
    // active chat, so deleting another chat must not wipe the drafts of the
    // dive windows you are looking at.
    if (activeChatId === id) {
      setSideDrafts(["", ""]);
      setSideAttachments([[], []]);
    }
  }, [activeChatId]);

  const handleClearChat = useCallback(() => {
    if (!activeChatId) return;
    setChats((prev) =>
      prev.map((c) => (c.id === activeChatId ? { ...c, messages: [] } : c)),
    );
    dirtyRef.current.add(activeChatId);
  }, [activeChatId]);

  // Stream one assistant reply for `chatId`. `upcomingMessages` ends with the
  // new user turn; the empty assistant placeholder is appended below and its
  // content is replaced by the streamed deltas. Shared by the composer send
  // (main window) and deep dives (side windows). `forceSearch` is for the
  // "Check the web for current info" dive: it asks THIS request for a live web
  // search without touching the globe's toggled state, so the next turn is
  // unaffected and the dive itself is the only searched one. The request's
  // COPY of `upcomingMessages` is trimmed to the `contextBudget` (Settings)
  // by trimForWire — state and disk keep the full thread either way.
  const runStream = useCallback(async (chatId: string, upcomingMessages: MessageType[], forceSearch = false) => {
    setIsStreaming(true);
    setStreamingChatId(chatId);
    setConnected(null);
    setThinking(false);

    // Placeholder for the streaming assistant reply: while its content is still
    // empty, Message renders the waiting indicator inside this bubble.
    const assistantMessage: MessageType = { role: "assistant", content: "", ...(model ? { model } : {}) };
    setChats((prev) =>
      prev.map((c) =>
        c.id === chatId
          ? { ...c, messages: [...c.messages, assistantMessage] }
          : c,
      ),
    );

    // The AbortController of THIS reply's stream: the ⏹ control in every
    // composer and the Esc listener call abort() through abortRef. The signal
    // rides fetch so a Stop even before the first byte — e.g. while a
    // reasoning model ponders — cancels the request itself, and `await fetch`
    // then rejects with replyAbort.signal.aborted already true.
    const replyAbort = new AbortController();
    abortRef.current = replyAbort;

    // The stream's accumulators and flush() sit ABOVE the try so the catch
    // can reach them: a Stop aborts the read, the loop jumps to the catch,
    // and the partial reply has to be committed from there — same batch
    // discipline as the loop's final flush below (everything lands before
    // `finally` flips isStreaming, so the chats-save effect still posts
    // exactly once per reply, partial text included).
    // A state commit per chunk used to re-render the bubble and make
    // react-markdown re-parse the WHOLE accumulated reply every time —
    // work growing quadratically with reply length. Commits are batched:
    // deltas accumulate locally (the markers are single raw bytes, so
    // TextDecoder's streaming mode never splits one: it only holds back
    // incomplete multibyte sequences, and neither marker is ever model
    // text — stripping each delta is as correct as re-scanning the whole
    // buffer; the seen* latches below replay that scan's stickiness on
    // every commit so the Thinking indicator and searched chip cannot
    // drop mid-stream). `setThinking` is committed at the same cadence:
    // its old guard fired on every chunk (hasMarker was sticky), and
    // ANY Chat state change re-renders every plain Markdown component,
    // so throttling only setChats would have changed nothing visible.
    // Indicator transitions (first Thinking seen, first visible text,
    // first searched marker) still commit right away, so nothing lags;
    // only plain text growth waits for commitEveryMs.
    let visible = "";
    let seenThinking = false;
    let seenSearch = false;
    // What the last commit already carried, so a commit is skipped when
    // nothing changed and the message object identity stays intact.
    let pushed = "";
    let pushedThinking = false;
    let pushedSearch = false;
    // Streaming speed of THIS reply, in estimated tokens/second: the text that
    // has arrived, counted through CHARS_PER_TOKEN, over the time BETWEEN the
    // first and the last visible character — so neither the wait for the
    // server's first byte, nor a reasoning model's long "Thinking…" phase, nor
    // the tail between the last token and the stream's [DONE] is charged to the
    // reply's speed (all three are server overhead, not decoding). Cumulative
    // (all the text ÷ all its time) rather than the last chunk's gap, which is
    // what keeps the readout from jittering at every commit. A server that
    // buffers its whole answer into one burst has no interval to measure, so it
    // reads as "nothing to report" rather than inventing a figure.
    let firstTextAt = 0;
    let lastTextAt = 0;
    let speed = 0;

    // One commit: replace the streaming bubble with all text received so
    // far and merge the latched flags; the thinking flag is Chat-level
    // state (it drives the waiting indicator on that bubble), not part
    // of the message, so it rides the same flush.
    const flush = () => {
      // The speed readout rides the SAME commit as the text — no separate
      // state, no extra render — so the last flush of a reply is what leaves its
      // average stamped on the bubble, and it reaches disk through the one POST.
      const elapsed = lastTextAt - firstTextAt;
      if (elapsed >= speedMinMs) {
        speed = (visible.length / CHARS_PER_TOKEN) / (elapsed / 1000);
      }
      pushed = visible;
      pushedSearch = seenSearch;
      setChats((prev) =>
        prev.map((c) =>
          c.id === chatId
            ? {
                ...c,
                messages: c.messages.map((m, i) =>
                  i === c.messages.length - 1
                    ? {
                        ...m,
                        content: visible,
                        ...(seenSearch ? { searched: true } : {}),
                        ...(speed > 0 ? { speed } : {}),
                      }
                    : m,
                ),
              }
            : c,
        ),
      );
      const wantedThinking = seenThinking && visible === "";
      if (wantedThinking !== pushedThinking) {
        setThinking(wantedThinking);
        pushedThinking = wantedThinking;
      }
    };

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // A Stop click aborts the fetch and the body read at once.
        signal: replyAbort.signal,
        body: JSON.stringify({
          // The trimmed COPY of the thread goes on the wire (see trimForWire)
          // — `upcomingMessages` itself, which is also what state keeps,
          // rides untouched. Long chats therefore stay browsable in full and
          // a send that no local server can fit never bricks the chat.
          messages: trimForWire(upcomingMessages, contextBudget),
          baseUrl,
          model: model || undefined,
          // The lightbulb: ask the server to reason (or explicitly not to).
          thinking: thinkMode,
          // The globe: ask the server to answer with a live web search. Only
          // true means anything — off keeps the plain wire shape. forceSearch
          // (the "Check the web" dive) turns it on for this one request only;
          // the globe's own state, and the user's next turn, stay as they are.
          webSearch: forceSearch || webSearch,
          // The Settings API key: only sent when one was saved; the proxy
          // turns it into a Bearer Authorization header upstream.
          apiKey: apiKey || undefined,
        }),
      });

      if (!res.ok || !res.body) {
        const errorText = await res.text().catch(() => "");
        throw new Error(errorText || `Request failed (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();

      let lastCommit = performance.now();

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const delta = decoder.decode(value, { stream: true });
        if (delta.includes(thinkingMarker)) seenThinking = true;
        if (delta.includes(searchMarker)) seenSearch = true;
        const beforeText = visible.length;
        visible += delta.replaceAll(thinkingMarker, "").replaceAll(searchMarker, "");
        // Both ends of the speed clock come from VISIBLE text: reasoning deltas
        // arrive as markers and are stripped above, so a thinking model's whole
        // "Thinking…" phase never enters the measurement.
        if (visible.length > beforeText) {
          if (firstTextAt === 0) firstTextAt = performance.now();
          lastTextAt = performance.now();
        }

        const textGrew = visible.length > pushed.length;
        const searchFlipped = seenSearch && !pushedSearch;
        const thinkingChanged = (seenThinking && visible === "") !== pushedThinking;
        if (!textGrew && !searchFlipped && !thinkingChanged) continue;
        const immediate = thinkingChanged || searchFlipped || pushed === "";
        if (immediate || performance.now() - lastCommit >= commitEveryMs) {
          flush();
          lastCommit = performance.now();
        }
      }

      // Guaranteed final commit at loop exit — inside the try, BEFORE
      // `finally` flips `isStreaming`: both state changes then land in one
      // batch, and the chats-save effect (which bails while streaming)
      // posts exactly ONCE per reply, carrying the full text. A flush after
      // the flip would first POST a truncated reply and break that contract.
      flush();
    } catch (err) {
      // Stop lands here: aborting mid-body rejects the pending read with a
      // browser-dependent error, and aborting before the headers arrive
      // rejects the fetch itself — so the message text is never inspected,
      // `replyAbort.signal.aborted` alone tells a user's Stop from a real
      // failure.
      if (replyAbort.signal.aborted) {
        // Commit what streamed so far, then stamp the bubble: the partial
        // text keeps its place in the chat (it rides later requests as
        // ordinary history — "keep the useful half") with a "⏹ stopped"
        // chip instead of an error. Nothing streamed yet (Stop during
        // "Thinking…" or before the first byte) drops the empty
        // placeholder instead, leaving the chat on the user's own turn
        // rather than a bubble that only says "stopped". No ⚠ error
        // bubble either way — the user chose to stop. Both commits sit
        // here, before `finally` flips isStreaming, so the chats-save
        // effect still posts exactly once per reply (one-POST contract).
        if (visible !== "") {
          flush();
          setChats((prev) =>
            prev.map((c) =>
              c.id === chatId
                ? {
                    ...c,
                    messages: c.messages.map((m, i) =>
                      i === c.messages.length - 1 ? { ...m, stopped: true } : m,
                    ),
                  }
                : c,
            ),
          );
        } else {
          setChats((prev) =>
            prev.map((c) =>
              c.id !== chatId ? c : { ...c, messages: c.messages.slice(0, -1) },
            ),
          );
        }
      } else {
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
      }
    } finally {
      // The stream is over either way — a later Stop click must find no
      // controller to abort (the button is disabled while not streaming
      // anyway, but keep the ref honest).
      if (abortRef.current === replyAbort) abortRef.current = null;
      setThinking(false);
      setIsStreaming(false);
      setStreamingChatId(null);
      inputRef.current?.focus();
    }
  }, [baseUrl, model, thinkMode, webSearch, apiKey, contextBudget]);

  const sendMessage = useCallback(async () => {
    const text = input.trim();
    if ((!text && !attachments.length) || isStreaming || picker !== null) return;

    let chatId = activeChatId;
    if (!chatId) {
      const newChat: Chat = {
        id: crypto.randomUUID(),
        title: (text || (attachments[0]?.name ?? "")).slice(0, 40),
        messages: [],
        createdAt: Date.now(),
      };
      setChats((prev) => [newChat, ...prev]);
      setActiveChatId(newChat.id);
      chatId = newChat.id;
    }

    const parts = await attachParts(attachments);
    const userMessage: MessageType = { role: "user", content: text + parts.text };
    if (parts.images.length) userMessage.images = parts.images;
    const currentMessages = chats.find((c) => c.id === chatId)?.messages ?? [];
    const upcomingMessages = [...currentMessages, userMessage];

    // Record the user message (and set the title from the first message).
    setChats((prev) =>
      prev.map((c) =>
        c.id === chatId
          ? {
              ...c,
              messages: upcomingMessages,
              title: c.messages.length === 0 ? (text || (attachments[0]?.name ?? "")).slice(0, 40) : c.title,
            }
          : c,
      ),
    );
    // Mark this top-level chat's group dirty now (before runStream flips
    // isStreaming). The mark rides into the same batch as the streamed commits,
    // so nothing is posted mid-reply; when the reply ends the effect sends it
    // once. We deliberately did NOT mark the bare new chat above, so creating a
    // chat uploads nothing until its first real message exists.
    dirtyRef.current.add(chatId);

    setInput("");
    setAttachments([]);
    await runStream(chatId, upcomingMessages);
  }, [input, attachments, isStreaming, picker, chats, activeChatId, baseUrl, model, runStream]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Keystrokes reach the textarea only when it already has focus, so a
    // keydown is the app's own "user is composing" signal — that drives the
    // accent border via a class (see globals.css). DOM :focus churns while
    // the right-click menu is used, so it can't drive the border.
    setFocusedComposer(0);
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  // Fit the composer box exactly to its current text. A textarea's intrinsic
  // box is the UA 2-row minimum, which shows a phantom blank line under a
  // single line of text; pinning to 0px first makes scrollHeight measure the
  // CONTENT (padding + lines), independent of the previous box. +2 adds the
  // borders since the stylesheet uses border-box. Chrome also lays a EMPTY
  // textarea's placeholder text out inside the box, so a placeholder that
  // wraps adds its wrapped lines to the measurement: the main composer's
  // placeholder wraps to two lines, the side ones to one, which made the
  // empty composers unequal heights. Clear the attribute for the
  // measurement and restore it — all synchronous, so nothing repaints
  // placeholder-less.
  const resizeComposer = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    const ph = el.getAttribute("placeholder");
    if (ph !== null) el.removeAttribute("placeholder");
    el.style.height = "0px";
    // Roominess factor: the user asked for +50%, then +25% more on top, so
    // every composer shows 1.875x the height its exact text needs (empty =
    // ~85px). The stylesheet's max-height moves in step (375px), so long
    // drafts keep the same text capacity — the box is just never tight.
    const fit = Math.min((Math.max(el.scrollHeight, 22) + 2) * 1.875, 375);
    // Staged attachment chips float in the bottom-left corner, so each file
    // reserves 30px (chip + gap) at the box's bottom, keeping them off the
    // draft text. Counted from the DOM (composer-inner hosts the chips) so
    // this holds for all three composers without extra plumbing.
    const chips = el.parentElement?.querySelectorAll(".attach-chip").length ?? 0;
    const roomy = Math.min(fit + chips * 30, 375);
    if (ph !== null) el.setAttribute("placeholder", ph);
    el.style.height = `${Math.round(roomy)}px`;
  };

  // Re-fit the composer box after its text changes (Paste sets the value
  // without a user `change` event). Effects run after React has flushed the
  // new textarea content, so scrollHeight measurements here are accurate.
  useEffect(() => {
    resizeComposer(inputRef.current);
  }, [input, attachments]);

  const autoResize = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    resizeComposer(e.target);
    setInput(e.target.value);
  };

  // Right-click menu for the chat windows. The browser's own menu is suppressed
  // because this app has its own (Copy / Paste). Side windows get the same
  // menu: the window carrying the event's data-slot is the side one.
  const handleContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    // Copy is based on the highlighted (selected) text: if the user drag-selected
    // part of a message, that selection is what Copy should put on the clipboard.
    // With no selection, fall back to the whole bubble under the cursor.
    const selected = document.getSelection()?.toString() ?? "";
    // Which window was clicked (main has no data-slot → 1).
    const win = e.currentTarget?.closest(".main") as HTMLElement | null;
    setContextMenu({
      slot: Number(win?.dataset.slot ?? 1),
      x: e.clientX,
      y: e.clientY,
      text: selected !== "" ? selected : bubbleText(bubbleAt(e.clientX, e.clientY, win)),
    });
    setMenuNote(null);
  };

  // The bubble the right-click landed on in that window, or the last one when
  // it landed on padding or a gap. Copy puts that text on the clipboard.
  const bubbleAt = (x: number, y: number, win: HTMLElement | null) => {
    if (!win) return null;
    const bubbles = win.querySelectorAll(".bubble");
    let last: HTMLElement | null = null;
    for (let i = 0; i < bubbles.length; i++) {
      const bubble = bubbles[i] as HTMLElement;
      last = bubble;
      const box = bubble.getBoundingClientRect();
      if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom) return bubble;
    }
    return last;
  };

  // What a bubble contributes to Copy and to a filed dive: the ANSWER only. The
  // footnote lines (🌐 searched, ⏹ stopped, the tok/s readout) are metadata
  // ABOUT the reply, and reading the whole bubble's innerText hands them to the
  // clipboard — and to the model, as part of a dive ask. An assistant bubble
  // nests its text in Markdown's own `.markdown` element; a user bubble has none
  // and keeps its plain text (attached-picture alt text included, as before).
  const bubbleText = (bubble: HTMLElement | null) =>
    bubble?.querySelector<HTMLElement>(".markdown")?.innerText ?? bubble?.innerText ?? "";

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
        if (contextMenu.slot === 1) {
          // Append like Ctrl+V at the caret: never invent a separator newline.
          setInput((inputRef.current?.value ?? "") + text);
          // The Paste button click moved DOM focus off the composer (React 19
          // unfocuses clicked buttons). Restore focus so the typing flow keeps
          // working; the border stays put because it is class-driven.
          inputRef.current?.focus();
        } else {
          // Right-clicked in a side window: paste into THAT window's composer.
          // Set the DOM value directly (the re-render's matching value prop is
          // then a no-op), and mirror it into sideDrafts so the send button and
          // sendToSide see the same draft.
          const slotIndex = contextMenu.slot - 2;
          const textarea = document.querySelector(
            `.windows [data-slot="${contextMenu.slot}"] .composer textarea`,
          ) as HTMLTextAreaElement | null;
          if (!textarea) return;
          textarea.value += text;
          setSideDrafts((prev) =>
            prev.map((d, i) => (i === slotIndex ? textarea.value : d)),
          );
          textarea.focus();
        }
      })
      .catch(() => setMenuNote("This page cannot read the clipboard — press Ctrl+V in the box instead."));
  }, [contextMenu, isStreaming, sideDrafts]);

  const handleMenuDismiss = useCallback(() => {
    setContextMenu(null);
    setMenuNote(null);
    // The dismissing click also blurs the composer's DOM focus — restore it.
    inputRef.current?.focus();
  }, []);

  // "Deep dive", "Explain this like I'm 10", "Define this", "Check the web
  // for current info", "Compare to" and "Discuss this" from the right-click
  // menu: all six stash the highlighted text and open the window chooser
  // (WindowPicker overlay + the keyboard listener below). All six are filed
  // inside a chat and pushed into a side window, so the guards are shared and
  // only the `mode` they carry differs — it decides which request the pick
  // eventually builds (and for "search", whether that request also forces a
  // live web search; "compare" and "discuss" instead only SEED the window and
  // wait — see deepDiveToSlot). Any window can start one, main or side, and
  // the chooser always offers only the two side windows (2/3); `from` records
  // where the right-click came from so the listener can carry a side
  // window's thread along.
  const openChooser = useCallback(
    (mode: DiveMode) => {
      if (!contextMenu) return;
      const text = contextMenu.text.trim();
      if (!text) {
        setContextMenu(null);
        return;
      }
      if (isStreaming) {
        setMenuNote(guardNotes[mode].streaming);
        return;
      }
      // All six are filed inside the chat you are reading, so there has to be
      // one.
      if (!activeChatId) {
        setMenuNote(guardNotes[mode].noChat);
        return;
      }
      setContextMenu(null);
      setPicker({ text, note: null, from: contextMenu.slot, mode });
    },
    [activeChatId, contextMenu, isStreaming],
  );

  const handleDeepDive = useCallback(() => openChooser("deep"), [openChooser]);
  const handleExplainKid = useCallback(() => openChooser("kid"), [openChooser]);
  const handleDefineThis = useCallback(() => openChooser("define"), [openChooser]);
  const handleCheckWeb = useCallback(() => openChooser("search"), [openChooser]);
  const handleCompareTo = useCallback(() => openChooser("compare"), [openChooser]);
  const handleDiscuss = useCallback(() => openChooser("discuss"), [openChooser]);

  // Fire what the chooser picked into this chat's side window slotIndex 0/1
  // (windows 2 and 3) and save it as a child of the chat it came from: a fresh
  // chat carrying the context messages and the ask (mode "deep" explores the
  // chosen text in depth, mode "kid" retells it for a 10-year-old, mode
  // "define" gives the meaning of a word or phrase, mode "search" has the
  // server look the newest information up on the live web, mode "compare"
  // lines it up against the user's NEXT message in that window, and mode
  // "discuss" opens a back-and-forth discussion the user's NEXT message in
  // that window starts. The first four stream right away; "compare" and
  // "discuss" only seed the window and WAIT, so the model never answers
  // before that next send exists — sendToSide below then streams that first
  // real request, with web-search fields forced on for "compare" only
  // (that is why a compare chat carries comparePending; a discussion
  // follows the composer's globe as the user left it). context defaults to
  // the open chat's messages; a side-window dive passes the window's own
  // thread as well so the model sees the text it dives into (unused by
  // "compare" and "discuss", which never fire a request here). A slot that
  // already holds one is replaced outright — the superseded chat is
  // deleted, because it was only reachable from that slot.
  const deepDiveToSlot = useCallback(
    (
      slotIndex: number,
      text: string,
      context: MessageType[] = activeChat?.messages ?? [],
      mode: DiveMode = "deep",
    ) => {
      if (isStreaming) return;
      // The dive is filed under the chat you are reading, so there must be one
      // (right-clicking a chat that has no messages leaves nothing to dive into).
      const parentId = activeChatId;
      if (!parentId) return;
      // The six asks share everything else: only what they tell the model to
      // do with the quoted text, how the filed chat is titled, and — for
      // "search" only — whether the request here also forces a live web
      // search. "compare" and "discuss" seed the ask below but stream
      // nothing: the model gets it only together with the user's next send
      // in that window.
      const ask =
        mode === "search"
          ? `Check the live web for the most recent information about the part of the conversation above quoted below:\n\n> ${text}\n\nA web-search tool is switched on for this request, so use it now: search for the quoted text together with the topic of this chat, read what comes back, and answer only from those results — name each source and its date. Use the conversation above to work out which meaning of the quoted text you are searching for, and keep this chat's context in the answer: say plainly where the fresh results confirm or change what is already said here. If the search brings nothing useful or did not run at all, say that instead of answering from memory. Keep the whole answer under ${searchWordLimit} words.`
          : mode === "define"
          ? `Define the word or phrase quoted below, as it is used in the conversation above:\n\n> ${text}\n\nGive its core meaning in a couple of plain sentences first, then say how it is being used here in this chat. Add one short example sentence that shows the word in use, and if it has a nearby meaning that could be confused with this one, tell the two apart in a line. Keep the whole answer under ${defineWordLimit} words.`
          : mode === "kid"
          ? `A 10-year-old is asking you to explain the part of the conversation above, quoted below, in a way they can follow:\n\n> ${text}\n\nSay it again in plain, everyday words a child could understand: short sentences, no jargon, no short forms or names they have not met in this chat (say what something does instead of naming it), one small example or something they can picture, and only what they need to follow it. If a word has to stay technical, say what it means in the same breath. Be friendly and concrete, never a lecture that drifts away from this chat. Keep the whole answer under ${kidWordLimit} words.`
          : mode === "compare"
          ? `Compare the highlighted text quoted below:\n\n> ${text}\n\nto the text brought by my next message, which follows below. First say plainly what each of the two is, then set out the pros and cons of EACH side — what it does well and where it falls short — point by point, and finish by saying which suits which use. If you need more facts about either side to make the comparison fair, a web-search tool is switched on for this request: use it, and name what you used. Keep the whole comparison under ${compareWordLimit} words.`
          : mode === "discuss"
          ? `Let's discuss the text quoted below:\n\n> ${text}\n\nWe'll hold a back-and-forth discussion of it: I will start it with my question or thoughts about the quoted text, in the message that follows below, and you answer after that — so reply to what I raise there rather than to this opener on its own. Keep the exchange conversational — answer what I bring up, add any angle I missed or say where you see it differently, and leave room for my next turn. Keep the whole answer under ${discussWordLimit} words.`
          : `Deep dive into the part of the conversation above quoted below:\n\n> ${text}\n\nExplain it in more depth — what it means, its background, why it matters in this conversation — always tying the explanation back to the context of this chat. Keep the whole answer under ${diveWordLimit} words.`;
      const diveRequest: MessageType = { role: "user", content: ask };
      const newChat: Chat = {
        id: crypto.randomUUID(),
        title:
          mode === "search"
            ? `Check the web: ${text.slice(0, 40)}`
            : mode === "define"
            ? `Define: ${text.slice(0, 40)}`
            : mode === "kid"
            ? `Explain like I'm 10: ${text.slice(0, 40)}`
            : mode === "compare"
            ? `Compare to: ${text.slice(0, 40)}`
            : mode === "discuss"
            ? `Discuss: ${text.slice(0, 40)}`
            : `Deep dive: ${text.slice(0, 40)}`,
        parentChatId: parentId,
        sideSlot: slotIndex,
        // The dive request itself is a message so the side window shows what was
        // asked, while the fetch additionally carries the context messages.
        messages: [diveRequest],
        createdAt: Date.now(),
        // Compare-to dives only: this chat is SEEDED with its ask but never
        // asked yet, so its first real request (the user's comparison text
        // arriving through sendToSide) carries the web-search fields; absent
        // on every other chat — including the "discuss" seed, whose first
        // real request follows the composer's globe as the user left it.
        comparePending: mode === "compare" ? true : undefined,
      };
      // Replace this parent's occupant of the slot (its earlier dive): dropped
      // from the saved chats entirely, so nothing invisible piles up.
      setChats((prev) => [
        newChat,
        ...prev.filter(
          (c) =>
            !(c.parentChatId === parentId && c.sideSlot === slotIndex),
        ),
      ]);
      // Dives live inside the PARENT's file, so the parent group is what needs
      // rewriting — the new dive rides along, and the dive this slot previously
      // held is simply gone from `chats` and so from the rewritten file (no
      // separate removal). Marked once here; runStream's streamed marks (if this
      // mode streams) land in the same batch and are still one POST at the end.
      dirtyRef.current.add(parentId);
      // A replaced slot starts with a clean draft.
      setSideDrafts((prev) => prev.map((d, i) => (i === slotIndex ? "" : d)));
      // "Compare to" and "Discuss this" are the dives that do NOT stream on
      // the pick: the side window simply shows the ask and WAITS, because the
      // model must not answer until the user has sent their text there — the
      // comparison text to compare against, or the question/thoughts that
      // open the discussion. That send (sendToSide) fires the request, with
      // web search forced on for the compare chat only, thanks to its
      // comparePending flag. Nothing is streaming, so the user can type
      // right away, and the main window stays untouched.
      if (mode === "compare" || mode === "discuss") return;
      // "Check the web" is the one streamed dive that forces the search fields
      // onto this request (and carries the proxy's search note), so the answer
      // really is researched even when the composer's globe sits off.
      void runStream(newChat.id, [...context, diveRequest], mode === "search");
    },
    [chats, activeChatId, isStreaming, runStream],
  );

  // Send the side composer's draft into the chat that owns this slot (window
  // slot+2): appends the user turn, clears the draft, streams the reply into
  // that window. The dive chat is already seeded, so no title logic here.
  const sendToSide = useCallback(async (slot: number, chatId: string) => {
    if (isStreaming) return;
    const text = (sideDrafts[slot] ?? "").trim();
    const files = sideAttachments[slot];
    if (!text && !files.length) return;
    const chat = chats.find((c) => c.id === chatId);
    if (!chat) return;
    const parts = await attachParts(files);
    const userMessage: MessageType = { role: "user", content: text + parts.text };
    if (parts.images.length) userMessage.images = parts.images;
    const upcomingMessages = [...chat.messages, userMessage];
    setChats((prev) =>
      prev.map((c) => (c.id === chatId ? { ...c, messages: upcomingMessages } : c)),
    );
    // A side-window chat is a dive: its reply is stored inside the PARENT's
    // file, so mark the parent group dirty (fall back to chatId if no parent id).
    dirtyRef.current.add(chat.parentChatId ?? chatId);
    setSideDrafts((prev) => prev.map((d, i) => (i === slot ? "" : d)));
    setSideAttachments((prev) => prev.map((a, i) => (i === slot ? [] : a)));
    // A dive started by "Compare to" was only SEEDED (deepDiveToSlot streams
    // nothing for it), so the chat holds just its ask until the comparison
    // text arrives HERE: force web search on for that one request — the ask
    // says the model may need facts on either side — whatever the globe says.
    // Once the chat has more than the seed, follow-up turns behave like the
    // other dives: the globe decides. A "discuss" seed reaches this same
    // branch but carries no comparePending, so its opener streams with
    // whatever the globe was left set to.
    void runStream(chatId, upcomingMessages, chat.comparePending === true && chat.messages.length === 1);
  }, [sideDrafts, sideAttachments, isStreaming, chats, runStream]);

  // The chooser is picked by keyboard on the document, not the textarea:
  // while the chooser is open the composer is disabled so keys never type.
  useEffect(() => {
    if (!picker) return;
    const { text, from, mode } = picker;
    let handled = false;
    const onKey = (e: KeyboardEvent) => {
      // Alt+2/§ etc. must not pick — and their browser default stays alone.
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // A plain keystroke never types into a composer while the chooser is
      // open, and the pick's own digit is the dangerous case: the state
      // flush re-enables AND re-focuses the textarea mid-keystroke — before
      // the character's default action lands — and a textarea some browsers
      // never blur on `disabled` still holds its caret even at keydown.
      // Cancelling the keypress here is what keeps 1/2/3 out of the draft.
      e.preventDefault();
      // Key repeat fires several events before the state flush removes the
      // listener; only the first one picks.
      if (handled || e.repeat) return;
      if (e.key === "Escape") {
        setPicker(null);
        return;
      }
      if (e.key === "1") {
        setPicker((prev) =>
          prev ? { ...prev, note: "1 is the current chat — it can't be replaced. Press 2 or 3, or Esc." } : null,
        );
        return;
      }
      const slot = e.key === "2" ? 0 : e.key === "3" ? 1 : -1;
      if (slot < 0) return;
      handled = true;
      setPicker(null);
      // Dives are offered from any window but only push into 2/3. If the
      // right-click came from a side window, carry that window's own thread
      // (read BEFORE setChats, so pressing the same number as the source
      // still dives deeper into a window that replaces itself).
      const source = from > 1
        ? chats.find((c) => c.parentChatId === activeChatId && c.sideSlot === from - 2)
        : null;
      void deepDiveToSlot(slot, text, [...(activeChat?.messages ?? []), ...(source?.messages ?? [])], mode);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [picker, chats, activeChatId, activeChat, deepDiveToSlot]);

  // While the chooser is open the composer is disabled, so focus cannot stay
  // (a disabled textarea refuses focus()). Re-focus once it closes — pick or
  // Esc; effects run after the re-render flushed, so it is enabled by then.
  useEffect(() => {
    if (!picker) inputRef.current?.focus();
  }, [picker]);

  // Esc also stops a streaming reply. It must be a document-level listener
  // (the same shape as the picker's): while a reply streams the composer
  // textarea is `disabled`, so its own keydown handler never hears anything.
  // The two listeners never coexist — the picker only opens while nothing
  // streams, and picking starts streaming with the picker already closed.
  // Kept on isStreaming, so the listener exists exactly while a reply is in
  // flight; abort() is what runStream's catch turns into the partial commit
  // plus the "stopped" chip. Nothing is preventDefault-ed: Escape has no
  // typing default to swallow, and Settings still closes only by its ✕, so
  // Esc while Settings is open up stops the reply — accepted, documented.
  useEffect(() => {
    if (!isStreaming) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      abortRef.current?.abort();
    };
    document.addEventListener("keydown", onEsc);
    return () => document.removeEventListener("keydown", onEsc);
  }, [isStreaming]);

  // Scroll each side window to its newest message, like main does with
  // messagesEndRef — each .messages' last child is a scroll marker div. One
  // effect per window, keyed on THAT window's messages: watching `chats`
  // instead re-ran for every window on every streamed token, which dragged
  // the idle windows to the bottom and trapped their scroll.
  useEffect(() => {
    document.querySelector(`.windows [data-slot="2"] .messages`)?.lastElementChild?.scrollIntoView({behavior: "smooth"});
  }, [sideMessages[0]]);

  useEffect(() => {
    document.querySelector(`.windows [data-slot="3"] .messages`)?.lastElementChild?.scrollIntoView({behavior: "smooth"});
  }, [sideMessages[1]]);

  // Fit the side composer boxes to their text too. The main textarea gets a
  // fit pass on mount (its [input] effect), but a side textarea only resizes
  // from its onChange, so a never-typed side box keeps the UA 2-row intrinsic
  // height — taller than the fitted main box, so the three composers lined up
  // at different heights. Deps: each window's own messages (a dive mounting
  // into a slot remounts its textarea at UA height and needs the fit pass)
  // plus sideDrafts (Paste refits; a repeat fit is idempotent anyway)
  // plus sideAttachments (staging a file adds chips, whose reserved bottom
  // room needs a refit even though the draft text did not change).
  useEffect(() => {
    for (const slotNum of [2, 3]) {
      resizeComposer(
        document.querySelector(
          `.windows [data-slot="${slotNum}"] .composer textarea`,
        ) as HTMLTextAreaElement | null,
      );
    }
  }, [sideDrafts, sideAttachments, sideMessages[0], sideMessages[1]]);

  // The lightbulb that sits just before every send button. One function (not a
  // shared fragment) so each composer renders its own element: clicking it
  // flips the app-wide thinking mode, which runStream carries to the server.
  // The on/off look is CSS (.think-btn.on), and the title is what says it back
  // to the user, since the icon alone cannot show which of the two it is.
  const thinkButton = (
    <button
      className={thinkMode ? "think-btn on" : "think-btn"}
      onClick={() => setThinkMode((v) => !v)}
      title={thinkMode ? "Thinking is on — click to turn it off" : "Thinking is off — click to turn it on"}
      aria-label="Toggle thinking mode"
    >
      {thinkButtonLabel}
    </button>
  );

  // The globe that sits just right of the "+" control. Built next to the
  // thinkButton above, the same way: clicking any copy flips the app-wide
  // web search mode, which runStream carries to the server; the on/off look
  // is CSS (.web-btn.on — the ACCENT globe, the same ink .think-btn.on now
  // wears, so the two lit toggles read as one family), and the title is what
  // says the state back to the user.
  const webButton = (
    <button
      className={webSearch ? "web-btn on" : "web-btn"}
      onClick={() => setWebSearch((v) => !v)}
      title={webSearch ? "Web search is on — click to turn it off" : "Web search is off — click to turn it on"}
      aria-label="Toggle web search"
    >
      {webButtonLabel}
    </button>
  );

  // The ⏹ stop square, built ONCE like the bulb and the globe and rendered in
  // all three composers' action rows: exactly one stream can run at a time
  // (every send path guards on isStreaming), so any copy clicks the same
  // AbortController runStream parked in abortRef. It occupies its slot in the
  // row ALWAYS but is enabled only while a reply streams — the exact mirror of
  // the send pill, which is enabled only while none does — so the measured
  // geometry (bulb, stop, pill) never jumps. Esc is the keyboard twin; see the
  // document listener below, needed because the composer textarea is `disabled`
  // mid-reply and its own onKeyDown never fires. Clicking Stop commits what
  // streamed and runStream's finally re-focuses the composer, so typing the
  // next ask starts right away.
  const stopButton = (
    <button
      className="stop-btn"
      onClick={() => abortRef.current?.abort()}
      onDoubleClick={(e) => e.stopPropagation()}
      disabled={!isStreaming}
      title="Stop this reply — the text written so far is kept"
      aria-label="Stop the streaming reply"
    >
      {stopButtonLabel}
    </button>
  );

  // A side window for one slot: always rendered so each slot keeps its exact
  // third of .windows (the chooser's 1/2/3 line up with the slots), showing
  // the slot's chat messages — nothing visible when the slot is empty.
  const sideWindow = (chatId: string | null, slot: number) => {
    const msgs = chatId ? (chats.find((c) => c.id === chatId)?.messages ?? []) : [];
    return (
      <div
        className="main"
        data-slot={`${slot + 2}`}
        key={slot}
        onContextMenu={handleContextMenu}
      >
        <div className="messages">
          {msgs.map((m, i) => (
            <Message
              key={i}
              message={m}
              waiting={isStreaming && streamingChatId === chatId && i === msgs.length - 1}
              thinking={isStreaming && thinking && streamingChatId === chatId && i === msgs.length - 1}
            />
          ))}
          {/* Scroll marker, like messagesEndRef in the main window. */}
          <div />
        </div>

        {/* Side windows with a chat get their own message box + send button so
            the dive reply can be replied to and discussed in this window.
            Empty slots stay blank (just the third's space for the chooser). */}
        {chatId ? (
          <div className="composer">
            <div className="composer-inner">
              {sideAttachments[slot].length ? (
                <div className="attach-chips">
                  {sideAttachments[slot].map((f, i) => (
                    <div
                      key={i}
                      className="attach-chip"
                      onClick={() =>
                        setSideAttachments((prev) =>
                          prev.map((a, j) => (j === slot ? a.filter((_, k) => k !== i) : a)),
                        )
                      }
                    >
                      {f.name} · {sizeLabel(f.size)}
                    </div>
                  ))}
                </div>
              ) : null}
              <textarea
                className={focusedComposer === slot + 1 ? "focused" : undefined}
                placeholder="Reply in this window… (Enter to send)"
                value={sideDrafts[slot]}
                onChange={(e) => {
                  resizeComposer(e.target);
                  setSideDrafts((prev) =>
                    prev.map((d, i) => (i === slot ? e.target.value : d)),
                  );
                }}
                onKeyDown={(e) => {
                  setFocusedComposer(slot + 1);
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    sendToSide(slot, chatId);
                  }
                }}
                disabled={isStreaming || picker !== null}
              />
              <div className="composer-actions">
                {thinkButton}
                {stopButton}
                <button
                  className="send-btn"
                  onClick={() => sendToSide(slot, chatId)}
                  disabled={
                    isStreaming || picker !== null || (!sideDrafts[slot].trim() && !sideAttachments[slot].length)
                  }
                  aria-label="Send message in this window"
                >
                  {sendButtonLabel}
                </button>
              </div>
              <div className="attach-btn">
                <svg className="attach-ico" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M8 2V14M2 8H14" /></svg>
                <input
                  type="file"
                  className="attach-input"
                  aria-label="Attach files to this window"
                  onChange={(e) =>
                    setSideAttachments((prev) =>
                      prev.map((a, i) => (i === slot ? mergeFiles(a, e.target.files) : a)),
                    )
                  }
                />
              </div>
              {/* Web search toggle, right of the + (globals.css places the
                  square at left 54px — the + box plus its 10px gap). */}
              {webButton}
            </div>
          </div>
        ) : null}
      </div>
    );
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
        <span className="title">CHATBOT_NEXT</span>
        <span className="version">{appVersion}</span>
        <div className="spacer" />
        {/* Connected-model chip, left of the ⚙. It has a FIXED width so a long
            HF-style name (e.g. bartowski/FrogNano-4B-2609-GGUF) clips with an
            ellipsis instead of pushing the ⚙ around; the whole name is the
            mouseover tooltip. The chip is always there, so the top bar never
            jumps as the model changes or goes unset. */}
        <span className="conn-chip" title={model ?? undefined}>
          {model ? `Connected: ${model}` : "Not connected"}
        </span>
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
          chats={sidebarChats}
          activeChatId={activeChatId}
          onSelect={handleSelectChat}
          onNew={handleNewChat}
          onDelete={handleDeleteChat}
        />

        {/* Holds chat windows side by side; each .main is 1/3 of this
            container. --chat-scale is the Settings slider's chat text size,
            read by .messages in globals.css. */}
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
                    waiting={isStreaming && streamingChatId === activeChatId && i === messages.length - 1}
                    thinking={isStreaming && thinking && streamingChatId === activeChatId && i === messages.length - 1}
                  />
                ))}
                <div ref={messagesEndRef} />
              </div>
            )}

            <div className="composer">
              <div className="composer-inner">
                {attachments.length ? (
                  <div className="attach-chips">
                    {attachments.map((f, i) => (
                      <div
                        key={i}
                        className="attach-chip"
                        onClick={() => setAttachments((prev) => prev.filter((_, j) => j !== i))}
                      >
                        {f.name} · {sizeLabel(f.size)}
                      </div>
                    ))}
                  </div>
                ) : null}
                <textarea
                  ref={inputRef}
                  className={focusedComposer === 0 ? "focused" : undefined}
                  placeholder="Send a message… (Enter to send, Shift+Enter for newline)"
                  value={input}
                  onChange={autoResize}
                  onKeyDown={handleKeyDown}
                  disabled={isStreaming || picker !== null}
                />
                <div className="composer-actions">
                  {thinkButton}
                  {stopButton}
                  <button
                    className="send-btn"
                    onClick={sendMessage}
                    disabled={isStreaming || picker !== null || (!input.trim() && !attachments.length)}
                    aria-label="Send"
                  >
                    {sendButtonLabel}
                  </button>
                </div>
                <div className="attach-btn">
                  <svg className="attach-ico" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M8 2V14M2 8H14" /></svg>
                  <input
                    type="file"
                    className="attach-input"
                    aria-label="Attach files to this chat"
                    onChange={(e) => setAttachments((prev) => mergeFiles(prev, e.target.files))}
                  />
                </div>
                {/* Web search toggle, right of the + (globals.css places the
                    square at left 54px — the + box plus its 10px gap). */}
                {webButton}
              </div>
            </div>
          </div>

          {/* Side (deep-dive) windows: always rendered so each slot keeps its
              exact third of .windows; empty slots show nothing. */}
          {sideWindows.map((chatId, slot) => sideWindow(chatId, slot))}

          {/* Deep-dive chooser: numbers 1/2/3 over the thirds plus the pick
              instruction, while the user has neither chosen nor Esc-cancelled. */}
          <WindowPicker picker={picker} />
        </div>
      </div>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        baseUrl={baseUrl}
        apiKey={apiKey}
        connectionName={connections.find((c) => c.id === activeConnectionId)?.name ?? ""}
        onSaveConnection={handleSaveConnection}
        connections={connections}
        activeConnectionId={activeConnectionId}
        onSwitchConnection={handleSwitchConnection}
        onAddConnection={handleAddConnection}
        onDeleteConnection={handleDeleteConnection}
        model={model ?? ""}
        models={models}
        onModelChange={handleModelChange}
        fontScale={fontScale}
        onFontScaleChange={handleFontScaleChange}
        contextBudget={contextBudget}
        onContextBudgetChange={handleContextBudgetChange}
        theme={theme}
        onThemeChange={setTheme}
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
        onDeepDive={handleDeepDive}
        onExplainKid={handleExplainKid}
        onDefineThis={handleDefineThis}
        onCheckWeb={handleCheckWeb}
        onCompareTo={handleCompareTo}
        onDiscuss={handleDiscuss}
        onDismiss={handleMenuDismiss}
      />
    </div>
  );
}
