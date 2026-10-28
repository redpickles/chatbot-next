import Markdown from "./Markdown";
import type { Message as MessageType } from "@/lib/llm";

interface Props {
  message: MessageType;
}

const roleLabels: Record<MessageType["role"], string> = {
  system: "sys",
  user: "You",
  assistant: "AI",
};

export default function Message({ message }: Props) {
  const { role } = message;
  const isUser = role === "user";
  const isAssistant = role === "assistant";
  const isError = role === "system";

  // Only assistant replies are rendered as sanitized markdown. User and system
  // (error) messages stay as plain preformatted text.
  const body = isAssistant ? (
    <Markdown content={message.content} />
  ) : (
    message.content
  );

  return (
    <div className={`msg ${role}${isError ? " error" : ""}`}>
      <div className="avatar">{roleLabels[role]}</div>
      <div className={`bubble${isAssistant ? " markdown" : ""}`}>{body}</div>
    </div>
  );
}
