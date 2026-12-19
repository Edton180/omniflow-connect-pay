/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Caixa sem internet: a venda que não conseguiu chegar ao servidor fica guardada neste navegador
 * (localStorage, por empresa) com um código próprio (offline_id) e é reenviada quando a conexão volta.
 * O servidor ignora o reenvio de uma venda que já entrou. Ver docs/pdv/caixa-sem-internet.md.
 */

export interface OfflineSale {
  offline_id: string;
  created_at: string;
  total: number;
  body: Record<string, any>;
  error?: string;
}

/** Formas que funcionam sem internet (dinheiro, maquininha sem integração, Pix conferido no celular, transferência). */
export const OFFLINE_METHODS = ["cash", "credit_card", "debit_card", "pix_manual", "transfer"];

const key = (tenantId: string) => `omniflow_pdv_offline_${tenantId}`;

export function offlineQueue(tenantId: string): OfflineSale[] {
  try {
    const v = JSON.parse(localStorage.getItem(key(tenantId)) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function save(tenantId: string, list: OfflineSale[]) {
  localStorage.setItem(key(tenantId), JSON.stringify(list));
  window.dispatchEvent(new CustomEvent("omniflow:offline-sales"));
}

export function enqueueOffline(tenantId: string, sale: OfflineSale) {
  save(tenantId, [...offlineQueue(tenantId).filter((s) => s.offline_id !== sale.offline_id), sale]);
}

export function removeOffline(tenantId: string, offlineId: string) {
  save(tenantId, offlineQueue(tenantId).filter((s) => s.offline_id !== offlineId));
}

export function markOfflineError(tenantId: string, offlineId: string, error: string) {
  save(tenantId, offlineQueue(tenantId).map((s) => (s.offline_id === offlineId ? { ...s, error } : s)));
}

/** Erro de rede (sem internet, servidor fora do ar ou gateway): a venda pode ser guardada. */
export function isOfflineError(error: { status?: number; code?: string } | null | undefined): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  return !!error && (error.status === 0 || error.code === "network" || error.status === 502 || error.status === 504);
}

/** A venda pode ser guardada sem internet: é nova e só usa formas que não dependem do servidor. */
export function canSellOffline(payments: { method: string }[]): boolean {
  return payments.length > 0 && payments.every((p) => OFFLINE_METHODS.includes(p.method));
}
