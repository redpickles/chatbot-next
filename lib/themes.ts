// GUI colour schemes, selectable in the Settings modal.
//
// A scheme is nothing but the CSS custom properties globals.css reads: the
// chosen scheme's map is written onto the root element by a Chat.tsx effect,
// so switching themes repaints the whole app (Settings modal included) and
// needs no stylesheet work at all. The :root block in globals.css stays the
// fallback: it matches THEME_DEFAULT below, so the page paints right even
// before the effect has run.
//
// Every scheme obeys the reading rules the stylesheet leans on: --text keeps
// a strong contrast on --bg, --muted stays legible, --border reads as a line
// on both --bg and --panel, --user-bubble stands apart from --panel and --bg
// yet still holds --text, and --accent is paired with --on-accent — the ink
// .btn and .new-chat-btn paint over the accent, so it is white on dark
// accents and a dark ink on bright signature accents (Dracula purple, the
// Material cyan, the Slack cyan, the Modern cyan, the Monokai orange...).
// --lit was the lit thinking-bulb's ink (near-white on the dark schemes, deep
// on the light ones) but is currently UNUSED: the user made the ON bulb match
// the ON web-search globe, so .think-btn.on paints --accent exactly like .web-btn.on
// does. The var is kept in all 20 scheme maps so the palettes and the Settings
// picker stay untouched, ready if a separate lit-bulb ink is wanted again. --ok
// and --danger follow the same light/dark logic.
//
// Persistence: the chosen id lives in localStorage under chatbox.theme;
// anything unknown or absent means THEME_DEFAULT.

import { STORAGE_KEYS } from "@/lib/llm";

export const THEME_DEFAULT = "next";

export interface Scheme {
  id: string;
  // Shown in the Settings picker (and its heading).
  name: string;
  // Custom property name (leading -- included) -> value; the whole scheme is
  // just this map, written onto the root element for the page and, scoped to
  // one preview cell, used as that cell's look.
  vars: Record<string, string>;
}

