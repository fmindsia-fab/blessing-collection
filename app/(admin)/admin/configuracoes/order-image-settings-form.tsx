"use client";

import { useActionState, useRef, useState } from "react";
import { updateOrderImageSettings, type OrderImageSettingsFormState } from "@/lib/orders/image-settings-actions";
import type { OrderImageSettings } from "@/lib/orders/image-settings";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { FormFooter } from "@/components/admin/form-footer";

const initialState: OrderImageSettingsFormState = {};

function ColorField({
  name,
  label,
  value,
  fallback,
  onChange,
}: {
  name: string;
  label: string;
  value: string;
  /** Cor usada quando o campo está vazio (cor da marca da loja ou padrão). */
  fallback: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={name}>{label}</Label>
      <div className="flex items-center gap-2">
        <input
          id={name}
          type="color"
          value={value || fallback}
          onChange={(event) => onChange(event.target.value)}
          className="h-10 w-14 cursor-pointer rounded-md border border-border bg-transparent p-1"
        />
        <input type="hidden" name={name} value={value} />
        <span className="text-xs text-muted-foreground">{value ? value.toUpperCase() : "Cor da marca"}</span>
        {value ? (
          <button
            type="button"
            onClick={() => onChange("")}
            className="text-xs font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground"
          >
            Usar padrão
          </button>
        ) : null}
      </div>
    </div>
  );
}

function Toggle({ name, label, defaultChecked }: { name: string; label: string; defaultChecked: boolean }) {
  return (
    <label className="flex cursor-pointer items-center gap-3 text-sm font-medium">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="size-5 accent-[var(--gold)]" />
      {label}
    </label>
  );
}

export function OrderImageSettingsForm({
  settings,
  brand,
}: {
  settings: OrderImageSettings;
  brand: { primary: string; details: string; background: string };
}) {
  const [state, formAction, isPending] = useActionState(updateOrderImageSettings, initialState);
  const formRef = useRef<HTMLFormElement>(null);
  const [colors, setColors] = useState({
    colorBackground: settings.colorBackground,
    colorPrimary: settings.colorPrimary,
    colorDetails: settings.colorDetails,
  });
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  async function handlePreview() {
    if (!formRef.current) return;
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      const response = await fetch("/admin/configuracoes/previa-pedido", {
        method: "POST",
        body: new FormData(formRef.current),
      });
      if (!response.ok) throw new Error(await response.text());
      const blob = await response.blob();
      setPreviewUrl((old) => {
        if (old) URL.revokeObjectURL(old);
        return URL.createObjectURL(blob);
      });
    } catch (error) {
      setPreviewError(error instanceof Error && error.message ? error.message : "Não consegui gerar a prévia.");
    } finally {
      setPreviewLoading(false);
    }
  }

  return (
    <form ref={formRef} action={formAction} className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold tracking-tight">Imagem do pedido</h2>
        <p className="text-sm text-muted-foreground">
          Personalize a imagem que você envia à cliente. Use <code>{"{cliente}"}</code> (primeiro nome) e{" "}
          <code>{"{loja}"}</code> nos textos.
        </p>
      </div>

      <fieldset className="flex flex-col gap-3">
        <Toggle name="showThanks" label="Mostrar mensagem de agradecimento" defaultChecked={settings.showThanks} />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="thanksMessage">Mensagem de agradecimento</Label>
          <Textarea
            id="thanksMessage"
            name="thanksMessage"
            defaultValue={settings.thanksMessage}
            maxLength={400}
            rows={3}
            placeholder="{cliente}, obrigada por escolher nossas peças e valorizar o trabalho artesanal."
          />
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <Toggle name="showVerse" label="Mostrar versículo bíblico" defaultChecked={settings.showVerse} />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="verseText">Texto do versículo</Label>
          <Textarea id="verseText" name="verseText" defaultValue={settings.verseText} maxLength={300} rows={2} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="verseReference">Referência</Label>
          <Input id="verseReference" name="verseReference" defaultValue={settings.verseReference} maxLength={60} />
        </div>
      </fieldset>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="signature">Assinatura</Label>
        <Input
          id="signature"
          name="signature"
          defaultValue={settings.signature}
          maxLength={80}
          placeholder="Com carinho, {loja}"
        />
      </div>

      <fieldset className="grid gap-4 sm:grid-cols-3">
        <ColorField
          name="colorBackground"
          label="Cor de fundo"
          value={colors.colorBackground}
          fallback={brand.background}
          onChange={(value) => setColors((old) => ({ ...old, colorBackground: value }))}
        />
        <ColorField
          name="colorPrimary"
          label="Cor principal"
          value={colors.colorPrimary}
          fallback={brand.primary}
          onChange={(value) => setColors((old) => ({ ...old, colorPrimary: value }))}
        />
        <ColorField
          name="colorDetails"
          label="Cor dos detalhes"
          value={colors.colorDetails}
          fallback={brand.details}
          onChange={(value) => setColors((old) => ({ ...old, colorDetails: value }))}
        />
      </fieldset>

      <Toggle name="showPayment" label="Mostrar dados de pagamento (Pix)" defaultChecked={settings.showPayment} />
      <p className="-mt-3 text-xs text-muted-foreground">
        Pedido já pago nunca mostra o Pix, mesmo com esta opção ligada.
      </p>

      <div className="flex flex-col gap-3 rounded-xl border border-dashed border-border p-4">
        <Button type="button" variant="outline" size="sm" onClick={handlePreview} disabled={previewLoading} className="w-fit">
          {previewLoading ? "Gerando prévia..." : "Ver prévia"}
        </Button>
        {previewError ? <p className="text-sm text-destructive">{previewError}</p> : null}
        {previewUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={previewUrl} alt="Prévia da imagem do pedido" className="w-full max-w-sm rounded-lg border border-border" />
        ) : (
          <p className="text-xs text-muted-foreground">
            A prévia usa um pedido de exemplo com o logo, o Pix e as cores da sua loja, sem salvar nada.
          </p>
        )}
      </div>

      <FormFooter
        isPending={isPending}
        error={state.error}
        success={state.success}
        successMessage="Personalização salva."
      />
    </form>
  );
}
