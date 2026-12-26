/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * ASO de uma empresa atendida. O ASO nasce como rascunho com os exames sugeridos pelo PCMSO para
 * o tipo escolhido; ao emitir, o servidor congela empresa, funcionário, riscos, exames e médico,
 * e depois disso nada nele muda (nem os exames ligados a ele).
 */
import { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { db } from "@/lib/db";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { BadgeCheck, FileText, Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { fmtDate } from "@/lib/sst";
import { ASO_KINDS, ASO_RESULTS, printAso, ruleApplies, ruleMatches, type AsoKind, type SstAso, type SstExam, type SstExamRule } from "@/lib/sst-pcmso";

const NONE = "__none";
type Emp = { id: string; name: string; role_id: string | null; ghe_id: string | null; status: string };
type Row = { exam_id: string; performed_at: string; result: "normal" | "alterado" | "" };
type Form = Partial<SstAso> & { rows: Row[] };
const today = () => new Date().toISOString().slice(0, 10);

export function AsoList({ companyId, tenantId, defaultDoctor }: { companyId: string; tenantId: string; defaultDoctor: string | null }) {
  const [asos, setAsos] = useState<SstAso[]>([]);
  const [emps, setEmps] = useState<Emp[]>([]);
  const [exams, setExams] = useState<SstExam[]>([]);
  const [rules, setRules] = useState<SstExamRule[]>([]);
  const [doctors, setDoctors] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const [a, e, x, r, d] = await Promise.all([
      db.from("sst_asos").select("*").eq("company_id", companyId).order("exam_date", { ascending: false }),
      db.from("sst_employees").select("id, name, role_id, ghe_id, status").eq("company_id", companyId).order("name"),
      db.from("sst_exams").select("*").eq("tenant_id", tenantId).order("name"),
      db.from("sst_exam_rules").select("*").eq("company_id", companyId),
      db.from("sst_professionals").select("id, name").eq("tenant_id", tenantId).eq("kind", "medico").order("name"),
    ]);
    if (a.error) toast.error(a.error.message);
    setAsos((a.data as SstAso[]) || []);
    setEmps((e.data as Emp[]) || []);
    setExams((x.data as SstExam[]) || []);
    setRules((r.data as SstExamRule[]) || []);
    setDoctors((d.data as any[]) || []);
    setLoading(false);
  }, [companyId, tenantId]);
  useEffect(() => { load(); }, [load]);

  const examName = (id: string) => exams.find((e) => e.id === id)?.name ?? "";
  const empName = (id: string) => emps.find((e) => e.id === id)?.name ?? "";

  // Exames que o PCMSO pede para este funcionário neste tipo de ASO
  const suggest = (employeeId: string | undefined, kind: AsoKind | undefined, date: string): Row[] => {
    const emp = emps.find((e) => e.id === employeeId);
    if (!emp || !kind) return [];
    return [...new Set(rules.filter((r) => ruleMatches(r, emp) && ruleApplies(r, kind)).map((r) => r.exam_id))].map((exam_id) => ({ exam_id, performed_at: date, result: "" }));
  };

  const change = (patch: Partial<Form>) => {
    if (!form) return;
    const next = { ...form, ...patch };
    // Trocar funcionário ou tipo refaz a lista sugerida
    if (("employee_id" in patch && patch.employee_id !== form.employee_id) || ("kind" in patch && patch.kind !== form.kind)) next.rows = suggest(next.employee_id, next.kind, next.exam_date || today());
    setForm(next);
  };

  const openEdit = async (a: SstAso) => {
    const { data } = await db.from("sst_employee_exams").select("exam_id, performed_at, result").eq("aso_id", a.id);
    setForm({ ...a, rows: ((data as any[]) || []).map((r) => ({ exam_id: r.exam_id, performed_at: r.performed_at?.slice(0, 10) ?? "", result: r.result ?? "" })) });
  };

  const save = async () => {
    if (!form) return;
    if (!form.employee_id || !form.kind || !form.exam_date) { toast.error("Escolha o funcionário, o tipo e a data."); return; }
    if (form.rows.some((r) => !r.performed_at)) { toast.error("Informe a data de cada exame."); return; }
    setSaving(true);
    const values = { employee_id: form.employee_id, kind: form.kind, exam_date: form.exam_date, doctor_id: form.doctor_id || null, result: form.result || null, restrictions: form.restrictions || null };
    let id = form.id;
    if (id) {
      const { error } = await db.from("sst_asos").update(values).eq("id", id);
      if (error) { setSaving(false); toast.error(error.message); return; }
      await db.from("sst_employee_exams").delete().eq("aso_id", id);
    } else {
      const { data, error } = await db.from("sst_asos").insert({ ...values, tenant_id: tenantId, company_id: companyId }).select("id").single();
      if (error) { setSaving(false); toast.error(error.message); return; }
      id = (data as any).id;
    }
    if (form.rows.length) {
      const { error } = await db.from("sst_employee_exams").insert(form.rows.map((r) => ({
        tenant_id: tenantId, company_id: companyId, employee_id: form.employee_id, exam_id: r.exam_id, aso_id: id, performed_at: r.performed_at, result: r.result || null,
      })));
      if (error) toast.error(error.message);
    }
    setSaving(false);
    setForm(null);
    load();
  };

  const issue = async (a: SstAso) => {
    if (!a.doctor_id || !a.result) { toast.error("Para emitir, edite o ASO e escolha o médico e o resultado."); return; }
    if (!window.confirm("Emitir o ASO? Depois de emitido ele não pode mais ser alterado.")) return;
    const { error } = await db.from("sst_asos").update({ status: "issued" }).eq("id", a.id);
    if (error) { toast.error(error.message); return; }
    toast.success("ASO emitido.");
    load();
  };

  const remove = async (a: SstAso) => {
    if (!window.confirm("Excluir este rascunho de ASO?")) return;
    const { error } = await db.from("sst_asos").delete().eq("id", a.id);
    if (error) { toast.error(error.message); return; }
    load();
  };

  const print = async (a: SstAso) => {
    // A janela abre já no clique: depois de esperar os dados o navegador bloquearia o pop-up
    const w = window.open("", "_blank", "width=900,height=1000");
    if (!w) { toast.error("Libere as janelas pop-up para imprimir."); return; }
    const { data } = await db.from("tenants").select("name, logo_url").eq("id", tenantId).maybeSingle();
    w.document.open();
    await printAso(w, a, { name: (data as any)?.name ?? "", logo_url: (data as any)?.logo_url ?? null });
  };

  if (loading) return <div className="flex justify-center py-12"><Loader2 className="h-5 w-5 animate-spin" /></div>;

  const unused = form ? exams.filter((e) => e.is_active && !form.rows.some((r) => r.exam_id === e.id)) : [];
  const locked = form?.status === "issued";

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-base">Atestados de saúde ocupacional</CardTitle>
        <Button size="sm" onClick={() => setForm({ kind: "periodico", exam_date: today(), doctor_id: defaultDoctor, rows: [] })} disabled={!emps.length}><Plus className="h-4 w-4 mr-1" />Novo ASO</Button>
      </CardHeader>
      <CardContent className="p-0">
        {!asos.length ? <p className="px-6 pb-6 text-sm text-muted-foreground">Nenhum ASO desta empresa.</p> : (
          <div className="divide-y">
            {asos.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center gap-3 px-6 py-2.5 text-sm">
                <div className="flex-1 min-w-48">
                  <p className="font-medium">{empName(a.employee_id)}</p>
                  <p className="text-xs text-muted-foreground">{ASO_KINDS[a.kind]} · {fmtDate(a.exam_date)}{a.status === "issued" ? ` · emitido em ${fmtDate(a.issued_at)}` : " · rascunho"}</p>
                </div>
                {a.result && <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", ASO_RESULTS[a.result].tone)}>{ASO_RESULTS[a.result].label}</span>}
                {a.status === "issued" ? (
                  <Button size="sm" variant="outline" onClick={() => print(a)}><FileText className="h-4 w-4 mr-1" />PDF</Button>
                ) : (
                  <>
                    <Button size="sm" variant="outline" onClick={() => issue(a)}><BadgeCheck className="h-4 w-4 mr-1" />Emitir</Button>
                    <Button size="icon" variant="ghost" aria-label="Editar ASO" onClick={() => openEdit(a)}><Pencil className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" aria-label="Excluir ASO" onClick={() => remove(a)}><Trash2 className="h-4 w-4" /></Button>
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </CardContent>
      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{form?.id ? "Editar ASO" : "Novo ASO"}</DialogTitle></DialogHeader>
          {form && !locked && (
            <div className="grid gap-3">
              <div className="grid sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Funcionário *</Label>
                  <Select value={form.employee_id || ""} onValueChange={(v) => change({ employee_id: v })}>
                    <SelectTrigger><SelectValue placeholder="Escolha" /></SelectTrigger>
                    <SelectContent>{emps.filter((e) => e.status !== "dismissed" || e.id === form.employee_id || form.kind === "demissional").map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Tipo *</Label>
                  <Select value={form.kind || ""} onValueChange={(v) => change({ kind: v as AsoKind })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{(Object.keys(ASO_KINDS) as AsoKind[]).map((k) => <SelectItem key={k} value={k}>{ASO_KINDS[k]}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-1"><Label>Data do exame *</Label><Input type="date" value={form.exam_date || ""} onChange={(e) => change({ exam_date: e.target.value })} /></div>
                <div className="space-y-1">
                  <Label>Médico examinador</Label>
                  <Select value={form.doctor_id || NONE} onValueChange={(v) => change({ doctor_id: v === NONE ? null : v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value={NONE}>Escolher depois</SelectItem>{doctors.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-2">
                <Label>Exames {form.rows.length ? "" : <span className="text-muted-foreground font-normal">(o PCMSO não pede exames para este tipo)</span>}</Label>
                {form.rows.map((r, i) => (
                  <div key={r.exam_id} className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="flex-1 min-w-40">{examName(r.exam_id)}</span>
                    <Input type="date" className="w-40" aria-label={`Data de ${examName(r.exam_id)}`} value={r.performed_at} onChange={(e) => change({ rows: form.rows.map((x, j) => j === i ? { ...x, performed_at: e.target.value } : x) })} />
                    <Select value={r.result || NONE} onValueChange={(v) => change({ rows: form.rows.map((x, j) => j === i ? { ...x, result: v === NONE ? "" : v as Row["result"] } : x) })}>
                      <SelectTrigger className="w-40" aria-label={`Resultado de ${examName(r.exam_id)}`}><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value={NONE}>Sem resultado</SelectItem><SelectItem value="normal">Normal</SelectItem><SelectItem value="alterado">Alterado</SelectItem></SelectContent>
                    </Select>
                    <Button size="icon" variant="ghost" aria-label={`Tirar ${examName(r.exam_id)}`} onClick={() => change({ rows: form.rows.filter((_, j) => j !== i) })}><X className="h-4 w-4" /></Button>
                  </div>
                ))}
                {unused.length > 0 && (
                  <Select value="" onValueChange={(v) => change({ rows: [...form.rows, { exam_id: v, performed_at: form.exam_date || today(), result: "" }] })}>
                    <SelectTrigger className="w-64"><SelectValue placeholder="Adicionar outro exame" /></SelectTrigger>
                    <SelectContent>{unused.map((e) => <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>)}</SelectContent>
                  </Select>
                )}
              </div>
              <div className="space-y-1">
                <Label>Resultado</Label>
                <Select value={form.result || NONE} onValueChange={(v) => change({ result: v === NONE ? null : v as SstAso["result"] })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value={NONE}>Ainda não definido</SelectItem>{Object.entries(ASO_RESULTS).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1"><Label>Restrições / observações</Label><Textarea rows={2} value={form.restrictions || ""} onChange={(e) => change({ restrictions: e.target.value })} /></div>
            </div>
          )}
          <DialogFooter><Button variant="outline" onClick={() => setForm(null)}>Cancelar</Button><Button onClick={save} disabled={saving || locked}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
