/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Tela da cozinha (KDS): pedidos das mesas abertas em três colunas (na fila, preparando, pronto).
 * Atualiza sozinha a cada 10 segundos e toca um aviso quando chega pedido novo. Toque no pedido para avançar.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AppLayout } from "@/components/layout/AppLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { db } from "@/lib/db";
import { ChefHat, Clock, UtensilsCrossed } from "lucide-react";
import { Link } from "react-router-dom";

const COLUMNS = [
  { status: "pending", title: "Na fila", next: "preparing", action: "Começar", tone: "border-amber-500" },
  { status: "preparing", title: "Preparando", next: "ready", action: "Pronto", tone: "border-blue-600" },
  { status: "ready", title: "Pronto para servir", next: "delivered", action: "Entregue", tone: "border-green-600" },
];

const minutes = (iso: string) => Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));

function beep() {
  try {
    const ctx = new AudioContext();
    const o = ctx.createOscillator();
    o.connect(ctx.destination); o.frequency.value = 880; o.start(); o.stop(ctx.currentTime + 0.25);
  } catch { /* navegador sem som */ }
}

export default function Kitchen() {
  const { toast } = useToast();
  const { tenantId } = useTenantAccess();
  const queryClient = useQueryClient();
  const [storeId, setStoreId] = useState("all");
  const seen = useRef<Set<string> | null>(null);

  const { data: stores = [] } = useQuery({
    queryKey: ["stores", tenantId],
    queryFn: async () => (await db.from("stores").select("*").eq("tenant_id", tenantId).eq("is_active", true).order("name")).data || [],
    enabled: !!tenantId,
  });
  const { data } = useQuery({
    queryKey: ["kitchen", tenantId, storeId],
    queryFn: async () => {
      const { data, error } = await db.functions.invoke("pdv", { body: { action: "kitchen", tenant_id: tenantId, store_id: storeId === "all" ? null : storeId } });
      if (error) throw new Error(error.message);
      return (data?.items || []) as any[];
    },
    enabled: !!tenantId,
    refetchInterval: 10000,
  });
  const items = useMemo(() => data || [], [data]);

  // Aviso sonoro quando entra pedido que a tela ainda não tinha mostrado
  // (não toca na primeira carga nem ao trocar de loja)
  useEffect(() => { seen.current = null; }, [storeId]);
  useEffect(() => {
    if (!data) return;
    if (seen.current && data.some((i) => !seen.current!.has(i.id) && i.kitchen_status === "pending")) beep();
    seen.current = new Set(data.map((i) => i.id));
  }, [data]);

  const advance = async (item: any, status: string) => {
    const { error } = await db.functions.invoke("pdv", { body: { action: "tab_item_status", tenant_id: tenantId, item_id: item.id, status } });
    if (error) toast({ title: "Erro", description: error.message, variant: "destructive" });
    queryClient.invalidateQueries({ queryKey: ["kitchen"] });
  };

  return (
    <AppLayout>
      <div className="flex h-[calc(100vh-4rem)] flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="flex items-center gap-2 text-xl font-bold"><ChefHat className="h-5 w-5 text-primary" /> Cozinha</h1>
          <div className="flex gap-2">
            {stores.length > 1 && (
              <Select value={storeId} onValueChange={setStoreId}>
                <SelectTrigger className="h-9 w-44"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="all">Todas as lojas</SelectItem>{stores.map((s: any) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
              </Select>
            )}
            <Button variant="outline" asChild><Link to="/pdv/mesas"><UtensilsCrossed className="mr-1 h-4 w-4" /> Mesas</Link></Button>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">Só aparecem os produtos marcados "Vai para a cozinha" no cadastro. A tela atualiza sozinha.</p>
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 md:grid-cols-3">
          {COLUMNS.map((c) => {
            const list = items.filter((i) => i.kitchen_status === c.status);
            return (
              <div key={c.status} className="flex min-h-0 flex-col rounded-lg border bg-muted/30">
                <p className="border-b p-2 font-semibold">{c.title} <Badge variant="secondary">{list.length}</Badge></p>
                <div className="flex-1 space-y-2 overflow-auto p-2">
                  {list.map((i) => {
                    const late = minutes(i.created_at) >= 20;
                    return (
                      <div key={i.id} className={`rounded-lg border-l-4 ${c.tone} bg-card p-2 shadow-sm`}>
                        <div className="flex items-center justify-between">
                          <span className="font-bold">{i.kind === "tab" ? "Comanda" : "Mesa"} {i.number}</span>
                          <span className={`flex items-center gap-1 text-xs ${late ? "font-bold text-destructive" : "text-muted-foreground"}`}><Clock className="h-3 w-3" /> {minutes(i.created_at)} min</span>
                        </div>
                        <p className="text-lg">{Number(i.quantity).toLocaleString("pt-BR")} × {i.description}</p>
                        {i.notes && <p className="text-sm font-semibold text-orange-600">{i.notes}</p>}
                        <Button size="sm" className="mt-1 w-full" onClick={() => advance(i, c.next)}>{c.action}</Button>
                      </div>
                    );
                  })}
                  {list.length === 0 && <p className="p-2 text-center text-xs text-muted-foreground">Nada aqui.</p>}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </AppLayout>
  );
}
