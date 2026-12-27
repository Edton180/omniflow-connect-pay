/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Prontuário eletrônico do funcionário: linha do tempo com atendimentos (ficha, sinais vitais e
 * conclusão), exames com resultados e medidas, ASO, afastamentos e acidentes, e a evolução das
 * audiometrias (audiograma de referência e o mais recente).
 */
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { db } from "@/lib/db";
import { fmtDate } from "@/lib/sst";
import { ASO_KINDS, ASO_RESULTS, type AsoKind, type SstAso } from "@/lib/sst-pcmso";
import { LEAVE_REASONS, type LeaveReason } from "@/lib/sst-leaves";
import { CONSULTATION_STATUS, bmiLabel, pta, type Audiometry, type ClinicalForm, type Consultation, type Measurements } from "@/lib/sst-clinic";
import { AudiogramChart, AudiogramSummary } from "@/components/sst/Audiogram";
import { BookHeart, Loader2 } from "lucide-react";

type ExamRow = { id: string; performed_at: string; result: "normal" | "alterado" | null; next_due: string | null; measurements: Measurements | null; notes: string | null; exam: { name: string } | null };
type Item = { date: string; kind: "consulta" | "exame" | "aso" | "afastamento" | "acidente" | "vacina"; title: string; detail: string; tone?: string };

const measureText = (m: Measurements | null) => {
  if (!m) return "";
  if (m.type === "audiometria") return `Média tritonal OD ${pta(m.right) ?? "—"} dB, OE ${pta(m.left) ?? "—"} dB`;
  if (m.type === "acuidade") return `OD ${m.od ?? "—"}, OE ${m.oe ?? "—"}${m.corrected ? " com correção" : ""}`;
  return `CVF ${m.cvf ?? "—"} L, VEF1 ${m.vef1 ?? "—"} L, VEF1/CVF ${m.ratio ?? "—"}%`;
};

export function EmployeeRecordButton({ tenant, employeeId, label = "Prontuário", variant = "outline" }: { tenant: string; employeeId: string; label?: string; variant?: "outline" | "ghost" }) {
  const [open, setOpen] = useState(false);
  return <>
    <Button variant={variant} size={variant === "ghost" ? "sm" : "default"} onClick={() => setOpen(true)}><BookHeart className="h-4 w-4 mr-2" />{label}</Button>
    {open && <EmployeeRecord tenant={tenant} employeeId={employeeId} onClose={() => setOpen(false)} />}
  </>;
}

