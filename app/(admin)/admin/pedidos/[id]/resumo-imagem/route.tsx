import { getActiveStore } from "@/lib/store/get-active-store";
import { getPixBeneficiaryName, getStorePrivate } from "@/lib/store/private";
import { getOrder } from "@/lib/orders/queries";
import { describeItemVariants } from "@/lib/orders/item-variants";
import { describePixKey } from "@/lib/pix/display";
import { LOGO_BOX, fetchImageAsPng, getCardSize, type OrderImageData } from "@/lib/orders/order-image";
import { renderOrderImage } from "@/lib/orders/order-image-response";
import {
  DEFAULT_SIGNATURE,
  DEFAULT_THANKS_MESSAGE,
  fillTokens,
  getOrderImageSettings,
  resolveOrderImageStyle,
} from "@/lib/orders/image-settings";

// Painel da dona: o proxy.ts já exige login em /admin e getOrder filtra por store_id (RLS).
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const store = await getActiveStore();
  const result = await getOrder(store.id, id);
  if (!result) return new Response("Pedido não encontrado", { status: 404 });

  const { order, items } = result;
  const [storePrivate, settings, beneficiary] = await Promise.all([
    getStorePrivate(store.id),
    getOrderImageSettings(store.id),
    getPixBeneficiaryName(store.id),
  ]);

  const card = getCardSize(items.length);
  const [logo, covers] = await Promise.all([
    fetchImageAsPng(store.logo_url ?? null, LOGO_BOX, "inside"),
    Promise.all(items.map((item) => fetchImageAsPng(item.coverImageUrl, card, "cover"))),
  ]);

  const paidAmount =
    (order.deposit_paid_at ? Number(order.deposit_amount) : 0) + (order.balance_paid_at ? Number(order.balance_amount) : 0);
  const totalAmount = Number(order.total_amount);
  // Pedido pago (ou cancelado) nunca pede pagamento.
  const needsPayment = order.status !== "cancelled" && totalAmount - paidAmount > 0;
  const pix = describePixKey(storePrivate.pix_key);

  const customerFirstName = (order.customer?.name ?? "Cliente").trim().split(/\s+/)[0];
  const tokens = { cliente: customerFirstName, loja: store.name };

  const data: OrderImageData = {
    storeName: store.name,
    logo,
    customerFirstName,
    orderCode: id.slice(0, 6).toUpperCase(),
    orderDate: order.order_date,
    items: items.map((item, index) => ({
      name: item.product?.name ?? item.custom_name ?? "Item",
      variantName: describeItemVariants(item.variants),
      quantity: item.quantity,
      unitPrice: Number(item.unit_price),
      coverDataUri: covers[index]?.dataUri ?? null,
    })),
    totalAmount,
    paidAmount,
    payment: settings.showPayment && needsPayment && pix ? { ...pix, beneficiary } : null,
    thanks: settings.showThanks ? fillTokens(settings.thanksMessage, DEFAULT_THANKS_MESSAGE, tokens) : null,
    verse: settings.showVerse && settings.verseText.trim()
      ? { text: settings.verseText.trim(), reference: settings.verseReference.trim() }
      : null,
    signature: fillTokens(settings.signature, DEFAULT_SIGNATURE, tokens),
    style: resolveOrderImageStyle(settings, store),
  };

  const download = new URL(request.url).searchParams.get("baixar") === "1";
  return renderOrderImage(data, download ? { downloadName: `pedido-${id.slice(0, 8)}.png` } : {});
}
