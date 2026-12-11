import { WifiOff } from "lucide-react";

/** Aviso fixo no topo: você está sem internet. Mostra o que ainda funciona. */
export function OfflineBanner({ queued }: { queued: number }) {
  return (
    <div className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-sm text-foreground">
      <div className="mx-auto flex w-full max-w-3xl items-center gap-2">
        <WifiOff className="size-4 shrink-0 text-amber-300" />
        <p className="min-w-0 flex-1">
          Você está sem internet. Dá para ler as conversas salvas e ouvir com a voz do aparelho.
          {queued > 0 && (
            <>
              {" "}
              {queued === 1
                ? "1 mensagem aguardando a internet voltar."
                : `${queued} mensagens aguardando a internet voltar.`}
            </>
          )}
        </p>
      </div>
    </div>
  );
}
