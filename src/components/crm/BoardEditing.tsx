/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * CRM: editar o quadro pela própria tela. Etapas (colunas) renomeadas, com outra cor, criadas e
 * excluídas sem perder cards; abas do painel (Em aberto, Ganhos, Perdidos, Todos) renomeadas,
 * escondidas, reordenadas e abas novas que mostram as etapas escolhidas.
 */
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Check, Eye, EyeOff, Loader2, MoreVertical, Palette, Pencil, Plus, Settings2, Trash2, X, Zap } from "lucide-react";

type Column = { id: string; name: string; color: string; position?: number };
export type StatusTab = { key: string; label: string; hidden?: boolean; column_ids?: string[] };

export const DEFAULT_TABS: StatusTab[] = [
  { key: "open", label: "Em aberto" }, { key: "won", label: "Ganhos" }, { key: "lost", label: "Perdidos" }, { key: "all", label: "Todos" },
];
const BUILTIN = new Set(DEFAULT_TABS.map((t) => t.key));

/** Abas do painel: as salvas ou as que vêm prontas. */
export function pipelineTabs(raw: unknown): StatusTab[] {
  const list = typeof raw === "string" ? (() => { try { return JSON.parse(raw); } catch { return null; } })() : raw;
  return Array.isArray(list) && list.length ? (list as StatusTab[]) : DEFAULT_TABS;
}

/** O card aparece na aba? Prontas filtram pela situação; novas, pelas etapas escolhidas. */
export function leadInTab(tab: StatusTab | undefined, lead: { status?: string | null; column_id: string }) {
  if (!tab || tab.key === "all") return true;
  if (BUILTIN.has(tab.key)) return (lead.status || "open") === tab.key;
  return (tab.column_ids || []).includes(lead.column_id);
}

/** Abas visíveis + botão de editar. */
export function EditableStatusTabs({ tabs, value, onChange, onEdit }: { tabs: StatusTab[]; value: string; onChange: (v: string) => void; onEdit: () => void }) {
  return (
    <div className="flex items-center gap-1">
      <Tabs value={value} onValueChange={onChange}>
        <TabsList className="flex-wrap h-auto">
          {tabs.filter((t) => !t.hidden).map((t) => <TabsTrigger key={t.key} value={t.key}>{t.label}</TabsTrigger>)}
        </TabsList>
      </Tabs>
      <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onEdit} title="Editar abas" aria-label="Editar abas">
        <Settings2 className="h-4 w-4" />
      </Button>
    </div>
  );
}

