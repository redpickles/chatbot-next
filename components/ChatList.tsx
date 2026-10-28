"use client";

import type { Chat } from "@/lib/llm";

interface Props {
  chats: Chat[];
  activeChatId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
}

export default function ChatList({ chats, activeChatId, onSelect, onNew, onDelete }: Props) {
  return (
    <aside className="sidebar">
      <button className="new-chat-btn" onClick={onNew}>
        <span aria-hidden style={{ fontSize: 16 }}>+</span>
        New chat
      </button>

      <div className="chat-list">
        {chats.length === 0 ? (
          <div className="chat-empty">No chats yet</div>
        ) : (
          chats.map((c) => (
            <div
              key={c.id}
              className={`chat-item${c.id === activeChatId ? " active" : ""}`}
              onClick={() => onSelect(c.id)}
            >
              <span className="chat-title">{c.title || "New chat"}</span>
              <button
                className="chat-delete"
                title="Delete chat"
                aria-label="Delete chat"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(c.id);
                }}
              >
                ✕
              </button>
            </div>
          ))
        )}
      </div>
    </aside>
  );
}
