import { loadAll, saveAll } from "@/lib/storage";
import type { Chat } from "@/lib/llm";

// Chats live as files in data/storage/, which a browser cannot touch, so every
// load and save goes through here: GET hands them back flattened (a dive still
// carries parentChatId + sideSlot, so the client's nesting logic is unchanged),
// POST writes the list the client holds out to one file per top-level chat.
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

export async function GET() {
  return Response.json({ chats: await loadAll() });
}

export async function POST(request: Request) {
  let body: { chats?: Chat[] };
  try {
    body = await request.json();
  } catch {
    return new Response("Invalid request body", { status: 400 });
  }

  if (!Array.isArray(body.chats)) {
    return new Response("Missing chats", { status: 400 });
  }

  await saveAll(body.chats);
  return Response.json({ ok: true });
}
