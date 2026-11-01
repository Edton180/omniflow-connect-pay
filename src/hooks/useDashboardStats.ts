/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Números do painel somados no servidor numa chamada só (função dashboard-stats).
 * Telas que abrem juntas compartilham a mesma consulta por alguns segundos.
 */
import { db } from "@/lib/db";

export type DashboardStats = {
  counts: Record<string, number>;
  trend: { date: string; messages: number; opened: number; closed: number; revenue: number }[];
  channels_by_type: { name: string; value: number }[];
};

const cache = new Map<string, { at: number; p: Promise<DashboardStats | null> }>();

export function fetchDashboardStats(tenantId: string | null, force = false): Promise<DashboardStats | null> {
  const key = tenantId || "global";
  const hit = cache.get(key);
  if (!force && hit && Date.now() - hit.at < 10000) return hit.p;
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const p = db.functions
    .invoke("dashboard-stats", { body: { tenantId, days: 7, tz } })
    .then(({ data, error }) => (error || !data?.success ? null : (data as DashboardStats)));
  cache.set(key, { at: Date.now(), p });
  return p;
}

/** "2026-11-01" → "dom." (dia da semana curto, sem erro de fuso). */
export const weekday = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "short" });
