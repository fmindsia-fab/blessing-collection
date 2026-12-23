import { getActiveStore } from "@/lib/store/get-active-store";
import { getPixBeneficiaryName, getStorePrivate } from "@/lib/store/private";
import { describePixKey } from "@/lib/pix/display";
import { LOGO_BOX, fetchImageAsPng, type OrderImageData } from "@/lib/orders/order-image";
import { renderOrderImage } from "@/lib/orders/order-image-response";
import {
  DEFAULT_SIGNATURE,
  DEFAULT_THANKS_MESSAGE,
  fillTokens,
  parseOrderImageSettingsForm,
  resolveOrderImageStyle,
} from "@/lib/orders/image-settings";

// Prévia da personalização: recebe os campos do formulário (ainda não salvos) e desenha um pedido
// de exemplo com os dados reais da loja (logo, Pix, cores). Exige login (/admin) e não grava nada.
export async function POST(request: Request) {
  const parsed = parseOrderImageSettingsForm(await request.formData());
  if (!parsed.success) return new Response(parsed.error.issues[0]?.message ?? "Campos inválidos", { status: 400 });

  const settings = parsed.data;
  const store = await getActiveStore();
  const [storePrivate, beneficiary, logo] = await Promise.all([
    getStorePrivate(store.id),
    getPixBeneficiaryName(store.id),
    fetchImageAsPng(store.logo_url ?? null, LOGO_BOX, "inside"),
  ]);
  const pix = describePixKey(storePrivate.pix_key);
  const tokens = { cliente: "Maria", loja: store.name };

  const data: OrderImageData = {
    storeName: store.name,
    logo,
    customerFirstName: "Maria",
    orderCode: "A1B2C3",
    orderDate: new Date().toISOString().slice(0, 10),
    items: [
      { name: "Peça de exemplo", variantName: "Cor e acabamento", quantity: 1, unitPrice: 129.9, coverDataUri: null },
      { name: "Outra peça", variantName: null, quantity: 2, unitPrice: 45, coverDataUri: null },
    ],
    totalAmount: 219.9,
    paidAmount: 0,
    payment: settings.showPayment && pix ? { ...pix, beneficiary } : null,
    thanks: settings.showThanks ? fillTokens(settings.thanksMessage, DEFAULT_THANKS_MESSAGE, tokens) : null,
    verse: settings.showVerse && settings.verseText ? { text: settings.verseText, reference: settings.verseReference } : null,
    signature: fillTokens(settings.signature, DEFAULT_SIGNATURE, tokens),
    style: resolveOrderImageStyle(settings, store),
  };

  return renderOrderImage(data);
}