export function EmployeeRecord({ tenant, employeeId, onClose }: { tenant: string; employeeId: string; onClose: () => void }) {
  const [name, setName] = useState("");
  const [items, setItems] = useState<Item[] | null>(null);
  const [audios, setAudios] = useState<{ date: string; m: Audiometry }[]>([]);

  useEffect(() => {
    (async () => {
      const [e, c, x, a, l, ac, f, vc] = await Promise.all([
        db.from("sst_employees").select("name").eq("id", employeeId).maybeSingle(),
        db.from("sst_consultations").select("*").eq("employee_id", employeeId).order("day", { ascending: false }),
        db.from("sst_employee_exams").select("id, performed_at, result, next_due, measurements, notes, exam:sst_exams(name)").eq("employee_id", employeeId).order("performed_at", { ascending: false }),
        db.from("sst_asos").select("*").eq("employee_id", employeeId).order("exam_date", { ascending: false }),
        db.from("sst_leaves").select("reason, cid, starts_on, ends_on, days").eq("employee_id", employeeId).order("starts_on", { ascending: false }),
        db.from("sst_accidents").select("occurred_at, kind, description, cid").eq("employee_id", employeeId).order("occurred_at", { ascending: false }),
        db.from("sst_clinical_forms").select("id, name, fields").eq("tenant_id", tenant),
        db.from("sst_employee_vaccines").select("dose, applied_on, lot, next_due, vaccine:sst_vaccines(name, doses)").eq("employee_id", employeeId).order("applied_on", { ascending: false }),
      ]);
      setName((e.data as { name: string } | null)?.name ?? "");
      const forms = (f.data as ClinicalForm[]) ?? [];
      const out: Item[] = [];
      for (const k of (c.data as Consultation[]) ?? []) {
        const v = k.vitals ?? {};
        const form = forms.find((x) => x.id === k.form_id);
        const yes = (form?.fields ?? []).filter((fl) => fl.type === "yesno" && k.answers?.[fl.key] === true).map((fl) => fl.label);
        out.push({ date: k.day, kind: "consulta", title: `Atendimento ${ASO_KINDS[k.kind]?.toLowerCase() ?? ""} · ${CONSULTATION_STATUS[k.status].label}`, tone: CONSULTATION_STATUS[k.status].tone,
          detail: [v.pas && v.pad ? `PA ${v.pas}/${v.pad}` : "", v.fc ? `FC ${v.fc}` : "", v.bmi ? `IMC ${v.bmi} (${bmiLabel(v.bmi)})` : "", yes.length ? `Relatou: ${yes.join(", ").toLowerCase()}` : "", k.notes ?? ""].filter(Boolean).join(" · ") });
      }
      const exams = (x.data as ExamRow[]) ?? [];
      for (const r of exams) out.push({ date: r.performed_at, kind: "exame", title: r.exam?.name ?? "Exame", tone: r.result === "alterado" ? "bg-red-500/15 text-red-700 dark:text-red-300" : undefined,
        detail: [r.result === "alterado" ? "Alterado" : r.result === "normal" ? "Normal" : "", measureText(r.measurements), r.next_due ? `próximo em ${fmtDate(r.next_due)}` : "", r.notes ?? ""].filter(Boolean).join(" · ") });
      for (const s of (a.data as SstAso[]) ?? []) out.push({ date: s.exam_date, kind: "aso", title: `ASO ${ASO_KINDS[s.kind as AsoKind]?.toLowerCase()}`, tone: s.result ? ASO_RESULTS[s.result].tone : undefined,
        detail: [s.result ? ASO_RESULTS[s.result].label : "", s.status === "draft" ? "rascunho" : "emitido", s.restrictions ?? ""].filter(Boolean).join(" · ") });
      for (const v of (l.data as { reason: LeaveReason; cid: string | null; starts_on: string; ends_on: string | null; days: number | null }[]) ?? []) out.push({ date: v.starts_on, kind: "afastamento", title: `Afastamento: ${LEAVE_REASONS[v.reason]?.toLowerCase() ?? v.reason}`,
        detail: [v.cid ? `CID ${v.cid}` : "", v.days ? `${v.days} dia(s)` : "", v.ends_on ? `até ${fmtDate(v.ends_on)}` : "em aberto"].filter(Boolean).join(" · ") });
      for (const v of (ac.data as { occurred_at: string; kind: string; description: string | null; cid: string | null }[]) ?? []) out.push({ date: v.occurred_at.slice(0, 10), kind: "acidente", title: "Acidente de trabalho", tone: "bg-red-500/15 text-red-700 dark:text-red-300",
        detail: [v.description ?? "", v.cid ? `CID ${v.cid}` : ""].filter(Boolean).join(" · ") });
      for (const v of (vc.data as { dose: number; applied_on: string; lot: string | null; next_due: string | null; vaccine: { name: string; doses: number } | null }[]) ?? []) out.push({ date: v.applied_on, kind: "vacina",
        title: `${v.vaccine?.name ?? "Vacina"} · ${v.dose > (v.vaccine?.doses ?? 1) ? "reforço" : `${v.dose}ª dose`}`, detail: [v.lot ? `lote ${v.lot}` : "", v.next_due ? `próxima em ${fmtDate(v.next_due)}` : "esquema completo"].filter(Boolean).join(" · ") });
      out.sort((p, q) => q.date.localeCompare(p.date));
      setItems(out);
      setAudios(exams.filter((r) => r.measurements?.type === "audiometria").map((r) => ({ date: r.performed_at, m: r.measurements as Audiometry })));
    })();
  }, [tenant, employeeId]);

  const label: Record<Item["kind"], string> = { consulta: "Atendimento", exame: "Exame", aso: "ASO", afastamento: "Afastamento", acidente: "Acidente", vacina: "Vacina" };
  const ref = audios[audios.length - 1];
  const last = audios[0];
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><BookHeart className="h-5 w-5 text-primary" />Prontuário de {name}</DialogTitle>
          <DialogDescription>Histórico ocupacional completo. Dado de saúde: só a equipe da clínica vê.</DialogDescription></DialogHeader>
        {!items ? <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div> : <div className="space-y-5">
          {last && <div className="grid gap-4 md:grid-cols-2">
            <div className="rounded-lg border p-3"><div className="text-sm font-medium mb-1">Audiometria de referência · {fmtDate(ref.date)}</div><AudiogramChart m={ref.m} height={190} /><AudiogramSummary m={ref.m} /></div>
            {audios.length > 1 && <div className="rounded-lg border p-3"><div className="text-sm font-medium mb-1">Audiometria mais recente · {fmtDate(last.date)}</div><AudiogramChart m={last.m} height={190} /><AudiogramSummary m={last.m} /></div>}
          </div>}
          <Table><TableHeader><TableRow><TableHead className="w-28">Data</TableHead><TableHead className="w-32">Tipo</TableHead><TableHead>Registro</TableHead></TableRow></TableHeader>
            <TableBody>{items.length ? items.map((it, i) => <TableRow key={i}>
              <TableCell className="text-sm">{fmtDate(it.date)}</TableCell><TableCell><Badge variant="outline">{label[it.kind]}</Badge></TableCell>
              <TableCell><span className={`font-medium ${it.tone ? `rounded px-1.5 py-0.5 ${it.tone}` : ""}`}>{it.title}</span>{it.detail && <div className="text-sm text-muted-foreground">{it.detail}</div>}</TableCell></TableRow>)
              : <TableRow><TableCell colSpan={3} className="text-sm text-muted-foreground">Nada registrado ainda para este funcionário.</TableCell></TableRow>}</TableBody></Table>
        </div>}
      </DialogContent>
    </Dialog>
  );
}
