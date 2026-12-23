import type React from "react";
import sharp from "sharp";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { formatBRL, formatOrderDate } from "./labels";

// Imagem de resumo do pedido (PNG) para enviar à cliente pelo WhatsApp: logo da loja, nome da
// cliente, capa de cada peça com as variações escolhidas, total e chave Pix.
// Montada por código (Satori/ImageResponse), não por IA generativa: texto, valores e chave Pix
// precisam sair exatamente certos, e um modelo de imagem erra letras e números.

export const ORDER_IMAGE_WIDTH = 1080;
const GAP = 28;

export type OrderImageItem = {
  name: string;
  variantName: string | null;
  quantity: number;
  unitPrice: number;
  /** Capa já convertida para PNG (data URI), ou null quando a peça não tem foto. */
  coverDataUri: string | null;
};

export type OrderImageData = {
  storeName: string;
  logo: { dataUri: string; width: number; height: number } | null;
  customerName: string;
  orderDate: string;
  items: OrderImageItem[];
  totalAmount: number;
  paidAmount: number;
  /** Só preenchida quando ainda há valor a receber; senão a chave Pix não aparece. */
  pixKey: string | null;
  /** Tipo da chave para o rótulo ("CNPJ", "CPF"...), quando dá para saber. */
  pixKeyType: string | null;
  /** QR do "Pix copia e cola" (data URI SVG); null quando a chave não é reconhecida. */
  pixQr: string | null;
};

/** Tamanho do cartão de foto: uma peça sozinha fica grande; duas ou mais ficam lado a lado. */
export function getCardSize(itemCount: number): { width: number; height: number } {
  return itemCount === 1 ? { width: 640, height: 600 } : { width: 450, height: 520 };
}

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

/**
 * Baixa uma imagem do Storage da loja e devolve PNG em data URI (Satori não lê WebP, que é o
 * formato de várias capas). Só aceita https em *.supabase.co. Qualquer falha devolve null e a
 * imagem sai sem essa foto, em vez de quebrar o resumo inteiro.
 */
export async function fetchImageAsPng(
  url: string | null,
  box: { width: number; height: number },
  fit: "cover" | "inside",
): Promise<{ dataUri: string; width: number; height: number } | null> {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || !parsed.hostname.endsWith(".supabase.co")) return null;

    const response = await fetch(parsed, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) return null;
    const input = Buffer.from(await response.arrayBuffer());
    if (input.length > MAX_IMAGE_BYTES) return null;

    // 2x para ficar nítida em tela de celular.
    const { data, info } = await sharp(input)
      .rotate()
      .resize(box.width * 2, box.height * 2, { fit, withoutEnlargement: fit === "inside" })
      .png()
      .toBuffer({ resolveWithObject: true });

    return {
      dataUri: `data:image/png;base64,${data.toString("base64")}`,
      width: fit === "inside" ? Math.round(info.width / 2) : box.width,
      height: fit === "inside" ? Math.round(info.height / 2) : box.height,
    };
  } catch {
    return null;
  }
}

let fontsPromise: Promise<{ name: string; data: Buffer; weight: 600 | 700; style: "normal" }[]> | null = null;

/** Playfair Display (serifada, como o logo) para os textos e Lora para os números: a Playfair usa
 * algarismos "antigos" (o 9 e o 0 desalinhados), ruins para ler valores e a chave Pix. Lidas uma vez. */
export function loadOrderImageFonts() {
  fontsPromise ??= Promise.all(
    (["Playfair", "Lora"] as const).flatMap((name) =>
      ([600, 700] as const).map(async (weight) => ({
        name,
        data: await readFile(join(process.cwd(), "assets", "fonts", `${name.toLowerCase()}-${weight}.woff`)),
        weight,
        style: "normal" as const,
      })),
    ),
  );
  return fontsPromise;
}

export function getOrderImageHeight(data: OrderImageData): number {
  const { height } = getCardSize(data.items.length);
  const rows = Math.ceil(data.items.length / 2);
  const header = 330;
  const photos = rows * height + (rows - 1) * GAP;
  const total = 150 + (data.paidAmount > 0 ? 110 : 0);
  const pix = data.pixKey ? (data.pixQr ? 300 : 330) : 0;
  const footer = 190;
  // Uma peça só: o selo com nome e preço fica abaixo da foto, não por cima.
  const badgeBelow = data.items.length === 1 ? 150 : 0;
  return header + photos + badgeBelow + 40 + total + pix + footer;
}

const NUM = "Lora, serif";

