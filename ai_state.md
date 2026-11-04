# AI Project State

## Project Overview
Chatbot Next — Next.js 15 / React 19 chat UI for any local OpenAI-compatible LLM server. The browser talks only to same-origin `/api/*` routes that proxy `{base}/v1/chat/completions` with `stream: true`, which dodges local-server CORS. Dev port 3001. State = `chatbox.*` localStorage keys + gzipped chat files in `data/storage/` (git-ignored); no login, no server-side app state.

## Stack & Architecture
- Entrypoints `app/page.tsx`, `app/layout.tsx`, `app/globals.css` (ONE stylesheet; `//` comments illegal). Routes `app/api/{chat,models,chats}/route.ts` ↔ `lib/storage.ts` (`node:fs`/`node:zlib` — a `"use client"` component must NEVER import it). Shared `lib/llm.ts`, `lib/themes.ts`. UI: `components/Chat.tsx` is the ONLY stateful component (window thirds, composers, streaming, dives); the other `components/*` hold none.
- Chats on disk: one `.json.gz` per TOP-LEVEL chat = `{v, chat, dives[]}`; a dive stores only `sideSlot`, `loadAll` re-derives `parentChatId`, so the client only ever sees a flat newest-first `Chat[]`.
- Chat.tsx globals mirror localStorage: `baseUrl`/`apiKey` (the **active** `Connection`'s values), `model`, `fontScale` (`--chat-scale`), `theme`, `thinkMode` (ON), `webSearch` (OFF), `contextBudget` (12k default), plus `connections: Connection[]` and `activeConnectionId`. The active connection's URL+key are mirrored into `baseUrl`/`apiKey` so the whole downstream path (proxy, `runStream`, Test connection, model load) is unchanged. Each Connection carries its own `apiKey`, so switching never reuses another's.

## Reference files
`docs/implementation-notes.md` — decisions and traps. `docs/testing.md` — mock-LLM recipes and browser/CDP traps; read before testing.

## Status & Constraints
- Verified live on :3001: KaTeX CSS and `KaTeX_Main-Regular.woff2` serve 200 at `/katex/…`, `.katex` spans compute `KaTeX_Main`, formula-free pages download no KaTeX font, no 4xx/5xx, `npx tsc` clean.
- Connections feature (0.1.3.0) type-checks clean via `next build`; **not yet exercised live** in the browser (add/switch/forget/edit not hand-tested against real servers).
- Uncommitted (the user commits): `app/globals.css`, `app/layout.tsx`, `components/Chat.tsx`, `components/SettingsModal.tsx`, `components/Markdown.tsx`, `lib/llm.ts`, `lib/version.ts`, README, impl notes, ai_state + untracked `public/` (vendored KaTeX — ADD, else math ships unstyled).
- README documents every shipped feature; `git log` indexes it — never re-implement.
- Version single-source: `lib/version.ts` only; `package.json` carries no `version` field, so nothing can disagree.
- NEVER commit/stage/amend; bump only in `lib/version.ts` for a real release and hand the user plain-text commit messages (no git commands).
- Never `npm run build` while the user's `next dev` owns :3001 — both read `.next`, and rebuilding 500s its pages and drops CSS.

## Decisions & gotchas
The invariants that break silently if touched; full rationale for each already lives in `docs/implementation-notes.md`.
- Themes are CSS custom properties ONLY — no theme-aware rules. Vars go on the root from an effect; globals.css's `:root` is the "next" scheme verbatim. `--lit` is UNUSED.
- `useEffect`s sit ABOVE `SettingsModal`'s early `return null`, or hook counts differ → Next's "Application error". Custom properties need `el.style.setProperty`, never React's `style`.
- Menu geometry stays in step: 226px `.context-menu` ↔ `ContextMenu.tsx`'s `100vw - 234px`/`100vh - 356px` clamps — change width, change BOTH.
- Route markers `\0` (reasoning) and `\u0001` (search evidence) are raw bytes stripped with `replaceAll`, never model text.
- Chats-save bails on `!loaded || isStreaming` with `isStreaming` in its deps → ONE POST per reply; reloading mid-reply loses the half-written reply.
- `trimForWire` copies before dropping (its elements ARE the persisted `chats` objects) and stays client-side so the route's `sentTextChars` stays calibrated.
- Empty windows share the module constant `noMessages`; scroll is one effect per window on its own messages.
- `resizeComposer` clears the textarea's `placeholder` while measuring, and keeps its inline 375px cap in step with CSS.
- `system` is also the error channel (`⚠ …` → `.msg.error`); first message or attachment name titles a chat at 40 chars.
- Top bar `.title` is a constant wordmark; the model name rides in `.conn-chip` (fixed 280px pill, ellipsis + tooltip). Never reuse class `.status` — Settings owns it.
- Math (impl notes "Math rendering"): `[sanitize, [katex, {output:"html", strict:"ignore"}]]` — sanitize BEFORE katex IS the safety contract; reversing it strips KaTeX's own markup and math dies silently. Only `$`/`$$` delimiters work (`\(…\)`/`\[…\]` stay literal), and a paired `$` in prose becomes math. Assets live at repo-root `public/katex/`, are LINKED from `app/layout.tsx` (never `@import`ed into `globals.css` — url() base rule in the notes), and `layout.tsx` keeps EXACTLY ONE `export default function RootLayout` — a duplicate 500s every page without CSS.

## Session delta
- **Chooser digits no longer pollute the draft (this session, uncommitted, not yet hand-verified live)**: while the picker is open its document `keydown` listener now `preventDefault`s every plain key (modifier combos excepted). The leak was mid-keystroke: the pick's `setPicker(null)` re-render re-enables + refocuses the composer before the character's default action lands (and some browsers keep focus on a `disabled` textarea). No version bump — bugfix only.
- **0.1.3.0 Saved connections — this session, uncommitted, untested live**: multi base URL + own key per machine; one-click switch. `Chat.tsx` owns `connections`/`activeConnectionId` state mirroring the active pair into `baseUrl`/`apiKey`; `SettingsModal` renders the Connection panel (switch-by-click rows + Name/URL/Key fields with a single **Save changes** and **+ Add new** button); `llm.ts` gained `Connection` type + `loadConnections`/`saveConnections`/`loadActiveConnection`/`saveActiveConnection`/`nameForUrl`. Legacy `chatbox.base_url`/`api_key` seed a first connection on old installs.
- (committed) 0.1.2.5: "Discuss this" dive + speech-bubble icon on "Compare to"; menu = 8 items since.
- 0.1.2.6 KaTeX math — live-verified, uncommitted: `$…$`/`$$…$$` render typeset, not italic-mangled text; `public/katex/` (21.4 KB CSS + 20 woff2) is new/untracked.
- (committed, documented, untested live) side-draft leak fix; stream batching + markdown memoization; `trimForWire` budget.

## Immediate next actions
1. User commits the KaTeX work, `public/` included — untracked assets mean math with no styles or fonts.
2. Mock-LLM math test (`docs/testing.md`): `$\text{K}_1$`, `$x_i$`, a `$$\sum…$$` block plus one over-long `$$…$$` → typeset, right offsets, sideways scroll in the bubble, no font 404s, no console-warning spam per commit.
3. Paired-`$` prose quirk stays documented, not fixed: `singleDollarTextMath: false` would also kill the `$…$` LLMs prefer.
4. Still open (unchanged): cancelling an in-flight stream, chat rename, delete-all; legacy `Deep dive: …` chats clutter the sidebar.
5. Also worth testing (committed): smooth stream, one `POST /api/chats` per reply, trimmed send carries newest turns + note.
6. Test connections live (untested): add 2 connections (one LAN `http://10.0.0.x:PORT`, one localhost), give each a key, click-switch between them and confirm `Test connection` reuses each one's own key + URL; confirm the legacy single URL+key seeds as "first connection" on an old install; exercise Forget + edit fields.
