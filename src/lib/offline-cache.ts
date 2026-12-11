/**
 * Cópia local (no aparelho) das conversas recentes, para ler sem internet.
 * Guarda também a fila de falas escritas offline, enviadas quando a conexão volta.
 */

export type CachedChat = { id: string; title: string; updated_at: string; deleted_at?: string | null };
export type CachedMessage = { id: string; role: string; content: string };
export type QueuedMessage = { id: string; chatId: string; text: string; createdAt: string };

const CHATS_KEY = "lumen-offline-chats";
const MESSAGES_KEY = "lumen-offline-messages";
const QUEUE_KEY = "lumen-offline-queue";
export const MAX_CACHED_CHATS = 20;

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Aparelho sem espaço: mantém o que já estava salvo.
  }
}

export function saveChatsToCache(chats: CachedChat[]) {
  const active = chats
    .filter((c) => !c.deleted_at)
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .slice(0, MAX_CACHED_CHATS);
  const previous = read<CachedChat[]>(CHATS_KEY, []).filter((c) => !active.some((a) => a.id === c.id));
  write(CHATS_KEY, [...active, ...previous].slice(0, MAX_CACHED_CHATS));
}

export function loadChatsFromCache(): CachedChat[] {
  return read<CachedChat[]>(CHATS_KEY, []).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

export function cachedChat(chatId: string): CachedChat | undefined {
  return loadChatsFromCache().find((c) => c.id === chatId);
}

export function saveChatMessagesToCache(chatId: string, messages: CachedMessage[]) {
  const all = read<Record<string, CachedMessage[]>>(MESSAGES_KEY, {});
  all[chatId] = messages;
  // Mantém apenas as conversas que ainda estão na lista salva, mas nunca
  // descarta uma conversa com fala pendente na fila (ainda vai ser enviada).
  const queued = new Set(read<QueuedMessage[]>(QUEUE_KEY, []).map((m) => m.chatId));
  const kept = new Set(loadChatsFromCache().map((c) => c.id));
  for (const id of queued) kept.add(id);
  kept.add(chatId);
  const trimmed: Record<string, CachedMessage[]> = {};
  for (const id of kept) if (all[id]) trimmed[id] = all[id];
  write(MESSAGES_KEY, trimmed);
}

export function loadChatMessagesFromCache(chatId: string): CachedMessage[] {
  return read<Record<string, CachedMessage[]>>(MESSAGES_KEY, {})[chatId] ?? [];
}

export function enqueueOfflineMessage(chatId: string, text: string): QueuedMessage {
  const message: QueuedMessage = {
    id: crypto.randomUUID(),
    chatId,
    text,
    createdAt: new Date().toISOString(),
  };
  write(QUEUE_KEY, [...read<QueuedMessage[]>(QUEUE_KEY, []), message]);
  return message;
}

export function queuedMessages(chatId?: string): QueuedMessage[] {
  const all = read<QueuedMessage[]>(QUEUE_KEY, []);
  return chatId ? all.filter((m) => m.chatId === chatId) : all;
}

export function removeQueuedMessage(id: string) {
  write(
    QUEUE_KEY,
    read<QueuedMessage[]>(QUEUE_KEY, []).filter((m) => m.id !== id),
  );
}
