"use client";

interface Props {
  /* The open deep-dive chooser: the text headed for a side window, an
     optional note shown after an unselectable key press, the window
     the right-click came from (1 = main, 2/3 = side), and which ask the
     pick will build ("deep" explores it, "kid" retells it simply,
     "define" gives the meaning of a word or phrase, "search" has the
     server look the newest information up on the live web, "compare"
     lines the highlighted text up against the text the user will send
     NEXT in that window — and that pick only seeds the window, the
     model waits for the user's own send there), "discuss" opens a
     back-and-forth discussion the user's NEXT send in that window
     starts (the pick seeds the window with the opener only, like
     "compare"). null = closed. */
  picker: { text: string; note: string | null; from: number; mode: "deep" | "kid" | "define" | "search" | "compare" | "discuss" } | null;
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
        {picker.mode === "kid"
          ? "Press 2 or 3 to get the simpler explanation of this in that chat window — Esc cancels."
          : picker.mode === "define"
            ? "Press 2 or 3 to get the meaning of this in that chat window — Esc cancels."
            : picker.mode === "search"
              ? "Press 2 or 3 to have that chat window search the live web for the newest information about this — Esc cancels."
              : picker.mode === "compare"
                ? "Press 2 or 3 to set this comparison up in that chat window — then type the text to compare it to into that window's own box and send it there — Esc cancels."
                : picker.mode === "discuss"
                  ? "Press 2 or 3 to set this discussion up in that chat window — then type your question or thoughts about the quoted text into that window's own box and send it there — Esc cancels."
                  : "Press 2 or 3 to send this to that chat window — Esc cancels."}
      </div>
      {picker.note ? <div className="picker-subnote">{picker.note}</div> : null}
    </div>
  );
}
