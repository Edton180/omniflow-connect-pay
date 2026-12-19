/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Cardápio digital público (QR Code da mesa): /cardapio/{código}?loja=...&mesa=...
 * O cliente escolhe os itens e manda o pedido; o garçom confirma nas Mesas. Sem login.
 */
import { useEffect, useMemo, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CheckCircle2, Clock, Loader2, Minus, Plus, ShoppingBag, XCircle } from "lucide-react";

const brl = (v: number) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

interface Product { id: string; name: string; description: string | null; category: string; image_url: string | null; price: number; menu_price: number }
interface Menu { company: { name: string; logo_url: string | null; primary_color: string | null }; store: { id: string; name: string } | null; products: Product[] }
type Line = { qty: number; notes: string };

export default function PublicMenu() {
  const { token = "" } = useParams();
  const [params] = useSearchParams();
  const table = params.get("mesa") || "";
  const store = params.get("loja") || "";
  const [menu, setMenu] = useState<Menu | null>(null);
  const [failed, setFailed] = useState(false);
  const [cart, setCart] = useState<Record<string, Line>>({});
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [order, setOrder] = useState<{ id: string; status: string } | null>(null);
  const [showCart, setShowCart] = useState(false);
  const api = `/api/cardapio/${encodeURIComponent(token)}`;

  useEffect(() => {
    fetch(`${api}${store ? `?store=${encodeURIComponent(store)}` : ""}`, { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: Menu) => { setMenu(d); document.title = `Cardápio · ${d.company.name}`; })
      .catch(() => setFailed(true));
  }, [api, store]);

  // Acompanha o pedido até o garçom confirmar ou recusar
  useEffect(() => {
    if (!order || order.status !== "pending") return;
    const t = setInterval(() => {
      fetch(`${api}/pedido/${order.id}`, { headers: { Accept: "application/json" } }).then((r) => r.json()).then((d) => d.status && setOrder(d)).catch(() => undefined);
    }, 8000);
    return () => clearInterval(t);
  }, [api, order]);

  const groups = useMemo(() => {
    const g: Record<string, Product[]> = {};
    (menu?.products || []).forEach((p) => { (g[p.category] ||= []).push(p); });
    return Object.entries(g);
  }, [menu]);
  const byId = useMemo(() => Object.fromEntries((menu?.products || []).map((p) => [p.id, p])), [menu]);
  const lines = Object.entries(cart).filter(([, l]) => l.qty > 0);
  const total = lines.reduce((s, [id, l]) => s + (byId[id]?.menu_price || 0) * l.qty, 0);
  const count = lines.reduce((s, [, l]) => s + l.qty, 0);
  const color = menu?.company.primary_color || undefined;

  const change = (id: string, delta: number) => setCart((c) => ({ ...c, [id]: { qty: Math.max(0, Math.min(50, (c[id]?.qty || 0) + delta)), notes: c[id]?.notes || "" } }));

  const send = async () => {
    setSending(true); setError("");
    try {
      const r = await fetch(`${api}/pedido`, {
        method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ store: store || null, table, name, notes, items: lines.map(([id, l]) => ({ product_id: id, quantity: l.qty, notes: l.notes })) }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Não foi possível enviar. Tente de novo.");
      setOrder(d); setCart({}); setNotes(""); setShowCart(false);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSending(false);
    }
  };

  if (failed) return <div className="flex min-h-screen items-center justify-center p-6 text-center text-muted-foreground">Este cardápio não existe ou está desligado. Peça ajuda ao garçom.</div>;
  if (!menu) return <div className="flex min-h-screen items-center justify-center"><Loader2 className="h-8 w-8 animate-spin" /></div>;

  return (
    <div className="mx-auto min-h-screen max-w-xl bg-background pb-28">
      <header className="sticky top-0 z-10 flex items-center gap-3 border-b bg-background/95 p-4 backdrop-blur">
        {menu.company.logo_url && <img src={menu.company.logo_url} alt="" className="h-10 w-10 rounded-full object-cover" />}
        <div className="min-w-0">
          <h1 className="truncate text-lg font-bold">{menu.company.name}</h1>
          <p className="text-xs text-muted-foreground">{table ? `Mesa ${table}` : "Cardápio"}{menu.store ? ` · ${menu.store.name}` : ""}</p>
        </div>
      </header>

      {order && (
        <div className="m-4 rounded-xl border p-3 text-sm">
          {order.status === "pending" && <p className="flex items-center gap-2"><Clock className="h-4 w-4 text-amber-600" /> Pedido enviado. Aguardando o garçom confirmar…</p>}
          {order.status === "accepted" && <p className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 text-green-600" /> Pedido confirmado! Já está sendo preparado.</p>}
          {order.status === "rejected" && <p className="flex items-center gap-2"><XCircle className="h-4 w-4 text-destructive" /> O pedido não foi aceito. Fale com o garçom.</p>}
        </div>
      )}
      {!table && <p className="m-4 rounded-lg bg-muted p-3 text-sm">Para pedir, leia o QR Code que está na sua mesa.</p>}

      {groups.length === 0 && <p className="p-8 text-center text-muted-foreground">O cardápio ainda não tem produtos.</p>}
      {groups.map(([cat, items]) => (
        <section key={cat} className="px-4 pt-4">
          <h2 className="mb-2 text-base font-bold">{cat}</h2>
          <div className="divide-y rounded-xl border">
            {items.map((p) => {
              const q = cart[p.id]?.qty || 0;
              return (
                <div key={p.id} className="flex gap-3 p-3">
                  {p.image_url && <img src={p.image_url} alt="" loading="lazy" className="h-16 w-16 shrink-0 rounded-lg object-cover" />}
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{p.name}</p>
                    {p.description && <p className="line-clamp-2 text-xs text-muted-foreground">{p.description}</p>}
                    <p className="text-sm font-semibold">
                      {p.menu_price < p.price && <span className="mr-1 text-xs text-muted-foreground line-through">{brl(p.price)}</span>}
                      {brl(p.menu_price)}
                    </p>
                  </div>
                  {table && (
                    <div className="flex items-center gap-1 self-center">
                      {q > 0 && <Button size="icon" variant="outline" className="h-8 w-8" aria-label={`Tirar ${p.name}`} onClick={() => change(p.id, -1)}><Minus className="h-4 w-4" /></Button>}
                      {q > 0 && <span className="w-6 text-center font-semibold">{q}</span>}
                      <Button size="icon" className="h-8 w-8" style={{ backgroundColor: color }} aria-label={`Adicionar ${p.name}`} onClick={() => change(p.id, 1)}><Plus className="h-4 w-4" /></Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}

      {count > 0 && !showCart && (
        <div className="fixed inset-x-0 bottom-0 mx-auto max-w-xl p-4">
          <Button className="h-12 w-full text-base" style={{ backgroundColor: color }} onClick={() => setShowCart(true)}>
            <ShoppingBag className="mr-2 h-5 w-5" /> Ver pedido · {count} {count === 1 ? "item" : "itens"} · {brl(total)}
          </Button>
        </div>
      )}

      {showCart && (
        <div className="fixed inset-0 z-20 flex items-end bg-black/40" onClick={() => setShowCart(false)}>
          <div className="mx-auto max-h-[85vh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-background p-4" onClick={(e) => e.stopPropagation()}>
            <h2 className="mb-3 text-lg font-bold">Seu pedido · Mesa {table}</h2>
            <div className="space-y-3">
              {lines.map(([id, l]) => (
                <div key={id} className="space-y-1">
                  <div className="flex items-center justify-between text-sm"><span>{l.qty} × {byId[id]?.name}</span><span>{brl((byId[id]?.menu_price || 0) * l.qty)}</span></div>
                  <Input placeholder="Observação (ex.: sem cebola)" maxLength={200} value={l.notes} onChange={(e) => setCart((c) => ({ ...c, [id]: { ...c[id], notes: e.target.value } }))} />
                </div>
              ))}
              <Input placeholder="Seu nome (opcional)" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
              <Textarea placeholder="Algum recado para o garçom?" maxLength={300} value={notes} onChange={(e) => setNotes(e.target.value)} />
              <div className="flex justify-between font-bold"><span>Total</span><span>{brl(total)}</span></div>
              <p className="text-xs text-muted-foreground">O valor final é conferido no caixa. A taxa de serviço, se houver, entra na conta.</p>
              {error && <p className="text-sm text-destructive">{error}</p>}
              <Button className="h-12 w-full text-base" style={{ backgroundColor: color }} disabled={sending} onClick={send}>
                {sending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Enviar pedido
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
