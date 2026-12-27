/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Plano de ação de uma empresa atendida: medidas de prevenção ligadas aos riscos, com
 * responsável e prazo. Pode virar uma tarefa em Tarefas: concluir a tarefa conclui a ação e
 * reabrir a ação reabre a tarefa (o servidor sincroniza).
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { YearReportButton } from "@/components/sst/YearReportButton";
import { printSchedule } from "@/lib/sst-reports";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { LevelBadge } from "@/components/sst/MatrixGrid";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { CalendarClock, CalendarRange, ListTodo, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { fmtDate } from "@/lib/sst";
import { ACTION_STATUS, CONTROLS, type SstAction, type SstRisk } from "@/lib/sst-risk";

const NONE = "__none";
const OPEN = "__open";

export function ActionPlan({ companyId, companyName, tenantId }: { companyId: string; companyName: string; tenantId: string }) {
  const { user } = useAuth();
  const [items, setItems] = useState<SstAction[]>([]);
  const [risks, setRisks] = useState<Pick<SstRisk, "id" | "hazard" | "level" | "level_color" | "score">[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState(OPEN);
  const [edit, setEdit] = useState<(Partial<SstAction> & { makeTask?: boolean }) | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const [a, r] = await Promise.all([
      db.from("sst_actions").select("*").eq("company_id", companyId).order("due_date", { ascending: true, nullsFirst: false }),
      db.from("sst_risks").select("id, hazard, level, level_color, score").eq("company_id", companyId).order("score", { ascending: false, nullsFirst: false }),
    ]);
    if (a.error) toast.error(a.error.message);
    setItems((a.data as SstAction[]) || []);
    setRisks((r.data as any[]) || []);
    setLoading(false);
  }, [companyId]);
  useEffect(() => { load(); }, [load]);

  const today = new Date().toISOString().slice(0, 10);
  const shown = useMemo(() => items.filter((a) => filter === "__all" || (filter === OPEN ? a.status === "pending" || a.status === "doing" : a.status === filter)), [items, filter]);
  const late = items.filter((a) => (a.status === "pending" || a.status === "doing") && a.due_date && a.due_date < today).length;

  const save = async () => {
    if (!edit) return;
    if (!edit.title?.trim()) { toast.error("Descreva a ação."); return; }
    setSaving(true);
    const values = { risk_id: edit.risk_id || null, title: edit.title.trim(), description: edit.description || null, control: edit.control || null, responsible: edit.responsible || null, due_date: edit.due_date || null, status: edit.status || "pending" };
    let taskId = edit.task_id ?? null;
    // Tarefa nova em Tarefas, para quem acompanha a rotina por lá
    if (edit.makeTask && !taskId) {
      const { data: t, error: te } = await db.from("tasks").insert({
        tenant_id: tenantId, title: `${companyName}: ${values.title}`, description: values.description, status: "pending",
        due_at: values.due_date ? `${values.due_date}T12:00:00` : null, assigned_to: user?.id ?? null, created_by: user?.id ?? null,
      }).select("id").single();
      if (te) { setSaving(false); toast.error(te.message); return; }
      taskId = (t as any).id;
    }
    const { error } = edit.id
      ? await db.from("sst_actions").update({ ...values, task_id: taskId }).eq("id", edit.id)
      : await db.from("sst_actions").insert({ ...values, task_id: taskId, tenant_id: tenantId, company_id: companyId });
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success(edit.makeTask && !edit.task_id ? "Ação salva e tarefa criada." : "Ação salva.");
    setEdit(null);
    load();
  };

  const setStatus = async (a: SstAction, status: string) => {
    const { error } = await db.from("sst_actions").update({ status }).eq("id", a.id);
    if (error) { toast.error(error.message); return; }
    load();
  };

  const remove = async (a: SstAction) => {
    if (!window.confirm(`Excluir a ação "${a.title}"?${a.task_id ? " A tarefa ligada continua em Tarefas." : ""}`)) return;
    const { error } = await db.from("sst_actions").delete().eq("id", a.id);
    if (error) { toast.error(error.message); return; }
    load();
  };

  const risk = (id: string | null) => risks.find((r) => r.id === id);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <Select value={filter} onValueChange={setFilter}>
            <SelectTrigger className="w-44" aria-label="Filtrar ações"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={OPEN}>Abertas</SelectItem>
              <SelectItem value="done">Concluídas</SelectItem>
              <SelectItem value="canceled">Canceladas</SelectItem>
              <SelectItem value="__all">Todas</SelectItem>
            </SelectContent>
          </Select>
          {late > 0 && <span className="text-sm text-destructive">{late} atrasada{late > 1 ? "s" : ""}</span>}
        </div>
        <div className="flex gap-2"><YearReportButton icon={CalendarRange} label="Cronograma" onPick={(y) => printSchedule({ tenant: tenantId, companyId }, y)} />
        <Button size="sm" onClick={() => setEdit({ status: "pending", makeTask: true })}><Plus className="h-4 w-4 mr-1" />Nova ação</Button></div>
      </div>

      {loading ? (
        <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin" /></div>
      ) : shown.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">Nenhuma ação {filter === OPEN ? "aberta" : "aqui"}.</CardContent></Card>
      ) : (
        <Card><CardContent className="divide-y p-0">
          {shown.map((a) => {
            const r = risk(a.risk_id);
            const isLate = (a.status === "pending" || a.status === "doing") && a.due_date && a.due_date < today;
            return (
              <div key={a.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className={cn("font-medium", a.status === "canceled" && "line-through text-muted-foreground")}>{a.title}</p>
                  <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 mt-0.5">
                    {r && <span className="inline-flex items-center gap-1">Risco: {r.hazard} <LevelBadge level={r.level} color={r.level_color} /></span>}
                    {a.control && <span>{CONTROLS[a.control]}</span>}
                    {a.responsible && <span>Responsável: {a.responsible}</span>}
                    {a.due_date && <span className={cn("inline-flex items-center gap-1", isLate && "text-destructive font-medium")}><CalendarClock className="h-3 w-3" />{fmtDate(a.due_date)}{isLate && " · atrasada"}</span>}
                    {a.task_id && <Link to="/tasks" className="inline-flex items-center gap-1 underline"><ListTodo className="h-3 w-3" />em Tarefas</Link>}
                  </p>
                </div>
                <Select value={a.status} onValueChange={(v) => setStatus(a, v)}>
                  <SelectTrigger className={cn("w-36 h-8 text-xs", ACTION_STATUS[a.status]?.tone)} aria-label="Situação"><SelectValue /></SelectTrigger>
                  <SelectContent>{Object.entries(ACTION_STATUS).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}</SelectContent>
                </Select>
                <Button size="icon" variant="ghost" aria-label="Editar" onClick={() => setEdit(a)}><Pencil className="h-4 w-4" /></Button>
                <Button size="icon" variant="ghost" aria-label="Excluir" onClick={() => remove(a)}><Trash2 className="h-4 w-4" /></Button>
              </div>
            );
          })}
        </CardContent></Card>
      )}

      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader><DialogTitle>{edit?.id ? "Editar ação" : "Nova ação do plano"}</DialogTitle></DialogHeader>
          {edit && (
            <div className="grid gap-3">
              <div className="space-y-1"><Label>O que fazer *</Label><Input value={edit.title || ""} placeholder="Ex.: Enclausurar o compressor" onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></div>
              <div className="space-y-1">
                <Label>Risco tratado</Label>
                <Select value={edit.risk_id || NONE} onValueChange={(v) => setEdit({ ...edit, risk_id: v === NONE ? null : v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value={NONE}>Nenhum (ação geral)</SelectItem>{risks.map((r) => <SelectItem key={r.id} value={r.id}>{r.hazard}{r.level ? ` · ${r.level}` : ""}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Tipo de medida (hierarquia da NR-1)</Label>
                <Select value={edit.control || NONE} onValueChange={(v) => setEdit({ ...edit, control: v === NONE ? null : v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value={NONE}>—</SelectItem>{Object.entries(CONTROLS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1"><Label>Responsável</Label><Input value={edit.responsible || ""} onChange={(e) => setEdit({ ...edit, responsible: e.target.value })} /></div>
                <div className="space-y-1"><Label>Prazo</Label><Input type="date" value={edit.due_date?.slice(0, 10) || ""} onChange={(e) => setEdit({ ...edit, due_date: e.target.value })} /></div>
              </div>
              <div className="space-y-1"><Label>Detalhes</Label><Textarea rows={3} value={edit.description || ""} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></div>
              {!edit.task_id ? (
                <label className="flex items-center gap-2 text-sm"><Checkbox checked={!!edit.makeTask} onCheckedChange={(v) => setEdit({ ...edit, makeTask: !!v })} />Criar tarefa em Tarefas para mim, com o mesmo prazo</label>
              ) : (
                <p className="text-xs text-muted-foreground">Ligada a uma tarefa: concluir uma conclui a outra.</p>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEdit(null)}>Cancelar</Button>
            <Button onClick={save} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
