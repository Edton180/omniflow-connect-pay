/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * CRM: painéis (vendas ou gestão), motivos de perda, lixeira de 30 dias e comemoração ao ganhar.
 */
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { Copy, Loader2, Plus, RotateCcw, Trash2 } from "lucide-react";

export type Pipeline = { id: string; name: string; kind: "sales" | "management"; position: number; auto_lose_days: number | null; deleted_at: string | null };
export type LossReason = { id: string; name: string };

const DEFAULT_COLUMNS: Record<Pipeline["kind"], { name: string; color: string }[]> = {
  sales: [
    { name: "Prospecção", color: "#6366F1" }, { name: "Qualificação", color: "#8B5CF6" }, { name: "Proposta", color: "#3B82F6" },
    { name: "Negociação", color: "#F59E0B" }, { name: "Fechamento", color: "#10B981" },
  ],
  management: [{ name: "A fazer", color: "#64748B" }, { name: "Em andamento", color: "#3B82F6" }, { name: "Concluído", color: "#10B981" }],
};

/** Cria um painel com as etapas padrão (ou copiando as de outro painel). */
export async function createPipeline(tenantId: string, values: { name: string; kind: Pipeline["kind"]; auto_lose_days: number | null; position: number }, copyFrom?: string) {
  const { data, error } = await db.from("crm_pipelines").insert({ ...values, tenant_id: tenantId }).select("id").single();
  if (error) throw error;
  let columns = DEFAULT_COLUMNS[values.kind];
  if (copyFrom) {
    const { data: cols } = await db.from("crm_columns").select("name, color, position").eq("pipeline_id", copyFrom).order("position");
    if (cols?.length) columns = cols;
  }
  const { error: e2 } = await db.from("crm_columns").insert(columns.map((c, i) => ({ name: c.name, color: c.color, position: i, tenant_id: tenantId, pipeline_id: data.id })));
  if (e2) throw e2;
  return data.id as string;
}