/** Renomear, esconder, reordenar, excluir e criar abas do painel. */
export function TabsEditorDialog({ open, onOpenChange, pipelineId, tabs, columns, onSaved }: {
  open: boolean; onOpenChange: (v: boolean) => void; pipelineId?: string; tabs: StatusTab[]; columns: Column[]; onSaved: () => void;
}) {
  const [draft, setDraft] = useState<StatusTab[]>([]);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) setDraft(tabs.map((t) => ({ ...t, column_ids: t.column_ids ? [...t.column_ids] : undefined }))); }, [open, tabs]);

  const patch = (i: number, p: Partial<StatusTab>) => setDraft((d) => d.map((t, j) => (j === i ? { ...t, ...p } : t)));
  const move = (i: number, dir: -1 | 1) => setDraft((d) => {
    const j = i + dir;
    if (j < 0 || j >= d.length) return d;
    const n = [...d];
    [n[i], n[j]] = [n[j], n[i]];
    return n;
  });
  const add = () => setDraft((d) => [...d, { key: `c_${Math.random().toString(36).slice(2, 12)}`, label: "Nova aba", column_ids: [] }]);

  const save = async () => {
    if (!pipelineId) return;
    if (draft.some((t) => !t.label.trim())) return toast.error("Dê um nome para cada aba.");
    if (draft.some((t) => !BUILTIN.has(t.key) && !(t.column_ids || []).length)) return toast.error("Escolha pelo menos uma etapa em cada aba nova.");
    if (!draft.some((t) => !t.hidden)) return toast.error("Deixe pelo menos uma aba visível.");
    setSaving(true);
    const { error } = await db.from("crm_pipelines").update({ status_tabs: draft.map((t) => ({ ...t, label: t.label.trim() })) }).eq("id", pipelineId);
    setSaving(false);
    if (error) return toast.error(error.message || "Não foi possível salvar as abas.");
    toast.success("Abas salvas");
    onSaved();
    onOpenChange(false);
  };
  const reset = () => setDraft(DEFAULT_TABS.map((t) => ({ ...t })));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Abas do painel</DialogTitle>
          <DialogDescription>
            Renomeie, esconda ou mude a ordem das abas. Crie abas novas que mostram só os cards das etapas que você escolher.
            Esconder uma aba não apaga nenhum card.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          {draft.map((t, i) => {
            const custom = !BUILTIN.has(t.key);
            return (
              <div key={t.key} className={`rounded-lg border p-2 space-y-2 ${t.hidden ? "opacity-60" : ""}`}>
                <div className="flex items-center gap-1">
                  <Input value={t.label} maxLength={40} onChange={(e) => patch(i, { label: e.target.value })} aria-label="Nome da aba" className="h-8 flex-1" />
                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Subir"><ArrowUp className="h-4 w-4" /></Button>
                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => move(i, 1)} disabled={i === draft.length - 1} aria-label="Descer"><ArrowDown className="h-4 w-4" /></Button>
                  {custom ? (
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setDraft((d) => d.filter((_, j) => j !== i))} aria-label="Excluir aba" title="Excluir aba (os cards continuam no painel)">
                      <Trash2 className="h-4 w-4 text-destructive" />
                    </Button>
                  ) : (
                    <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => patch(i, { hidden: !t.hidden })} aria-label={t.hidden ? "Mostrar aba" : "Esconder aba"} title={t.hidden ? "Mostrar aba" : "Esconder aba"}>
                      {t.hidden ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </Button>
                  )}
                </div>
                {custom ? (
                  <div className="flex flex-wrap gap-x-3 gap-y-1 pl-1">
                    {columns.map((c) => (
                      <label key={c.id} className="flex items-center gap-1.5 text-xs cursor-pointer">
                        <Checkbox
                          checked={(t.column_ids || []).includes(c.id)}
                          onCheckedChange={(v) => patch(i, { column_ids: v ? [...(t.column_ids || []), c.id] : (t.column_ids || []).filter((x) => x !== c.id) })}
                        />
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: c.color }} />{c.name}
                      </label>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-muted-foreground pl-1">Aba pronta: {DEFAULT_TABS.find((d) => d.key === t.key)?.label}{t.key === "all" ? "" : " (pela situação do card)"}</p>
                )}
              </div>
            );
          })}
          <Button variant="outline" size="sm" onClick={add} disabled={draft.length >= 20}><Plus className="h-4 w-4 mr-1" /> Nova aba</Button>
        </div>
        <DialogFooter className="gap-2 sm:justify-between">
          <Button variant="ghost" size="sm" onClick={reset}>Voltar ao padrão</Button>
          <Button onClick={save} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Nome da etapa no topo da coluna, com edição ali mesmo. */
export function ColumnTitle({ column, editing, onDone }: { column: Column; editing: boolean; onDone: () => void }) {
  const [name, setName] = useState(column.name);
  useEffect(() => { if (editing) setName(column.name); }, [editing, column.name]);
  if (!editing) return <span className="text-sm truncate">{column.name}</span>;
  const save = async () => {
    const v = name.trim();
    if (v && v !== column.name) {
      const { error } = await db.from("crm_columns").update({ name: v }).eq("id", column.id);
      if (error) toast.error(error.message || "Não foi possível renomear.");
    }
    onDone();
  };
  return (
    <span className="flex items-center gap-1 min-w-0">
      <Input
        autoFocus value={name} maxLength={60} onChange={(e) => setName(e.target.value)} aria-label="Nome da etapa"
        onKeyDown={(e) => { if (e.key === "Enter") save(); if (e.key === "Escape") onDone(); }}
        className="h-7 text-sm text-foreground bg-background"
      />
      <Button variant="ghost" size="icon" className="h-6 w-6 text-white hover:bg-white/20" onClick={save} aria-label="Salvar nome"><Check className="h-3.5 w-3.5" /></Button>
      <Button variant="ghost" size="icon" className="h-6 w-6 text-white hover:bg-white/20" onClick={onDone} aria-label="Cancelar"><X className="h-3.5 w-3.5" /></Button>
    </span>
  );
}

