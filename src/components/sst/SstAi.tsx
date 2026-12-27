/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * IA da Segurança do Trabalho dentro de cada tela (sem tela própria): exames do cargo e rascunho do PCMSO
 * no PCMSO, riscos pela foto no inventário, leitura do atestado no afastamento e resumo nos Indicadores.
 * Usa a mesma IA que a empresa cadastrou em Chatbot › Provedores de IA; cada janela mostra qual é e,
 * quando falta, leva direto para configurar. Tudo é sugestão: a equipe confere antes de aplicar.
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { fmtDate } from "@/lib/sst";
import { HAZARD_TYPES } from "@/lib/sst-risk";
import { blobToDataUrl, shrinkPhoto } from "@/lib/sst-portal";
import { toast } from "sonner";
import { AlertTriangle, Copy, History, Loader2, Settings2, Sparkles } from "lucide-react";

export type SstAiKind = "exams" | "pcmso" | "photo" | "atestado" | "summary" | "exam";
type Provider = { provider: string; name: string; model: string };
export type SstAiStatus = { enabled: boolean; blocked_by: "system" | "company" | "plan" | null; configured: boolean; text: Provider | null; vision: Provider | null; providers: Provider[] };
type Opt = { id: string; name: string };
type ExamSug = { exam_id: string | null; name: string; periodic_months: number; on_admission: boolean; on_return: boolean; on_change: boolean; on_dismissal: boolean; reason: string; exists: boolean };
type RiskSug = { hazard_type: string; hazard: string; source: string; damage: string; probability: number | null; severity: number | null; controls: string; epi: string };
export type ExamReading = { result: "normal" | "alterado" | null; measurements: Record<string, unknown> | null; notes: string; performed_on: string | null; legible: boolean };
export type Atestado = { cid: string | null; days: number | null; starts_on: string | null; issued_on: string | null; doctor: string | null; crm: string | null; legible: boolean; notes: string };
type Run = { id: string; kind: SstAiKind; title: string; company: string | null; output: any; provider: string | null; model: string | null; author: string | null; created_at: string };

export const SST_AI_LABEL: Record<SstAiKind, string> = { exams: "Sugerir exames do cargo", pcmso: "Rascunho do PCMSO", photo: "Riscos pela foto", atestado: "Ler atestado", summary: "Resumo para a diretoria", exam: "Ler laudo de exame" };
const SETTINGS_URL = "/chatbot-settings?tab=ai-providers";

export async function sstAi<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.functions.invoke("sst-ai", { body });
  if (error) throw error;
  return data as T;
}
const msg = (e: unknown) => (e as Error)?.message || "Não foi possível concluir.";

const cache = new Map<string, Promise<SstAiStatus>>();
export function useSstAiStatus(tenant: string) {
  const [status, setStatus] = useState<SstAiStatus | null>(null);
  useEffect(() => {
    if (!tenant) return;
    if (!cache.has(tenant)) cache.set(tenant, sstAi<SstAiStatus>({ action: "status", tenant_id: tenant }).catch((e) => { cache.delete(tenant); throw e; }));
    let live = true;
    cache.get(tenant)!.then((s) => live && setStatus(s)).catch(() => undefined);
    return () => { live = false; };
  }, [tenant]);
  return status;
}

/** "IA usada: OpenAI · modelo" com link para trocar, ou o aviso de que falta configurar. */
export function AiSource({ tenant, vision = false }: { tenant: string; vision?: boolean }) {
  const status = useSstAiStatus(tenant);
  const { hasRole, isSuperAdmin } = useAuth();
  const admin = isSuperAdmin || hasRole("tenant_admin");
  if (!status) return <div className="text-xs text-muted-foreground flex items-center gap-1"><Loader2 className="h-3 w-3 animate-spin" />Conferindo a IA da empresa…</div>;
  const p = vision ? status.vision : status.text;
  if (p) return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/40 px-3 py-2 text-xs">
      <Sparkles className="h-3.5 w-3.5 text-primary" />
      <span>IA da empresa: <strong>{p.name}</strong> · {p.model}</span>
      <span className="text-muted-foreground">(Chatbot › Provedores de IA)</span>
      {admin && <Link to={SETTINGS_URL} className="ml-auto text-primary underline-offset-2 hover:underline">Trocar</Link>}
    </div>
  );
  const why = vision && status.configured
    ? "Para ler fotos e atestados, a IA precisa ser da OpenAI, Anthropic ou Google."
    : "A empresa ainda não cadastrou uma IA. O SST usa a mesma IA do atendimento, sem chave separada.";
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200">
      <AlertTriangle className="h-3.5 w-3.5" /><span>{why}</span>
      {admin
        ? <Button asChild size="sm" variant="outline" className="ml-auto h-7"><Link to={SETTINGS_URL}><Settings2 className="h-3.5 w-3.5 mr-1" />Configurar IA</Link></Button>
        : <span className="ml-auto">Peça ao administrador para cadastrar em Chatbot › Provedores de IA.</span>}
    </div>
  );
}

