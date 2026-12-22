/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho › Exames: catálogo de exames da clínica e os exames vencidos ou a vencer
 * em 30 dias de todas as empresas (o último de cada exame por funcionário).
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { Loader2, Pencil, Plus, Stethoscope, Trash2 } from "lucide-react";
import { fmtDate } from "@/lib/sst";
import { COMMON_EXAMS, dueState, type SstEmployeeExam, type SstExam } from "@/lib/sst-pcmso";

export default function SstExams() {
  const { effectiveTenantId, hasRole, isSuperAdmin } = useAuth();
  const canEdit = isSuperAdmin || hasRole?.("tenant_admin");
  const [exams, setExams] = useState<SstExam[]>([]);
  const [done, setDone] = useState<(SstEmployeeExam & { company_id: string })[]>([]);
  const [people, setPeople] = useState<Record<string, { name: string; company_id: string; status: string }>>({});
  const [companies, setCompanies] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [edit, setEdit] = useState<Partial<SstExam> | null>(null);

  const load = useCallback(async () => {
    if (!effectiveTenantId) return;
    const [e, x, p, c] = await Promise.all([
      db.from("sst_exams").select("*").eq("tenant_id", effectiveTenantId).order("name"),
      db.from("sst_employee_exams").select("id, employee_id, exam_id, aso_id, performed_at, result, next_due, company_id").eq("tenant_id", effectiveTenantId).order("performed_at", { ascending: false }),
      db.from("sst_employees").select("id, name, company_id, status").eq("tenant_id", effectiveTenantId),
      db.from("sst_companies").select("id, name, trade_name").eq("tenant_id", effectiveTenantId),
    ]);
    if (e.error) toast.error(e.error.message);
    setExams((e.data as SstExam[]) || []);
    setDone((x.data as any[]) || []);
    setPeople(Object.fromEntries(((p.data as any[]) || []).map((r) => [r.id, r])));
    setCompanies(Object.fromEntries(((c.data as any[]) || []).map((r) => [r.id, r.trade_name || r.name])));
    setLoading(false);
  }, [effectiveTenantId]);
  useEffect(() => { load(); }, [load]);

  // Último exame de cada tipo por funcionário ativo; só os vencidos ou a vencer
  const due = useMemo(() => {
    const seen = new Set<string>();
    return done.filter((d) => {
      const k = `${d.employee_id}:${d.exam_id}`;
      if (seen.has(k)) return false;
      seen.add(k);
      const st = dueState(d.next_due);
      return (st === "late" || st === "soon") && people[d.employee_id] && people[d.employee_id].status !== "dismissed";
    }).sort((a, b) => (a.next_due! < b.next_due! ? -1 : 1));
  }, [done, people]);

  const save = async () => {
    if (!edit?.name?.trim()) { toast.error("Dê um nome ao exame."); return; }
    const values = { name: edit.name.trim(), esocial_code: edit.esocial_code || null, kind: edit.kind || "complementar", is_active: edit.is_active ?? true };
    const { error } = edit.id ? await db.from("sst_exams").update(values).eq("id", edit.id) : await db.from("sst_exams").insert({ ...values, tenant_id: effectiveTenantId });
    if (error) { toast.error(error.message); return; }
    setEdit(null);
    load();
  };

  const addCommon = async () => {
    const have = new Set(exams.map((e) => e.name.toLowerCase()));
    const rows = COMMON_EXAMS.filter((e) => !have.has(e.name.toLowerCase())).map((e) => ({ ...e, tenant_id: effectiveTenantId, is_active: true }));
    if (!rows.length) { toast.info("Os exames comuns já estão no catálogo."); return; }
    const { error } = await db.from("sst_exams").insert(rows);
    if (error) { toast.error(error.message); return; }
    toast.success(`${rows.length} exames adicionados.`);
    load();
  };

  const remove = async (e: SstExam) => {
    if (!window.confirm(`Excluir o exame "${e.name}"?`)) return;
    const { error } = await db.from("sst_exams").delete().eq("id", e.id);
    if (error) { toast.error(error.message); return; }
    load();
  };

  const examName = (id: string) => exams.find((e) => e.id === id)?.name ?? "";

  return (
    <AppLayout>
      <div className="p-4 md:p-8 space-y-6 max-w-6xl mx-auto">
        <PageHeader icon={Stethoscope} title="Exames" description="Catálogo de exames e os exames vencidos ou a vencer de todas as empresas atendidas."
          actions={canEdit ? <div className="flex gap-2"><Button variant="outline" onClick={addCommon}>Adicionar exames comuns</Button><Button onClick={() => setEdit({ kind: "complementar", is_active: true })}><Plus className="h-4 w-4 mr-2" />Novo exame</Button></div> : undefined} />
        {loading ? (
          <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" /></div>
        ) : (
          <>
            <Card>
              <CardHeader><CardTitle className="text-base">Vencidos e a vencer em 30 dias</CardTitle></CardHeader>
              <CardContent className="p-0">
                {due.length === 0 ? <p className="px-6 pb-6 text-sm text-muted-foreground">Nenhum exame vencido ou perto de vencer.</p> : (
                  <div className="divide-y">
                    {due.map((d) => {
                      const st = dueState(d.next_due);
                      return (
                        <div key={d.id} className="flex flex-wrap items-center gap-3 px-6 py-2.5 text-sm">
                          <span className="font-medium min-w-40">{people[d.employee_id]?.name}</span>
                          <Link to={`/sst/empresas/${d.company_id}`} className="text-muted-foreground underline">{companies[d.company_id]}</Link>
                          <span className="flex-1">{examName(d.exam_id)}</span>
                          <span className="text-xs text-muted-foreground">Último: {fmtDate(d.performed_at)}</span>
                          <span className={cn("text-xs font-medium", st === "late" ? "text-destructive" : "text-amber-600")}>{st === "late" ? "Venceu" : "Vence"} em {fmtDate(d.next_due)}</span>
                          <Button size="sm" variant="outline" className="h-7" asChild><Link to={`/sst/agenda?employee=${d.employee_id}&kind=periodico`}>Agendar</Link></Button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle className="text-base">Catálogo de exames</CardTitle></CardHeader>
              <CardContent className="p-0">
                {exams.length === 0 ? <p className="px-6 pb-6 text-sm text-muted-foreground">Nenhum exame. {canEdit ? 'Use "Adicionar exames comuns" para começar.' : ""}</p> : (
                  <div className="divide-y">
                    {exams.map((e) => (
                      <div key={e.id} className={cn("flex items-center gap-3 px-6 py-2.5 text-sm", !e.is_active && "opacity-60")}>
                        <span className="flex-1 font-medium">{e.name}</span>
                        <span className="text-xs text-muted-foreground">{e.kind === "clinico" ? "Clínico" : "Complementar"}{e.esocial_code ? ` · eSocial ${e.esocial_code}` : ""}</span>
                        {canEdit && <>
                          <Button size="icon" variant="ghost" aria-label="Editar exame" onClick={() => setEdit(e)}><Pencil className="h-4 w-4" /></Button>
                          <Button size="icon" variant="ghost" aria-label="Excluir exame" onClick={() => remove(e)}><Trash2 className="h-4 w-4" /></Button>
                        </>}
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </div>
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{edit?.id ? "Editar exame" : "Novo exame"}</DialogTitle></DialogHeader>
          {edit && (
            <div className="grid gap-3">
              <div className="space-y-1"><Label>Nome *</Label><Input value={edit.name || ""} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></div>
              <div className="space-y-1">
                <Label>Tipo</Label>
                <Select value={edit.kind || "complementar"} onValueChange={(v) => setEdit({ ...edit, kind: v as SstExam["kind"] })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="clinico">Clínico</SelectItem><SelectItem value="complementar">Complementar</SelectItem></SelectContent>
                </Select>
              </div>
              <div className="space-y-1"><Label>Código no eSocial (tabela 27)</Label><Input value={edit.esocial_code || ""} maxLength={8} onChange={(e) => setEdit({ ...edit, esocial_code: e.target.value })} /></div>
              <label className="flex items-center gap-2 text-sm"><Checkbox checked={edit.is_active ?? true} onCheckedChange={(v) => setEdit({ ...edit, is_active: !!v })} />Ativo</label>
            </div>
          )}
          <DialogFooter><Button variant="outline" onClick={() => setEdit(null)}>Cancelar</Button><Button onClick={save}>Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
