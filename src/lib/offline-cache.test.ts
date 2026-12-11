import { beforeEach, describe, expect, it, vi } from "vitest";

const store = new Map<string, string>();
const localStorageMock = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => void store.set(key, value),
  removeItem: (key: string) => void store.delete(key),
  clear: () => store.clear(),
};
Object.defineProperty(globalThis, "localStorage", { value: localStorageMock });
Object.defineProperty(globalThis, "crypto", { value: { randomUUID: () => Math.random().toString(36) } });

import {
  enqueueOfflineMessage,
  loadChatMessagesFromCache,
  loadChatsFromCache,
  MAX_CACHED_CHATS,
  queuedMessages,
  removeQueuedMessage,
  saveChatMessagesToCache,
  saveChatsToCache,
} from "./offline-cache";

beforeEach(() => {
  store.clear();
});

describe("cópia local das conversas", () => {
  it("guarda e devolve as mensagens de uma conversa", () => {
    saveChatsToCache([{ id: "c1", title: "Cena", updated_at: "2026-12-11T10:00:00Z" }]);
    saveChatMessagesToCache("c1", [{ id: "m1", role: "user", content: "oi" }]);
    expect(loadChatMessagesFromCache("c1")).toEqual([{ id: "m1", role: "user", content: "oi" }]);
  });

  it("mantém apenas as conversas mais recentes", () => {
    const chats = Array.from({ length: MAX_CACHED_CHATS + 5 }, (_, i) => ({
      id: `c${i}`,
      title: `Cena ${i}`,
      updated_at: new Date(2026, 11, 1 + i).toISOString(),
    }));
    saveChatsToCache(chats);
    expect(loadChatsFromCache()).toHaveLength(MAX_CACHED_CHATS);
  });

  it("esconde conversas na lixeira da cópia offline", () => {
    saveChatsToCache([
      { id: "c1", title: "Ativa", updated_at: "2026-12-11T10:00:00Z" },
      { id: "c2", title: "Lixeira", updated_at: "2026-12-10T10:00:00Z", deleted_at: "2026-12-10T11:00:00Z" },
    ]);
    expect(loadChatsFromCache().map((c) => c.id)).toEqual(["c1"]);
  });

  it("solta mensagens de conversas que saíram da lista salva", () => {
    saveChatsToCache([{ id: "c1", title: "Cena", updated_at: "2026-12-11T10:00:00Z" }]);
    saveChatMessagesToCache("c1", [{ id: "m1", role: "user", content: "oi" }]);
    const next = Array.from({ length: MAX_CACHED_CHATS + 1 }, (_, i) => ({
      id: `n${i}`,
      title: `Nova ${i}`,
      updated_at: new Date(2026, 11, 1 + i).toISOString(),
    }));
    saveChatsToCache(next);
    expect(loadChatsFromCache().map((c) => c.id)).not.toContain("c1");
  });

  it("não solta mensagens de conversas com fala pendente na fila", () => {
    saveChatsToCache([{ id: "c1", title: "Cena", updated_at: "2026-12-11T10:00:00Z" }]);
    saveChatMessagesToCache("c1", [{ id: "m1", role: "user", content: "oi" }]);
    enqueueOfflineMessage("c1", "aguardando");
    const next = Array.from({ length: MAX_CACHED_CHATS + 1 }, (_, i) => ({
      id: `n${i}`,
      title: `Nova ${i}`,
      updated_at: new Date(2026, 11, 1 + i).toISOString(),
    }));
    saveChatsToCache(next);
    expect(loadChatMessagesFromCache("c1").map((m) => m.id)).toEqual(["m1"]);
  });
});

describe("fila de falas escritas offline", () => {
  it("guarda e remove a fala da fila", () => {
    const message = enqueueOfflineMessage("c1", "olá");
    expect(queuedMessages("c1")).toHaveLength(1);
    expect(queuedMessages("c1")[0].text).toBe("olá");
    removeQueuedMessage(message.id);
    expect(queuedMessages("c1")).toHaveLength(0);
  });

  it("não mistura falas de conversas diferentes", () => {
    enqueueOfflineMessage("c1", "uma");
    enqueueOfflineMessage("c2", "duas");
    expect(queuedMessages("c1").map((m) => m.text)).toEqual(["uma"]);
    expect(queuedMessages("c2").map((m) => m.text)).toEqual(["duas"]);
  });
});
