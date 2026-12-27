/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Prontuário do atendimento: ficha clínica escolhida pela clínica, sinais vitais, exames do dia pelo
 * PCMSO (com audiograma, acuidade visual e espirometria), guia de encaminhamento e conclusão. O ASO é
 * emitido na aba ASO da empresa atendida, com os exames lançados aqui.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { db } from "@/lib/db";
import { useAuth } from "@/hooks/useAuth";
import { toast } from "sonner";
import { ClipboardList, FileText, HeartPulse, Loader2, Printer, Stethoscope } from "lucide-react";
import { ASO_KINDS, ruleApplies, ruleMatches, type SstExam, type SstExamRule } from "@/lib/sst-pcmso";
import { AudiogramInput } from "@/components/sst/Audiogram";
import { ExamAiButton } from "@/components/sst/SstAi";
import { EmployeeRecordButton } from "@/components/sst/EmployeeRecord";
import {
  CONSULTATION_STATUS, SNELLEN, bmiLabel, kindOfExam, printGuide,
  type Acuity, type Audiometry, type ClinicalForm, type Consultation, type Measurements, type Spirometry, type Vitals,
} from "@/lib/sst-clinic";

type Emp = { id: string; name: string; cpf: string; birth_date: string | null; role_id: string | null; ghe_id: string | null; sector_id: string | null; company_id: string };
type Done = { id: string; exam_id: string; result: "normal" | "alterado" | null; measurements: Measurements | null; notes: string | null; provider_id: string | null };
type Row = { exam: SstExam; done: Done | null; result: "normal" | "alterado" | ""; m: Measurements | null; notes: string; provider: string };
const OWN = "__own";

