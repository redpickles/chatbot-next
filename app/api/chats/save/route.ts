import { saveGroups } from "@/lib/storage";
import type { Chat } from "@/lib/llm";

// Incremental save: the client sends only the top-level chat groups it touched
// (each the head plus all its current dives) and the top-level chats it deleted,
// so a send costs O(one chat) instead of re-uploading the whole corpus. The
// whole-list POST on ../route.ts is kept for the one-time localStorage migration.
export const dynamic = "force-dynamic";
export const fetchCache = "force-no-store";

export async function POST(request: Request) {
  let body: { groups?: Chat[][]; removed?: string[] };
  try {
    body = await request.json();
  } catch {
    return new Response("Invalid request body", { status: 400 });
  }

  // Both are optional: a turn that only edited chats sends no `removed`, and a
  // plain delete sends no `groups`. Anything that is not an array is treated as
  // empty, so a malformed field cannot wipe or corrupt anything.
  const groups = Array.isArray(body.groups) ? body.groups : [];
  const removed = Array.isArray(body.removed) ? body.removed : [];

  await saveGroups(groups, removed);
  return Response.json({ ok: true });
}
