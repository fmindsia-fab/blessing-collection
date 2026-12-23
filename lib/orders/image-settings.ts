import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { HEX_COLOR_PATTERN } from "@/lib/store/branding";

// Personalização da imagem do pedido, por loja (migration 0054). Sem linha salva (ou sem a
// migration aplicada ainda) vale o padrão: cores da marca da loja, agradecimento genérico, sem
// versículo. Nenhum texto religioso, cor ou dado da Blessing fica fixo no código.

export type OrderImageSettings = {
  showThanks: boolean;
  thanksMessage: string;
  showVerse: boolean;
  verseText: string;
  verseReference: string;
  signature: string;
  colorBackground: string;
  colorPrimary: string;
  colorDetails: string;
  showPayment: boolean;
};

/** Vazio = usar o padrão (cor da marca da loja, texto genérico). */
export const ORDER_IMAGE_SETTINGS_DEFAULTS: OrderImageSettings = {
  showThanks: true,
  thanksMessage: "",
  showVerse: false,
  verseText: "",
  verseReference: "",
  signature: "",
  colorBackground: "",
  colorPrimary: "",
  colorDetails: "",
  showPayment: true,
};

export const DEFAULT_THANKS_MESSAGE =
  "{cliente}, obrigada por escolher nossas peças e valorizar o trabalho artesanal.";
export const DEFAULT_SIGNATURE = "Com carinho, {loja}";
export const DEFAULT_BACKGROUND = "#faf6ee";

const optionalHex = z
  .string()
  .trim()
  .refine((value) => value === "" || HEX_COLOR_PATTERN.test(value), "Cor inválida");

export const orderImageSettingsSchema = z.object({
  showThanks: z.boolean(),
  thanksMessage: z.string().trim().max(400, "Use no máximo 400 caracteres"),
  showVerse: z.boolean(),
  verseText: z.string().trim().max(300, "Use no máximo 300 caracteres"),
  verseReference: z.string().trim().max(60, "Use no máximo 60 caracteres"),
  signature: z.string().trim().max(80, "Use no máximo 80 caracteres"),
  colorBackground: optionalHex,
  colorPrimary: optionalHex,
  colorDetails: optionalHex,
  showPayment: z.boolean(),
});

/** Lê o formulário (checkboxes viram boolean) no formato do schema de configurações. */
export function parseOrderImageSettingsForm(formData: FormData) {
  const text = (key: string) => String(formData.get(key) ?? "");
  return orderImageSettingsSchema.safeParse({
    showThanks: formData.get("showThanks") === "on",
    thanksMessage: text("thanksMessage"),
    showVerse: formData.get("showVerse") === "on",
    verseText: text("verseText"),
    verseReference: text("verseReference"),
    signature: text("signature"),
    colorBackground: text("colorBackground"),
    colorPrimary: text("colorPrimary"),
    colorDetails: text("colorDetails"),
    showPayment: formData.get("showPayment") === "on",
  });
}

const COLUMNS =
  "show_thanks, thanks_message, show_verse, verse_text, verse_reference, signature, color_background, color_primary, color_details, show_payment";

/** Só a dona lê a própria linha (RLS). Qualquer falha cai no padrão: a imagem nunca deixa de sair. */
export async function getOrderImageSettings(storeId: string): Promise<OrderImageSettings> {
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase
    .from("store_order_image_settings")
    .select(COLUMNS)
    .eq("store_id", storeId)
    .maybeSingle();

  if (error || !data) return ORDER_IMAGE_SETTINGS_DEFAULTS;

  return {
    showThanks: data.show_thanks,
    thanksMessage: data.thanks_message ?? "",
    showVerse: data.show_verse,
    verseText: data.verse_text ?? "",
    verseReference: data.verse_reference ?? "",
    signature: data.signature ?? "",
    colorBackground: data.color_background ?? "",
    colorPrimary: data.color_primary ?? "",
    colorDetails: data.color_details ?? "",
    showPayment: data.show_payment,
  };
}

// ---- Estilo resolvido (puro, testável) ------------------------------------------------------

export type OrderImageStyle = {
  background: string;
  primary: string;
  details: string;
  /** Cor do texto sobre o fundo e sobre o bloco principal, escolhida pelo contraste. */
  ink: string;
  muted: string;
  onPrimary: string;
  onPrimaryMuted: string;
};

function luminance(hex: string): number {
  const channel = (start: number) => {
    const value = parseInt(hex.slice(start, start + 2), 16) / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

function validHex(value: string | null | undefined, fallback: string): string {
  return value && HEX_COLOR_PATTERN.test(value) ? value : fallback;
}

/** Texto escuro sobre cor clara e claro sobre cor escura (limiar de contraste WCAG ≈ 0,18). */
function readable(bg: string, dark: string, light: string): string {
  return luminance(bg) > 0.18 ? dark : light;
}

export function resolveOrderImageStyle(
  settings: Pick<OrderImageSettings, "colorBackground" | "colorPrimary" | "colorDetails">,
  store: { color_primary: string; color_accent: string },
): OrderImageStyle {
  const background = validHex(settings.colorBackground, DEFAULT_BACKGROUND);
  const primary = validHex(settings.colorPrimary, validHex(store.color_primary, "#3d2b22"));
  const details = validHex(settings.colorDetails, validHex(store.color_accent, "#b08d57"));

  return {
    background,
    primary,
    details,
    ink: readable(background, "#2f2622", "#f7f1ea"),
    muted: readable(background, "#7a6e66", "#cfc4ba"),
    onPrimary: readable(primary, "#2f2622", "#fbf7f0"),
    onPrimaryMuted: readable(primary, "#5b4f47", "#e4d9cc"),
  };
}

/** Troca {cliente} (primeiro nome) e {loja} no texto; vazio cai no padrão informado. */
export function fillTokens(template: string, fallback: string, tokens: { cliente: string; loja: string }): string {
  const text = template.trim() || fallback;
  return text.replaceAll("{cliente}", tokens.cliente).replaceAll("{loja}", tokens.loja);
}
