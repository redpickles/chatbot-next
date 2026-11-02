# AI Project State

## Project Overview
Chatbot Next — Next.js 15 / React 19 chat UI for any local OpenAI-compatible LLM server. The browser talks only to same-origin `/api/*` routes that proxy `{base}/v1/chat/completions` with `stream: true`, which dodges local-server CORS. Dev port 3001. State = `chatbox.*` localStorage keys + gzipped chat files in `data/storage/` (git-ignored); no login, no server-side app state.

## Stack & Architecture
- Entrypoints `app/page.tsx`, `app/layout.tsx`, `app/globals.css` (ONE stylesheet; `//` comments illegal). Routes `app/api/{chat,models,chats}/route.ts` ↔ `lib/storage.ts` (`node:fs`/`node:zlib` — a `"use client"` component must NEVER import it). Shared `lib/llm.ts`, `lib/themes.ts`. UI: `components/Chat.tsx` is the ONLY stateful component (window thirds, composers, streaming, dives); the other `components/*` hold none.
- Chats on disk: one `.json.gz` per TOP-LEVEL chat = `{v, chat, dives[]}`; a dive stores only `sideSlot`, `loadAll` re-derives `parentChatId`, so the client only ever sees a flat newest-first `Chat[]`.
- Chat.tsx globals mirror localStorage: `baseUrl`, `model`, `fontScale` (`--chat-scale`), `theme`, `thinkMode` (ON), `webSearch` (OFF), `apiKey` (empty = REMOVED), `contextBudget` (12k default).

## Reference files
`docs/implementation-notes.md` — decisions and traps. `docs/testing.md` — mock-LLM recipes and browser/CDP traps; read before testing.

## Status & Constraints
- Verified live on :3001: KaTeX CSS and `KaTeX_Main-Regular.woff2` serve 200 at `/katex/…`, `.katex` spans compute `KaTeX_Main`, formula-free pages download no KaTeX font, no 4xx/5xx, `npx tsc` clean.
- Uncommitted (the user commits): `app/globals.css`, `app/layout.tsx`, `components/Markdown.tsx`, `lib/version.ts`, `package.json`, README, impl notes + untracked `public/` (vendored KaTeX — ADD, else math ships unstyled).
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
- (committed) 0.1.2.5: "Discuss this" dive + speech-bubble icon on "Compare to"; menu = 8 items since.
- **0.1.2.6 KaTeX math — this session, live-verified, uncommitted**: `$…$`/`$$…$$` render typeset, not italic-mangled text; `public/katex/` (21.4 KB CSS + 20 woff2) is new/untracked.
- (committed, documented, untested live) side-draft leak fix; stream batching + markdown memoization; `trimForWire` budget.

## Immediate next actions
1. User commits the KaTeX work, `public/` included — untracked assets mean math with no styles or fonts.
2. Mock-LLM math test (`docs/testing.md`): `$\text{K}_1$`, `$x_i$`, a `$$\sum…$$` block plus one over-long `$$…$$` → typeset, right offsets, sideways scroll in the bubble, no font 404s, no console-warning spam per commit.
3. Paired-`$` prose quirk stays documented, not fixed: `singleDollarTextMath: false` would also kill the `$…$` LLMs prefer.
4. Still open (unchanged): cancelling an in-flight stream, chat rename, delete-all; legacy `Deep dive: …` chats clutter the sidebar.
5. Also worth testing (committed): smooth stream, one `POST /api/chats` per reply, trimmed send carries newest turns + note.
