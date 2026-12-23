"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getActiveStore } from "@/lib/store/get-active-store";
import { getNotOwnerError } from "@/lib/store/ownership";
import { parseOrderImageSettingsForm } from "./image-settings";

export type OrderImageSettingsFormState = { error?: string; success?: boolean };

// A loja é resolvida no servidor (getActiveStore), nunca por id vindo do formulário.
export async function updateOrderImageSettings(
  _prev: OrderImageSettingsFormState,
  formData: FormData,
): Promise<OrderImageSettingsFormState> {
  const parsed = parseOrderImageSettingsForm(formData);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Confira os campos." };

  const store = await getActiveStore();
  const notOwnerError = await getNotOwnerError(store);
  if (notOwnerError) return { error: notOwnerError };

  const value = parsed.data;
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.from("store_order_image_settings").upsert(
    {
      store_id: store.id,
      show_thanks: value.showThanks,
      thanks_message: value.thanksMessage || null,
      show_verse: value.showVerse,
      verse_text: value.verseText || null,
      verse_reference: value.verseReference || null,
      signature: value.signature || null,
      color_background: value.colorBackground || null,
      color_primary: value.colorPrimary || null,
      color_details: value.colorDetails || null,
      show_payment: value.showPayment,
    },
    { onConflict: "store_id" },
  );

  if (error) {
    console.error("updateOrderImageSettings falhou:", error.message);
    return { error: "Não foi possível salvar a personalização da imagem do pedido." };
  }

  revalidatePath("/admin/configuracoes");
  return { success: true };
}