const C = {
  wine: "#6e1230",
  wineDark: "#4f0b22",
  gold: "#c9a24b",
  goldLight: "#f3d27a",
  cream: "#fff4ea",
  ink: "#5c0f2a",
  muted: "#7a5a55",
};

function Heart({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={C.gold} strokeWidth="1.6" strokeLinejoin="round">
      <path d="M12 20.5C6 15.6 3.2 12.6 3.2 9.2 3.2 6.8 5 5 7.3 5c1.8 0 3.5 1 4.7 2.8C13.2 6 14.9 5 16.7 5 19 5 20.8 6.8 20.8 9.2c0 3.4-2.8 6.4-8.8 11.3z" />
    </svg>
  );
}

function Badge({
  item,
  count,
  style,
}: {
  item: OrderImageItem;
  count: number;
  style: React.CSSProperties;
}) {
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        padding: "14px 20px 16px 20px",
        background: "rgba(255, 246, 238, 0.97)",
        border: "2px solid #f0d9b8",
        borderRadius: 40,
        ...style,
      }}
    >
      <div style={{ display: "flex", fontSize: count === 1 ? 40 : 32, fontWeight: 700, textAlign: "center", lineHeight: 1.15, color: C.wineDark }}>
        {item.name}
      </div>
      {item.variantName ? (
        <div style={{ display: "flex", fontSize: 21, textAlign: "center", color: C.muted, marginTop: 4, lineHeight: 1.2 }}>
          {item.variantName}
        </div>
      ) : null}
      <div style={{ display: "flex", width: "86%", height: 1, background: C.gold, margin: "8px 0 6px 0" }} />
      <div style={{ display: "flex", fontFamily: NUM, fontSize: count === 1 ? 44 : 38, fontWeight: 700, color: C.wineDark }}>
        {item.quantity > 1 ? `${item.quantity}× ` : ""}
        {formatBRL(item.unitPrice)}
      </div>
    </div>
  );
}