/** Botão que abre a janela da IA para exames do cargo, rascunho do PCMSO, riscos pela foto ou resumo. */
export function SstAiButton({ tenant, kind, companyId, months = 12, roleId, size = "sm", variant = "outline", onApplied }: {
  tenant: string; kind: Exclude<SstAiKind, "atestado" | "exam">; companyId: string; months?: number; roleId?: string;
  size?: "sm" | "default"; variant?: "outline" | "default" | "secondary"; onApplied?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const status = useSstAiStatus(tenant);
  if (!status?.enabled) return null;
  return <>
    <Button size={size} variant={variant} onClick={() => setOpen(true)}><Sparkles className="h-4 w-4 mr-1" />{SST_AI_LABEL[kind]}</Button>
    {open && <SstAiDialog tenant={tenant} kind={kind} companyId={companyId} months={months} roleId={roleId} onClose={() => setOpen(false)} onApplied={onApplied} />}
  </>;
}

function SstAiDialog({ tenant, kind, companyId, months, roleId, onClose, onApplied }: {
  tenant: string; kind: Exclude<SstAiKind, "atestado" | "exam">; companyId: string; months: number; roleId?: string; onClose: () => void; onApplied?: () => void;
}) {
  const status = useSstAiStatus(tenant);
  const [roles, setRoles] = useState<Opt[]>([]);
  const [sectors, setSectors] = useState<Opt[]>([]);
  const [role, setRole] = useState(roleId ?? "");
  const [sector, setSector] = useState("");
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState<any>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const vision = kind === "photo";
  const ready = !!(vision ? status?.vision : status?.text);

  useEffect(() => {
    if (!companyId) return;
    if (kind === "exams") db.from("sst_roles").select("id, name").eq("company_id", companyId).eq("is_active", true).order("name").then(({ data }) => setRoles((data as Opt[]) ?? []));
    if (kind === "photo") db.from("sst_sectors").select("id, name").eq("company_id", companyId).eq("is_active", true).order("name").then(({ data }) => setSectors((data as Opt[]) ?? []));
  }, [kind, companyId]);

  const run = async (extra: Record<string, unknown> = {}) => {
    setBusy(true); setData(null);
    try {
      const r = await sstAi<{ result: any }>({ action: kind, tenant_id: tenant, company_id: companyId, role_id: role, sector_id: sector, months, ...extra });
      setData(r.result);
      setPicked(new Set((kind === "exams" ? (r.result.exams as ExamSug[]).map((e, i) => (e.exam_id && !e.exists ? i : -1)) : kind === "photo" ? (r.result.risks as RiskSug[]).map((_, i) => i) : []).filter((i) => i >= 0)));
    } catch (e) { toast.error(msg(e)); } finally { setBusy(false); }
  };
  const apply = async () => {
    setBusy(true);
    try {
      if (kind === "exams") {
        const r = await sstAi<{ added: number }>({ action: "apply_exams", tenant_id: tenant, company_id: companyId, role_id: role, items: (data.exams as ExamSug[]).filter((_, i) => picked.has(i)) });
        toast.success(`${r.added} exame(s) incluído(s) no PCMSO do cargo.`);
      } else {
        const r = await sstAi<{ added: number }>({ action: "add_risks", tenant_id: tenant, company_id: companyId, sector_id: sector, items: (data.risks as RiskSug[]).filter((_, i) => picked.has(i)) });
        toast.success(`${r.added} risco(s) incluído(s) no inventário.`);
      }
      onApplied?.();
      onClose();
    } catch (e) { toast.error(msg(e)); } finally { setBusy(false); }
  };
  const toggle = (i: number) => setPicked((p) => { const n = new Set(p); if (n.has(i)) n.delete(i); else n.add(i); return n; });
  const spin = busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Sparkles className="h-4 w-4 mr-2" />;
  const hint: Record<typeof kind, string> = {
    exams: "A IA lê os riscos do inventário do cargo e sugere os exames pela NR-7. Você escolhe quais entram no PCMSO.",
    pcmso: "A IA escreve o texto do PCMSO a partir do inventário de riscos e dos exames por cargo. Confira e copie para o documento.",
    photo: "Mande a foto do ambiente. A IA aponta os perigos que aparecem, já na matriz de risco da empresa. Você escolhe quais entram no inventário.",
    summary: "A IA lê os indicadores do período (só números, sem nomes) e escreve o resumo com as ações prioritárias.",
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><Sparkles className="h-5 w-5 text-primary" />{SST_AI_LABEL[kind]}</DialogTitle>
          <DialogDescription>{hint[kind]} Nomes e CPF não são enviados.</DialogDescription></DialogHeader>
        <AiSource tenant={tenant} vision={vision} />
        <div className="flex flex-wrap items-end gap-3">
          {kind === "exams" && <div className="space-y-1"><Label>Cargo</Label><Select value={role} onValueChange={setRole}><SelectTrigger className="w-64" aria-label="Cargo"><SelectValue placeholder="Escolha" /></SelectTrigger>
            <SelectContent>{roles.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}</SelectContent></Select></div>}
          {kind === "photo" && <>
            <div className="space-y-1"><Label>Setor</Label><Select value={sector || "none"} onValueChange={(v) => setSector(v === "none" ? "" : v)}><SelectTrigger className="w-56" aria-label="Setor"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="none">Sem setor</SelectItem>{sectors.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent></Select></div>
            <div className="space-y-1"><Label htmlFor="sst-ai-photo">Foto do ambiente</Label>
              <Input id="sst-ai-photo" type="file" accept="image/*" className="w-72" disabled={busy || !ready}
                onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) run({ image: await shrinkPhoto(f) }); }} /></div>
            {busy && <Loader2 className="h-5 w-5 animate-spin mb-2" />}
          </>}
          {kind !== "photo" && <Button disabled={busy || !ready || (kind === "exams" && !role)} onClick={() => run()}>{spin}{data ? "Gerar de novo" : kind === "pcmso" ? "Escrever rascunho" : kind === "summary" ? "Gerar resumo" : "Sugerir exames"}</Button>}
        </div>
        {data && <SstAiResult kind={kind} data={data} picked={picked} toggle={toggle} />}
        {data && (kind === "exams" || kind === "photo") && <div className="flex justify-end">
          <Button disabled={busy || picked.size === 0} onClick={apply}>{kind === "exams" ? `Incluir ${picked.size} no PCMSO do cargo` : `Incluir ${picked.size} no inventário de riscos`}</Button></div>}
      </DialogContent>
    </Dialog>
  );
}

