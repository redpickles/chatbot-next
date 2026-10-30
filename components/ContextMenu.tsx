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
  onDismiss: () => void;
}

export default function ContextMenu({ menu, note, onCopy, onPaste, onDeepDive, onExplainKid, onDefineThis, onCheckWeb, onDismiss }: Props) {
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
          // Six items now (Copy / Paste / Deep dive / Explain this like I'm 10
          // / Define this / Check the web for current info), plus the optional
          // note line under them: measured on the live build the 6-item box is
          // 255px — the five old labels still fit the 174px item on one line at
          // 31px each, while the new 30-char label wraps to two lines and costs
          // 48px — and the tallest box, six items plus a wrapped guard note, is
          // 291px, so the bottom clamp is that plus an 8px margin: a menu opened
          // near the bottom edge stays on screen. (Widening .context-menu to
          // 232px would put the new label back on one line and the box to
          // 238px; the 200px width is kept so the box looks as it does now.)
          left: `clamp(8px, ${x + 10}px, calc(100vw - 208px))`,
          top: `clamp(8px, ${y + 10}px, calc(100vh - 299px))`,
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
        {note ? <p className="context-note">{note}</p> : null}
      </div>
    </div>
  );
}