export function ConsultationDialog({ tenant, c, onClose, onSaved }: { tenant: string; c: Consultation; onClose: () => void; onSaved: () => void }) {
  const [emp, setEmp] = useState<Emp | null>(null);
  const [names, setNames] = useState<{ role: string | null; sector: string | null; company: { name: string; doc_type: string; document: string } | null }>({ role: null, sector: null, company: null });
  const [forms, setForms] = useState<ClinicalForm[]>([]);
  const [doctors, setDoctors] = useState<{ id: string; name: string }[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [providers, setProviders] = useState<{ id: string; name: string }[]>([]);
  const [formId, setFormId] = useState(c.form_id ?? "");
  const [answers, setAnswers] = useState<Record<string, string | number | boolean | null>>(c.answers ?? {});
  const [vitals, setVitals] = useState<Vitals>(c.vitals ?? {});
  const [notes, setNotes] = useState(c.notes ?? "");
  const [doctor, setDoctor] = useState(c.doctor_id ?? "");
  const [saving, setSaving] = useState(false);
  const { user } = useAuth();

  const load = useCallback(async () => {
    const [e, f, d, r, x, done] = await Promise.all([
      db.from("sst_employees").select("id, name, cpf, birth_date, role_id, ghe_id, sector_id, company_id").eq("id", c.employee_id).maybeSingle(),
      db.from("sst_clinical_forms").select("*").eq("tenant_id", tenant).eq("is_active", true).order("name"),
      db.from("sst_professionals").select("id, name, kind, user_id").eq("tenant_id", tenant).eq("kind", "medico").order("name"),
      db.from("sst_exam_rules").select("*").eq("company_id", c.company_id),
      db.from("sst_exams").select("*").eq("tenant_id", tenant).eq("is_active", true).order("name"),
      db.from("sst_employee_exams").select("id, exam_id, result, measurements, notes, provider_id").eq("employee_id", c.employee_id).eq("performed_at", c.day),
    ]);
    const employee = e.data as Emp | null;
    setEmp(employee);
    const fs = (f.data as ClinicalForm[]) ?? [];
    setForms(fs);
    if (!c.form_id && fs.length) setFormId(fs[0].id);
    const docs = (d.data as { id: string; name: string; user_id: string | null }[]) ?? [];
    setDoctors(docs);
    // Médico examinador: o profissional ligado a quem está logado, ou o único cadastrado
    if (!c.doctor_id) setDoctor((docs.find((x) => x.user_id && x.user_id === user?.id) ?? (docs.length === 1 ? docs[0] : null))?.id ?? "");
    if (employee) {
      const [ro, se, co] = await Promise.all([
        employee.role_id ? db.from("sst_roles").select("name").eq("id", employee.role_id).maybeSingle() : Promise.resolve({ data: null }),
        employee.sector_id ? db.from("sst_sectors").select("name").eq("id", employee.sector_id).maybeSingle() : Promise.resolve({ data: null }),
        db.from("sst_companies").select("name, doc_type, document").eq("id", c.company_id).maybeSingle(),
      ]);
      setNames({ role: (ro.data as { name: string } | null)?.name ?? null, sector: (se.data as { name: string } | null)?.name ?? null, company: co.data as { name: string; doc_type: string; document: string } | null });
      const exams = (x.data as SstExam[]) ?? [];
      const rules = ((r.data as SstExamRule[]) ?? []).filter((rule) => ruleMatches(rule, employee) && ruleApplies(rule, c.kind));
      const doneList = (done.data as Done[]) ?? [];
      const ids = [...new Set([...rules.map((rule) => rule.exam_id), ...doneList.map((dd) => dd.exam_id)])];
      setRows(ids.map((id) => exams.find((ex) => ex.id === id)).filter((ex): ex is SstExam => !!ex).map((exam) => {
        const dd = doneList.find((y) => y.exam_id === exam.id) ?? null;
        const t = kindOfExam(exam.name);
        const m = dd?.measurements ?? (t === "audiometria" ? { type: t, right: {}, left: {} } : t ? { type: t } as Measurements : null);
        return { exam, done: dd, result: dd?.result ?? "", m, notes: dd?.notes ?? "", provider: dd?.provider_id ?? OWN };
      }));
    }
  }, [c, tenant, user?.id]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { db.from("sst_providers").select("id, name").eq("tenant_id", tenant).eq("is_active", true).order("name").then(({ data }) => setProviders((data as { id: string; name: string }[]) ?? [])); }, [tenant]);

  const form = forms.find((f) => f.id === formId);
  const bmi = useMemo(() => (vitals.weight && vitals.height ? Math.round((vitals.weight / vitals.height ** 2) * 10) / 10 : undefined), [vitals.weight, vitals.height]);
  const setRow = (i: number, p: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...p } : r)));

  const save = async (finish: boolean) => {
    setSaving(true);
    try {
      for (const r of rows) {
        const hasData = r.result || (r.m && Object.keys(r.m).length > 1 && (r.m.type !== "audiometria" || Object.keys(r.m.right).length + Object.keys(r.m.left).length > 0));
        if (!hasData && !r.done) continue;
        const values = { result: r.result || null, measurements: r.m, notes: r.notes || null, provider_id: r.provider === OWN ? null : r.provider };
        const { error } = r.done
          ? await db.from("sst_employee_exams").update(values).eq("id", r.done.id)
          : await db.from("sst_employee_exams").insert({ ...values, tenant_id: tenant, company_id: c.company_id, employee_id: c.employee_id, exam_id: r.exam.id, performed_at: c.day });
        if (error) throw error;
      }
      const { error } = await db.from("sst_consultations").update({
        form_id: formId || null, answers, vitals, notes: notes || null, doctor_id: doctor || null, ...(finish ? { status: "done" } : c.status !== "in_progress" && c.status !== "done" ? { status: "in_progress" } : {}),
      }).eq("id", c.id);
      if (error) throw error;
      toast.success(finish ? "Atendimento concluído. Emita o ASO na aba ASO da empresa." : "Prontuário salvo.");
      onSaved();
      if (finish) onClose(); else load();
    } catch (e) { toast.error((e as Error).message); } finally { setSaving(false); }
  };

  const guide = async () => {
    const w = window.open("", "_blank", "width=900,height=1000");
    if (!w || !emp) { toast.error("Libere as janelas pop-up para imprimir."); return; }
    const { data } = await db.from("tenants").select("name, logo_url").eq("id", tenant).maybeSingle();
    w.document.open();
    printGuide(w, { brand: { name: (data as { name?: string } | null)?.name ?? "", logo_url: (data as { logo_url?: string | null } | null)?.logo_url ?? null }, company: names.company,
      employee: { name: emp.name, cpf: emp.cpf, birth_date: emp.birth_date, role: names.role, sector: names.sector }, kind: c.kind, exams: rows.map((r) => ({ name: r.exam.name, kind: r.exam.kind })) });
  };

  const vital = (k: keyof Vitals, l: string, unit: string, step = "1") => (
    <div className="space-y-1"><Label htmlFor={`v-${k}`}>{l} <span className="text-muted-foreground font-normal">({unit})</span></Label>
      <Input id={`v-${k}`} type="number" step={step} value={vitals[k] ?? ""} onChange={(e) => setVitals({ ...vitals, [k]: e.target.value === "" ? undefined : Number(e.target.value) })} /></div>
  );

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-5xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2"><Stethoscope className="h-5 w-5 text-primary" />{emp?.name ?? "Atendimento"}
            <Badge variant="outline">{ASO_KINDS[c.kind]}</Badge><Badge className={CONSULTATION_STATUS[c.status].tone} variant="secondary">{CONSULTATION_STATUS[c.status].label}</Badge>
            {c.queue_number && <Badge variant="outline">Senha {String(c.queue_number).padStart(3, "0")}</Badge>}</DialogTitle>
          <DialogDescription>{[names.company?.name, names.role, names.sector].filter(Boolean).join(" · ")}</DialogDescription>
        </DialogHeader>
        {!emp ? <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div> : (
          <Tabs defaultValue="ficha">
            <TabsList className="flex-wrap h-auto">
              <TabsTrigger value="ficha"><ClipboardList className="h-4 w-4 mr-1" />Ficha clínica</TabsTrigger>
              <TabsTrigger value="vitais"><HeartPulse className="h-4 w-4 mr-1" />Sinais vitais</TabsTrigger>
              <TabsTrigger value="exames"><FileText className="h-4 w-4 mr-1" />Exames do dia ({rows.length})</TabsTrigger>
            </TabsList>
            <TabsContent value="ficha" className="space-y-4 mt-4">
              <div className="flex flex-wrap items-end gap-3">
                <div className="space-y-1"><Label>Ficha</Label><Select value={formId} onValueChange={setFormId}><SelectTrigger className="w-80" aria-label="Ficha clínica"><SelectValue placeholder="Cadastre uma ficha em Fichas clínicas" /></SelectTrigger>
                  <SelectContent>{forms.map((f) => <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>)}</SelectContent></Select></div>
                <div className="space-y-1"><Label>Médico examinador</Label><Select value={doctor} onValueChange={setDoctor}><SelectTrigger className="w-64" aria-label="Médico examinador"><SelectValue placeholder="Escolha" /></SelectTrigger>
                  <SelectContent>{doctors.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent></Select></div>
              </div>
              {form ? <div className="grid gap-3 sm:grid-cols-2">{(form.fields ?? []).map((f) => f.type === "section"
                ? <h3 key={f.key} className="sm:col-span-2 mt-2 border-b pb-1 font-semibold">{f.label}</h3>
                : <div key={f.key} className={`space-y-1 ${f.type === "textarea" ? "sm:col-span-2" : ""}`}>
                  <Label htmlFor={`a-${f.key}`}>{f.label}</Label>
                  {f.type === "textarea" ? <Textarea id={`a-${f.key}`} rows={2} value={String(answers[f.key] ?? "")} onChange={(e) => setAnswers({ ...answers, [f.key]: e.target.value })} />
                    : f.type === "yesno" ? <div className="flex items-center gap-2 h-9"><Switch id={`a-${f.key}`} checked={answers[f.key] === true} onCheckedChange={(v) => setAnswers({ ...answers, [f.key]: v })} /><span className="text-sm text-muted-foreground">{answers[f.key] === true ? "Sim" : "Não"}</span></div>
                    : f.type === "select" ? <Select value={String(answers[f.key] ?? "")} onValueChange={(v) => setAnswers({ ...answers, [f.key]: v })}><SelectTrigger id={`a-${f.key}`}><SelectValue placeholder="Escolha" /></SelectTrigger>
                      <SelectContent>{(f.options ?? []).map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent></Select>
                    : <Input id={`a-${f.key}`} type={f.type === "number" ? "number" : "text"} value={String(answers[f.key] ?? "")} onChange={(e) => setAnswers({ ...answers, [f.key]: f.type === "number" && e.target.value !== "" ? Number(e.target.value) : e.target.value })} />}
                </div>)}</div>
                : <p className="text-sm text-muted-foreground">Nenhuma ficha clínica cadastrada. Crie a ficha padrão na aba Fichas clínicas da sala de atendimento.</p>}
              <div className="space-y-1"><Label htmlFor="c-notes">Conclusão e orientações</Label><Textarea id="c-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
            </TabsContent>
            <TabsContent value="vitais" className="mt-4 space-y-3">
              <div className="grid gap-3 sm:grid-cols-4">
                {vital("pas", "Pressão sistólica", "mmHg")}{vital("pad", "Pressão diastólica", "mmHg")}{vital("fc", "Frequência cardíaca", "bpm")}{vital("spo2", "Saturação", "%")}
                {vital("temp", "Temperatura", "°C", "0.1")}{vital("weight", "Peso", "kg", "0.1")}{vital("height", "Altura", "m", "0.01")}
                <div className="space-y-1"><Label>IMC</Label><div className="h-9 flex items-center text-sm font-medium">{bmi ? `${String(bmi).replace(".", ",")} · ${bmiLabel(bmi)}` : "—"}</div></div>
              </div>
            </TabsContent>
            <TabsContent value="exames" className="mt-4 space-y-4">
              {rows.length === 0 && <p className="text-sm text-muted-foreground">O PCMSO da empresa não pede exames para este cargo neste tipo de ASO.</p>}
              {rows.map((r, i) => (
                <div key={r.exam.id} className="rounded-lg border p-3 space-y-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="font-medium flex-1">{r.exam.name}{r.done && <Badge variant="outline" className="ml-2">lançado</Badge>}</div>
                    {providers.length > 0 && <Select value={r.provider} onValueChange={(v) => setRow(i, { provider: v })}>
                      <SelectTrigger className="w-48" aria-label={`Feito por (${r.exam.name})`}><SelectValue /></SelectTrigger>
                      <SelectContent><SelectItem value={OWN}>Feito na clínica</SelectItem>{providers.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent></Select>}
                    <ExamAiButton tenant={tenant} examName={r.exam.name} type={r.m?.type ?? null}
                      onRead={(x) => setRow(i, { ...(x.result ? { result: x.result } : {}), ...(x.measurements ? { m: x.measurements as Measurements } : {}), ...(x.notes ? { notes: x.notes } : {}) })} />
                    <Select value={r.result} onValueChange={(v) => setRow(i, { result: v as Row["result"] })} disabled={r.m?.type === "audiometria" && Object.keys((r.m as Audiometry).right).length + Object.keys((r.m as Audiometry).left).length > 0}>
                      <SelectTrigger className="w-40" aria-label={`Resultado de ${r.exam.name}`}><SelectValue placeholder="Resultado" /></SelectTrigger>
                      <SelectContent><SelectItem value="normal">Normal</SelectItem><SelectItem value="alterado">Alterado</SelectItem></SelectContent></Select>
                  </div>
                  {r.m?.type === "audiometria" && <AudiogramInput value={r.m} onChange={(m) => setRow(i, { m })} />}
                  {r.m?.type === "acuidade" && <AcuityInput value={r.m} onChange={(m) => setRow(i, { m })} />}
                  {r.m?.type === "espirometria" && <SpirometryInput value={r.m} onChange={(m) => setRow(i, { m })} />}
                  <Input placeholder="Observações do exame" value={r.notes} onChange={(e) => setRow(i, { notes: e.target.value })} />
                </div>
              ))}
            </TabsContent>
          </Tabs>
        )}
        <DialogFooter className="flex-wrap gap-2 sm:justify-between">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={guide} disabled={!emp}><Printer className="h-4 w-4 mr-2" />Guia de encaminhamento</Button>
            {emp && <EmployeeRecordButton tenant={tenant} employeeId={emp.id} />}
            <Button variant="ghost" asChild><Link to={`/sst/empresas/${c.company_id}?aba=aso`}>Emitir ASO</Link></Button>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => save(false)} disabled={saving || !emp}>Salvar</Button>
            <Button onClick={() => save(true)} disabled={saving || !emp}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Concluir atendimento</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AcuityInput({ value, onChange }: { value: Acuity; onChange: (m: Acuity) => void }) {
  const eye = (k: "od" | "oe", l: string) => <div className="space-y-1"><Label>{l}</Label><Select value={value[k] ?? ""} onValueChange={(v) => onChange({ ...value, [k]: v })}>
    <SelectTrigger className="w-32" aria-label={l}><SelectValue placeholder="20/__" /></SelectTrigger><SelectContent>{SNELLEN.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}</SelectContent></Select></div>;
  return <div className="flex flex-wrap items-end gap-4">{eye("od", "Olho direito")}{eye("oe", "Olho esquerdo")}
    <label className="flex items-center gap-2 text-sm h-9"><Switch checked={!!value.corrected} onCheckedChange={(v) => onChange({ ...value, corrected: v })} />Com correção (óculos ou lente)</label>
    <div className="space-y-1"><Label>Visão de cores</Label><Select value={value.color ?? ""} onValueChange={(v) => onChange({ ...value, color: v as Acuity["color"] })}><SelectTrigger className="w-32" aria-label="Visão de cores"><SelectValue placeholder="—" /></SelectTrigger>
      <SelectContent><SelectItem value="normal">Normal</SelectItem><SelectItem value="alterado">Alterada</SelectItem></SelectContent></Select></div></div>;
}

function SpirometryInput({ value, onChange }: { value: Spirometry; onChange: (m: Spirometry) => void }) {
  const num = (k: keyof Omit<Spirometry, "type" | "ratio">, l: string) => <div className="space-y-1"><Label>{l}</Label><Input className="w-28" type="number" step="0.01" aria-label={l} value={value[k] ?? ""}
    onChange={(e) => onChange({ ...value, [k]: e.target.value === "" ? undefined : Number(e.target.value) })} /></div>;
  const ratio = value.cvf && value.vef1 ? Math.round((value.vef1 / value.cvf) * 1000) / 10 : null;
  return <div className="flex flex-wrap items-end gap-4">{num("cvf", "CVF (L)")}{num("vef1", "VEF1 (L)")}{num("cvf_pct", "CVF % previsto")}{num("vef1_pct", "VEF1 % previsto")}
    <div className="text-sm h-9 flex items-center">VEF1/CVF: <strong className="ml-1">{ratio ? `${String(ratio).replace(".", ",")}%` : "—"}</strong>{ratio != null && ratio < 70 && <Badge className="ml-2 bg-amber-600">sugere obstrução</Badge>}</div></div>;
}