/** Campo do afastamento: lê a foto ou o PDF do atestado e preenche CID, início, dias e médico. */
export function AtestadoAiInput({ tenant, onRead }: { tenant: string; onRead: (a: Atestado) => void }) {
  const status = useSstAiStatus(tenant);
  const [busy, setBusy] = useState(false);
  if (!status?.enabled) return null;
  const read = async (file: File) => {
    setBusy(true);
    try {
      const image = file.type === "application/pdf" ? await blobToDataUrl(file) : await shrinkPhoto(file);
      const r = await sstAi<{ result: Atestado }>({ action: "atestado", tenant_id: tenant, image });
      onRead(r.result);
      toast.success(r.result.legible ? "Atestado lido. Confira os campos antes de salvar." : "Leitura difícil: confira os campos com atenção.");
    } catch (e) { toast.error(msg(e)); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-2 rounded-md border border-dashed p-3">
      <Label htmlFor="sst-ai-atestado" className="flex items-center gap-1"><Sparkles className="h-4 w-4 text-primary" />Preencher pelo atestado (IA)</Label>
      <div className="flex items-center gap-2">
        <Input id="sst-ai-atestado" type="file" accept="image/*,application/pdf" disabled={busy || !status?.vision}
          onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) read(f); }} />
        {busy && <Loader2 className="h-4 w-4 animate-spin" />}
      </div>
      <AiSource tenant={tenant} vision />
    </div>
  );
}

