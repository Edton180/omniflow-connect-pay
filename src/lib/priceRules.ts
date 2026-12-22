/**
 * Promoções do produto no PDV. Mesma regra do servidor (app/Services/Pdv/PriceRules.php):
 * oferta por período, atacarejo a partir de uma quantidade e leve X pague Y (vira desconto do item).
 */
export interface PricedProduct {
  unit_price: number | string | null;
  promo_price?: number | string | null;
  promo_start?: string | null;
  promo_end?: string | null;
  wholesale_price?: number | string | null;
  wholesale_min_qty?: number | string | null;
  take_qty?: number | null;
  pay_qty?: number | null;
}

export type PriceRule = "promo" | "wholesale" | "take_pay" | null;

const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

export function promoInPeriod(p: PricedProduct, today = localToday()): boolean {
  const start = p.promo_start?.slice(0, 10);
  const end = p.promo_end?.slice(0, 10);
  return (!start || start <= today) && (!end || end >= today);
}

export function applyPriceRules(p: PricedProduct, qty: number, today = localToday()): { unit_price: number; discount: number; rule: PriceRule } {
  const inPeriod = promoInPeriod(p, today);
  let price = round2(Number(p.unit_price) || 0);
  let rule: PriceRule = null;
  const promo = Number(p.promo_price) || 0;
  if (inPeriod && promo > 0 && promo < price) { price = promo; rule = "promo"; }
  const wholesale = Number(p.wholesale_price) || 0;
  const min = Number(p.wholesale_min_qty) || 0;
  if (wholesale > 0 && min > 0 && qty + 0.0001 >= min && wholesale < price) { price = wholesale; rule = "wholesale"; }
  let discount = 0;
  const take = Number(p.take_qty) || 0;
  const pay = Number(p.pay_qty) || 0;
  if (inPeriod && pay >= 1 && take > pay && qty + 0.0001 >= take) {
    discount = round2(Math.floor((qty + 0.0001) / take) * (take - pay) * price);
    rule = "take_pay";
  }
  return { unit_price: price, discount, rule };
}

/** Tabela de preço do cliente no caixa (mesma conta do servidor em PriceTableService::price). */
export interface PriceTable { id: string; name: string; adjust_percent: number; prices: Record<string, number> }

export function tablePrice(t: PriceTable | null | undefined, p: { id: string; unit_price: number | string | null }): number | null {
  if (!t) return null;
  return t.prices[p.id] ?? round2((Number(p.unit_price) || 0) * (1 + t.adjust_percent / 100));
}

/** Texto curto da promoção do produto para mostrar no caixa e no catálogo ("" se não há). */
export function promoLabel(p: PricedProduct): string {
  const out: string[] = [];
  const brl = (n: number) => `R$ ${n.toFixed(2).replace(".", ",")}`;
  if (promoInPeriod(p) && Number(p.promo_price) > 0 && Number(p.promo_price) < Number(p.unit_price)) out.push(`Oferta ${brl(Number(p.promo_price))}`);
  if (Number(p.wholesale_price) > 0 && Number(p.wholesale_min_qty) > 0) out.push(`${Number(p.wholesale_min_qty)}+ un: ${brl(Number(p.wholesale_price))}`);
  if (promoInPeriod(p) && Number(p.pay_qty) >= 1 && Number(p.take_qty) > Number(p.pay_qty)) out.push(`Leve ${p.take_qty} pague ${p.pay_qty}`);
  return out.join(" · ");
}

/**
 * Etiqueta de balança (EAN-13 começando com 2): 2 + código do produto + valor + dígito verificador.
 * codeLength 4 a 6 (o resto até 12 é o valor). mode "price" = valor em centavos; "weight" = gramas.
 */
export function parseScaleBarcode(code: string, codeLength = 5): { code: string; value: number } | null {
  if (!/^2\d{12}$/.test(code) || codeLength < 4 || codeLength > 6) return null;
  const digits = code.split("").map(Number);
  const sum = digits.slice(0, 12).reduce((s, d, i) => s + d * (i % 2 ? 3 : 1), 0);
  if ((10 - (sum % 10)) % 10 !== digits[12]) return null;
  return { code: code.slice(1, 1 + codeLength), value: Number(code.slice(1 + codeLength, 12)) };
}
