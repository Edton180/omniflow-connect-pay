/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Orçamentos do PDV: guardar a venda da tela como orçamento (validade e observações),
 * listar, mandar no WhatsApp, imprimir/salvar em PDF, marcar aprovado/recusado,
 * abrir no caixa para virar venda ou para fazer uma nova versão. Ver docs/pdv/orcamentos.md.
 */
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/db";
import { format } from "date-fns";
import { Check, FileText, Loader2, Printer, Send, ShoppingCart, X } from "lucide-react";

export interface Quote {
  id: string; number: number; version: number; status: "open" | "sent" | "approved" | "rejected" | "cancelled" | "converted" | "replaced" | "partial";
  expired: boolean; seller_name: string | null; contact_id: string | null; contact_name: string | null; title: string; total: number;
  valid_until: string | null; notes: string | null; sent_at: string | null; created_at: string; billed_orders?: string[];
}
interface QuoteFull extends Quote {
  state: { items?: { description: string; quantity: number; unit_price: number; discount?: number }[]; discount?: number; [k: string]: unknown };
  company: string | null;
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.functions.invoke("pdv", { body });
  if (error) throw new Error(error.message);
  return data as T;
}

const brl = (v: number) => `R$ ${Number(v).toFixed(2).replace(".", ",")}`;
const day = (d: string | null) => (d ? format(new Date(`${d.slice(0, 10)}T12:00:00`), "dd/MM/yyyy") : "");
const STATUS: Record<string, { label: string; className: string }> = {
  open: { label: "Aberto", className: "" },
  sent: { label: "Enviado", className: "text-blue-600 border-blue-600" },
  approved: { label: "Aprovado", className: "text-green-600 border-green-600" },
  rejected: { label: "Recusado", className: "text-red-600 border-red-600" },
  cancelled: { label: "Cancelado", className: "text-muted-foreground" },
  converted: { label: "Virou venda", className: "text-green-700 border-green-700" },
  partial: { label: "Faturado em parte", className: "text-purple-600 border-purple-600" },
  expired: { label: "Vencido", className: "text-orange-600 border-orange-600" },
};
const FILTERS: [string, string][] = [["", "Todos"], ["open", "Abertos"], ["sent", "Enviados"], ["approved", "Aprovados"], ["expired", "Vencidos"], ["partial", "Faturados em parte"], ["converted", "Viraram venda"]];

/** Abre o orçamento numa janela pronta para imprimir ou salvar em PDF. */
export function printQuote(q: QuoteFull) {
  const w = window.open("", "_blank", "width=800,height=900");
  if (!w) return;
  const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  const rows = (q.state.items || []).map((i) => {
    const line = Math.max(0, Number(i.quantity) * Number(i.unit_price) - Number(i.discount || 0));
    return `<tr><td>${esc(i.description)}</td><td class="n">${esc(Number(i.quantity))}</td><td class="n">${esc(brl(i.unit_price))}</td><td class="n">${esc(brl(line))}</td></tr>`;
  }).join("");
  const disc = Number(q.state.discount || 0);
  w.document.write(`<!doctype html><html><head><title>Orçamento ${q.number}</title><style>
    body{font-family:sans-serif;color:#111;padding:32px;max-width:760px;margin:auto}h1{margin:0 0 4px;font-size:24px}
    .muted{color:#666}table{width:100%;border-collapse:collapse;margin:20px 0}th,td{padding:8px;border-bottom:1px solid #ddd;text-align:left}
    .n{text-align:right;white-space:nowrap}.total{font-size:20px;text-align:right}.box{margin-top:16px;padding:12px;background:#f5f5f5;border-radius:8px;white-space:pre-wrap}
  </style></head><body>
    <h1>${esc(q.company || "Orçamento")}</h1>
    <p class="muted">Orçamento nº ${q.number}${q.version > 1 ? ` (versão ${q.version})` : ""} · ${esc(day(q.created_at))}${q.seller_name ? ` · Vendedor: ${esc(q.seller_name)}` : ""}</p>
    ${q.contact_name ? `<p><b>Cliente:</b> ${esc(q.contact_name)}</p>` : ""}
    <table><thead><tr><th>Item</th><th class="n">Qtd.</th><th class="n">Preço</th><th class="n">Total</th></tr></thead><tbody>${rows}</tbody></table>
    ${disc > 0 ? `<p class="n">Desconto: ${esc(brl(disc))}</p>` : ""}
    <p class="total"><b>Total: ${esc(brl(q.total))}</b></p>
    ${q.valid_until ? `<p>Válido até <b>${esc(day(q.valid_until))}</b>.</p>` : ""}
    ${q.notes ? `<div class="box">${esc(q.notes)}</div>` : ""}
    <script>window.onload=function(){window.print()}</script></body></html>`);
  w.document.close();
}

interface SaveProps {
  open: boolean; onOpenChange: (o: boolean) => void;
  /** Orçamento aberto na tela: salvar cria a versão seguinte dele. */
  revising: boolean;
  onSave: (validDays: number, notes: string) => Promise<void>;
}

