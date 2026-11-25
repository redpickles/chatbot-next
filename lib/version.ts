// The one place the app's version is written. Bump here only for a significant
// release (new feature or breaking change), not for fixes or refactors.
//
// Kept in a shared lib module rather than inlined in Chat.tsx so anything that
// ever needs it later — a route, a page tag, a changelog — imports this instead
// of repeating a literal that can drift. It is deliberately plain data with no
// Node dependency, so the client-side components may import it.
//
// History (from git): the tag went 0.1.0.2 -> 0.1.1.x as the dive, sidebar and
// composer work shipped, and 0.1.2.0 shipped with the Settings colour schemes.
// 0.1.2.5 ships the waiting dives: "Compare to" and "Discuss this" hold the
// side window open until the user's next send, both with speech-bubble icons.
// 0.1.2.6 renders the LaTeX LLMs write ($…$, $$…$$) as real math with KaTeX
// instead of mangling it as italic markdown text.
// 0.1.3.0 ships saved connections: several named base URLs, each remembering its
// own API key, so switching between machines is one click and never re-pasting.
// 0.1.4.0 ships stopping a reply mid-generation: the ⏹ control (or Esc) ends a
// streaming reply where the model has reached, keeping the streamed text with a
// quiet chip instead of an error.
// 0.1.5.0 shows how fast a reply is streaming: an estimated tokens-per-second
// readout in the reply's corner that counts up as the text arrives and stays on
// the bubble afterwards, kept with the chat.
// 0.1.6.0 makes the web-search globe work against a PolyStrata server, which
// needs its own `strata_mcp` request field and names its tools by server: the
// proxy now recognizes that server, asks it in its own dialect, and lights the
// searched chip on the activity it reports.
// 0.1.6.1 shows the model that produced a reply next to its tok/s readout: the
// model is stamped on the assistant message at send time and printed in the
// speed footnote, so a reply read later says which model ran it.
export const appVersion = "0.1.6.1";
