/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Consignado do PDV: os produtos da tela saem do estoque com o cliente (revendedora, sacoleira),
 * com data para o acerto. No acerto, o consignado abre no caixa: tire o que voltou e finalize,
 * e só o vendido é baixado. "Tudo voltou" encerra sem venda. Ver docs/pdv/consignado.md.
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
import { format, addDays } from "date-fns";
import { Loader2, PackageOpen, Printer, ShoppingCart, Undo2 } from "lucide-react";

export interface ConsignmentItem { product_id: string; description: string; quantity: number; unit_price: number; sold: number }
export interface Consignment {
  id: string; number: number; status: "open" | "settled" | "returned"; late: boolean; store_id: string | null; contact_id: string; contact_name: string | null;
  items: ConsignmentItem[]; total: number; sold_total: number; due_date: string | null; notes: string | null; order_id: string | null;
  settled_at: string | null; created_at: string; company?: string | null;
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.functions.invoke("pdv", { body });
  if (error) throw new Error(error.message);
  return data as T;
}

const brl = (v: number) => `R$ ${Number(v).toFixed(2).replace(".", ",")}`;
const day = (d: string | null) => (d ? format(new Date(`${d.slice(0, 10)}T12:00:00`), "dd/MM/yyyy") : "");
const qty = (n: number) => String(Number(n)).replace(".", ",");
const STATUS: Record<string, { label: string; className: string }> = {
  open: { label: "Com o cliente", className: "text-blue-600 border-blue-600" },
  late: { label: "Acerto atrasado", className: "text-orange-600 border-orange-600" },
  settled: { label: "Acertado", className: "text-green-700 border-green-700" },
  returned: { label: "Tudo voltou", className: "text-muted-foreground" },
};
const FILTERS: [string, string][] = [["open", "Com o cliente"], ["late", "Atrasados"], ["settled", "Acertados"], ["returned", "Tudo voltou"], ["", "Todos"]];

/** Romaneio do consignado para imprimir e o cliente assinar. */
export function printConsignment(c: Consignment) {
  const w = window.open("", "_blank", "width=800,height=900");
  if (!w) return;
  const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!);
  const done = c.status === "settled";
  const rows = c.items.map((i) => `<tr><td>${esc(i.description)}</td><td class="n">${esc(qty(i.quantity))}</td><td class="n">${esc(brl(i.unit_price))}</td>`
    + (done ? `<td class="n">${esc(qty(i.sold))}</td><td class="n">${esc(qty(i.quantity - i.sold))}</td>` : `<td class="n">${esc(brl(i.quantity * i.unit_price))}</td>`) + "</tr>").join("");
  w.document.write(`<!doctype html><html><head><title>Consignado ${c.number}</title><style>
    body{font-family:sans-serif;color:#111;padding:32px;max-width:760px;margin:auto}h1{margin:0 0 4px;font-size:24px}
    .muted{color:#666}table{width:100%;border-collapse:collapse;margin:20px 0}th,td{padding:8px;border-bottom:1px solid #ddd;text-align:left}
    .n{text-align:right;white-space:nowrap}.total{font-size:20px;text-align:right}.sign{margin-top:64px;border-top:1px solid #111;width:60%;padding-top:6px}
  </style></head><body>
    <h1>${esc(c.company || "Consignado")}</h1>
    <p class="muted">Consignado nº ${c.number} · saiu em ${esc(day(c.created_at))}${c.due_date ? ` · acerto até <b>${esc(day(c.due_date))}</b>` : ""}</p>
    <p><b>Cliente:</b> ${esc(c.contact_name)}</p>
    <table><thead><tr><th>Produto</th><th class="n">Qtd.</th><th class="n">Preço</th>${done ? '<th class="n">Vendido</th><th class="n">Voltou</th>' : '<th class="n">Total</th>'}</tr></thead><tbody>${rows}</tbody></table>
    <p class="total"><b>${done ? `Vendido: ${esc(brl(c.sold_total))}` : `Total em consignado: ${esc(brl(c.total))}`}</b></p>
    ${c.notes ? `<p>${esc(c.notes)}</p>` : ""}
    ${done ? "" : `<p class="sign">Recebi os produtos acima em consignado · ${esc(c.contact_name)}</p>`}
    <script>window.onload=function(){window.print()}</script></body></html>`);
  w.document.close();
}

interface SaveProps {
  open: boolean; onOpenChange: (o: boolean) => void;
  hasContact: boolean;
  onSave: (dueDate: string, notes: string) => Promise<void>;
}

