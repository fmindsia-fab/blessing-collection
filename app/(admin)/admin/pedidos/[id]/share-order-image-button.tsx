"use client";

import { useEffect, useRef, useState } from "react";
import { DownloadIcon, ImageIcon, Loader2Icon, Share2Icon } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

/**
 * "Imagem do pedido": abre um popup com a imagem pronta e os botões Compartilhar e Baixar.
 *
 * Celular (Android e iPhone): "Compartilhar" abre a folha do sistema já com o PNG anexado
 * (WhatsApp, Instagram...). O navegador só permite isso logo após o toque, por isso a imagem é
 * gerada ao abrir o popup e o botão só habilita quando ela está pronta.
 * Onde o navegador não compartilha arquivos (computador, iPhone antigo) o botão baixa o PNG; no
 * iPhone o download pode abrir a imagem em tela cheia, e o aviso explica como salvar.
 */
export function ShareOrderImageButton({ orderId, customerName }: { orderId: string; customerName: string }) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const inFlight = useRef(false);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  async function generate() {
    if (inFlight.current) return;
    inFlight.current = true;
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/admin/pedidos/${orderId}/resumo-imagem`, { cache: "no-store" });
      if (!response.ok) {
        setError(`Não consegui gerar a imagem (erro ${response.status}). Tente de novo.`);
        return;
      }
      const blob = await response.blob();
      const firstName = customerName.trim().split(/\s+/)[0].toLowerCase().replace(/[^a-z0-9]+/g, "") || "cliente";
      setFile(new File([blob], `pedido-${firstName}.png`, { type: "image/png" }));
      setPreviewUrl(URL.createObjectURL(blob));
    } catch {
      setError("Não consegui gerar a imagem. Verifique a conexão e tente de novo.");
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }

  function handleOpen() {
    setOpen(true);
    setNotice(null);
    if (!file) void generate();
  }

  function download(target: File) {
    const url = URL.createObjectURL(target);
    const link = document.createElement("a");
    link.href = url;
    link.download = target.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  async function handleShare() {
    if (!file) return;
    setNotice(null);
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: `Pedido — ${customerName}` });
        return;
      } catch (shareError) {
        // Cancelar a folha de compartilhar não é erro.
        if ((shareError as Error).name === "AbortError") return;
      }
    }
    download(file);
    setNotice("Este aparelho não abriu o compartilhamento. Baixei a imagem; se não aparecer, toque e segure a imagem acima para salvar.");
  }

  function handleDownload() {
    if (!file) return;
    download(file);
    setNotice("Se a imagem não baixar, toque e segure nela acima e escolha salvar.");
  }

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className="group inline-flex h-10 items-center justify-center gap-2.5 whitespace-nowrap rounded-full border border-foreground/30 px-5 text-sm font-medium text-foreground outline-none transition-colors duration-300 hover:border-foreground hover:bg-foreground hover:text-background focus-visible:ring-2 focus-visible:ring-[var(--gold)] focus-visible:ring-offset-4 focus-visible:ring-offset-background"
      >
        <ImageIcon className="size-3.5" />
        Imagem do pedido
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92dvh] max-w-md gap-3 p-4 sm:p-5">
          <DialogTitle>Imagem do pedido</DialogTitle>
          <DialogDescription>Confira e envie para {customerName.trim().split(/\s+/)[0]}.</DialogDescription>

          <div className="min-h-40 flex-1 overflow-y-auto rounded-lg border border-border bg-secondary/40">
            {previewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewUrl} alt={`Imagem do pedido de ${customerName}`} className="block w-full" />
            ) : (
              <div className="flex h-60 flex-col items-center justify-center gap-3 p-6 text-center text-sm text-muted-foreground">
                {loading ? (
                  <>
                    <Loader2Icon className="size-6 animate-spin" />
                    Gerando a imagem…
                  </>
                ) : (
                  <>
                    <p className="text-destructive">{error ?? "A imagem não foi gerada."}</p>
                    <Button type="button" variant="outline" size="sm" onClick={() => void generate()}>
                      Tentar de novo
                    </Button>
                  </>
                )}
              </div>
            )}
          </div>

          {notice ? <p className="text-xs text-muted-foreground">{notice}</p> : null}

          <div className="flex flex-col gap-2 sm:flex-row">
            <Button type="button" onClick={handleShare} disabled={!file} className="h-11 flex-1">
              <Share2Icon className="size-4" />
              Compartilhar
            </Button>
            <Button type="button" variant="outline" onClick={handleDownload} disabled={!file} className="h-11 flex-1">
              <DownloadIcon className="size-4" />
              Baixar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
