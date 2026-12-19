/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Cardápio digital por QR Code, lado do restaurante: os pedidos que os clientes mandaram pelo celular
 * (o garçom confirma ou recusa) e a janela que liga o cardápio e imprime os QR Codes das mesas.
 * Ver docs/pdv/cardapio-digital.md.
 */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import QRCode from "react-qr-code";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/db";
import { Check, Loader2, Printer, QrCode, RefreshCw, Smartphone, X } from "lucide-react";

async function pdv<T = any>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.functions.invoke("pdv", { body });
  if (error) throw new Error(error.message);
  return data as T;
}

export const menuLink = (token: string, storeId: string, table: string) =>
  `${window.location.origin}/cardapio/${token}?${new URLSearchParams({ ...(storeId ? { loja: storeId } : {}), mesa: table })}`;

/** Pedidos do cardápio esperando o garçom (aparece só quando há pedido). */
export function MenuRequestsPanel({ tenantId, storeId, onAccepted }: { tenantId: string; storeId: string; onAccepted: (tab: any) => void }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  const { data: requests = [] } = useQuery({
    queryKey: ["menu_requests", tenantId, storeId],
    queryFn: async () => (await pdv<{ requests: any[] }>({ action: "menu_requests", tenant_id: tenantId, store_id: storeId || null })).requests,
    enabled: !!tenantId,
    refetchInterval: 10000,
  });

  const act = async (r: any, accept: boolean) => {
    setBusy(r.id);
    try {
      const res = await pdv({ action: accept ? "menu_accept" : "menu_reject", tenant_id: tenantId, id: r.id });
      if (accept) { toast({ title: `Pedido lançado na mesa ${r.table_number}` }); onAccepted(res.tab); }
    } catch (err: any) {
      toast({ title: "Erro", description: err.message, variant: "destructive" });
    } finally {
      setBusy(null);
      queryClient.invalidateQueries({ queryKey: ["menu_requests"] });
      queryClient.invalidateQueries({ queryKey: ["pdv_tabs"] });
    }
  };

  if (!requests.length) return null;
  return (
    <div className="rounded-xl border-2 border-amber-500/60 bg-amber-50 p-3 dark:bg-amber-950/20">
      <p className="mb-2 flex items-center gap-2 text-sm font-semibold"><Smartphone className="h-4 w-4" /> Pedidos do cardápio digital ({requests.length})</p>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {requests.map((r: any) => (
          <div key={r.id} className="rounded-lg border bg-card p-2 text-sm">
            <p className="font-semibold">Mesa {r.table_number}{r.customer_name ? ` · ${r.customer_name}` : ""}</p>
            <ul className="text-xs">{r.items.map((i: any, n: number) => <li key={n}>{i.quantity} × {i.name}{i.notes ? ` (${i.notes})` : ""}</li>)}</ul>
            {r.notes && <p className="text-xs text-muted-foreground">Obs.: {r.notes}</p>}
            <div className="mt-2 flex gap-2">
              <Button size="sm" className="flex-1" disabled={busy === r.id} onClick={() => act(r, true)}>{busy === r.id ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : <Check className="mr-1 h-3 w-3" />} Confirmar</Button>
              <Button size="sm" variant="outline" disabled={busy === r.id} onClick={() => act(r, false)}><X className="mr-1 h-3 w-3" /> Recusar</Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Liga o cardápio digital e imprime os QR Codes das mesas. */
export function MenuQrDialog({ open, onOpenChange, tenantId, storeId, storeName, isAdmin }: {
  open: boolean; onOpenChange: (v: boolean) => void; tenantId: string; storeId: string; storeName?: string; isAdmin: boolean;
}) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [from, setFrom] = useState(1);
  const [to, setTo] = useState(10);
  const [saving, setSaving] = useState(false);
  const { data: menu } = useQuery({
    queryKey: ["menu_settings", tenantId],
    queryFn: async () => (await pdv<{ menu: { menu_enabled: boolean; menu_token: string | null } }>({ action: "menu_settings", tenant_id: tenantId })).menu,
    enabled: !!tenantId && open,
  });

  const save = async (enabled: boolean, renew = false) => {
    setSaving(true);
    try {
      await pdv({ action: "menu_settings_save", tenant_id: tenantId, menu_enabled: enabled, renew });
      queryClient.invalidateQueries({ queryKey: ["menu_settings"] });
      if (renew) toast({ title: "Novo código gerado", description: "Imprima os QR Codes de novo: os antigos pararam de funcionar." });
    } catch (err: any) {
      toast({ title: "Erro", description: err.message, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const numbers = Array.from({ length: Math.max(0, Math.min(100, to - from + 1)) }, (_, i) => String(from + i));
  const token = menu?.menu_enabled ? menu.menu_token : null;

  const print = () => {
    const cards = Array.from(document.querySelectorAll<HTMLElement>("[data-menu-qr]")).map((el) => el.outerHTML).join("");
    const w = window.open("", "_blank", "width=800,height=900");
    if (!w) return;
    w.document.write(`<html><head><title>QR Codes das mesas</title><style>body{font-family:sans-serif;display:flex;flex-wrap:wrap;gap:16px}
      [data-menu-qr]{border:1px dashed #999;padding:12px;text-align:center;width:200px;page-break-inside:avoid}svg{width:170px;height:170px}</style></head>
      <body>${cards}<script>window.onload=()=>window.print()</script></body></html>`);
    w.document.close();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><QrCode className="h-5 w-5" /> Cardápio digital (QR Code na mesa)</DialogTitle>
          <DialogDescription>O cliente lê o QR da mesa, vê os produtos marcados "Mostrar no cardápio digital" e faz o pedido. O pedido aparece aqui nas Mesas e só vai para a cozinha depois que o garçom confirma.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-sm"><Switch checked={!!menu?.menu_enabled} disabled={!isAdmin || saving || !menu} onCheckedChange={(v) => save(v)} /> Cardápio digital ligado</span>
            {isAdmin && token && <Button size="sm" variant="ghost" disabled={saving} onClick={() => save(true, true)}><RefreshCw className="mr-1 h-3 w-3" /> Gerar novo código</Button>}
          </div>
          {!isAdmin && <p className="text-xs text-muted-foreground">Só o administrador da empresa liga ou desliga o cardápio.</p>}
          {token && (
            <>
              <div className="flex flex-wrap items-end gap-2">
                <div className="space-y-1"><Label className="text-xs">Da mesa</Label><Input type="number" min="1" className="h-9 w-24" value={from} onChange={(e) => setFrom(Math.max(1, Number(e.target.value) || 1))} /></div>
                <div className="space-y-1"><Label className="text-xs">Até a mesa</Label><Input type="number" min="1" className="h-9 w-24" value={to} onChange={(e) => setTo(Math.max(1, Number(e.target.value) || 1))} /></div>
                <Button onClick={print} disabled={!numbers.length}><Printer className="mr-1 h-4 w-4" /> Imprimir QR Codes</Button>
                <a className="text-xs underline" href={menuLink(token, storeId, "1")} target="_blank" rel="noreferrer">Ver como o cliente vê</a>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {numbers.map((n) => (
                  <div key={n} data-menu-qr className="rounded-lg border bg-white p-2 text-center text-black">
                    <QRCode value={menuLink(token, storeId, n)} size={140} className="mx-auto h-auto w-full max-w-[140px]" />
                    <p className="mt-1 text-lg font-bold">Mesa {n}</p>
                    <p className="text-[10px]">Aponte a câmera para ver o cardápio e pedir{storeName ? ` · ${storeName}` : ""}</p>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
