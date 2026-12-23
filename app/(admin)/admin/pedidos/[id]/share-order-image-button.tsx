"use client";

import { useState } from "react";
import { ImageIcon, Loader2Icon } from "lucide-react";

/**
 * Gera a imagem do pedido e compartilha como arquivo: no celular abre a folha de compartilhar
 * (WhatsApp etc.) já com o PNG anexado. Onde o navegador não compartilha arquivos (computador),
 * abre a imagem em uma nova aba para salvar ou copiar.
 */
export function ShareOrderImageButton({ orderId, customerName }: { orderId: string; customerName: string }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/admin/pedidos/${orderId}/resumo-imagem`, { cache: "no-store" });
      if (!response.ok) throw new Error("falhou");
      const blob = await response.blob();
      const file = new File([blob], `pedido-${customerName.split(/\s+/)[0].toLowerCase()}.png`, { type: "image/png" });

      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: `Pedido — ${customerName}` });
        } catch (shareError) {
          // Cancelar a folha de compartilhar não é erro.
          if ((shareError as Error).name !== "AbortError") throw shareError;
        }
      } else {
        window.open(URL.createObjectURL(blob), "_blank", "noopener,noreferrer");
      }
    } catch {
      setError("Não consegui gerar a imagem. Tente de novo.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        onClick={handleClick}
        disabled={loading}
        className="group inline-flex h-10 items-center justify-center gap-2.5 whitespace-nowrap rounded-full border border-foreground/30 px-5 text-sm font-medium text-foreground outline-none transition-colors duration-300 hover:border-foreground hover:bg-foreground hover:text-background focus-visible:ring-2 focus-visible:ring-[var(--gold)] focus-visible:ring-offset-4 focus-visible:ring-offset-background disabled:opacity-60"
      >
        {loading ? <Loader2Icon className="size-3.5 animate-spin" /> : <ImageIcon className="size-3.5" />}
        {loading ? "Gerando imagem…" : "Compartilhar imagem do pedido"}
      </button>
      {error ? <p className="text-xs text-destructive">{error}</p> : null}
    </div>
  );
}