export function PipelinesDialog({ open, onOpenChange, tenantId, pipelines, onChanged, onSelect }: {
  open: boolean; onOpenChange: (o: boolean) => void; tenantId: string; pipelines: Pipeline[]; onChanged: () => void; onSelect: (id: string) => void;
}) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<Pipeline["kind"]>("sales");
  const [busy, setBusy] = useState(false);
  const active = pipelines.filter((p) => !p.deleted_at);
  const trashed = pipelines.filter((p) => p.deleted_at);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try { await fn(); toast.success(ok); onChanged(); } catch (e) { toast.error((e as Error).message || "Não foi possível salvar"); } finally { setBusy(false); }
  };
  const update = (p: Pipeline, values: Partial<Pipeline>) => run(async () => { const { error } = await db.from("crm_pipelines").update(values).eq("id", p.id); if (error) throw error; }, "Painel salvo");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Painéis do CRM</DialogTitle>
          <DialogDescription>
            Painel de <b>vendas</b> tem valor, ganho e perda. Painel de <b>gestão</b> acompanha processos (entregas, suporte, onboarding) sem valor.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          {active.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center gap-2 rounded-lg border p-2">
              <Input className="h-8 flex-1 min-w-40" defaultValue={p.name} onBlur={(e) => e.target.value.trim() && e.target.value !== p.name && update(p, { name: e.target.value.trim() })} aria-label="Nome do painel" />
              <Badge variant="outline">{p.kind === "sales" ? "Vendas" : "Gestão"}</Badge>
              {p.kind === "sales" && (
                <Select value={String(p.auto_lose_days ?? 0)} onValueChange={(v) => update(p, { auto_lose_days: Number(v) || null })}>
                  <SelectTrigger className="h-8 w-56" aria-label="Perda automática"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="0">Sem perda automática</SelectItem>
                    {[7, 15, 30, 45, 60, 90].map((d) => <SelectItem key={d} value={String(d)}>Perder após {d} dias parado</SelectItem>)}
                  </SelectContent>
                </Select>
              )}
              <Button size="icon" variant="ghost" title="Duplicar painel" aria-label="Duplicar painel" disabled={busy}
                onClick={() => run(async () => onSelect(await createPipeline(tenantId, { name: `${p.name} (cópia)`, kind: p.kind, auto_lose_days: p.auto_lose_days, position: active.length }, p.id)), "Painel duplicado")}>
                <Copy className="h-4 w-4" />
              </Button>
              <Button size="icon" variant="ghost" title="Mandar para a lixeira" aria-label="Mandar para a lixeira" disabled={busy || active.length === 1}
                onClick={() => confirm(`Mandar "${p.name}" para a lixeira? Ele some de vez em 30 dias.`) && update(p, { deleted_at: new Date().toISOString() })}>
                <Trash2 className="h-4 w-4 text-destructive" />
              </Button>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 border-t pt-3">
          <Input className="flex-1 min-w-40" placeholder="Nome do novo painel (ex.: Pós-venda)" value={name} onChange={(e) => setName(e.target.value)} />
          <Select value={kind} onValueChange={(v) => setKind(v as Pipeline["kind"])}>
            <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="sales">Vendas</SelectItem><SelectItem value="management">Gestão</SelectItem></SelectContent>
          </Select>
          <Button disabled={busy || !name.trim()} onClick={() => run(async () => { onSelect(await createPipeline(tenantId, { name: name.trim(), kind, auto_lose_days: null, position: active.length })); setName(""); }, "Painel criado")}>
            {busy ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Plus className="h-4 w-4 mr-1" />} Criar
          </Button>
        </div>
        {trashed.length > 0 && (
          <div className="space-y-2 border-t pt-3">
            <Label>Lixeira</Label>
            {trashed.map((p) => (
              <div key={p.id} className="flex items-center gap-2 text-sm">
                <span className="flex-1">{p.name}</span>
                <span className="text-xs text-muted-foreground">some em {daysLeft(p.deleted_at!)} dia(s)</span>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => update(p, { deleted_at: null })}><RotateCcw className="h-3.5 w-3.5 mr-1" /> Restaurar</Button>
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

const daysLeft = (at: string) => Math.max(0, 30 - Math.floor((Date.now() - new Date(at).getTime()) / 86400000));

/** Perder o card: motivo (com cadastro rápido) e observação. */
export function LoseDialog({ lead, tenantId, onClose, onDone }: { lead: { id: string; name: string } | null; tenantId: string; onClose: () => void; onDone: () => void }) {
  const [reasons, setReasons] = useState<LossReason[]>([]);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [newReason, setNewReason] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!lead) return;
    setReason(""); setNote(""); setNewReason("");
    db.from("crm_loss_reasons").select("id, name").eq("tenant_id", tenantId).order("position").then(({ data }) => setReasons(data || []));
  }, [lead, tenantId]);

  const addReason = async () => {
    const { data, error } = await db.from("crm_loss_reasons").insert({ tenant_id: tenantId, name: newReason.trim(), position: reasons.length }).select("id, name").single();
    if (error) return toast.error(error.message);
    setReasons((r) => [...r, data]); setReason(data.id); setNewReason("");
  };
  const save = async () => {
    setBusy(true);
    const { error } = await db.from("crm_leads").update({ status: "lost", lost_reason_id: reason || null, lost_note: note.trim() || null }).eq("id", lead!.id);
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Card marcado como perdido");
    onDone();
  };

  return (
    <Dialog open={!!lead} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Perder "{lead?.name}"</DialogTitle>
          <DialogDescription>O motivo aparece no relatório de vendas e ajuda a entender onde os negócios escapam.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Motivo</Label>
            <Select value={reason} onValueChange={setReason}>
              <SelectTrigger><SelectValue placeholder={reasons.length ? "Escolha o motivo" : "Cadastre um motivo abaixo"} /></SelectTrigger>
              <SelectContent>{reasons.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}</SelectContent>
            </Select>
            <div className="flex gap-2">
              <Input className="h-8" placeholder="Novo motivo (ex.: Preço, Sem resposta)" value={newReason} onChange={(e) => setNewReason(e.target.value)} />
              <Button size="sm" variant="outline" disabled={!newReason.trim()} onClick={addReason}><Plus className="h-3.5 w-3.5" /></Button>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lost-note">Observação</Label>
            <Textarea id="lost-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Opcional" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button variant="destructive" onClick={save} disabled={busy}>{busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Marcar como perdido</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Cards na lixeira (30 dias): restaurar ou esperar sumir. */
export function TrashDialog({ open, onOpenChange, tenantId, onChanged }: { open: boolean; onOpenChange: (o: boolean) => void; tenantId: string; onChanged: () => void }) {
  const [rows, setRows] = useState<{ id: string; name: string; deleted_at: string; value: number | null }[] | null>(null);
  const load = async () => {
    const { data } = await db.from("crm_leads").select("id, name, value, deleted_at").eq("tenant_id", tenantId).not("deleted_at", "is", null).order("deleted_at", { ascending: false }).limit(300);
    setRows(data || []);
  };
  useEffect(() => { if (open) load(); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const restore = async (id: string) => {
    const { error } = await db.from("crm_leads").update({ deleted_at: null }).eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Card restaurado");
    load(); onChanged();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Lixeira do CRM</DialogTitle>
          <DialogDescription>Cards apagados ficam aqui por 30 dias e depois somem de vez.</DialogDescription>
        </DialogHeader>
        <div className="max-h-80 overflow-y-auto divide-y rounded-md border">
          {rows === null ? <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin" /></div>
            : rows.length === 0 ? <p className="text-sm text-muted-foreground text-center py-8">A lixeira está vazia.</p>
            : rows.map((r) => (
              <div key={r.id} className="flex items-center gap-2 px-3 py-2 text-sm">
                <span className="flex-1 truncate">{r.name}</span>
                <span className="text-xs text-muted-foreground">some em {daysLeft(r.deleted_at)} dia(s)</span>
                <Button size="sm" variant="outline" onClick={() => restore(r.id)}><RotateCcw className="h-3.5 w-3.5 mr-1" /> Restaurar</Button>
              </div>
            ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Filtro de situação dos cards. */
export function StatusTabs({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Tabs value={value} onValueChange={onChange}>
      <TabsList>
        <TabsTrigger value="open">Em aberto</TabsTrigger>
        <TabsTrigger value="won">Ganhos</TabsTrigger>
        <TabsTrigger value="lost">Perdidos</TabsTrigger>
        <TabsTrigger value="all">Todos</TabsTrigger>
      </TabsList>
    </Tabs>
  );
}

/** Comemoração rápida ao ganhar (respeita quem prefere menos movimento). */
export function celebrate() {
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  layer.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:9999;overflow:hidden";
  const colors = ["#8B5CF6", "#10B981", "#F59E0B", "#3B82F6", "#EC4899"];
  for (let i = 0; i < 80; i++) {
    const p = document.createElement("span");
    const size = 6 + Math.random() * 6;
    p.style.cssText = `position:absolute;top:-12px;left:${Math.random() * 100}%;width:${size}px;height:${size * 0.6}px;background:${colors[i % colors.length]};border-radius:2px;opacity:.95`;
    p.animate(
      [{ transform: "translateY(0) rotate(0)" }, { transform: `translate(${(Math.random() - 0.5) * 200}px, ${window.innerHeight + 40}px) rotate(${Math.random() * 720}deg)` }],
      { duration: 1600 + Math.random() * 1400, easing: "cubic-bezier(.2,.6,.4,1)", delay: Math.random() * 300, fill: "forwards" },
    );
    layer.appendChild(p);
  }
  document.body.appendChild(layer);
  setTimeout(() => layer.remove(), 3500);
}
