/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * PCMSO de uma empresa atendida: quais exames cada cargo/GHE faz em cada tipo de ASO e de quanto
 * em quanto tempo, e a situação dos exames de cada funcionário (o vencimento é calculado no servidor).
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { db } from "@/lib/db";
import { SstAiButton } from "@/components/sst/SstAi";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { FileBarChart, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { printAnalytic } from "@/lib/sst-reports";
import { YearReportButton } from "@/components/sst/YearReportButton";
import { fmtDate } from "@/lib/sst";
import { dueState, ruleMatches, type SstEmployeeExam, type SstExam, type SstExamRule } from "@/lib/sst-pcmso";

const ALL = "__all";
type Named = { id: string; name: string };
type Emp = Named & { role_id: string | null; ghe_id: string | null; status: string };

export function PcmsoRules({ companyId, tenantId }: { companyId: string; tenantId: string }) {
  const [rules, setRules] = useState<SstExamRule[]>([]);
  const [exams, setExams] = useState<SstExam[]>([]);
  const [roles, setRoles] = useState<Named[]>([]);
  const [ghes, setGhes] = useState<Named[]>([]);
  const [emps, setEmps] = useState<Emp[]>([]);
  const [done, setDone] = useState<SstEmployeeExam[]>([]);
  const [loading, setLoading] = useState(true);
  const [edit, setEdit] = useState<Partial<SstExamRule> | null>(null);

  const load = useCallback(async () => {
    const [r, e, ro, g, em, x] = await Promise.all([
      db.from("sst_exam_rules").select("*").eq("company_id", companyId).order("created_at"),
      db.from("sst_exams").select("*").eq("tenant_id", tenantId).order("name"),
      db.from("sst_roles").select("id, name").eq("company_id", companyId).order("name"),
      db.from("sst_ghes").select("id, name").eq("company_id", companyId).order("name"),
      db.from("sst_employees").select("id, name, role_id, ghe_id, status").eq("company_id", companyId).order("name"),
      db.from("sst_employee_exams").select("id, employee_id, exam_id, aso_id, performed_at, result, next_due").eq("company_id", companyId).order("performed_at", { ascending: false }),
    ]);
    if (r.error) toast.error(r.error.message);
    setRules((r.data as SstExamRule[]) || []);
    setExams((e.data as SstExam[]) || []);
    setRoles((ro.data as Named[]) || []);
    setGhes((g.data as Named[]) || []);
    setEmps(((em.data as Emp[]) || []).filter((p) => p.status !== "dismissed"));
    setDone((x.data as SstEmployeeExam[]) || []);
    setLoading(false);
  }, [companyId, tenantId]);
  useEffect(() => { load(); }, [load]);

  const name = (list: Named[], id: string | null) => list.find((x) => x.id === id)?.name ?? "";

  // Exames periódicos de cada funcionário, com o último feito e o vencimento
  const status = useMemo(() => emps.map((emp) => {
    const examIds = [...new Set(rules.filter((r) => r.periodic_months && ruleMatches(r, emp)).map((r) => r.exam_id))];
    return { emp, items: examIds.map((id) => ({ exam: name(exams, id), last: done.find((d) => d.employee_id === emp.id && d.exam_id === id) })) };
  }).filter((s) => s.items.length), [emps, rules, exams, done]);

  const save = async () => {
    if (!edit?.exam_id) { toast.error("Escolha o exame."); return; }
    const months = edit.periodic_months ? Number(edit.periodic_months) : null;
    if (months !== null && (!Number.isInteger(months) || months < 1 || months > 120)) { toast.error("Periodicidade entre 1 e 120 meses."); return; }
    const values = {
      exam_id: edit.exam_id, role_id: edit.role_id || null, ghe_id: edit.ghe_id || null, periodic_months: months,
      on_admission: edit.on_admission ?? true, on_return: !!edit.on_return, on_change: !!edit.on_change, on_dismissal: !!edit.on_dismissal,
    };
    const { error } = edit.id ? await db.from("sst_exam_rules").update(values).eq("id", edit.id) : await db.from("sst_exam_rules").insert({ ...values, tenant_id: tenantId, company_id: companyId });
    if (error) { toast.error(error.message); return; }
    setEdit(null);
    load();
  };

  const remove = async (r: SstExamRule) => {
    if (!window.confirm(`Tirar "${name(exams, r.exam_id)}" do PCMSO?`)) return;
    const { error } = await db.from("sst_exam_rules").delete().eq("id", r.id);
    if (error) { toast.error(error.message); return; }
    load();
  };

  if (loading) return <div className="flex justify-center py-12"><Loader2 className="h-5 w-5 animate-spin" /></div>;

  const when = (r: SstExamRule) => [r.on_admission && "Admissional", r.periodic_months && `Periódico a cada ${r.periodic_months} ${r.periodic_months === 1 ? "mês" : "meses"}`, r.on_return && "Retorno", r.on_change && "Mudança de risco", r.on_dismissal && "Demissional"].filter(Boolean).join(" · ");

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-base">Exames do PCMSO</CardTitle>
          <div className="flex flex-wrap gap-2">
            <YearReportButton icon={FileBarChart} label="Relatório analítico" onPick={(y) => printAnalytic({ tenant: tenantId, companyId }, y)} />
            <SstAiButton tenant={tenantId} kind="exams" companyId={companyId} onApplied={load} />
            <SstAiButton tenant={tenantId} kind="pcmso" companyId={companyId} />
            <Button size="sm" onClick={() => setEdit({ on_admission: true, periodic_months: 12 })} disabled={!exams.length}><Plus className="h-4 w-4 mr-1" />Adicionar exame</Button>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {!exams.length ? <p className="px-6 pb-6 text-sm text-muted-foreground">Cadastre os exames em Segurança do Trabalho › Exames antes de montar o PCMSO.</p>
            : !rules.length ? <p className="px-6 pb-6 text-sm text-muted-foreground">Nenhum exame no PCMSO desta empresa.</p> : (
            <div className="divide-y">
              {rules.map((r) => (
                <div key={r.id} className="flex flex-wrap items-center gap-3 px-6 py-2.5 text-sm">
                  <div className="flex-1 min-w-48">
                    <p className="font-medium">{name(exams, r.exam_id)}</p>
                    <p className="text-xs text-muted-foreground">{[r.role_id ? `Cargo: ${name(roles, r.role_id)}` : null, r.ghe_id ? `GHE: ${name(ghes, r.ghe_id)}` : null].filter(Boolean).join(" · ") || "Todos os funcionários"}</p>
                  </div>
                  <span className="text-xs text-muted-foreground">{when(r)}</span>
                  <Button size="icon" variant="ghost" aria-label="Editar regra" onClick={() => setEdit(r)}><Pencil className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" aria-label="Excluir regra" onClick={() => remove(r)}><Trash2 className="h-4 w-4" /></Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">Situação dos exames periódicos</CardTitle></CardHeader>
        <CardContent className="p-0">
          {!status.length ? <p className="px-6 pb-6 text-sm text-muted-foreground">Nenhum funcionário com exame periódico no PCMSO.</p> : (
            <div className="divide-y">
              {status.map(({ emp, items }) => (
                <div key={emp.id} className="px-6 py-2.5 text-sm">
                  <p className="font-medium">{emp.name}</p>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {items.map(({ exam, last }) => {
                      const st = last ? dueState(last.next_due) : null;
                      return (
                        <span key={exam} className={cn("rounded-full px-2 py-0.5 text-xs", !last ? "bg-muted text-muted-foreground" : st === "late" ? "bg-red-500/15 text-red-700 dark:text-red-300" : st === "soon" ? "bg-amber-500/15 text-amber-700 dark:text-amber-300" : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300")}>
                          {exam}: {!last ? "pendente" : last.next_due ? `${st === "late" ? "venceu" : "vence"} ${fmtDate(last.next_due)}` : `feito ${fmtDate(last.performed_at)}`}
                        </span>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{edit?.id ? "Editar exame do PCMSO" : "Adicionar exame ao PCMSO"}</DialogTitle></DialogHeader>
          {edit && (
            <div className="grid gap-3">
              <div className="space-y-1">
                <Label>Exame *</Label>
                <Select value={edit.exam_id || ""} onValueChange={(v) => setEdit({ ...edit, exam_id: v })}>
                  <SelectTrigger><SelectValue placeholder="Escolha" /></SelectTrigger>
                  <SelectContent>{exams.filter((e) => e.is_active || e.id === edit.exam_id).map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Cargo</Label>
                  <Select value={edit.role_id || ALL} onValueChange={(v) => setEdit({ ...edit, role_id: v === ALL ? null : v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value={ALL}>Todos</SelectItem>{roles.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>GHE</Label>
                  <Select value={edit.ghe_id || ALL} onValueChange={(v) => setEdit({ ...edit, ghe_id: v === ALL ? null : v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value={ALL}>Todos</SelectItem>{ghes.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1"><Label>Periódico a cada (meses)</Label><Input type="number" min={1} max={120} placeholder="Vazio = não é periódico" value={edit.periodic_months ?? ""} onChange={(e) => setEdit({ ...edit, periodic_months: e.target.value ? Number(e.target.value) : null })} /></div>
              <div className="grid grid-cols-2 gap-2 text-sm">
                <label className="flex items-center gap-2"><Checkbox checked={edit.on_admission ?? true} onCheckedChange={(v) => setEdit({ ...edit, on_admission: !!v })} />Admissional</label>
                <label className="flex items-center gap-2"><Checkbox checked={!!edit.on_return} onCheckedChange={(v) => setEdit({ ...edit, on_return: !!v })} />Retorno ao trabalho</label>
                <label className="flex items-center gap-2"><Checkbox checked={!!edit.on_change} onCheckedChange={(v) => setEdit({ ...edit, on_change: !!v })} />Mudança de risco</label>
                <label className="flex items-center gap-2"><Checkbox checked={!!edit.on_dismissal} onCheckedChange={(v) => setEdit({ ...edit, on_dismissal: !!v })} />Demissional</label>
              </div>
            </div>
          )}
          <DialogFooter><Button variant="outline" onClick={() => setEdit(null)}>Cancelar</Button><Button onClick={save}>Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