/** Menu ⋮ da coluna: renomear, cor, automações e excluir. */
export function ColumnMenu({ column, onRename, onAutomations, onDelete, onChanged }: {
  column: Column; onRename: () => void; onAutomations: () => void; onDelete: () => void; onChanged: () => void;
}) {
  const setColor = async (color: string) => {
    const { error } = await db.from("crm_columns").update({ color }).eq("id", column.id);
    if (error) toast.error(error.message || "Não foi possível mudar a cor.");
    onChanged();
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-6 w-6 text-white hover:bg-white/20 shrink-0" aria-label={`Opções da etapa ${column.name}`}>
          <MoreVertical className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={onRename}><Pencil className="h-4 w-4 mr-2" />Renomear</DropdownMenuItem>
        <DropdownMenuItem onSelect={(e) => e.preventDefault()} className="gap-2">
          <Palette className="h-4 w-4" />Cor
          <input type="color" defaultValue={column.color} onChange={(e) => setColor(e.target.value)} aria-label="Cor da etapa" className="ml-auto w-6 h-6 rounded cursor-pointer border-0 bg-transparent" />
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onAutomations}><Zap className="h-4 w-4 mr-2" />Automações</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onDelete} className="text-destructive focus:text-destructive"><Trash2 className="h-4 w-4 mr-2" />Excluir etapa</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Coluna "+ Nova etapa" no fim do quadro. */
export function AddColumnTile({ onAdd }: { onAdd: (name: string) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try { await onAdd(name.trim()); setName(""); setOpen(false); } finally { setBusy(false); }
  };
  return (
    <div className="shrink-0 w-72">
      {open ? (
        <div className="rounded-lg border bg-muted/40 p-2 space-y-2">
          <Input autoFocus value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Nome da etapa" aria-label="Nome da nova etapa"
            onKeyDown={(e) => { if (e.key === "Enter") submit(); if (e.key === "Escape") setOpen(false); }} />
          <div className="flex gap-2">
            <Button size="sm" onClick={submit} disabled={!name.trim() || busy}>{busy && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}Criar etapa</Button>
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancelar</Button>
          </div>
        </div>
      ) : (
        <Button variant="outline" className="w-full h-11 border-dashed" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4 mr-2" /> Nova etapa
        </Button>
      )}
    </div>
  );
}

/** Excluir etapa: se tiver cards, pergunta para qual etapa eles vão (nada se perde). */
export function DeleteColumnDialog({ column, columns, cards, onClose, onDeleted }: {
  column: Column | null; columns: Column[]; cards: number; onClose: () => void; onDeleted: () => void;
}) {
  const others = columns.filter((c) => c.id !== column?.id);
  const [target, setTarget] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setTarget(others[0]?.id || ""); }, [column?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const confirm = async () => {
    if (!column) return;
    setBusy(true);
    const { data, error } = await db.functions.invoke("crm-column-delete", { body: { column_id: column.id, move_to: target || undefined } });
    setBusy(false);
    if (error || data?.success === false) return toast.error(error?.message || data?.error || "Não foi possível excluir a etapa.");
    toast.success(data?.moved ? `Etapa excluída. ${data.moved} card(s) movido(s).` : "Etapa excluída");
    onDeleted();
    onClose();
  };

  return (
    <Dialog open={!!column} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Excluir a etapa “{column?.name}”?</DialogTitle>
          <DialogDescription>
            {cards > 0 ? `Esta etapa tem ${cards} card(s). Escolha para onde eles vão: nenhum card é apagado.` : "Se houver cards nesta etapa (inclusive na lixeira), eles vão para a etapa escolhida. Nenhum card é apagado."}
          </DialogDescription>
        </DialogHeader>
        {(cards > 0 || others.length > 0) && (
          <div className="space-y-1.5">
            <Label>Mover os cards para</Label>
            {others.length ? (
              <Select value={target} onValueChange={setTarget}>
                <SelectTrigger><SelectValue placeholder="Escolha a etapa" /></SelectTrigger>
                <SelectContent>{others.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
            ) : (
              <p className="text-sm text-destructive">Crie outra etapa antes: os cards precisam de um lugar para ir.</p>
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button variant="destructive" onClick={confirm} disabled={busy || (cards > 0 && !target)}>
            {busy && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}Excluir etapa
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
