import { describe, expect, it } from "vitest";
import { describePixKey } from "@/lib/pix/display";
import { fillTokens, resolveOrderImageStyle } from "@/lib/orders/image-settings";

describe("describePixKey", () => {
  it("formata CNPJ, CPF, telefone e e-mail", () => {
    expect(describePixKey("61620502000100")).toEqual({ type: "CNPJ", label: "61.620.502/0001-00" });
    expect(describePixKey("52998224725")).toEqual({ type: "CPF", label: "529.982.247-25" });
    expect(describePixKey("(41) 99999-1234")).toEqual({ type: "Telefone", label: "(41) 99999-1234" });
    expect(describePixKey("Loja@Email.com")).toEqual({ type: "E-mail", label: "loja@email.com" });
    expect(describePixKey("")).toBeNull();
  });
});

describe("imagem do pedido: estilo e textos", () => {
  const store = { color_primary: "#4a1630", color_accent: "#b08d57" };

  it("usa as cores da loja por padrão e escolhe texto legível pelo contraste", () => {
    const style = resolveOrderImageStyle({ colorBackground: "", colorPrimary: "", colorDetails: "" }, store);
    expect(style.primary).toBe("#4a1630");
    expect(style.details).toBe("#b08d57");
    expect(style.onPrimary).toBe("#fbf7f0"); // texto claro sobre vinho
    const light = resolveOrderImageStyle({ colorBackground: "", colorPrimary: "#f5e6c8", colorDetails: "" }, store);
    expect(light.onPrimary).toBe("#2f2622"); // texto escuro sobre cor clara
  });

  it("troca {cliente} e {loja} e cai no padrão quando vazio", () => {
    const tokens = { cliente: "Erica", loja: "Ateliê X" };
    expect(fillTokens("{cliente}, obrigada!", "padrão", tokens)).toBe("Erica, obrigada!");
    expect(fillTokens("  ", "Com carinho, {loja}", tokens)).toBe("Com carinho, Ateliê X");
  });
});