export const SCHEMES: Scheme[] = [
  {
    id: "next",
    name: "Next Default",
    vars: {
      "--bg": "#0f1115",
      "--panel": "#171a21",
      "--panel-2": "#1e222b",
      "--border": "#262b36",
      "--text": "#e6e8ec",
      "--muted": "#8a919c",
      "--accent": "#5b8cff",
      "--accent-hover": "#6f9bff",
      "--user-bubble": "#2a3f70",
      "--danger": "#ff6b6b",
      "--ok": "#37c57d",
      "--lit": "#ffffff",
      "--on-accent": "#ffffff",
    },
  },
  {
    id: "dark-plus",
    name: "Dark Plus",
    vars: {
      "--bg": "#1e1e1e",
      "--panel": "#252526",
      "--panel-2": "#2d2d2f",
      "--border": "#434346",
      "--text": "#d8d8d8",
      "--muted": "#9b9b9f",
      "--accent": "#007acc",
      "--accent-hover": "#2b8bd1",
      "--user-bubble": "#1d3c5e",
      "--danger": "#ef6862",
      "--ok": "#4eb96e",
      "--lit": "#ffffff",
      "--on-accent": "#ffffff",
    },
  },
  {
    id: "modern-dark",
    name: "Modern Dark",
    vars: {
      "--bg": "#1f1f21",
      "--panel": "#272729",
      "--panel-2": "#303033",
      "--border": "#4d4d51",
      "--text": "#e2e2e6",
      "--muted": "#9da0a8",
      "--accent": "#4cc2ff",
      "--accent-hover": "#74d3ff",
      "--user-bubble": "#24333d",
      "--danger": "#ff706d",
      "--ok": "#3fbe6f",
      "--lit": "#ffffff",
      "--on-accent": "#10212a",
    },
  },
  {
    id: "light-plus",
    name: "Light Plus",
    vars: {
      "--bg": "#fcfcfd",
      "--panel": "#f3f4f6",
      "--panel-2": "#e9ebef",
      "--border": "#d3d7dc",
      "--text": "#1f2329",
      "--muted": "#5d646e",
      "--accent": "#0066cc",
      "--accent-hover": "#2b7fd6",
      "--user-bubble": "#dbe6f5",
      "--danger": "#c23a3c",
      "--ok": "#1c7d45",
      "--lit": "#12161c",
      "--on-accent": "#ffffff",
    },
  },
  {
    id: "visual-studio",
    name: "Visual Studio",
    vars: {
      "--bg": "#fbfbfc",
      "--panel": "#f1f2f5",
      "--panel-2": "#e7e9ee",
      "--border": "#d1d5db",
      "--text": "#22252a",
      "--muted": "#5f6670",
      "--accent": "#004e9e",
      "--accent-hover": "#0066cc",
      "--user-bubble": "#dce7f5",
      "--danger": "#b12929",
      "--ok": "#21733e",
      "--lit": "#0f1317",
      "--on-accent": "#ffffff",
    },
  },
  {
    id: "nebula-pandas",
    name: "Nebula Pandas",
    vars: {
      "--bg": "#1f2330",
      "--panel": "#27273a",
      "--panel-2": "#353551",
      "--border": "#47476b",
      "--text": "#fcf6ff",
      "--muted": "#919cb9",
      "--accent": "#24e8d8",
      "--accent-hover": "#56f0e0",
      "--user-bubble": "#3b3a5e",
      "--danger": "#f36f98",
      "--ok": "#97ee91",
      "--lit": "#fdfbff",
      "--on-accent": "#1f2330",
    },
  },
  {
    id: "matrix",
    name: "Matrix Theme",
    vars: {
      "--bg": "#0b0d0b",
      "--panel": "#141914",
      "--panel-2": "#1c231c",
      "--border": "#2f3a2f",
      "--text": "#3fcf3f",
      "--muted": "#7f9f7f",
      "--accent": "#00cc00",
      "--accent-hover": "#54d454",
      "--user-bubble": "#123518",
      "--danger": "#e8604e",
      "--ok": "#9ae07a",
      "--lit": "#dffce2",
      "--on-accent": "#0a140a",
    },
  },
  {
    id: "monokai-pro",
    name: "Monokai Pro",
    vars: {
      "--bg": "#363437",
      "--panel": "#3e3b3f",
      "--panel-2": "#49454a",
      "--border": "#5c575e",
      "--text": "#f2eee8",
      "--muted": "#a09b97",
      "--accent": "#f09043",
      "--accent-hover": "#f6ab61",
      "--user-bubble": "#46414c",
      "--danger": "#f06a72",
      "--ok": "#7caf68",
      "--lit": "#fffdf9",
      "--on-accent": "#332f31",
    },
  },
  {
    id: "monokai",
    name: "Monokai",
    vars: {
      "--bg": "#27292a",
      "--panel": "#2f3131",
      "--panel-2": "#383b3a",
      "--border": "#4b4e4d",
      "--text": "#f2f3ef",
      "--muted": "#a3a7a4",
      "--accent": "#a45ed5",
      "--accent-hover": "#b97ce8",
      "--user-bubble": "#2f3e40",
      "--danger": "#f75f5f",
      "--ok": "#87b94f",
      "--lit": "#ffffff",
      "--on-accent": "#ffffff",
    },
  },
  {
    id: "material-dark",
    name: "Material Dark",
    vars: {
      "--bg": "#263238",
      "--panel": "#2b373e",
      "--panel-2": "#323f46",
      "--border": "#455258",
      "--text": "#e1e5e7",
      "--muted": "#97a5ad",
      "--accent": "#4fc1ff",
      "--accent-hover": "#77d1ff",
      "--user-bubble": "#2d4a58",
      "--danger": "#ff5d5d",
      "--ok": "#5ec467",
      "--lit": "#ffffff",
      "--on-accent": "#263238",
    },
  },
  {
    id: "sakura",
    name: "Sakura",
    vars: {
      "--bg": "#1a1310",
      "--panel": "#231b16",
      "--panel-2": "#2c231c",
      "--border": "#4a3d35",
      "--text": "#f5f0e8",
      "--muted": "#9c8d84",
      "--accent": "#ff9cb3",
      "--accent-hover": "#ffb3cc",
      "--user-bubble": "#3d2b2f",
      "--danger": "#dd6479",
      "--ok": "#a8c0a0",
      "--lit": "#fbf4ea",
      "--on-accent": "#241a15",
    },
  },
  {
    id: "dracula",
    name: "Dracula",
    vars: {
      "--bg": "#282a36",
      "--panel": "#2f3241",
      "--panel-2": "#383c4f",
      "--border": "#4c4f62",
      "--text": "#f7f7f4",
      "--muted": "#a3a8b5",
      "--accent": "#bd93f9",
      "--accent-hover": "#d2a8ff",
      "--user-bubble": "#3a3e52",
      "--danger": "#ff6262",
      "--ok": "#50fa7b",
      "--lit": "#fdfaf6",
      "--on-accent": "#282a36",
    },
  },
  {
    id: "slack-dark",
    name: "Slack Dark",
    vars: {
      "--bg": "#1a2228",
      "--panel": "#222a31",
      "--panel-2": "#2a333b",
      "--border": "#3a444e",
      "--text": "#e9edf0",
      "--muted": "#98a2aa",
      "--accent": "#35c9d7",
      "--accent-hover": "#55d3e1",
      "--user-bubble": "#1e3340",
      "--danger": "#e8645e",
      "--ok": "#3fb478",
      "--lit": "#ffffff",
      "--on-accent": "#14242c",
    },
  },
  {
    id: "solarized-dark",
    name: "Solarized Dark",
    vars: {
      "--bg": "#002b36",
      "--panel": "#073b48",
      "--panel-2": "#0d4b59",
      "--border": "#1c6271",
      "--text": "#99aab0",
      "--muted": "#6d858e",
      "--accent": "#268bd2",
      "--accent-hover": "#3d91d4",
      "--user-bubble": "#0f4c6e",
      "--danger": "#f06453",
      "--ok": "#7baa68",
      "--lit": "#f2eadb",
      "--on-accent": "#ffffff",
    },
  },
  {
    id: "solarized-light",
    name: "Solarized Light",
    vars: {
      "--bg": "#fdf6e3",
      "--panel": "#f6eedb",
      "--panel-2": "#eee6cf",
      "--border": "#ddd4ba",
      "--text": "#073642",
      "--muted": "#586e75",
      "--accent": "#1a68a8",
      "--accent-hover": "#2e7dbb",
      "--user-bubble": "#e0e7e9",
      "--danger": "#b53a2c",
      "--ok": "#35794e",
      "--lit": "#073642",
      "--on-accent": "#ffffff",
    },
  },
  {
    id: "tomorrow-dark",
    name: "Tomorrow Dark",
    vars: {
      "--bg": "#1d1e21",
      "--panel": "#25272a",
      "--panel-2": "#2d3034",
      "--border": "#42464b",
      "--text": "#d5dae0",
      "--muted": "#8b929b",
      "--accent": "#3f81c2",
      "--accent-hover": "#5c9ad3",
      "--user-bubble": "#243a50",
      "--danger": "#dd6860",
      "--ok": "#79a763",
      "--lit": "#ffffff",
      "--on-accent": "#ffffff",
    },
  },
  {
    id: "tomorrow-light",
    name: "Tomorrow Light",
    vars: {
      "--bg": "#f7f8f9",
      "--panel": "#edeff1",
      "--panel-2": "#e4e7ea",
      "--border": "#ccd0d5",
      "--text": "#1e2226",
      "--muted": "#60686f",
      "--accent": "#2c6bb0",
      "--accent-hover": "#4488cc",
      "--user-bubble": "#d9e5f3",
      "--danger": "#b03e34",
      "--ok": "#2b7544",
      "--lit": "#14181c",
      "--on-accent": "#ffffff",
    },
  },
  {
    id: "mono-dark",
    name: "Mono Dark",
    vars: {
      "--bg": "#161719",
      "--panel": "#1e1f22",
      "--panel-2": "#26272a",
      "--border": "#3d3e43",
      "--text": "#d3d4d8",
      "--muted": "#8f9096",
      "--accent": "#9ea0a6",
      "--accent-hover": "#b3b5bc",
      "--user-bubble": "#2b2c32",
      "--danger": "#d57575",
      "--ok": "#7ca57e",
      "--lit": "#ffffff",
      "--on-accent": "#161719",
    },
  },
  {
    id: "gruvbox",
    name: "Gruvbox",
    vars: {
      "--bg": "#282828",
      "--panel": "#303030",
      "--panel-2": "#3c3836",
      "--border": "#504945",
      "--text": "#ebdab4",
      "--muted": "#a89985",
      "--accent": "#fc802d",
      "--accent-hover": "#ffa257",
      "--user-bubble": "#444039",
      "--danger": "#fb4934",
      "--ok": "#8fbf7f",
      "--lit": "#fbf3dd",
      "--on-accent": "#282828",
    },
  },
  {
    id: "blueberry",
    name: "Blueberry Dark",
    vars: {
      "--bg": "#191d28",
      "--panel": "#1e222f",
      "--panel-2": "#262b3a",
      "--border": "#3a3f58",
      "--text": "#b5bfdc",
      "--muted": "#8b95bb",
      "--accent": "#35c98d",
      "--accent-hover": "#63d8ae",
      "--user-bubble": "#2a3b5b",
      "--danger": "#ff5370",
      "--ok": "#86c98f",
      "--lit": "#edf3fd",
      "--on-accent": "#16202a",
    },
  },
];

