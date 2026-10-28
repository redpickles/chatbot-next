import Markdown from "./Markdown";
import type { Message as MessageType } from "@/lib/llm";

interface Props {
  message: MessageType;
  // The streaming reply: while its content is still empty, shows an indicator.
  waiting?: boolean;
  // The model is streaming reasoning deltas, so the indicator says "Thinking...".
  thinking?: boolean;
}

const roleLabels: Record<MessageType["role"], string> = {
  system: "sys",
  user: "You",
  assistant: "AI",
};

// Placeholder shown in an assistant reply that hasn't started yet: reasoning
// models pulse "Thinking...", anything else counts dots up to "...".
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
      <div className="avatar">{roleLabels[role]}</div>
      <div className={`bubble${isAssistant ? " markdown" : ""}`}>{body}</div>
    </div>
  );
}