/** Guardar a venda da tela como orçamento. */
export function SaveQuoteDialog({ open, onOpenChange, revising, onSave }: SaveProps) {
  const [days, setDays] = useState("7");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) { setDays("7"); setNotes(""); } }, [open]);
  const save = async () => {
    setSaving(true);
    try { await onSave(Math.max(1, Number(days) || 7), notes); } finally { setSaving(false); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{revising ? "Salvar nova versão do orçamento" : "Salvar como orçamento"}</DialogTitle>
          <DialogDescription>O orçamento não mexe no estoque nem no caixa. Depois você manda ao cliente e, quando ele aprovar, abre no caixa para virar venda.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div><Label htmlFor="quote-days">Vale por quantos dias</Label><Input id="quote-days" type="number" min={1} max={365} value={days} onChange={(e) => setDays(e.target.value)} /></div>
          <div><Label htmlFor="quote-notes">Observações para o cliente</Label><Textarea id="quote-notes" rows={3} placeholder="Ex.: prazo de entrega, forma de pagamento" value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
          <Button className="w-full" onClick={save} disabled={saving}>{saving ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <FileText className="h-4 w-4 mr-1" />} Salvar orçamento</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

interface ListProps {
  open: boolean; onOpenChange: (o: boolean) => void; tenantId: string | null;
  /** Abre o orçamento na tela de venda (para virar venda ou para fazer nova versão). */
  onOpen: (quoteId: string, state: Record<string, unknown>) => void;
}

/** Lista de orçamentos com as ações de cada um. */
export function QuotesDialog({ open, onOpenChange, tenantId, onOpen }: ListProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const { data: quotes = [], isLoading } = useQuery({
    queryKey: ["pdv_quotes", tenantId, filter, search],
    queryFn: async () => (await call<{ quotes: Quote[] }>({ action: "quotes", tenant_id: tenantId, status: filter || null, search: search || null })).quotes,
    enabled: open && !!tenantId,
  });
  const run = async (id: string, fn: () => Promise<void>) => {
    setBusy(id);
    try { await fn(); } catch (err: any) { toast({ title: "Erro", description: err.message, variant: "destructive" }); }
    setBusy(null);
    queryClient.invalidateQueries({ queryKey: ["pdv_quotes"] });
  };
  const full = async (id: string) => (await call<{ quote: QuoteFull }>({ action: "quote_get", tenant_id: tenantId, id })).quote;
  const setStatus = (q: Quote, status: string) => run(q.id, async () => { await call({ action: "quote_status", tenant_id: tenantId, id: q.id, status }); });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Orçamentos</DialogTitle>
          <DialogDescription>Mande ao cliente no WhatsApp, imprima ou salve em PDF. Quando o cliente aprovar, abra no caixa: ao finalizar, o orçamento vira venda. Para faturar em partes, tire do caixa o que fica para depois: o restante continua no orçamento.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-center gap-2">
          {FILTERS.map(([k, label]) => <Button key={k} size="sm" variant={filter === k ? "default" : "outline"} onClick={() => setFilter(k)}>{label}</Button>)}
          <Input className="ml-auto w-56" placeholder="Cliente, título ou número" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {isLoading ? <Loader2 className="h-5 w-5 animate-spin mx-auto my-6" /> : quotes.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-8">Nenhum orçamento aqui. Monte a venda e use "Orçamento" no rodapé da tela de venda.</p>
        ) : (
          <div className="space-y-2">
            {quotes.map((q) => {
              const st = STATUS[q.expired ? "expired" : q.status] || STATUS.open;
              const live = ["open", "sent", "approved", "partial"].includes(q.status);
              const partial = q.status === "partial";
              return (
                <div key={q.id} className="rounded-lg border p-3 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <b>Nº {q.number}{q.version > 1 ? ` · v${q.version}` : ""}</b>
                    <span>{q.title}</span>
                    <Badge variant="outline" className={st.className}>{st.label}</Badge>
                    <span className="ml-auto font-semibold">{brl(q.total)}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {q.contact_name || "Sem cliente"} · {q.seller_name || "Vendedor"} · feito em {day(q.created_at)}{q.valid_until ? ` · vale até ${day(q.valid_until)}` : ""}{q.sent_at ? " · enviado ao cliente" : ""}{q.billed_orders?.length ? ` · ${q.billed_orders.length} venda(s) feita(s), o valor é o que falta` : ""}
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {live && <Button size="sm" disabled={busy === q.id} onClick={() => run(q.id, async () => { const f = await full(q.id); onOpen(q.id, f.state); onOpenChange(false); })}><ShoppingCart className="h-3 w-3 mr-1" />Abrir na venda</Button>}
                    {live && <Button size="sm" variant="outline" disabled={busy === q.id || !q.contact_id} title={q.contact_id ? "" : "Escolha o cliente no orçamento"} onClick={() => run(q.id, async () => { await call({ action: "quote_send", tenant_id: tenantId, id: q.id }); toast({ title: "Orçamento enviado ao cliente" }); })}><Send className="h-3 w-3 mr-1" />WhatsApp</Button>}
                    <Button size="sm" variant="outline" disabled={busy === q.id} onClick={() => run(q.id, async () => printQuote(await full(q.id)))}><Printer className="h-3 w-3 mr-1" />Imprimir / PDF</Button>
                    {live && !partial && q.status !== "approved" && <Button size="sm" variant="outline" disabled={busy === q.id} onClick={() => setStatus(q, "approved")}><Check className="h-3 w-3 mr-1" />Aprovado</Button>}
                    {live && !partial && <Button size="sm" variant="outline" disabled={busy === q.id} onClick={() => setStatus(q, "rejected")}><X className="h-3 w-3 mr-1" />Recusado</Button>}
                    {live && <Button size="sm" variant="ghost" disabled={busy === q.id} onClick={() => window.confirm(`Cancelar o orçamento nº ${q.number}?`) && setStatus(q, "cancelled")}>Cancelar</Button>}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
