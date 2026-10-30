"use client";

interface Props {
  /* Where the right-click happened, which window it came from (1 = main,
     2/3 = side windows), plus the text to copy (the highlighted
     selection, or the whole bubble when nothing is selected).
     null means the menu is closed. */
  menu: { slot: number; x: number; y: number; text: string } | null;
  /* Set when the browser refused a clipboard action; keeps the menu open. */
  note: string | null;
  onCopy: () => void;
  onPaste: () => void;
  /* Deep dive: stashes the menu's text and opens the window chooser — from
     any window, main or side; the chooser only offers windows 2/3. */
  onDeepDive: () => void;
  /* "Explain this like I'm 10": the same route as the deep dive (same text,
     same chooser, same side window), only the ask the model gets is simpler. */
  onExplainKid: () => void;
  /* "Define this": again the same route; the ask simply wants the meaning
     of the highlighted word or phrase. */
  onDefineThis: () => void;
  /* "Check the web for current info": the same route again. Its ask tells the
     model to look the newest information up on the live web, and that ONE
     request carries the web-search fields even when the composer's globe is
     off (the globe itself stays where the user left it). */
  onCheckWeb: () => void;
  /* "Compare to": the same chooser route, but this ask compares the highlighted
     text with the text the user will send NEXT in the chosen window (pros and
     cons of each, web search when it needs facts). Unlike the other dives the
     pick does NOT call the model yet: the side window just shows the ask and
     waits, and the comparison streams once the user sends their text there.
     Drawn with a speech-bubble icon before its label, like "Discuss this". */
  onCompareTo: () => void;
  /* "Discuss this": the same chooser route and the same SEEDED start as
     "Compare to" — the pick puts the opener in the chosen window and streams
     nothing. The user's NEXT send there (their question or thoughts about the
     quoted text) is what opens the discussion, and the model answers THAT.
     Unlike "Compare to" it forces no web search: the composer's globe
     keeps deciding. Drawn with a speech-bubble icon before its label. */
  onDiscuss: () => void;
  onDismiss: () => void;
}

export default function ContextMenu({ menu, note, onCopy, onPaste, onDeepDive, onExplainKid, onDefineThis, onCheckWeb, onCompareTo, onDiscuss, onDismiss }: Props) {
  // Closed: render nothing at all, so right-clicks still reach .main.
  if (!menu) return null;

  const { x, y } = menu;

  return (
    <div
      className="context-overlay"
      onClick={onDismiss}
      onContextMenu={(e) => {
        // A second right-click dismisses the menu instead of showing the
        // browser's own.
        e.preventDefault();
        onDismiss();
      }}
    >
      {/* Clamped so the box never hangs off the viewport edge. */}
      <div
        className="context-menu"
        style={{
          // Eight items now (Copy / Paste / Deep dive / Explain this like I'm
          // 10 / Define this / Check the web for current info / Compare to /
          // Discuss this, the last two each with a speech-bubble icon), plus the
          // optional guard-note line under them. .context-menu is still 226px wide:
          // the LONGEST label is "Check the web for current info" (30 chars,
          // 174.2px at 13px; an item has 20px of its own padding while the
          // box has 24px of padding plus 2px of border, so 221px is the bare
          // minimum — measured live: 220px still wraps, 222px fits, 226px
          // leaves slack); "Compare to", "Discuss this" and their 13px icons
          // measure nowhere near that, so the left clamp is untouched. Every
          // item stays 31px — each icon is 13px tall and sits inside its item's
          // own line box (vertical-align keeps it there), so the eight-item
          // box measures 312px (8×31 + 7 gaps of 6px + 20px padding + 2px
          // border). The tallest box is that plus the two-line guard note (312
          // + 6px gap + 30px note = 348px), so the bottom clamp is that plus an
          // 8px margin and the right clamp is the box width plus the same 8px:
          // a menu opened near any edge stays fully on screen.
          left: `clamp(8px, ${x + 10}px, calc(100vw - 234px))`,
          top: `clamp(8px, ${y + 10}px, calc(100vh - 356px))`,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <button className="context-item" onClick={onCopy} aria-label="Copy highlighted text to clipboard">
          Copy
        </button>
        <button className="context-item" onClick={onPaste} aria-label="Paste clipboard into the message box">
          Paste
        </button>
        <button className="context-item" onClick={onDeepDive} aria-label="Deep dive: explore this highlighted text in another chat window">
          Deep dive
        </button>
        <button className="context-item" onClick={onExplainKid} aria-label="Explain this like I'm 10: say the highlighted text again in simple words a child could follow, in another chat window">
          Explain this like I'm 10
        </button>
        <button className="context-item" onClick={onDefineThis} aria-label="Define this: what the highlighted word or phrase means, in another chat window">
          Define this
        </button>
        <button className="context-item" onClick={onCheckWeb} aria-label="Check the web for current info: have the model search the live web for the newest information about the highlighted text, kept in this chat's context, in another chat window">
          Check the web for current info
        </button>
        <button className="context-item" onClick={onCompareTo} aria-label="Compare to: compare the highlighted text against the text you will send next in the other window — pros and cons of each — in another chat window">
          <svg className="compare-ico" viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
            <rect x="3" y="4" width="18" height="11" rx="2" />
            <path d="M7 15L5.5 20L10.5 15" />
          </svg>
          Compare to
        </button>
        <button className="context-item" onClick={onDiscuss} aria-label="Discuss this: open a back-and-forth discussion of the highlighted text in another chat window — the window only shows the opener; you start with your own question or thoughts there, and the model answers them">
          <svg className="discuss-ico" viewBox="0 0 24 24" width="13" height="13" aria-hidden="true">
            <rect x="3" y="4" width="18" height="11" rx="2" />
            <path d="M7 15L5.5 20L10.5 15" />
          </svg>
          Discuss this
        </button>
        {note ? <p className="context-note">{note}</p> : null}
      </div>
    </div>
  );
}
