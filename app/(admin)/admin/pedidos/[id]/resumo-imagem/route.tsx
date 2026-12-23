import { ImageResponse } from "next/og";
import { getActiveStore } from "@/lib/store/get-active-store";
import { getStorePrivate } from "@/lib/store/private";
import { getOrder } from "@/lib/orders/queries";
import { describeItemVariants } from "@/lib/orders/item-variants";
import { formatCpfCnpj } from "@/lib/br/document";
import { buildPixPayload, normalizePixKey } from "@/lib/pix/br-code";
import { qrSvgDataUri } from "@/lib/qr/svg";
import {
  OrderImage,
  ORDER_IMAGE_WIDTH,
  fetchImageAsPng,
  getCardSize,
  getOrderImageHeight,
  loadOrderImageFonts,
  type OrderImageData,
} from "@/lib/orders/order-image";

// Painel da dona: o proxy.ts já exige login em /admin e getOrder filtra por store_id (RLS).
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const store = await getActiveStore();
  const result = await getOrder(store.id, id);
  if (!result) return new Response("Pedido não encontrado", { status: 404 });

  const { order, items } = result;
  const storePrivate = await getStorePrivate(store.id);

  const card = getCardSize(items.length);
  const [logo, covers, fonts] = await Promise.all([
    fetchImageAsPng(store.logo_url ?? null, { width: 520, height: 150 }, "inside"),
    Promise.all(items.map((item) => fetchImageAsPng(item.coverImageUrl, card, "cover"))),
    loadOrderImageFonts(),
  ]);

  const paidAmount =
    (order.deposit_paid_at ? Number(order.deposit_amount) : 0) + (order.balance_paid_at ? Number(order.balance_amount) : 0);
  const totalAmount = Number(order.total_amount);
  // Chave Pix só quando ainda há o que pagar (e o pedido não foi cancelado).
  const needsPayment = order.status !== "cancelled" && totalAmount - paidAmount > 0;

  const rawKey = needsPayment ? storePrivate.pix_key : null;
  const normalizedKey = rawKey ? normalizePixKey(rawKey) : null;
  const pixPayload = normalizedKey
    ? buildPixPayload({ key: normalizedKey, merchantName: store.name, merchantCity: store.city })
    : null;
  const pixQr = pixPayload ? await qrSvgDataUri(pixPayload) : null;
  const keyDigits = normalizedKey && /^\d{11}$|^\d{14}$/.test(normalizedKey) ? normalizedKey : null;
  const pixKeyLabel = keyDigits ? formatCpfCnpj(keyDigits) : (normalizedKey ?? rawKey);

  const data: OrderImageData = {
    storeName: store.name,
    logo,
    customerName: order.customer?.name ?? "Cliente",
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
    pixKey: pixKeyLabel,
    pixKeyType: keyDigits ? (keyDigits.length === 14 ? "CNPJ" : "CPF") : null,
    pixQr,
  };

  const download = new URL(_request.url).searchParams.get("baixar") === "1";

  return new ImageResponse(<OrderImage data={data} />, {
    width: ORDER_IMAGE_WIDTH,
    height: getOrderImageHeight(data),
    fonts,
    headers: {
      "Cache-Control": "private, no-store",
      ...(download ? { "Content-Disposition": `attachment; filename="pedido-${id.slice(0, 8)}.png"` } : {}),
    },
  });
}
