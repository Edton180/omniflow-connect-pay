/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Aviso do caixa sem internet: quantas vendas estão guardadas neste computador e o envio delas
 * quando a conexão volta (sozinho, a cada 30 s, ou no botão). Venda recusada pelo servidor
 * (ex.: produto sem estoque) fica na lista com o motivo para o operador resolver.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/db";
import { isOfflineError, markOfflineError, offlineQueue, removeOffline, type OfflineSale } from "@/lib/offlineSales";
import { CloudOff, Loader2, RefreshCw, Trash2, WifiOff } from "lucide-react";

const brl = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function OfflineSalesBar({ tenantId, registerId }: { tenantId: string; registerId: string | null }) {
  const queryClient = useQueryClient();
  const [queue, setQueue] = useState<OfflineSale[]>(() => offlineQueue(tenantId));
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  const [syncing, setSyncing] = useState(false);
  const [open, setOpen] = useState(false);
  const running = useRef(false);

  useEffect(() => {
    const refresh = () => setQueue(offlineQueue(tenantId));
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    refresh();
    window.addEventListener("omniflow:offline-sales", refresh);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("omniflow:offline-sales", refresh);
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, [tenantId]);

  const sync = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setSyncing(true);
    let sent = 0;
    try {
      for (const s of offlineQueue(tenantId).filter((x) => !x.error)) {
        // O caixa aberto agora recebe a venda (o da hora da venda pode já ter sido fechado)
        const body = { ...s.body, cash_register_id: registerId || s.body.cash_register_id };
        const { error } = await db.functions.invoke("pdv", { body });
        if (error && isOfflineError(error)) break;
        if (error) markOfflineError(tenantId, s.offline_id, error.message);
        else { removeOffline(tenantId, s.offline_id); sent++; }
      }
    } finally {
      running.current = false;
      setSyncing(false);
      if (sent) {
        queryClient.invalidateQueries({ queryKey: ["service_orders"] });
        queryClient.invalidateQueries({ queryKey: ["cash_summary"] });
        queryClient.invalidateQueries({ queryKey: ["products_pdv"] });
      }
    }
  }, [tenantId, registerId, queryClient]);

  const pending = queue.filter((s) => !s.error).length;
  useEffect(() => {
    if (!online || !pending) return;
    sync();
    const t = setInterval(sync, 30000);
    return () => clearInterval(t);
  }, [online, pending, sync]);

  if (online && !queue.length) return null;
  const total = queue.reduce((acc, s) => acc + (Number(s.total) || 0), 0);
  return (
    <div className={`rounded-lg border p-3 text-sm ${online ? "border-amber-500/60 bg-amber-50 dark:bg-amber-950/20" : "border-destructive/60 bg-destructive/10"}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 font-medium">
          {online ? <CloudOff className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />}
          {online ? "" : "Sem internet. O caixa continua vendendo em dinheiro, cartão na maquininha e Pix conferido. "}
          {queue.length > 0 && `${queue.length} venda(s) guardada(s) neste computador (${brl(total)}).`}
        </p>
        <div className="flex gap-2">
          {queue.length > 0 && <Button size="sm" variant="outline" onClick={() => setOpen(!open)}>{open ? "Ocultar" : "Ver"}</Button>}
          {online && pending > 0 && <Button size="sm" disabled={syncing} onClick={sync}>{syncing ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <RefreshCw className="mr-1 h-3 w-3" />} Enviar agora</Button>}
        </div>
      </div>
      {open && (
        <ul className="mt-2 space-y-1">
          {queue.map((s) => (
            <li key={s.offline_id} className="flex items-center justify-between gap-2 rounded border bg-card px-2 py-1">
              <span>{new Date(s.created_at).toLocaleString("pt-BR")} · {brl(s.total)} · {s.body.items?.length || 0} item(ns)
                {s.error && <span className="block text-xs text-destructive">Não entrou: {s.error}</span>}</span>
              {s.error && (
                <span className="flex gap-1">
                  <Button size="sm" variant="ghost" title="Tentar de novo" onClick={() => { markOfflineError(tenantId, s.offline_id, ""); setTimeout(sync, 0); }}><RefreshCw className="h-3 w-3" /></Button>
                  <Button size="sm" variant="ghost" className="text-destructive" title="Descartar esta venda"
                    onClick={() => { if (window.confirm("Descartar esta venda guardada? Ela não vai entrar no sistema.")) removeOffline(tenantId, s.offline_id); }}><Trash2 className="h-3 w-3" /></Button>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
