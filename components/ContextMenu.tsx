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
  /* Deep dive: main window stashes the menu's text and opens the window
     chooser; a side window dives deeper in place (replaces its own dive). */
  onDeepDive: () => void;
  onDismiss: () => void;
}

export default function ContextMenu({ menu, note, onCopy, onPaste, onDeepDive, onDismiss }: Props) {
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
          left: `clamp(8px, ${x + 10}px, calc(100vw - 208px))`,
          top: `clamp(8px, ${y + 10}px, calc(100vh - 170px))`,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <button className="context-item" onClick={onCopy} aria-label="Copy highlighted text to clipboard">
          Copy
        </button>
        <button className="context-item" onClick={onPaste} aria-label="Paste clipboard into the message box">
          Paste
        </button>
        <button
          className="context-item"
          onClick={onDeepDive}
          aria-label={
            menu.slot > 1
              ? "Deep dive: explore this highlighted text deeper, replacing this window"
              : "Deep dive: explore this highlighted text in another chat window"
          }
        >
          Deep dive
        </button>
        {note ? <p className="context-note">{note}</p> : null}
      </div>
    </div>
  );
}
