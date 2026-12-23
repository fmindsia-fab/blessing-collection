import sharp from "sharp";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { formatBRL, formatOrderDate } from "./labels";
import type { OrderImageStyle } from "./image-settings";

// Imagem de resumo do pedido (PNG) para enviar à cliente pelo WhatsApp. Composição editorial
// sóbria: logo, "Especialmente para você", fotos originais das peças com as informações abaixo,
// total, pagamento via Pix e agradecimento. Montada por código (Satori/ImageResponse), nunca por
// IA generativa: fotos, valores e chave Pix saem exatamente como cadastrados.

export const ORDER_IMAGE_WIDTH = 1080;
/** Logo 25% menor que a primeira versão (520×150), mesma proporção. */
export const LOGO_BOX = { width: 390, height: 112 };

const FRAME_INSET = 28;
const SIDE_PADDING = 56;
const CONTENT_WIDTH = ORDER_IMAGE_WIDTH - 2 * (FRAME_INSET + SIDE_PADDING); // 912
const GAP = 32;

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
  customerFirstName: string;
  /** Código curto do pedido, discreto no cabeçalho. */
  orderCode: string;
  orderDate: string;
  items: OrderImageItem[];
  totalAmount: number;
  paidAmount: number;
  /** Só preenchido quando ainda há valor a receber e a loja quer mostrar o pagamento. */
  payment: { type: string; label: string; beneficiary: string | null } | null;
  thanks: string | null;
  verse: { text: string; reference: string } | null;
  signature: string;
  style: OrderImageStyle;
};

/** Tamanho da foto: uma peça fica grande e centralizada; duas ou mais ficam em duas colunas. */
export function getCardSize(itemCount: number): { width: number; height: number } {
  return itemCount === 1 ? { width: 600, height: 600 } : { width: (CONTENT_WIDTH - GAP) / 2, height: 520 };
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

    // 2x para ficar nítida em tela de celular. A foto só é recortada para caber no quadro.
    const { data, info } = await sharp(input)
      .rotate()
      .resize(Math.round(box.width * 2), Math.round(box.height * 2), { fit, withoutEnlargement: fit === "inside" })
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

type OrderImageFont = { name: string; data: Buffer; weight: 400 | 500 | 600; style: "normal" | "italic" };
let fontsPromise: Promise<OrderImageFont[]> | null = null;

const FONT_FILES: { name: string; file: string; weight: 400 | 500 | 600; style: "normal" | "italic" }[] = [
  { name: "Cormorant", file: "cormorant-500-normal", weight: 500, style: "normal" },
  { name: "Cormorant", file: "cormorant-600-normal", weight: 600, style: "normal" },
  { name: "Cormorant", file: "cormorant-500-italic", weight: 500, style: "italic" },
  { name: "Montserrat", file: "montserrat-400-normal", weight: 400, style: "normal" },
  { name: "Montserrat", file: "montserrat-500-normal", weight: 500, style: "normal" },
  { name: "Montserrat", file: "montserrat-600-normal", weight: 600, style: "normal" },
];

/** Cormorant Garamond nos títulos e Montserrat nas informações; lidas uma vez (.woff em assets/fonts). */
export function loadOrderImageFonts() {
  fontsPromise ??= Promise.all(
    FONT_FILES.map(async (font) => ({
      name: font.name,
      data: await readFile(join(process.cwd(), "assets", "fonts", `${font.file}.woff`)),
      weight: font.weight,
      style: font.style,
    })),
  );
  return fontsPromise;
}

// ---- Altura dinâmica -------------------------------------------------------------------------
// O Satori precisa da altura final. Estimamos quantas linhas cada texto ocupa (com folga) e o
// rodapé flexível absorve a sobra: nenhum texto longo é cortado.

function lines(text: string, widthPx: number, fontSize: number, charWidth: number): number {
  const perLine = Math.max(8, Math.floor(widthPx / (fontSize * charWidth)));
  return Math.max(1, Math.ceil(text.length / perLine));
}

function itemInfoHeight(item: OrderImageItem, count: number): number {
  const width = getCardSize(count).width;
  const nameSize = count === 1 ? 52 : 42;
  const variantSize = count === 1 ? 26 : 23;
  const priceSize = count === 1 ? 31 : 27;
  const name = lines(item.name, width, nameSize, 0.52) * nameSize * 1.2;
  const variant = item.variantName ? 8 + lines(item.variantName, width, variantSize, 0.62) * variantSize * 1.45 : 0;
  return 26 + name + variant + 12 + priceSize * 1.5;
}

function chunkRows(items: OrderImageItem[]): OrderImageItem[][] {
  const perRow = items.length === 1 ? 1 : 2;
  const rows: OrderImageItem[][] = [];
  for (let i = 0; i < items.length; i += perRow) rows.push(items.slice(i, i + perRow));
  return rows;
}

export function getOrderImageHeight(data: OrderImageData): number {
  const count = data.items.length;
  const card = getCardSize(count);
  const rows = chunkRows(data.items);

  const photos = rows.reduce(
    (sum, row, index) =>
      sum + card.height + Math.max(...row.map((item) => itemInfoHeight(item, count))) + (index > 0 ? 40 : 0),
    0,
  );

  const header = 56 + LOGO_BOX.height + 40 + 34 + 62 + 16 + 24 + 56;
  const total = 56 + 240 + (data.paidAmount > 0 ? 70 : 0);
  const payment = data.payment ? 56 + 230 + (data.payment.beneficiary ? 0 : -30) : 0;
  const thanks = data.thanks ? 34 + lines(data.thanks, 780, 32, 0.45) * 46 : 0;
  const verse = data.verse ? 34 + lines(data.verse.text, 700, 28, 0.45) * 40 + (data.verse.reference ? 40 : 0) : 0;
  const closing = 56 + 2 + 40 + 44 + 56 + thanks + verse;
  return Math.ceil(header + photos + total + payment + closing);
}

// ---- Componentes -------------------------------------------------------------------------------

const SERIF = "Cormorant, serif";
const SANS = "Montserrat, sans-serif";

function Hairline({ color, width = 72 }: { color: string; width?: number }) {
  return <div style={{ display: "flex", width, height: 2, background: color }} />;
}

function ItemBlock({ item, count, style }: { item: OrderImageItem; count: number; style: OrderImageStyle }) {
  const card = getCardSize(count);
  const nameSize = count === 1 ? 52 : 42;
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: card.width }}>
      <div
        style={{
          display: "flex",
          width: card.width,
          height: card.height,
          borderRadius: 30,
          overflow: "hidden",
          background: "#efe6da",
          border: `2px solid ${style.details}`,
        }}
      >
        {item.coverDataUri ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.coverDataUri} width={card.width} height={card.height} alt="" style={{ objectFit: "cover" }} />
        ) : null}
      </div>

      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginTop: 26, textAlign: "center" }}>
        <div
          style={{
            display: "flex",
            fontFamily: SERIF,
            fontWeight: 600,
            fontSize: nameSize,
            lineHeight: 1.15,
            color: style.ink,
            justifyContent: "center",
            textAlign: "center",
          }}
        >
          {item.name}
        </div>
        {item.variantName ? (
          <div
            style={{
              display: "flex",
              fontFamily: SANS,
              fontWeight: 400,
              fontSize: count === 1 ? 26 : 23,
              lineHeight: 1.45,
              color: style.muted,
              marginTop: 8,
              justifyContent: "center",
              textAlign: "center",
            }}
          >
            {item.variantName}
          </div>
        ) : null}
        <div
          style={{
            display: "flex",
            fontFamily: SANS,
            fontWeight: 500,
            fontSize: count === 1 ? 31 : 27,
            color: style.ink,
            marginTop: 12,
            letterSpacing: 0.5,
          }}
        >
          {item.quantity > 1
            ? `${item.quantity} × ${formatBRL(item.unitPrice)}  ·  ${formatBRL(item.quantity * item.unitPrice)}`
            : formatBRL(item.unitPrice)}
        </div>
      </div>
    </div>
  );
}

