// Chat files on disk: one file per TOP-LEVEL chat under data/storage/, named
// <chat-id>.json.gz. A file carries that chat plus the deep dives filed inside
// it, so a dive is only ever reachable through its parent — replacing a slot or
// deleting a chat frees the space of the dives it no longer has.
//
// Payloads are gzip-compressed JSON: a conversation is mostly repeated words,
// and node:zlib is built in (no dependency, still inspectable with gunzip).
//
// This module touches the disk, so only server code (app/api/**) may import it;
// a "use client" component must never reach it.

import fsp from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";
import type { Chat, Message } from "@/lib/llm";

export const STORAGE_DIR = "data/storage";

// Chat ids come from crypto.randomUUID(); validating before a path is built
// keeps a client-supplied id from escaping STORAGE_DIR (no path traversal).
const ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/;

const root = (): string => path.join(process.cwd(), STORAGE_DIR);
const fileName = (id: string) => `${id}.json.gz`;

// What one file holds. The parent's nesting fields are absent because living
// in the file already says them; a dive only keeps its side slot (0/1).
interface ChatFile {
  v: number;
  chat: Stored;
  dives: Stored[];
}

// A chat as it lives inside a file (sideSlot only ever set for a dive).
type Stored = {
  id: string;
  title: string;
  createdAt: number;
  messages: Message[];
  sideSlot?: number;
};

// The JSON text last written per chat id, so a save can skip files whose
// content did not change (streaming re-sends the whole list on every delta).
const written = new Map<string, string>();

// Read and decompress one file. A corrupt or half-written file yields null
// rather than throwing, so it can never wipe the chats that sit next to it.
async function readGroup(file: string): Promise<ChatFile | null> {
  try {
    const gz = await fsp.readFile(file);
    const json = zlib.gunzipSync(Buffer.from(gz)).toString("utf8");
    const group = JSON.parse(json) as ChatFile;
    if (!ID.test(group.chat.id)) return null;
    written.set(group.chat.id, json);
    return group;
  } catch {
    return null;
  }
}

// Read every chat on disk as the flat list the client works with: a dive
// regains parentChatId (the file it came from) and sideSlot, so the client's
// nesting logic needs no new fields. Newest first keeps the sidebar order the
// user saw before a reload.
export async function loadAll(): Promise<Chat[]> {
  const dir = root();
  let names: string[];
  try {
    await fsp.mkdir(dir, { recursive: true });
    names = await fsp.readdir(dir);
  } catch {
    return [];
  }

  const chats: Chat[] = [];
  for (const name of names) {
    if (!name.endsWith(".json.gz")) continue;
    const id = name.slice(0, -".json.gz".length);
    if (!ID.test(id)) continue;
    const group = await readGroup(path.join(dir, name));
    if (!group) continue;
    chats.push({ ...group.chat });
    for (const dive of group.dives) {
      if (!ID.test(dive.id)) continue;
      chats.push({ ...dive, parentChatId: group.chat.id, sideSlot: dive.sideSlot ?? 0 });
    }
  }
  return chats.sort((a, b) => b.createdAt - a.createdAt);
}

// The four fields every chat keeps in a file (dives add sideSlot). One place so
// saveAll and saveGroups always build groups the same way.
const toStored = (c: Chat): Stored => ({
  id: c.id,
  title: c.title,
  createdAt: c.createdAt,
  messages: c.messages,
});

// Write one top-level chat file (head + its dives), atomically. The `written`
// memo skips gzip + disk when the content is unchanged, which is what lets a
// save leave every untouched chat file alone.
async function writeGroupFile(id: string, group: ChatFile, dir: string): Promise<void> {
  const json = JSON.stringify(group);
  if (written.get(id) === json) return;
  const gz = zlib.gzipSync(Buffer.from(json, "utf8"));
  const target = path.join(dir, fileName(id));
  // Write beside itself then rename, so a crash cannot leave a chat file
  // half-written (readGroup would throw away the whole conversation).
  const tmp = path.join(dir, `${fileName(id)}.tmp`);
  try {
    await fsp.writeFile(tmp, gz);
    await fsp.rename(tmp, target);
    written.set(id, json);
  } catch {
    // A failed write leaves the previous file in place.
  }
}

// Write the whole list the client sent, one compressed file per top-level chat.
// A dive goes into its parent's file; a dive whose parent is gone is dropped
// with the parent, and files for chats the client no longer has are deleted —
// that is how replacing a window or deleting a chat reclaims space.
export async function saveAll(chats: Chat[]): Promise<void> {
  const dir = root();
  try {
    await fsp.mkdir(dir, { recursive: true });
  } catch {
    return;
  }

  const heads = new Map<string, Stored>();
  const kids = new Map<string, Stored[]>();
  for (const c of chats) {
    if (!ID.test(c.id)) continue;
    const plain: Stored = toStored(c);
    if (c.parentChatId && ID.test(c.parentChatId)) {
      kids.set(c.parentChatId, [...(kids.get(c.parentChatId) ?? []), { ...plain, sideSlot: c.sideSlot ?? 0 }]);
    } else {
      heads.set(c.id, plain);
    }
  }

  for (const [id, head] of heads) {
    await writeGroupFile(id, { v: 1, chat: head, dives: kids.get(id) ?? [] }, dir);
  }

  for (const name of await fsp.readdir(dir)) {
    if (!name.endsWith(".json.gz")) continue;
    const id = name.slice(0, -".json.gz".length);
    if (!ID.test(id) || heads.has(id)) continue;
    // Only drop a file we could actually read: an unreadable one is left
    // untouched, so a load hiccup can never destroy saved conversations.
    if (!await readGroup(path.join(dir, name))) continue;
    try {
      await fsp.unlink(path.join(dir, name));
      written.delete(id);
    } catch {
      // Already gone.
    }
  }
}

// Update ONLY the touched top-level chat groups and unlink the listed files, so a
// save costs O(one chat) instead of the whole corpus — this is the path a normal
// send takes. Each entry in `groups` is the COMPLETE flat set for one top-level
// chat: its head plus every one of its current dives, exactly as the client holds
// them. Sending the whole group is what makes a dive change safe: replacing or
// dropping a dive simply means it is absent from the rewritten file, whereas
// writing a partial group (the head without its dives) would wipe them. `removed`
// holds top-level chat ids only; a dive is reclaimed through its parent's group,
// never listed here.
export async function saveGroups(groups: Chat[][], removed: string[]): Promise<void> {
  const dir = root();
  try {
    await fsp.mkdir(dir, { recursive: true });
  } catch {
    return;
  }

  for (const members of groups) {
    // The head is the member with no (or a bad) parent; anything else must point
    // back at it to belong in the file. A group with no valid head is skipped so
    // a chat deleted mid-save can never write a stray file.
    const head = members.find((c) => !c.parentChatId || !ID.test(c.parentChatId));
    if (!head || !ID.test(head.id)) continue;
    const dives: Stored[] = [];
    for (const c of members) {
      if (c.id === head.id || c.parentChatId !== head.id) continue;
      dives.push({ ...toStored(c), sideSlot: c.sideSlot ?? 0 });
    }
    await writeGroupFile(head.id, { v: 1, chat: toStored(head), dives }, dir);
  }

  for (const id of removed) {
    if (!ID.test(id)) continue;
    const file = path.join(dir, fileName(id));
    // Same safety rule as the cleanup above: only drop a file we could actually
    // read, so a load hiccup (or a bad id) can never destroy a saved chat.
    if (!await readGroup(file)) continue;
    try {
      await fsp.unlink(file);
      written.delete(id);
    } catch {
      // Already gone.
    }
  }
}