// id -> scheme, for lookups by the picker and the apply-to-root effect.
const SCHEME_BY_ID = new Map(SCHEMES.map((scheme) => [scheme.id, scheme]));

// Default resolved once (THEME_DEFAULT is always in SCHEMES; the find keeps
// the order honest even if someone reshuffles the list).
const DEFAULT_SCHEME = SCHEMES.find((scheme) => scheme.id === THEME_DEFAULT) ?? SCHEMES[0];

// The vars of the scheme with this id, falling back to the default map so an
// unknown or absent id can never leave the page without a scheme.
export function schemeVars(id: string): Record<string, string> {
  return (SCHEME_BY_ID.get(id) ?? DEFAULT_SCHEME).vars;
}

// Display name of a scheme, defaulting like schemeVars.
export function themeName(id: string): string {
  return (SCHEME_BY_ID.get(id) ?? DEFAULT_SCHEME).name;
}

// The picker's remembered id: only an id that names a real scheme is honoured,
// anything else (absent key included) means the default.
export function loadTheme(): string {
  if (typeof window === "undefined") return THEME_DEFAULT;
  const raw = window.localStorage.getItem(STORAGE_KEYS.theme);
  return raw !== null && SCHEME_BY_ID.has(raw) ? raw : THEME_DEFAULT;
}

export function saveTheme(id: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEYS.theme, id);
}
