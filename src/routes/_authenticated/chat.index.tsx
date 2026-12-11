import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { MessageSquareHeart, Plus, Trash2, RotateCcw } from "lucide-react";
import { SiteHeader } from "@/components/SiteHeader";
import { AppearanceDialog } from "@/components/AppearanceControls";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ConfirmDelete } from "@/components/ConfirmDelete";
import { loadChats, moveChatToTrash, restoreChat, permanentlyDeleteChat } from "@/lib/chat-trash";
import { useOffline } from "@/hooks/use-offline";
import { loadChatsFromCache, saveChatsToCache, type CachedChat } from "@/lib/offline-cache";

/** Enquanto carrega (ou sem internet), usa a cópia salva no aparelho. */
function useOfflineChatList(offline: boolean, online: CachedChat[] | undefined) {
  const [fallback, setFallback] = useState<CachedChat[] | null>(null);
  useEffect(() => {
    if (online) saveChatsToCache(online);
    setFallback(loadChatsFromCache());
  }, [online]);
  return offline && !online ? fallback : online;
}

export const Route = createFileRoute("/_authenticated/chat/")({
  head: () => ({
    meta: [
      { title: "Suas conversas — Lumen" },
      { name: "description", content: "Todas as suas cenas de roleplay salvas, prontas para continuar." },
      { property: "og:title", content: "Suas conversas — Lumen" },
      { property: "og:description", content: "Todas as suas cenas de roleplay salvas." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ChatList,
});

function ChatList() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [trashed, setTrashed] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["chats", trashed],
    queryFn: () => loadChats(trashed),
  });
  const offline = useOffline();
  const cachedChats = useOfflineChatList(offline, data);

  async function newBlankChat() {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return;
    const { data, error } = await supabase
      .from("chats")
      .insert({ user_id: auth.user.id, title: "Nova cena" })
      .select("id")
      .single();
    if (error) {
      toast.error(error.message);
      return;
    }
    navigate({ to: "/chat/$chatId", params: { chatId: data.id } });
  }

  async function changeChat(id: string, action: "trash" | "restore" | "delete") {
    if (busyId) return;
    setBusyId(id);
    try {
      if (action === "trash") await moveChatToTrash(id);
      else if (action === "restore") await restoreChat(id);
      else await permanentlyDeleteChat(id);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["chats"] }),
        queryClient.invalidateQueries({ queryKey: ["chat", id] }),
        queryClient.invalidateQueries({ queryKey: ["search-chats"] }),
        queryClient.invalidateQueries({ queryKey: ["search-msgs"] }),
      ]);
      toast.success(action === "trash" ? "Conversa movida para a lixeira." : action === "restore" ? "Conversa restaurada." : "Conversa excluída definitivamente.");
    } catch {
      toast.error("Não foi possível alterar a conversa. Tente novamente.");
    } finally { setBusyId(null); }
  }

  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl px-4 py-12">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-serif text-4xl tracking-tight">Suas conversas</h1>
            <p className="mt-2 text-muted-foreground">Continue de onde parou.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <AppearanceDialog />
            <Button variant="secondary" onClick={() => void newBlankChat()}>
              <Plus className="size-4" /> Cena livre
            </Button>
            <Button asChild>
              <Link to="/characters">
                <MessageSquareHeart className="size-4" /> Escolher personagem
              </Link>
            </Button>
          </div>
        </div>

        <Tabs value={trashed ? "trash" : "active"} onValueChange={(value) => setTrashed(value === "trash")} className="mt-6">
          <TabsList>
            <TabsTrigger value="active"><MessageSquareHeart className="mr-2 size-4" /> Conversas</TabsTrigger>
            <TabsTrigger value="trash"><Trash2 className="mr-2 size-4" /> Lixeira</TabsTrigger>
          </TabsList>
        </Tabs>

        {isError && !offline ? (
          <div className="mt-10 space-y-3">
            <p className="text-muted-foreground">Não foi possível carregar suas conversas.</p>
            <Button variant="secondary" onClick={() => void refetch()}>Tentar novamente</Button>
          </div>
        ) : isLoading && !offline ? (
          <p className="mt-10 text-sm text-muted-foreground">Carregando…</p>
        ) : (cachedChats?.length ?? 0) === 0 ? (
          <div className="mt-10 rounded-2xl border border-dashed border-border p-12 text-center">
            <p className="text-muted-foreground">{offline ? "Nenhuma cópia salva no aparelho ainda. Conecte-se uma vez para guardar suas conversas." : trashed ? "Sua lixeira está vazia." : "Nenhuma conversa ainda."}</p>
            {!trashed && <Button asChild className="mt-5">
              <Link to="/characters">Escolher um personagem</Link>
            </Button>}
          </div>
        ) : (
          <ul className="mt-8 divide-y divide-border/60 overflow-hidden rounded-2xl border border-border/70">
            {(cachedChats ?? []).map((chat) => (
              <li key={chat.id} className="flex items-center gap-2 bg-card/40 px-3 py-4 sm:gap-3 sm:px-5">
                <Link
                  to="/chat/$chatId"
                  params={{ chatId: chat.id }}
                  className="min-w-0 flex-1"
                >
                  <p className="truncate">{chat.title}</p>
                  <p className="text-xs text-muted-foreground">
                    {new Date(chat.updated_at).toLocaleString("pt-BR")}
                  </p>
                </Link>
                {!offline && (<>
                {trashed && <Button size="icon" variant="ghost" aria-label="Restaurar conversa" title="Restaurar conversa"
                  disabled={busyId !== null} onClick={() => void changeChat(chat.id, "restore")}>
                  <RotateCcw className="size-4" />
                </Button>}
                {trashed ? <ConfirmDelete title="Excluir conversa definitivamente?"
                  description="Todas as mensagens desta conversa serão apagadas. Esta ação não pode ser desfeita."
                  onConfirm={() => void changeChat(chat.id, "delete")}>
                  <Button size="icon" variant="ghost" aria-label="Excluir definitivamente" title="Excluir definitivamente" disabled={busyId !== null}>
                    <Trash2 className="size-4" />
                  </Button>
                </ConfirmDelete> : <Button
                  size="icon"
                  variant="ghost"
                  aria-label="Mover para a lixeira"
                  title="Mover para a lixeira"
                  disabled={busyId !== null}
                  onClick={() => void changeChat(chat.id, "trash")}
                >
                  <Trash2 className="size-4" />
                </Button>}
                </>) }
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
