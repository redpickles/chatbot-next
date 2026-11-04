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
        {message.images?.map((src, i) => (
          <img key={i} className="attached-image" src={src} alt={`Attached image ${i + 1}`} />
        ))}
      </div>
    </div>
  );
}
