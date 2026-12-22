/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * CRM: campos personalizados, lista com edição na célula, calendário por prazo, alerta de atraso e
 * relatório de vendas do painel.
 */
import { useMemo, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Loader2, Plus, Trash2 } from "lucide-react";

export type CrmField = { id: string; pipeline_id: string | null; label: string; type: "text" | "number" | "date" | "select" | "checkbox"; options: string[] | null; position: number };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Lead = any;
type Column = { id: string; name: string; color?: string };

const TYPES: Record<CrmField["type"], string> = { text: "Texto", number: "Número", date: "Data", select: "Lista de opções", checkbox: "Sim ou não" };

/** Data de hoje no fuso do navegador, no formato do banco (aaaa-mm-dd). */
export const today = () => new Date().toLocaleDateString("sv-SE");
export const dueOf = (lead: Lead): string | null => (lead.due_date ? String(lead.due_date).slice(0, 10) : null);
/** Card em aberto com prazo vencido. */
export const isOverdue = (lead: Lead) => (lead.status || "open") === "open" && !!dueOf(lead) && dueOf(lead)! < today();
export const fmtDate = (d: string) => d.split("-").reverse().join("/");
/** Data/hora do banco (UTC, "aaaa-mm-dd hh:mm:ss" ou ISO) em milissegundos. */
const ms = (v: string) => { const t = String(v).replace(" ", "T"); return new Date(/Z|[+-]\d\d:?\d\d$/.test(t) ? t : t + "Z").getTime(); };
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Valor de um campo personalizado, com o controle certo para o tipo. */
export function FieldInput({ field, value, onChange, compact }: { field: CrmField; value: unknown; onChange: (v: unknown) => void; compact?: boolean }) {
  const cls = compact ? "h-8" : "";
  if (field.type === "checkbox") return <Checkbox checked={!!value} onCheckedChange={(c) => onChange(!!c)} aria-label={field.label} />;
  if (field.type === "select") {
    return (
      <Select value={(value as string) || "_"} onValueChange={(v) => onChange(v === "_" ? null : v)}>
        <SelectTrigger className={cls} aria-label={field.label}><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="_">—</SelectItem>
          {(field.options || []).map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
        </SelectContent>
      </Select>
    );
  }
  return (
    <Input className={cls} aria-label={field.label} type={field.type === "number" ? "number" : field.type === "date" ? "date" : "text"}
      defaultValue={(value as string) ?? ""} onBlur={(e) => e.target.value !== String(value ?? "") && onChange(e.target.value === "" ? null : field.type === "number" ? Number(e.target.value) : e.target.value)} />
  );
}

/** Cadastro dos campos personalizados (para o painel aberto ou para todos). */
export function FieldsDialog({ open, onOpenChange, tenantId, pipelineId, fields, onChanged }: {
  open: boolean; onOpenChange: (o: boolean) => void; tenantId: string; pipelineId?: string; fields: CrmField[]; onChanged: () => void;
}) {
  const [label, setLabel] = useState("");
  const [type, setType] = useState<CrmField["type"]>("text");
  const [options, setOptions] = useState("");
  const [scope, setScope] = useState("pipeline");
  const [busy, setBusy] = useState(false);

  const add = async () => {
    setBusy(true);
    const { error } = await db.from("crm_fields").insert({
      tenant_id: tenantId, label: label.trim(), type, position: fields.length,
      pipeline_id: scope === "pipeline" ? pipelineId : null,
      options: type === "select" ? options.split(",").map((o) => o.trim()).filter(Boolean) : null,
    });
    setBusy(false);
    if (error) return toast.error(error.message);
    setLabel(""); setOptions(""); setType("text"); onChanged();
  };
  const remove = async (f: CrmField) => {
    if (!confirm(`Apagar o campo "${f.label}"? O que foi preenchido nele deixa de aparecer.`)) return;
    const { error } = await db.from("crm_fields").delete().eq("id", f.id);
    if (error) return toast.error(error.message);
    onChanged();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Campos personalizados</DialogTitle>
          <DialogDescription>Informações a mais em cada card (origem, produto de interesse, data da visita…). Aparecem no card, na lista e no relatório.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          {fields.length === 0 && <p className="text-sm text-muted-foreground">Nenhum campo ainda.</p>}
          {fields.map((f) => (
            <div key={f.id} className="flex items-center gap-2 rounded-lg border p-2 text-sm">
              <span className="flex-1 font-medium">{f.label}</span>
              <Badge variant="outline">{TYPES[f.type]}</Badge>
              <span className="text-xs text-muted-foreground">{f.pipeline_id ? "Este painel" : "Todos os painéis"}</span>
              <Button size="icon" variant="ghost" aria-label={`Apagar ${f.label}`} onClick={() => remove(f)}><Trash2 className="h-4 w-4 text-destructive" /></Button>
            </div>
          ))}
        </div>
        <div className="grid gap-2 border-t pt-3 sm:grid-cols-2">
          <Input placeholder="Nome do campo (ex.: Origem)" value={label} onChange={(e) => setLabel(e.target.value)} />
          <Select value={type} onValueChange={(v) => setType(v as CrmField["type"])}>
            <SelectTrigger aria-label="Tipo do campo"><SelectValue /></SelectTrigger>
            <SelectContent>{Object.entries(TYPES).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
          </Select>
          {type === "select" && <Input className="sm:col-span-2" placeholder="Opções separadas por vírgula (ex.: Site, Indicação, Instagram)" value={options} onChange={(e) => setOptions(e.target.value)} />}
          <Select value={scope} onValueChange={setScope}>
            <SelectTrigger aria-label="Onde o campo aparece"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="pipeline">Só neste painel</SelectItem><SelectItem value="all">Em todos os painéis</SelectItem></SelectContent>
          </Select>
          <Button disabled={busy || !label.trim() || (type === "select" && !options.trim())} onClick={add}>
            {busy ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Plus className="h-4 w-4 mr-1" />} Adicionar campo
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

const STATUS: Record<string, string> = { open: "Em aberto", won: "Ganho", lost: "Perdido" };

/** Lista com edição direto na célula: etapa, valor, prazo e campos personalizados. */
export function LeadsTable({ leads, columns, fields, isSales, onUpdate, onOpen }: {
  leads: Lead[]; columns: Column[]; fields: CrmField[]; isSales: boolean; /** `custom` no patch traz só os campos alterados; quem grava junta com o que está salvo. */
  onUpdate: (lead: Lead, patch: Record<string, unknown>) => void; onOpen: (lead: Lead) => void;
}) {
  return (
    <div className="rounded-lg border overflow-x-auto bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="min-w-48">Nome</TableHead>
            <TableHead className="min-w-40">Etapa</TableHead>
            {isSales && <TableHead className="w-32">Valor (R$)</TableHead>}
            <TableHead className="w-40">Prazo</TableHead>
            {isSales && <TableHead className="w-28">Situação</TableHead>}
            {fields.map((f) => <TableHead key={f.id} className="min-w-36">{f.label}</TableHead>)}
          </TableRow>
        </TableHeader>
        <TableBody>
          {leads.length === 0 && <TableRow><TableCell colSpan={5 + fields.length} className="text-center text-muted-foreground">Nenhum card.</TableCell></TableRow>}
          {leads.map((l) => (
            <TableRow key={l.id}>
              <TableCell>
                <button className="font-medium hover:underline text-left" onClick={() => onOpen(l)}>{l.name}</button>
                <div className="text-xs text-muted-foreground">{l.phone || l.email || ""}</div>
              </TableCell>
              <TableCell>
                <Select value={l.column_id} onValueChange={(v) => onUpdate(l, { column_id: v })}>
                  <SelectTrigger className="h-8 min-w-40" aria-label={`Etapa de ${l.name}`}><SelectValue /></SelectTrigger>
                  <SelectContent>{columns.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                </Select>
              </TableCell>
              {isSales && (
                <TableCell>
                  <Input key={`v-${l.value}`} className="h-8 w-28" type="number" step="0.01" aria-label={`Valor de ${l.name}`} defaultValue={l.value ?? ""}
                    onBlur={(e) => Number(e.target.value || 0) !== Number(l.value || 0) && onUpdate(l, { value: e.target.value === "" ? null : Number(e.target.value) })} />
                </TableCell>
              )}
              <TableCell>
                <Input key={`d-${dueOf(l)}`} className={`h-8 w-40 ${isOverdue(l) ? "border-destructive text-destructive" : ""}`} type="date" aria-label={`Prazo de ${l.name}`} defaultValue={dueOf(l) ?? ""}
                  onBlur={(e) => e.target.value !== (dueOf(l) ?? "") && onUpdate(l, { due_date: e.target.value || null })} />
              </TableCell>
              {isSales && <TableCell><Badge className="whitespace-nowrap" variant={l.status === "won" ? "default" : l.status === "lost" ? "destructive" : "secondary"}>{STATUS[l.status || "open"]}</Badge></TableCell>}
              {fields.map((f) => (
                <TableCell key={f.id}>
                  <FieldInput key={`f-${JSON.stringify(l.custom?.[f.id] ?? null)}`} compact field={f} value={l.custom?.[f.id]} onChange={(v) => onUpdate(l, { custom: { [f.id]: v } })} />
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

const WEEK = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

/** Calendário do mês com os cards pelo prazo; atrasados em vermelho. */
export function LeadsCalendar({ leads, onOpen }: { leads: Lead[]; onOpen: (lead: Lead) => void }) {
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const byDay = useMemo(() => {
    const map: Record<string, Lead[]> = {};
    for (const l of leads) { const d = dueOf(l); if (d) (map[d] ||= []).push(l); }
    return map;
  }, [leads]);
  const days = useMemo(() => {
    const first = new Date(month); first.setDate(1 - first.getDay());
    return Array.from({ length: 42 }, (_, i) => { const d = new Date(first); d.setDate(first.getDate() + i); return d; });
  }, [month]);
  const noDate = leads.filter((l) => !dueOf(l)).length;
  const shift = (n: number) => setMonth((m) => new Date(m.getFullYear(), m.getMonth() + n, 1));

  return (
    <div className="rounded-lg border bg-card p-3 space-y-2">
      <div className="flex items-center gap-2">
        <Button size="icon" variant="ghost" aria-label="Mês anterior" onClick={() => shift(-1)}><ChevronLeft className="h-4 w-4" /></Button>
        <span className="font-semibold min-w-40 text-center">{(() => { const t = month.toLocaleDateString("pt-BR", { month: "long", year: "numeric" }); return t[0].toUpperCase() + t.slice(1); })()}</span>
        <Button size="icon" variant="ghost" aria-label="Próximo mês" onClick={() => shift(1)}><ChevronRight className="h-4 w-4" /></Button>
        <Button size="sm" variant="outline" onClick={() => { const d = new Date(); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); }}>Hoje</Button>
        {noDate > 0 && <span className="ml-auto text-xs text-muted-foreground">{noDate} card(s) sem prazo não aparecem aqui</span>}
      </div>
      <div className="grid grid-cols-7 gap-1 text-xs">
        {WEEK.map((w) => <div key={w} className="px-1 font-medium text-muted-foreground">{w}</div>)}
        {days.map((d) => {
          const key = d.toLocaleDateString("sv-SE");
          const items = byDay[key] || [];
          return (
            <div key={key} className={`min-h-24 rounded-md border p-1 space-y-1 ${d.getMonth() !== month.getMonth() ? "opacity-40" : ""} ${key === today() ? "border-primary" : ""}`}>
              <div className="text-right text-muted-foreground">{d.getDate()}</div>
              {items.slice(0, 3).map((l) => (
                <button key={l.id} onClick={() => onOpen(l)} title={l.name}
                  className={`block w-full truncate rounded px-1 py-0.5 text-left ${isOverdue(l) ? "bg-destructive/15 text-destructive" : l.status === "won" ? "bg-green-100 text-green-800" : l.status === "lost" ? "bg-muted line-through" : "bg-primary/10"}`}>
                  {l.name}
                </button>
              ))}
              {items.length > 3 && <div className="text-muted-foreground">+{items.length - 3}</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const PERIODS = [["7", "Últimos 7 dias"], ["30", "Últimos 30 dias"], ["90", "Últimos 90 dias"], ["365", "Últimos 12 meses"]];

/** Relatório de vendas do painel: fechamentos no período, motivos de perda, ciclo e o que está em aberto. */
export function SalesReport({ open, onOpenChange, leads, columns, pipelineName }: {
  open: boolean; onOpenChange: (o: boolean) => void; leads: Lead[]; columns: Column[]; pipelineName?: string;
}) {
  const [days, setDays] = useState("30");
  const r = useMemo(() => {
    const since = Date.now() - Number(days) * 86400000;
    const closed = leads.filter((l) => l.closed_at && ms(l.closed_at) >= since);
    const won = closed.filter((l) => l.status === "won");
    const lost = closed.filter((l) => l.status === "lost");
    const sum = (ls: Lead[]) => ls.reduce((s, l) => s + (Number(l.value) || 0), 0);
    const cycle = won.length ? Math.round(won.reduce((s, l) => s + Math.max(0, ms(l.closed_at) - ms(l.created_at)) / 86400000, 0) / won.length) : 0;
    const reasons: Record<string, number> = {};
    for (const l of lost) { const k = l.lost_reason?.name || (l.lost_note?.startsWith("Sem movimentação") ? "Sem movimentação" : "Sem motivo"); reasons[k] = (reasons[k] || 0) + 1; }
    const openLeads = leads.filter((l) => (l.status || "open") === "open");
    const stages = columns.map((c) => { const ls = openLeads.filter((l) => l.column_id === c.id); return { name: c.name, count: ls.length, value: sum(ls) }; });
    return { won: won.length, wonValue: sum(won), lost: lost.length, lostValue: sum(lost), rate: closed.length ? Math.round((won.length / closed.length) * 100) : 0,
      ticket: won.length ? sum(won) / won.length : 0, cycle, reasons: Object.entries(reasons).sort((a, b) => b[1] - a[1]), stages, overdue: openLeads.filter(isOverdue).length };
  }, [leads, columns, days]);

  const Stat = ({ label, value, sub }: { label: string; value: string; sub?: string }) => (
    <div className="rounded-lg border p-3"><div className="text-xs text-muted-foreground">{label}</div><div className="text-xl font-bold">{value}</div>{sub && <div className="text-xs text-muted-foreground">{sub}</div>}</div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Relatório de vendas{pipelineName ? ` · ${pipelineName}` : ""}</DialogTitle>
          <DialogDescription>Negócios ganhos e perdidos no período (pela data de fechamento) e o que está em aberto agora.</DialogDescription>
        </DialogHeader>
        <Select value={days} onValueChange={setDays}>
          <SelectTrigger className="w-48" aria-label="Período"><SelectValue /></SelectTrigger>
          <SelectContent>{PERIODS.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent>
        </Select>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          <Stat label="Ganhos" value={String(r.won)} sub={brl(r.wonValue)} />
          <Stat label="Perdidos" value={String(r.lost)} sub={brl(r.lostValue)} />
          <Stat label="Taxa de ganho" value={`${r.rate}%`} />
          <Stat label="Ticket médio" value={brl(r.ticket)} sub={r.cycle ? `Fecha em ${r.cycle} dia(s), em média` : undefined} />
        </div>
        <div className="grid md:grid-cols-2 gap-4">
          <div>
            <h4 className="font-medium text-sm mb-2">Motivos de perda</h4>
            {r.reasons.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma perda no período.</p>}
            {r.reasons.map(([name, n]) => (
              <div key={name} className="mb-1.5">
                <div className="flex justify-between text-sm"><span>{name}</span><span className="text-muted-foreground">{n}</span></div>
                <div className="h-1.5 rounded bg-muted"><div className="h-1.5 rounded bg-orange-500" style={{ width: `${(n / r.lost) * 100}%` }} /></div>
              </div>
            ))}
          </div>
          <div>
            <h4 className="font-medium text-sm mb-2">Em aberto por etapa {r.overdue > 0 && <Badge variant="destructive" className="ml-1">{r.overdue} atrasado(s)</Badge>}</h4>
            <Table>
              <TableBody>
                {r.stages.map((s) => <TableRow key={s.name}><TableCell className="py-1.5">{s.name}</TableCell><TableCell className="py-1.5 text-right">{s.count}</TableCell><TableCell className="py-1.5 text-right">{brl(s.value)}</TableCell></TableRow>)}
              </TableBody>
            </Table>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
