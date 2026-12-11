// OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
// Reforma tributária do consumo (CBS/IBS): chamadas à Calculadora de Tributos da
// Receita Federal, pelo servidor (fiscal-rtc). Ver docs/pdv/reforma-tributaria.md.
import { useQuery } from "@tanstack/react-query";
import { db } from "@/lib/db";

export type RtcStatus = { available: boolean; version: string | null; tables: string | null; message: string | null };

export type RtcCode = { codigo: string; descricao: string; cst?: string; tratamento?: string; nomenclatura?: string };

export type RtcEstimateItem = {
  numero: number; description: string; cclass_trib: string; cst: string; base: number;
  cbs: number; ibs: number; ibs_uf: number; ibs_mun: number;
  aliquota_cbs: number | null; aliquota_ibs: number | null;
  status: "calculado" | "erro" | "sem_classificacao" | "pendente"; message: string | null;
};

export type RtcEstimate = {
  applies: boolean; ready: boolean; reason: string | null; warnings: string[]; simulated: boolean;
  regime: string | null; year: number; version?: string | null; items: RtcEstimateItem[];
  totals: { base: number; cbs: number; ibs: number; ibs_uf: number; ibs_mun: number; total: number };
};

export type RtcSaleItem = { product_id?: string | null; description?: string; quantity: number; unit_price: number; discount?: number };

export const REGIMES: { value: string; label: string; hint: string }[] = [
  { value: "simples_nacional", label: "Simples Nacional", hint: "CBS e IBS dentro do DAS" },
  { value: "simples_nacional_regular", label: "Simples Nacional (CBS/IBS por fora)", hint: "Optante que recolhe CBS e IBS pelo regime regular" },
  { value: "mei", label: "MEI", hint: "CBS e IBS dentro do DAS" },
  { value: "lucro_presumido", label: "Lucro Presumido", hint: "Regime regular" },
  { value: "lucro_real", label: "Lucro Real", hint: "Regime regular" },
];

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.functions.invoke("fiscal-rtc", { body });
  if (error) throw new Error(error.message);
  return data as T;
}

export function useRtcStatus(enabled = true) {
  return useQuery({
    queryKey: ["fiscal-rtc", "status"],
    queryFn: async () => (await call<{ status: RtcStatus }>({ action: "status" })).status,
    enabled,
    staleTime: 60_000,
  });
}

export async function searchRtcCodes(kind: "classifications" | "nbs", search: string): Promise<RtcCode[]> {
  const data = await call<Record<string, RtcCode[]>>({ action: kind, search, limit: 50 });
  return data[kind] || [];
}

export async function estimateRtc(body: { tenant_id?: string | null; items?: RtcSaleItem[]; discount?: number; order_id?: string }): Promise<RtcEstimate> {
  return (await call<{ estimate: RtcEstimate }>({ action: "estimate", ...body })).estimate;
}

export const brl = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