export function OrderImage({ data }: { data: OrderImageData }) {
  const pending = Math.max(0, data.totalAmount - data.paidAmount);
  const count = data.items.length;
  const card = getCardSize(count);
  const totalLabel = count === 1 ? "Total da peça:" : `Total das ${count} peças:`;
  const serif = "Playfair, serif";

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        background: "linear-gradient(180deg, #fbece3 0%, #f6dfd3 100%)",
        fontFamily: serif,
        color: C.ink,
        padding: 26,
      }}
    >
      {/* Moldura dourada */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          width: "100%",
          height: "100%",
          border: `3px solid ${C.gold}`,
          borderRadius: 22,
          padding: "34px 44px 0 44px",
        }}
      >
        {/* Logo */}
        <div style={{ display: "flex", justifyContent: "center", alignItems: "center", minHeight: 130 }}>
          {data.logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={data.logo.dataUri} width={data.logo.width} height={data.logo.height} alt="" />
          ) : (
            <div style={{ display: "flex", fontSize: 84, fontWeight: 700, color: C.wineDark }}>{data.storeName}</div>
          )}
        </div>

        {/* Cliente */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginTop: 22 }}>
          <div style={{ display: "flex", fontSize: 22, letterSpacing: 6, color: C.gold, textTransform: "uppercase", fontWeight: 600 }}>
            Pedido de
          </div>
          <div style={{ display: "flex", fontSize: 54, fontWeight: 700, marginTop: 6, textAlign: "center", color: C.wineDark }}>
            {data.customerName}
          </div>
          <div style={{ display: "flex", fontFamily: NUM, fontSize: 22, color: C.muted, marginTop: 6 }}>{formatOrderDate(data.orderDate)}</div>
        </div>

        {/* Fotos das peças */}
        <div
          style={{
            display: "flex",
            flexWrap: count === 1 ? "nowrap" : "wrap",
            flexDirection: count === 1 ? "column" : "row",
            alignItems: count === 1 ? "center" : "flex-start",
            justifyContent: "center",
            marginTop: 34,
            width: "100%",
            position: "relative",
          }}
        >
          {data.items.map((item, index) => (
            <div
              key={index}
              style={{
                display: "flex",
                position: "relative",
                width: card.width,
                height: card.height,
                marginLeft: index % 2 === 1 ? GAP : 0,
                marginTop: index >= 2 ? GAP : 0,
                borderRadius: 64,
                border: "5px solid #fffaf5",
                background: "#ead3c6",
                overflow: "hidden",
              }}
            >
              {item.coverDataUri ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={item.coverDataUri}
                  width={card.width}
                  height={card.height}
                  alt=""
                  style={{ position: "absolute", top: 0, left: 0, objectFit: "cover" }}
                />
              ) : null}

              {count > 1 ? <Badge item={item} count={count} style={{ position: "absolute", left: 22, right: 22, bottom: 22 }} /> : null}
            </div>
          ))}
          {count === 1 ? (
            <Badge item={data.items[0]} count={1} style={{ width: 560, marginTop: -64 }} />
          ) : null}
          {count === 2 ? (
            <div
              style={{
                position: "absolute",
                left: "50%",
                top: card.height / 2 - 40,
                marginLeft: -34,
                width: 68,
                height: 68,
                alignItems: "center",
                justifyContent: "center",
                display: "flex",
                borderRadius: 34,
                background: "#fff4ea",
                border: `3px solid ${C.gold}`,
              }}
            >
              <div style={{ position: "absolute", display: "flex", width: 34, height: 8, borderRadius: 4, background: C.wine }} />
              <div style={{ position: "absolute", display: "flex", width: 8, height: 34, borderRadius: 4, background: C.wine }} />
            </div>
          ) : null}
        </div>

        {/* Total */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            marginTop: 40,
            padding: "20px 56px",
            background: `linear-gradient(180deg, #8a1c3f 0%, ${C.wineDark} 100%)`,
            border: `3px solid ${C.gold}`,
            borderRadius: 90,
            minWidth: 720,
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
            <div style={{ display: "flex", fontSize: 34, fontWeight: 600, color: "#fbe9c6" }}>{totalLabel}</div>
            <div style={{ display: "flex", fontFamily: NUM, fontSize: 80, fontWeight: 700, color: C.goldLight, lineHeight: 1.05 }}>
              {formatBRL(data.totalAmount)}
            </div>
          </div>
        </div>

        {data.paidAmount > 0 ? (
          <div style={{ display: "flex", fontFamily: NUM, justifyContent: "center", marginTop: 22, fontSize: 30, color: C.muted }}>
            <div style={{ display: "flex" }}>Já pago {formatBRL(Math.min(data.paidAmount, data.totalAmount))}</div>
            <div style={{ display: "flex", margin: "0 18px", color: C.gold }}>|</div>
            <div style={{ display: "flex", fontWeight: 700, color: C.wine }}>
              {pending > 0 ? `Falta ${formatBRL(pending)}` : "Pagamento completo"}
            </div>
          </div>
        ) : null}

        {/* Pix */}
        {data.pixKey ? (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", marginTop: 34 }}>
            {data.pixQr ? (
              <div style={{ display: "flex", padding: 12, background: "#ffffff", border: `2px solid ${C.gold}`, borderRadius: 24, marginRight: 36 }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={data.pixQr} width={220} height={220} alt="" />
              </div>
            ) : null}
            <div style={{ display: "flex", flexDirection: "column", alignItems: data.pixQr ? "flex-start" : "center" }}>
              <div style={{ display: "flex", fontSize: 50, fontWeight: 700, color: C.wine }}>Pague com Pix</div>
              <div
                style={{
                  display: "flex",
                  marginTop: 12,
                  padding: "6px 30px",
                  fontSize: 26,
                  fontWeight: 700,
                  color: C.wineDark,
                  background: "linear-gradient(180deg, #fff3d6 0%, #f3dca8 100%)",
                  border: `2px solid ${C.gold}`,
                  borderRadius: 40,
                }}
              >
                {data.pixKeyType ? `Chave Pix (${data.pixKeyType})` : "Chave Pix"}
              </div>
              <div style={{ display: "flex", fontFamily: NUM, fontSize: data.pixQr ? 46 : 58, fontWeight: 700, marginTop: 12, color: C.wine }}>
                {data.pixKey}
              </div>
              <div style={{ display: "flex", fontSize: 30, fontWeight: 600, color: C.wineDark, marginTop: 2 }}>{data.storeName}</div>
              {data.pixQr ? (
                <div style={{ display: "flex", fontSize: 20, color: C.muted, marginTop: 6 }}>ou aponte a câmera do banco para o QR Code</div>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* Rodapé */}
        <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "center", width: "100%" }}>
          <div style={{ display: "flex", width: 240, height: 2, background: C.gold }} />
          <div style={{ display: "flex", margin: "0 22px" }}>
            <Heart size={56} />
          </div>
          <div style={{ display: "flex", width: 240, height: 2, background: C.gold }} />
        </div>
      </div>
    </div>
  );
}