/** Mandar os produtos da tela em consignado. */
export function SaveConsignmentDialog({ open, onOpenChange, hasContact, onSave }: SaveProps) {
  const [due, setDue] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) { setDue(format(addDays(new Date(), 15), "yyyy-MM-dd")); setNotes(""); } }, [open]);
  const save = async () => {
    setSaving(true);
    try { await onSave(due, notes); } finally { setSaving(false); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Mandar em consignado</DialogTitle>
          <DialogDescription>Os produtos saem do estoque com o cliente, sem ser venda. No acerto, o que voltar retorna ao estoque e o que foi vendido vira venda no caixa.</DialogDescription>
        </DialogHeader>
        {!hasContact ? <p className="text-sm text-destructive">Escolha o cliente na venda antes de mandar em consignado.</p> : (
          <div className="space-y-3">
            <div><Label htmlFor="cons-due">Data do acerto</Label><Input id="cons-due" type="date" value={due} onChange={(e) => setDue(e.target.value)} /></div>
            <div><Label htmlFor="cons-notes">Observações</Label><Textarea id="cons-notes" rows={3} placeholder="Ex.: comissão combinada, condição de troca" value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
            <Button className="w-full" onClick={save} disabled={saving}>{saving ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <PackageOpen className="h-4 w-4 mr-1" />} Mandar em consignado</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

interface ListProps {
  open: boolean; onOpenChange: (o: boolean) => void; tenantId: string | null;
  /** Abre o consignado no caixa para o acerto. */
  onSettle: (c: Consignment) => void;
}

/** Lista de consignados com acerto, romaneio e "tudo voltou". */
export function ConsignmentsDialog({ open, onOpenChange, tenantId, onSettle }: ListProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState("open");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const { data: list = [], isLoading } = useQuery({
    queryKey: ["pdv_consignments", tenantId, filter, search],
    queryFn: async () => (await call<{ consignments: Consignment[] }>({ action: "consignments", tenant_id: tenantId, status: filter || null, search: search || null })).consignments,
    enabled: open && !!tenantId,
  });
  const run = async (id: string, fn: () => Promise<void>) => {
    setBusy(id);
    try { await fn(); } catch (err: any) { toast({ title: "Erro", description: err.message, variant: "destructive" }); }
    setBusy(null);
    queryClient.invalidateQueries({ queryKey: ["pdv_consignments"] });
  };
  const full = async (id: string) => (await call<{ consignment: Consignment }>({ action: "consignment_get", tenant_id: tenantId, id })).consignment;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Consignados</DialogTitle>
          <DialogDescription>Produtos com revendedoras e clientes para vender ou devolver. No acerto, abra no caixa, tire o que voltou e finalize: só o vendido é cobrado e baixado do estoque.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-center gap-2">
          {FILTERS.map(([k, label]) => <Button key={k} size="sm" variant={filter === k ? "default" : "outline"} onClick={() => setFilter(k)}>{label}</Button>)}
          <Input className="ml-auto w-56" placeholder="Cliente ou número" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        {isLoading ? <Loader2 className="h-5 w-5 animate-spin mx-auto my-6" /> : list.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-8">Nenhum consignado aqui. Monte a venda com o cliente e use "Consignado" no rodapé da tela de venda.</p>
        ) : (
          <div className="space-y-2">
            {list.map((c) => {
              const st = STATUS[c.late ? "late" : c.status] || STATUS.open;
              const pieces = c.items.reduce((a, i) => a + Number(i.quantity), 0);
              return (
                <div key={c.id} className="rounded-lg border p-3 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <b>Nº {c.number}</b>
                    <span>{c.contact_name}</span>
                    <Badge variant="outline" className={st.className}>{st.label}</Badge>
                    <span className="ml-auto font-semibold">{c.status === "settled" ? `Vendido ${brl(c.sold_total)} de ${brl(c.total)}` : brl(c.total)}</span>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {qty(pieces)} peça(s) · saiu em {day(c.created_at)}{c.due_date ? ` · acerto até ${day(c.due_date)}` : ""}
                  </p>
                  <div className="flex flex-wrap gap-1">
                    {c.status === "open" && <Button size="sm" disabled={busy === c.id} onClick={() => { onSettle(c); onOpenChange(false); }}><ShoppingCart className="h-3 w-3 mr-1" />Acertar no caixa</Button>}
                    <Button size="sm" variant="outline" disabled={busy === c.id} onClick={() => run(c.id, async () => printConsignment(await full(c.id)))}><Printer className="h-3 w-3 mr-1" />Imprimir romaneio</Button>
                    {c.status === "open" && <Button size="sm" variant="ghost" disabled={busy === c.id}
                      onClick={() => window.confirm(`Tudo do consignado nº ${c.number} voltou? Os produtos voltam ao estoque e nada é cobrado.`) && run(c.id, async () => {
                        await call({ action: "consignment_close", tenant_id: tenantId, id: c.id }); toast({ title: "Consignado encerrado", description: "Os produtos voltaram ao estoque." });
                      })}><Undo2 className="h-3 w-3 mr-1" />Tudo voltou</Button>}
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
