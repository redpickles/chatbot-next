import Markdown from "./Markdown";
import type { Message as MessageType } from "@/lib/llm";

interface Props {
  message: MessageType;
  // The streaming reply: while its content is still empty, shows an indicator.
  waiting?: boolean;
  // The model is streaming reasoning deltas, so the indicator says "Thinking...".
  thinking?: boolean;
}

// No role chips: the user asked for bubbles only, so the speaker is told by
// the bubble itself (the user's are tinted --user-bubble, an assistant's is
// markdown, an error is red) — and the .msg <role> class still says who spoke.
const thinkingPlaceholder = <span className="thinking">Thinking...</span>;
const waitingPlaceholder = <span className="waiting">...</span>;

// Readout precision for the tok/s footnote: below 100 a decimal carries real
// information (8.7 is not 9), and at or above it the fraction is noise — no
// local server holds 143.6 steady — so it rounds whole. Round FIRST, then
// choose the format: 99.96 is 100.0 on either branch, and printing "100.0"
// would contradict the whole-number rule it just fell under.
const speedLabel = (n: number) => {
  const tenth = Math.round(n * 10) / 10;
  return tenth >= 100 ? String(Math.round(tenth)) : tenth.toFixed(1);
};

export default function Message({ message, waiting, thinking }: Props) {
  const { role } = message;
  const isAssistant = role === "assistant";
  const isError = role === "system";

  // Only while the reply has no content yet: as soon as text streams in, the
  // bubble renders it (the caller flags the last bubble while streaming).
  const placeholder = waiting && isAssistant && message.content === ""
    ? thinking
      ? thinkingPlaceholder
      : waitingPlaceholder
    : null;

  const body = placeholder ?? (isAssistant ? (
    <Markdown content={message.content} />
  ) : (
    message.content
  ));

  return (
    <div className={`msg ${role}${isError ? " error" : ""}`}>
      {/* Attached pictures render under the line of text that named them, so
          the bubble reads the way the user composed it. The data URLs are
          ours (re-encoded client-side), never markup from the model, so no
          sanitizing is needed; globals.css caps their size. */}
      <div className={`bubble${isAssistant ? " markdown" : ""}`}>
        {body}
        {/* The searched chip: the proxy stamped this reply because it SAW the
            server run the web search (see app/api/chat), so the reader knows
            the answer came from live results, not memory. */}
        {message.searched && isAssistant ? (
          <div className="searched">🌐 Searched the web</div>
        ) : null}
        {/* The stopped chip: the user pressed ⏹/Esc mid-reply, so the text
            above is all the model wrote before being cut off — a quiet
            footnote, deliberately NOT the red error channel. */}
        {message.stopped && isAssistant ? (
          <div className="stopped">⏹ stopped</div>
        ) : null}
        {/* The speed readout: how fast this reply's text streamed, in estimated
            tokens/second (runStream times the text only, so neither the wait for
            the server's first byte nor a reasoning phase is charged). It updates
            as the reply streams and the finished figure is kept with the chat,
            so a reply read later still says what it ran at. A measurement ABOUT
            the answer rather than part of it, hence the small print and the
            right edge, away from the searched/stopped footnotes on the left. */}
        {(message.speed || message.model) && isAssistant ? (
          <div className="speed">{message.model ? `${message.model}${message.speed ? " · " : ""}` : ""}{message.speed ? `${speedLabel(message.speed)} tok/s` : ""}</div>
        ) : null}
        {message.images?.map((src, i) => (
          <img key={i} className="attached-image" src={src} alt={`Attached image ${i + 1}`} />
        ))}
      </div>
    </div>
  );
}