/** Botão do exame na consulta: lê a foto ou o PDF do laudo e preenche resultado, medidas e observações. */
export function ExamAiButton({ tenant, examName, type, onRead }: { tenant: string; examName: string; type: string | null; onRead: (r: ExamReading) => void }) {
  const status = useSstAiStatus(tenant);
  const [busy, setBusy] = useState(false);
  if (!status?.enabled || !status.vision) return null;
  const read = async (file: File) => {
    setBusy(true);
    try {
      const image = file.type === "application/pdf" ? await blobToDataUrl(file) : await shrinkPhoto(file);
      const r = await sstAi<{ result: ExamReading }>({ action: "exam", tenant_id: tenant, image, exam_name: examName, type });
      onRead(r.result);
      toast.success(r.result.legible ? "Laudo lido. Confira antes de salvar." : "Leitura difícil: confira os campos com atenção.");
    } catch (e) { toast.error(msg(e)); } finally { setBusy(false); }
  };
  return <Button variant="outline" size="sm" asChild disabled={busy} title="Ler o laudo com a IA">
    <label className="cursor-pointer">{busy ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Sparkles className="h-4 w-4 mr-1 text-primary" />}Ler laudo
      <input type="file" accept="image/*,application/pdf" className="sr-only" aria-label={`Laudo de ${examName}`} disabled={busy}
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) read(f); }} /></label>
  </Button>;
}

