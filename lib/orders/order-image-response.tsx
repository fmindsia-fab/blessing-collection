import { ImageResponse } from "next/og";
import {
  OrderImage,
  ORDER_IMAGE_WIDTH,
  getOrderImageHeight,
  loadOrderImageFonts,
  type OrderImageData,
} from "./order-image";

/** Gera o PNG da imagem do pedido (largura fixa de 1080 px; a altura vem do conteúdo). */
export async function renderOrderImage(data: OrderImageData, options: { downloadName?: string } = {}) {
  const fonts = await loadOrderImageFonts();
  return new ImageResponse(<OrderImage data={data} />, {
    width: ORDER_IMAGE_WIDTH,
    height: getOrderImageHeight(data),
    fonts,
    headers: {
      "Cache-Control": "private, no-store",
      ...(options.downloadName ? { "Content-Disposition": `attachment; filename="${options.downloadName}"` } : {}),
    },
  });
}
