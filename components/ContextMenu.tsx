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
  onDismiss: () => void;
}

export default function ContextMenu({ menu, note, onCopy, onPaste, onDeepDive, onExplainKid, onDefineThis, onDismiss }: Props) {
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
          // Five items now (Copy / Paste / Deep dive / Explain this like I'm 10
          // / Define this), plus the optional note line under them: the bottom
          // clamp keeps the taller box on screen with a note (201px of items +
          // ~22px note + 8px margin), so a menu opened near the bottom edge
          // never hangs off it.
          left: `clamp(8px, ${x + 10}px, calc(100vw - 208px))`,
          top: `clamp(8px, ${y + 10}px, calc(100vh - 232px))`,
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
        {note ? <p className="context-note">{note}</p> : null}
      </div>
    </div>
  );
}
