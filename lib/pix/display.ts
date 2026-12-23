import { formatCpfCnpj } from "@/lib/br/document";
import { normalizePixKey } from "./br-code";

/** Tipo e texto da chave Pix para mostrar ao cliente: CPF/CNPJ/telefone formatados. */
export function describePixKey(raw: string | null | undefined): { type: string; label: string } | null {
  if (!raw?.trim()) return null;
  const key = normalizePixKey(raw);
  if (!key) return { type: "Chave Pix", label: raw.trim() };

  if (key.includes("@")) return { type: "E-mail", label: key };
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-/.test(key)) return { type: "Chave aleatória", label: key };
  if (key.startsWith("+")) {
    const national = key.slice(3); // tira o +55
    const area = national.slice(0, 2);
    const rest = national.slice(2);
    const split = rest.length === 9 ? 5 : 4;
    return { type: "Telefone", label: `(${area}) ${rest.slice(0, split)}-${rest.slice(split)}` };
  }
  if (/^\d{14}$/.test(key)) return { type: "CNPJ", label: formatCpfCnpj(key) };
  if (/^\d{11}$/.test(key)) return { type: "CPF", label: formatCpfCnpj(key) };
  return { type: "Chave Pix", label: key };
}
