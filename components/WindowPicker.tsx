"use client";

interface Props {
  /* The open deep-dive chooser: the text headed for a side window, an
     optional note shown after an unselectable key press, and the window
     the right-click came from (1 = main, 2/3 = side). null = closed. */
  picker: { text: string; note: string | null; from: number } | null;
}

export default function WindowPicker({ picker }: Props) {
  // Closed: render nothing at all, so the window row is untouched.
  if (!picker) return null;

  return (
    <div className="picker-overlay">
      {/* One number per window third — overlays each slot (including the
          invisible empty thirds) until the user picks or cancels.
          CSS places nth-child 1/2/3 at the left of each third. */}
      <div className="picker-slot">1</div>
      <div className="picker-slot">2</div>
      <div className="picker-slot">3</div>
      <div className="picker-note">
        Press 2 or 3 to send this to that chat window — Esc cancels.
      </div>
      {picker.note ? <div className="picker-subnote">{picker.note}</div> : null}
    </div>
  );
}
