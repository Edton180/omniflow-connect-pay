/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho › Agenda de exames: quadro com os exames agendados, realizados, faltas e
 * cancelados. Cada agendamento entra na Agenda e, se pedido, gera o lembrete no WhatsApp na véspera
 * (tudo feito pelo servidor a partir do agendamento).
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { format } from "date-fns";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { CalendarClock, Check, Loader2, MessageCircle, Pencil, Plus, Trash2, UserX, X } from "lucide-react";
import { ASO_KINDS, SCHEDULE_STATUS, type AsoKind, type ScheduleStatus, type SstExamSchedule } from "@/lib/sst-pcmso";

type Emp = { id: string; name: string; company_id: string; status: string; phone: string | null };
type Form = Partial<Omit<SstExamSchedule, "scheduled_at">> & { when?: string };
const toLocal = (iso: string) => format(new Date(iso), "yyyy-MM-dd'T'HH:mm");
const fmtWhen = (iso: string) => format(new Date(iso), "dd/MM/yyyy HH:mm");

export default function SstExamSchedules() {
  const { effectiveTenantId } = useAuth();
  const [params, setParams] = useSearchParams();
  const [items, setItems] = useState<SstExamSchedule[]>([]);
  const [emps, setEmps] = useState<Emp[]>([]);
  const [companies, setCompanies] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!effectiveTenantId) return;
    const since = new Date(Date.now() - 30 * 86400000).toISOString();
    const [s, e, c] = await Promise.all([
      db.from("sst_exam_schedules").select("*").eq("tenant_id", effectiveTenantId).gte("scheduled_at", since).order("scheduled_at"),
      db.from("sst_employees").select("id, name, company_id, status, phone").eq("tenant_id", effectiveTenantId).order("name"),
      db.from("sst_companies").select("id, name, trade_name").eq("tenant_id", effectiveTenantId).order("name"),
    ]);
    if (s.error) toast.error(s.error.message);
    // Agendados antigos (não resolvidos) continuam no quadro
    const old = await db.from("sst_exam_schedules").select("*").eq("tenant_id", effectiveTenantId).eq("status", "scheduled").lt("scheduled_at", since).order("scheduled_at");
    setItems([...((old.data as SstExamSchedule[]) || []), ...((s.data as SstExamSchedule[]) || [])]);
    setEmps((e.data as Emp[]) || []);
    setCompanies(((c.data as any[]) || []).map((x) => ({ id: x.id, name: x.trade_name || x.name })));
    setLoading(false);
  }, [effectiveTenantId]);
  useEffect(() => { load(); }, [load]);

  // Vindo de Exames (botão Agendar): abre já com o funcionário e o tipo
  useEffect(() => {
    const employee = params.get("employee");
    if (!employee || !emps.length) return;
    const emp = emps.find((e) => e.id === employee);
    if (emp) setForm({ company_id: emp.company_id, employee_id: emp.id, kind: (params.get("kind") as AsoKind) || "periodico", duration_minutes: 30, remind: true });
    setParams({}, { replace: true });
  }, [params, emps, setParams]);

  const empOf = (id: string) => emps.find((e) => e.id === id);
  const companyName = (id: string) => companies.find((c) => c.id === id)?.name ?? "";
  const columns = useMemo(() => (Object.keys(SCHEDULE_STATUS) as ScheduleStatus[]).map((st) => ({ st, list: items.filter((i) => i.status === st) })), [items]);

  const save = async () => {
    if (!form) return;
    if (!form.company_id || !form.employee_id || !form.kind || !form.when) { toast.error("Escolha empresa, funcionário, tipo, data e hora."); return; }
    setSaving(true);
    const values = {
      company_id: form.company_id, employee_id: form.employee_id, kind: form.kind, scheduled_at: new Date(form.when).toISOString(),
      duration_minutes: Number(form.duration_minutes) || 30, place: form.place || null, notes: form.notes || null, remind: form.remind ?? true,
      ...(form.id ? {} : { status: "scheduled" }),
    };
    const { error } = form.id ? await db.from("sst_exam_schedules").update(values).eq("id", form.id) : await db.from("sst_exam_schedules").insert({ ...values, tenant_id: effectiveTenantId });
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success(form.id ? "Agendamento atualizado." : "Exame agendado e posto na Agenda.");
    setForm(null);
    load();
  };

  const setStatus = async (s: SstExamSchedule, status: ScheduleStatus) => {
    const { error } = await db.from("sst_exam_schedules").update({ status }).eq("id", s.id);
    if (error) { toast.error(error.message); return; }
    load();
  };

  const remove = async (s: SstExamSchedule) => {
    if (!window.confirm("Excluir este agendamento? Ele também sai da Agenda.")) return;
    const { error } = await db.from("sst_exam_schedules").delete().eq("id", s.id);
    if (error) { toast.error(error.message); return; }
    load();
  };

  const formEmp = form?.employee_id ? empOf(form.employee_id) : undefined;

  return (
    <AppLayout>
      <div className="p-4 md:p-8 space-y-6 max-w-7xl mx-auto">
        <PageHeader icon={CalendarClock} title="Agenda de exames" description="Exames agendados, realizados, faltas e cancelamentos. Cada agendamento entra na Agenda e pode avisar o funcionário pelo WhatsApp na véspera."
          actions={<Button onClick={() => setForm({ kind: "periodico", duration_minutes: 30, remind: true })}><Plus className="h-4 w-4 mr-2" />Agendar exame</Button>} />
        {loading ? <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" /></div> : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {columns.map(({ st, list }) => (
              <div key={st} className={cn("rounded-lg border border-t-4 bg-muted/30 p-3 space-y-3", SCHEDULE_STATUS[st].tone)}>
                <p className="font-medium text-sm">{SCHEDULE_STATUS[st].label} <span className="text-muted-foreground">({list.length})</span></p>
                {list.length === 0 && <p className="text-xs text-muted-foreground">Nenhum.</p>}
                {list.map((s) => {
                  const late = st === "scheduled" && new Date(s.scheduled_at).getTime() < Date.now();
                  return (
                    <Card key={s.id} className="shadow-none">
                      <CardContent className="p-3 space-y-1.5 text-sm">
                        <p className="font-medium">{empOf(s.employee_id)?.name}</p>
                        <p className="text-xs text-muted-foreground">{companyName(s.company_id)} · {ASO_KINDS[s.kind]}</p>
                        <p className={cn("text-xs", late && "text-destructive font-medium")}>{fmtWhen(s.scheduled_at)}{s.place ? ` · ${s.place}` : ""}{late ? " · passou do horário" : ""}</p>
                        {st === "scheduled" && (s.reminder_id
                          ? <p className="flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400"><MessageCircle className="h-3 w-3" />Lembrete no WhatsApp</p>
                          : s.reminder_note ? <p className="text-xs text-muted-foreground">Sem lembrete: {s.reminder_note}</p> : null)}
                        <div className="flex flex-wrap gap-1 pt-1">
                          {st === "scheduled" ? (
                            <>
                              <Button size="sm" variant="outline" className="h-7 px-2" onClick={() => setStatus(s, "done")}><Check className="h-3.5 w-3.5 mr-1" />Realizado</Button>
                              <Button size="sm" variant="outline" className="h-7 px-2" onClick={() => setStatus(s, "missed")}><UserX className="h-3.5 w-3.5 mr-1" />Faltou</Button>
                              <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Remarcar" onClick={() => setForm({ ...s, when: toLocal(s.scheduled_at) })}><Pencil className="h-3.5 w-3.5" /></Button>
                              <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Cancelar agendamento" onClick={() => setStatus(s, "canceled")}><X className="h-3.5 w-3.5" /></Button>
                            </>
                          ) : (
                            <>
                              <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => setStatus(s, "scheduled")}>Voltar para agendados</Button>
                              <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Excluir agendamento" onClick={() => remove(s)}><Trash2 className="h-3.5 w-3.5" /></Button>
                            </>
                          )}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            ))}
          </div>
        )}
      </div>
      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{form?.id ? "Remarcar exame" : "Agendar exame"}</DialogTitle></DialogHeader>
          {form && (
            <div className="grid gap-3">
              <div className="space-y-1">
                <Label>Empresa *</Label>
                <Select value={form.company_id || ""} onValueChange={(v) => setForm({ ...form, company_id: v, employee_id: undefined })} disabled={!!form.id}>
                  <SelectTrigger><SelectValue placeholder="Escolha" /></SelectTrigger>
                  <SelectContent>{companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Funcionário *</Label>
                <Select value={form.employee_id || ""} onValueChange={(v) => setForm({ ...form, employee_id: v })} disabled={!form.company_id || !!form.id}>
                  <SelectTrigger><SelectValue placeholder="Escolha" /></SelectTrigger>
                  <SelectContent>{emps.filter((e) => e.company_id === form.company_id && (e.status !== "dismissed" || e.id === form.employee_id)).map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Tipo *</Label>
                  <Select value={form.kind || ""} onValueChange={(v) => setForm({ ...form, kind: v as AsoKind })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{(Object.keys(ASO_KINDS) as AsoKind[]).map((k) => <SelectItem key={k} value={k}>{ASO_KINDS[k]}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-1"><Label>Duração (minutos)</Label><Input type="number" min={5} max={600} value={form.duration_minutes ?? 30} onChange={(e) => setForm({ ...form, duration_minutes: Number(e.target.value) })} /></div>
              </div>
              <div className="space-y-1"><Label>Data e hora *</Label><Input type="datetime-local" value={form.when || ""} onChange={(e) => setForm({ ...form, when: e.target.value })} /></div>
              <div className="space-y-1"><Label>Local</Label><Input placeholder="Ex.: Clínica, sala 2" value={form.place || ""} onChange={(e) => setForm({ ...form, place: e.target.value })} /></div>
              <div className="space-y-1"><Label>Observações</Label><Textarea rows={2} value={form.notes || ""} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
              <label className="flex items-center gap-2 text-sm"><Checkbox checked={form.remind ?? true} onCheckedChange={(v) => setForm({ ...form, remind: !!v })} />Avisar o funcionário pelo WhatsApp na véspera</label>
              {formEmp && !formEmp.phone && (form.remind ?? true) && <p className="text-xs text-amber-600">Este funcionário não tem WhatsApp no cadastro: o exame entra na Agenda, mas sem lembrete.</p>}
            </div>
          )}
          <DialogFooter><Button variant="outline" onClick={() => setForm(null)}>Cancelar</Button><Button onClick={save} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