export function OrderImage({ data }: { data: OrderImageData }) {
  const { style } = data;
  const count = data.items.length;
  const pending = Math.max(0, data.totalAmount - data.paidAmount);
  const rows = chunkRows(data.items);

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        padding: FRAME_INSET,
        background: style.background,
        color: style.ink,
        fontFamily: SANS,
      }}
    >
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          width: "100%",
          height: "100%",
          border: `2px solid ${style.details}`,
          padding: `56px ${SIDE_PADDING}px 0 ${SIDE_PADDING}px`,
        }}
      >
        {/* Cabeçalho */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: LOGO_BOX.height }}>
          {data.logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={data.logo.dataUri} width={data.logo.width} height={data.logo.height} alt="" />
          ) : (
            <div style={{ display: "flex", fontFamily: SERIF, fontWeight: 600, fontSize: 64, color: style.ink }}>
              {data.storeName}
            </div>
          )}
        </div>

        <div style={{ display: "flex", marginTop: 40 }}>
          <Hairline color={style.details} />
        </div>

        <div
          style={{
            display: "flex",
            fontFamily: SERIF,
            fontWeight: 500,
            fontSize: 52,
            marginTop: 34,
            textAlign: "center",
            color: style.ink,
          }}
        >
          Especialmente para você, {data.customerFirstName}
        </div>
        <div
          style={{
            display: "flex",
            fontFamily: SANS,
            fontWeight: 400,
            fontSize: 17,
            letterSpacing: 3,
            textTransform: "uppercase",
            color: style.muted,
            marginTop: 16,
          }}
        >
          Pedido {data.orderCode} · {formatOrderDate(data.orderDate)}
        </div>

        {/* Peças */}
        <div style={{ display: "flex", flexDirection: "column", width: "100%", marginTop: 56 }}>
          {rows.map((row, rowIndex) => (
            <div
              key={rowIndex}
              style={{
                display: "flex",
                justifyContent: "center",
                alignItems: "flex-start",
                marginTop: rowIndex === 0 ? 0 : 40,
              }}
            >
              {row.map((item, index) => (
                <div key={index} style={{ display: "flex", marginLeft: index === 0 ? 0 : GAP }}>
                  <ItemBlock item={item} count={count} style={style} />
                </div>
              ))}
            </div>
          ))}
        </div>

        {/* Total */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            width: "100%",
            marginTop: 56,
            padding: "44px 40px",
            background: style.primary,
            borderRadius: 22,
          }}
        >
          <div
            style={{
              display: "flex",
              fontFamily: SANS,
              fontWeight: 500,
              fontSize: 19,
              letterSpacing: 6,
              textTransform: "uppercase",
              color: style.onPrimaryMuted,
            }}
          >
            Total do seu pedido
          </div>
          <div style={{ display: "flex", marginTop: 14 }}>
            <Hairline color={style.details} width={56} />
          </div>
          <div
            style={{
              display: "flex",
              fontFamily: SANS,
              fontWeight: 500,
              fontSize: 78,
              letterSpacing: 1,
              lineHeight: 1.1,
              marginTop: 16,
              color: style.onPrimary,
            }}
          >
            {formatBRL(data.totalAmount)}
          </div>
        </div>

        {data.paidAmount > 0 ? (
          <div
            style={{
              display: "flex",
              justifyContent: "center",
              fontFamily: SANS,
              fontSize: 22,
              color: style.muted,
              marginTop: 26,
            }}
          >
            <div style={{ display: "flex" }}>Já pago {formatBRL(Math.min(data.paidAmount, data.totalAmount))}</div>
            <div style={{ display: "flex", margin: "0 16px", color: style.details }}>·</div>
            <div style={{ display: "flex", fontWeight: 600, color: style.ink }}>
              {pending > 0 ? `Falta ${formatBRL(pending)}` : "Pagamento completo"}
            </div>
          </div>
        ) : null}

        {/* Pagamento */}
        {data.payment ? (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: "100%", marginTop: 56 }}>
            <Hairline color={style.details} width={96} />
            <div
              style={{
                display: "flex",
                fontFamily: SANS,
                fontWeight: 500,
                fontSize: 19,
                letterSpacing: 6,
                textTransform: "uppercase",
                color: style.muted,
                marginTop: 30,
              }}
            >
              Pagamento via Pix
            </div>
            <div style={{ display: "flex", fontFamily: SANS, fontSize: 20, color: style.muted, marginTop: 22 }}>
              {data.payment.type}
            </div>
            <div
              style={{
                display: "flex",
                fontFamily: SANS,
                fontWeight: 600,
                fontSize: 42,
                letterSpacing: 1,
                color: style.ink,
                marginTop: 8,
                textAlign: "center",
              }}
            >
              {data.payment.label}
            </div>
            {data.payment.beneficiary ? (
              <div
                style={{
                  display: "flex",
                  alignItems: "baseline",
                  justifyContent: "center",
                  fontFamily: SANS,
                  fontSize: 22,
                  color: style.muted,
                  marginTop: 14,
                }}
              >
                <div style={{ display: "flex" }}>Beneficiário:</div>
                <div style={{ display: "flex", fontWeight: 600, fontSize: 26, color: style.ink, marginLeft: 10 }}>
                  {data.payment.beneficiary}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Agradecimento, versículo e assinatura */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            flex: 1,
            justifyContent: "center",
            width: "100%",
            marginTop: 56,
            paddingBottom: 56,
          }}
        >
          <Hairline color={style.details} width={96} />
          {data.thanks ? (
            <div
              style={{
                display: "flex",
                fontFamily: SERIF,
                fontStyle: "italic",
                fontWeight: 500,
                fontSize: 32,
                lineHeight: 1.4,
                textAlign: "center",
                maxWidth: 780,
                color: style.ink,
                marginTop: 34,
                justifyContent: "center",
              }}
            >
              {data.thanks}
            </div>
          ) : null}
          {data.verse ? (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginTop: 34 }}>
              <div
                style={{
                  display: "flex",
                  fontFamily: SERIF,
                  fontWeight: 500,
                  fontSize: 28,
                  lineHeight: 1.4,
                  textAlign: "center",
                  maxWidth: 700,
                  color: style.muted,
                  justifyContent: "center",
                }}
              >
                {`“${data.verse.text}”`}
              </div>
              {data.verse.reference ? (
                <div
                  style={{
                    display: "flex",
                    fontFamily: SANS,
                    fontSize: 16,
                    letterSpacing: 4,
                    textTransform: "uppercase",
                    color: style.details,
                    marginTop: 14,
                  }}
                >
                  {data.verse.reference}
                </div>
              ) : null}
            </div>
          ) : null}
          <div
            style={{
              display: "flex",
              fontFamily: SERIF,
              fontWeight: 600,
              fontSize: 36,
              color: style.ink,
              marginTop: 40,
              textAlign: "center",
              justifyContent: "center",
            }}
          >
            {data.signature}
          </div>
        </div>
      </div>
    </div>
  );
}