/** Lista do que a IA já fez na empresa, com o resultado de cada uso. */
export function SstAiHistoryButton({ tenant }: { tenant: string }) {
  const [runs, setRuns] = useState<Run[] | null>(null);
  const [open, setOpen] = useState<Run | null>(null);
  const [show, setShow] = useState(false);
  const status = useSstAiStatus(tenant);
  useEffect(() => { if (show && tenant) sstAi<{ runs: Run[] }>({ action: "history", tenant_id: tenant }).then((r) => setRuns(r.runs)).catch((e) => toast.error(msg(e))); }, [show, tenant]);
  if (!status?.enabled) return null;
  return <>
    <Button variant="ghost" size="sm" onClick={() => setShow(true)}><History className="h-4 w-4 mr-1" />Histórico da IA</Button>
    <Dialog open={show} onOpenChange={(o) => { setShow(o); if (!o) setOpen(null); }}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Histórico da IA</DialogTitle><DialogDescription>O que a IA sugeriu em cada tela do SST, quem pediu e qual IA respondeu.</DialogDescription></DialogHeader>
        {!runs ? <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div> : open ? <div className="space-y-3">
          <Button variant="ghost" size="sm" onClick={() => setOpen(null)}>Voltar à lista</Button>
          <p className="text-sm font-medium">{open.title}</p>
          <SstAiResult kind={open.kind} data={open.output} />
        </div> : <Table>
          <TableHeader><TableRow><TableHead>Quando</TableHead><TableHead>O quê</TableHead><TableHead>Empresa</TableHead><TableHead>Quem</TableHead><TableHead>IA</TableHead></TableRow></TableHeader>
          <TableBody>{runs.length ? runs.map((r) => <TableRow key={r.id} className="cursor-pointer" onClick={() => setOpen(r)}>
            <TableCell className="text-sm">{new Date(r.created_at.replace(" ", "T")).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</TableCell>
            <TableCell><Badge variant="outline">{SST_AI_LABEL[r.kind] ?? r.kind}</Badge> {r.title}</TableCell><TableCell className="text-sm">{r.company ?? "—"}</TableCell>
            <TableCell className="text-sm">{r.author ?? "—"}</TableCell><TableCell className="text-xs text-muted-foreground">{r.provider} {r.model}</TableCell></TableRow>)
            : <TableRow><TableCell colSpan={5} className="text-sm text-muted-foreground">A IA ainda não foi usada.</TableCell></TableRow>}</TableBody></Table>}
      </DialogContent>
    </Dialog>
  </>;
}

function SstAiResult({ kind, data: d, picked, toggle }: { kind: SstAiKind; data: any; picked?: Set<number>; toggle?: (i: number) => void }) {
  const copyText = (t: string) => navigator.clipboard.writeText(t).then(() => toast.success("Copiado."));
  if (kind === "exams") return <div className="space-y-2">
    {d.notes && <p className="text-sm text-muted-foreground">{d.notes}</p>}
    <Table><TableHeader><TableRow><TableHead className="w-10" /><TableHead>Exame</TableHead><TableHead>Quando</TableHead><TableHead>Por quê</TableHead></TableRow></TableHeader>
      <TableBody>{(d.exams as ExamSug[]).map((e, i) => <TableRow key={i}>
        <TableCell>{toggle && <Checkbox checked={picked?.has(i)} disabled={!e.exam_id || e.exists} onCheckedChange={() => toggle(i)} aria-label={`Incluir ${e.name}`} />}</TableCell>
        <TableCell className="font-medium">{e.name}{!e.exam_id && <Badge variant="outline" className="ml-2">fora do catálogo</Badge>}{e.exists && <Badge variant="outline" className="ml-2">já previsto</Badge>}</TableCell>
        <TableCell className="text-sm">{[e.on_admission && "admissional", e.periodic_months ? `a cada ${e.periodic_months} meses` : null, e.on_return && "retorno", e.on_change && "mudança de risco", e.on_dismissal && "demissional"].filter(Boolean).join(", ")}</TableCell>
        <TableCell className="text-sm text-muted-foreground">{e.reason}</TableCell></TableRow>)}</TableBody></Table></div>;
  if (kind === "photo") return <div className="space-y-2">
    {d.observations && <p className="text-sm text-muted-foreground">{d.observations}</p>}
    <Table><TableHeader><TableRow><TableHead className="w-10" /><TableHead>Perigo</TableHead><TableHead>Probabilidade × severidade</TableHead><TableHead>Controle e EPI</TableHead></TableRow></TableHeader>
      <TableBody>{(d.risks as RiskSug[]).map((r, i) => <TableRow key={i}>
        <TableCell>{toggle && <Checkbox checked={picked?.has(i)} onCheckedChange={() => toggle(i)} aria-label={`Incluir ${r.hazard}`} />}</TableCell>
        <TableCell><Badge style={{ background: HAZARD_TYPES[r.hazard_type as keyof typeof HAZARD_TYPES]?.color, color: "#fff" }}>{HAZARD_TYPES[r.hazard_type as keyof typeof HAZARD_TYPES]?.label}</Badge> <span className="font-medium">{r.hazard}</span><div className="text-xs text-muted-foreground">{[r.source, r.damage].filter(Boolean).join(" · ")}</div></TableCell>
        <TableCell className="text-sm">{r.probability ? d.probability_labels[r.probability - 1] : "—"} × {r.severity ? d.severity_labels[r.severity - 1] : "—"}</TableCell>
        <TableCell className="text-sm">{r.controls}{r.epi && <div className="text-xs text-muted-foreground">EPI: {r.epi}</div>}</TableCell></TableRow>)}</TableBody></Table></div>;
  if (kind === "pcmso") {
    const sections = d.sections as { title: string; body: string }[];
    return <div className="space-y-4"><div className="flex items-start justify-between gap-2">{d.notes ? <p className="text-sm text-muted-foreground">{d.notes}</p> : <span />}
      <Button variant="outline" size="sm" onClick={() => copyText(sections.map((s) => `${s.title}\n\n${s.body}`).join("\n\n"))}><Copy className="h-4 w-4 mr-1" />Copiar</Button></div>
      {sections.map((s, i) => <div key={i}><h3 className="font-semibold">{s.title}</h3><p className="text-sm whitespace-pre-wrap">{s.body}</p></div>)}</div>;
  }
  if (kind === "summary") return <div className="space-y-3"><div className="flex items-start justify-between gap-2"><h3 className="font-semibold">{d.headline || "Resumo"}</h3>
    <Button variant="outline" size="sm" onClick={() => copyText(`${d.headline}\n\n${d.text}\n\n${(d.actions as string[]).map((a) => `- ${a}`).join("\n")}`)}><Copy className="h-4 w-4 mr-1" />Copiar</Button></div>
    <p className="text-sm whitespace-pre-wrap">{d.text}</p>
    {(d.actions as string[]).length > 0 && <div><h4 className="font-semibold text-sm">Ações prioritárias</h4><ul className="list-disc pl-5 text-sm">{(d.actions as string[]).map((a, i) => <li key={i}>{a}</li>)}</ul></div>}</div>;
  if (kind === "exam") return <div className="space-y-1 text-sm"><div><span className="text-muted-foreground">Resultado: </span><b>{d.result === "alterado" ? "Alterado" : d.result === "normal" ? "Normal" : "—"}</b></div>
    {d.notes && <p>{d.notes}</p>}{d.measurements && <pre className="text-xs bg-muted rounded p-2 overflow-x-auto">{JSON.stringify(d.measurements, null, 1)}</pre>}</div>;
  const a = d as Atestado;
  return <div className="grid sm:grid-cols-3 gap-3 text-sm">{([["CID", a.cid], ["Dias", a.days], ["A partir de", a.starts_on && fmtDate(a.starts_on)], ["Emitido em", a.issued_on && fmtDate(a.issued_on)], ["Médico", a.doctor], ["CRM", a.crm]] as [string, unknown][])
    .map(([l, v]) => <div key={l}><div className="text-muted-foreground">{l}</div><div className="font-medium">{(v as string) ?? "—"}</div></div>)}</div>;
}
