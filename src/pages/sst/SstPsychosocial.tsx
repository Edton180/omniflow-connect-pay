/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho › Avaliação psicossocial (NR-1): questionários anônimos (prontos ou próprios,
 * com pesos), divulgação por link, QR Code, WhatsApp, e-mail e SMS, respostas em papel ou planilha,
 * resultado por setor com semáforo, comparação com a avaliação anterior, leitura pela IA e plano de ação no PGR.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { cn } from "@/lib/utils";
import { fmtDate } from "@/lib/sst";
import { json } from "@/lib/sst-inspections";
import {
  INSTRUMENTS, LEVELS, SCALE, STATUS, TEMPLATES, fmtScore, level, parseSheet, printPaper, printReport,
  type Instrument, type PsyQuestion, type PsyResults, type PsySurvey,
} from "@/lib/sst-psychosocial";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Brain, ClipboardList, Copy, FileSpreadsheet, FileText, Link2, Loader2, Mail, MessageCircle, Pencil, Plus, Send, Smartphone, Sparkles, Trash2, X } from "lucide-react";

type Company = { id: string; name: string; trade_name: string | null };
type Sector = { id: string; name: string; company_id: string };
type Form = { id?: string; company_id: string; title: string; instrument: Instrument; intro: string; questions: PsyQuestion[]; sector_ids: string[]; min_group: string; closes_on: string; previous_id: string; locked: boolean };

const newQ = (): PsyQuestion => ({ id: Math.random().toString(36).slice(2, 10), dimension: "", text: "", reverse: false, weight: 1 });

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.functions.invoke("sst-psy", { body });
  if (error) throw error;
  return data as T;
}

export default function SstPsychosocialPage() {
  const { effectiveTenantId } = useAuth();
  const tenant = effectiveTenantId ?? "";
  const [companies, setCompanies] = useState<Company[]>([]);
  const [sectors, setSectors] = useState<Sector[]>([]);
  const [surveys, setSurveys] = useState<PsySurvey[] | null>(null); // null: sem permissão
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [form, setForm] = useState<Form | null>(null);
  const [share, setShare] = useState<{ s: PsySurvey; qr: string } | null>(null);
  const [paper, setPaper] = useState<{ s: PsySurvey; sector: string; answers: Record<string, number>; sheet: string } | null>(null);
  const [view, setView] = useState<PsySurvey | null>(null);

  const load = useCallback(async () => {
    if (!tenant) return;
    const [c, s, v] = await Promise.all([
      db.from("sst_companies").select("id, name, trade_name").eq("tenant_id", tenant).eq("is_active", true).order("name"),
      db.from("sst_sectors").select("id, name, company_id").eq("tenant_id", tenant).order("name"),
      db.from("sst_psy_surveys").select("*").eq("tenant_id", tenant).order("created_at", { ascending: false }),
    ]);
    setCompanies((c.data as Company[]) || []);
    setSectors((s.data as Sector[]) || []);
    const list = v.error ? null : ((v.data as any[]) || []).map((x) => ({ ...x, questions: json<PsyQuestion[]>(x.questions, []), sector_ids: json<string[] | null>(x.sector_ids, null), results: json<PsyResults | null>(x.results, null) })) as PsySurvey[];
    setSurveys(list);
    setView((cur) => (cur && list ? list.find((x) => x.id === cur.id) ?? null : cur));
    setLoading(false);
  }, [tenant]);
  useEffect(() => { load(); }, [load]);

  const companyName = (id: string) => { const c = companies.find((x) => x.id === id); return c ? c.trade_name || c.name : ""; };
  const surveySectors = (s: PsySurvey) => sectors.filter((x) => x.company_id === s.company_id && (!s.sector_ids?.length || s.sector_ids.includes(x.id)));
  const brand = async () => {
    const { data } = await db.from("tenants").select("name, logo_url").eq("id", tenant).maybeSingle();
    return { name: (data as any)?.name ?? "", logo_url: (data as any)?.logo_url ?? null };
  };
  const printWin = () => { const w = window.open("", "_blank", "width=1000,height=900"); if (!w) toast.error("Libere as janelas pop-up para imprimir."); else w.document.open(); return w; };
  const url = (s: PsySurvey, c?: string) => `${window.location.origin}/psicossocial/${s.token}${c ? `?c=${c}` : ""}`;
  const run = async <T,>(key: string, fn: () => Promise<T>, ok?: (r: T) => string) => {
    setBusy(key);
    try { const r = await fn(); if (ok) toast.success(ok(r)); await load(); return r; } catch (e: any) { toast.error(e?.message || "Não foi possível concluir."); return null; } finally { setBusy(""); }
  };

  // ---------------------------------------------------------------- cadastro
  const openForm = (s?: PsySurvey) => setForm(s
    ? { id: s.id, company_id: s.company_id, title: s.title, instrument: s.instrument, intro: s.intro ?? "", questions: s.questions, sector_ids: s.sector_ids ?? [], min_group: String(s.min_group), closes_on: s.closes_on ?? "", previous_id: s.previous_id ?? "", locked: s.response_count > 0 }
    : { company_id: companies[0]?.id ?? "", title: `Avaliação psicossocial ${new Date().getFullYear()}`, instrument: "copsoq", intro: TEMPLATES.copsoq.intro, questions: TEMPLATES.copsoq.questions, sector_ids: [], min_group: "5", closes_on: "", previous_id: "", locked: false });
  const pickInstrument = (i: Instrument) => setForm((f) => f && ({ ...f, instrument: i, ...(i === "custom" ? { questions: [newQ()] } : { questions: TEMPLATES[i].questions, intro: TEMPLATES[i].intro }) }));
  const setQ = (k: number, patch: Partial<PsyQuestion>) => setForm((f) => f && ({ ...f, questions: f.questions.map((q, i) => (i === k ? { ...q, ...patch } : q)) }));
  const save = async () => {
    if (!form) return;
    if (!form.company_id || !form.title.trim()) { toast.error("Escolha a empresa e dê um nome à avaliação."); return; }
    const values: Record<string, unknown> = { company_id: form.company_id, title: form.title.trim(), intro: form.intro.trim() || null, sector_ids: form.sector_ids, min_group: Number(form.min_group) || 5, closes_on: form.closes_on || null, previous_id: form.previous_id || null };
    if (!form.locked) Object.assign(values, { instrument: form.instrument, questions: form.questions.filter((q) => q.text.trim()) });
    await run("save", async () => {
      const r = form.id ? await db.from("sst_psy_surveys").update(values).eq("id", form.id) : await db.from("sst_psy_surveys").insert({ ...values, tenant_id: tenant });
      if (r.error) throw r.error;
    }, () => "Avaliação salva.");
    setForm(null);
  };
  const setStatus = (s: PsySurvey, status: PsySurvey["status"]) => run("status", async () => {
    const { error } = await db.from("sst_psy_surveys").update({ status }).eq("id", s.id);
    if (error) throw error;
  }, () => (status === "open" ? "Avaliação aberta: divulgue o link." : "Avaliação encerrada."));
  const remove = (s: PsySurvey) => { if (window.confirm(`Excluir "${s.title}"?`)) run("del", async () => { const { error } = await db.from("sst_psy_surveys").delete().eq("id", s.id); if (error) throw error; }, () => "Avaliação excluída."); };

  // ---------------------------------------------------------------- divulgação
  const openShare = async (s: PsySurvey) => setShare({ s, qr: await QRCode.toDataURL(url(s, "qr"), { width: 360, margin: 1 }) });
  const printPoster = () => {
    if (!share) return;
    const w = printWin(); if (!w) return;
    w.document.write(`<html><head><title>Pesquisa sobre o ambiente de trabalho</title></head><body style="font-family:sans-serif;text-align:center;padding:40px">
      <h1>${share.s.title.replace(/</g, "&lt;")}</h1><h2>${companyName(share.s.company_id).replace(/</g, "&lt;")}</h2>
      <p style="font-size:18px">Queremos ouvir você sobre o ambiente de trabalho.<br><b>A pesquisa é anônima: ninguém fica sabendo quem respondeu.</b></p>
      <img src="${share.qr}" style="width:320px"><p style="font-size:14px">${url(share.s, "qr")}</p>
      <p style="font-size:13px;color:#555">Aponte a câmera do celular para o código. Leva cerca de 10 minutos.</p>
      <script>window.onload=()=>window.print()</script></body></html>`);
    w.document.close();
  };
  const invite = (s: PsySurvey, channel: "whatsapp" | "email" | "sms") =>
    run(`inv-${channel}`, () => call<{ sent: number; skipped: number }>({ id: s.id, action: "invite", channel }),
      (r) => `${r.sent} convite(s) na fila de envio.${r.skipped ? ` ${r.skipped} funcionário(s) sem ${channel === "email" ? "e-mail" : "celular"} cadastrado.` : ""}`);

  // ---------------------------------------------------------------- respostas em papel e planilha
  const addPaper = async (next: boolean) => {
    if (!paper) return;
    const s = paper.s;
    if (s.questions.some((q) => !paper.answers[q.id])) { toast.error("Marque todas as respostas da folha."); return; }
    const r = await run("paper", () => call<{ added: number }>({ id: s.id, action: "add", channel: "paper", rows: [{ sector_id: paper.sector || null, answers: paper.answers }] }), () => "Resposta lançada.");
    if (r) setPaper(next ? { ...paper, answers: {} } : null);
  };
  const importSheet = async () => {
    if (!paper) return;
    const { rows, error } = parseSheet(paper.sheet, paper.s.questions, surveySectors(paper.s));
    if (error) { toast.error(error); return; }
    const r = await run("sheet", () => call<{ added: number }>({ id: paper.s.id, action: "add", channel: "sheet", rows }), (x) => `${x.added} resposta(s) importada(s).`);
    if (r) setPaper(null);
  };
  const readFile = (f: File | undefined) => { if (f && paper) f.text().then((t) => setPaper((p) => p && ({ ...p, sheet: t }))); };

  // ---------------------------------------------------------------- resultado
  const analyze = (s: PsySurvey) => run("ai", () => call<{ summary: string }>({ id: s.id, action: "analyze" }), () => "Análise pronta.");
  const toPgr = (s: PsySurvey) => run("pgr", () => call<{ risks: number; actions: number }>({ id: s.id, action: "to_pgr" }),
    (r) => (r.risks ? `${r.risks} risco(s) psicossocial(is) no inventário e ${r.actions} ação(ões) no plano, com tarefa.` : "Nada novo para levar: os fatores em atenção já estão no PGR."));
  const refresh = (s: PsySurvey) => run("refresh", () => call({ id: s.id, action: "results" }));

  const prevOf = useMemo(() => (form ? (surveys ?? []).filter((x) => x.company_id === form.company_id && x.id !== form.id) : []), [form, surveys]);
  const formSectors = form ? sectors.filter((x) => x.company_id === form.company_id) : [];
  const dims = form ? [...new Set(form.questions.map((q) => q.dimension).filter(Boolean))] : [];

  const Cell = ({ v, prev }: { v: number | null | undefined; prev?: number | null }) => {
    const l = level(v);
    const diff = v != null && prev != null ? v - prev : null;
    return (
      <TableCell className="text-center p-1">
        <span className={cn("inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold min-w-14 justify-center", l ? LEVELS[l].cls : "text-muted-foreground")}>
          {fmtScore(v)}
          {diff != null && Math.abs(diff) >= 1 && (diff > 0 ? <ArrowUp className="h-3 w-3" aria-label="piorou" /> : <ArrowDown className="h-3 w-3" aria-label="melhorou" />)}
        </span>
      </TableCell>
    );
  };

  return (
    <AppLayout>
      <div className="p-4 md:p-8 space-y-6 max-w-7xl mx-auto">
        <PageHeader icon={Brain} title="Avaliação psicossocial" description="Riscos psicossociais da NR-1: pesquisa anônima com os funcionários, resultado por setor e plano de ação no PGR."
          actions={surveys ? <Button onClick={() => openForm()} disabled={!companies.length}><Plus className="h-4 w-4 mr-2" />Nova avaliação</Button> : undefined} />
        {loading ? <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" /></div> : surveys === null ? (
          <Card><CardContent className="py-10 text-center text-muted-foreground">Só administradores e gerentes veem as avaliações psicossociais.</CardContent></Card>
        ) : (
          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader><TableRow><TableHead>Avaliação</TableHead><TableHead>Empresa</TableHead><TableHead>Questionário</TableHead><TableHead className="text-center">Respostas</TableHead><TableHead>Situação</TableHead><TableHead className="text-right">Ações</TableHead></TableRow></TableHeader>
                <TableBody>
                  {surveys.length === 0 && <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-10">Nenhuma avaliação ainda. Clique em <b>Nova avaliação</b> e escolha um questionário pronto.</TableCell></TableRow>}
                  {surveys.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell><div className="font-medium">{s.title}</div><div className="text-xs text-muted-foreground">{s.closes_on ? `Encerra em ${fmtDate(s.closes_on)}` : `Criada em ${fmtDate(s.created_at)}`}{s.pgr_at ? " · no PGR" : ""}</div></TableCell>
                      <TableCell>{companyName(s.company_id)}</TableCell>
                      <TableCell className="text-sm">{INSTRUMENTS[s.instrument]}<div className="text-xs text-muted-foreground">{s.questions.length} perguntas</div></TableCell>
                      <TableCell className="text-center">{s.response_count}{s.invited_count ? <div className="text-xs text-muted-foreground">{s.invited_count} convidados</div> : null}</TableCell>
                      <TableCell><Badge variant={s.status === "open" ? "default" : "secondary"}>{STATUS[s.status]}</Badge></TableCell>
                      <TableCell className="text-right">
                        <div className="flex flex-wrap justify-end gap-1">
                          {s.status === "draft" && <Button size="sm" onClick={() => setStatus(s, "open")} disabled={!!busy}><Send className="h-4 w-4 mr-1" />Abrir</Button>}
                          {s.status === "open" && <Button size="sm" variant="outline" onClick={() => openShare(s)}><Link2 className="h-4 w-4 mr-1" />Divulgar</Button>}
                          {s.status !== "draft" && <Button size="sm" variant="outline" onClick={() => setPaper({ s, sector: "", answers: {}, sheet: "" })}><ClipboardList className="h-4 w-4 mr-1" />Lançar</Button>}
                          {s.status !== "draft" && <Button size="sm" variant="outline" onClick={() => setView(s)}><Brain className="h-4 w-4 mr-1" />Resultado</Button>}
                          {s.status === "open" && <Button size="sm" variant="ghost" onClick={() => { if (window.confirm("Encerrar a avaliação? O link deixa de aceitar respostas.")) setStatus(s, "closed"); }}>Encerrar</Button>}
                          {s.status === "closed" && <Button size="sm" variant="ghost" onClick={() => setStatus(s, "open")}>Reabrir</Button>}
                          <Button size="icon" variant="ghost" aria-label="Editar" onClick={() => openForm(s)}><Pencil className="h-4 w-4" /></Button>
                          {!s.response_count && <Button size="icon" variant="ghost" aria-label="Excluir" onClick={() => remove(s)}><Trash2 className="h-4 w-4" /></Button>}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Cadastro */}
      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="max-w-5xl max-h-[92vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{form?.id ? "Editar avaliação" : "Nova avaliação psicossocial"}</DialogTitle><DialogDescription>Escolha um questionário pronto ou monte o seu. Cada pergunta pertence a um fator, que aparece no resultado.</DialogDescription></DialogHeader>
          {form && (
            <div className="space-y-4">
              <div className="grid gap-3 md:grid-cols-3">
                <div className="space-y-1"><Label>Empresa</Label>
                  <Select value={form.company_id} onValueChange={(v) => setForm({ ...form, company_id: v, sector_ids: [], previous_id: "" })} disabled={form.locked}>
                    <SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.trade_name || c.name}</SelectItem>)}</SelectContent>
                  </Select></div>
                <div className="space-y-1 md:col-span-2"><Label>Nome</Label><Input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
                <div className="space-y-1"><Label>Questionário</Label>
                  <Select value={form.instrument} onValueChange={(v) => pickInstrument(v as Instrument)} disabled={form.locked}>
                    <SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{(Object.keys(INSTRUMENTS) as Instrument[]).map((k) => <SelectItem key={k} value={k}>{INSTRUMENTS[k]}</SelectItem>)}</SelectContent>
                  </Select></div>
                <div className="space-y-1"><Label>Encerra em (opcional)</Label><Input type="date" value={form.closes_on} onChange={(e) => setForm({ ...form, closes_on: e.target.value })} /></div>
                <div className="space-y-1"><Label>Mínimo de respostas por setor</Label><Input type="number" min={3} max={50} value={form.min_group} onChange={(e) => setForm({ ...form, min_group: e.target.value })} />
                  <p className="text-xs text-muted-foreground">Setor com menos respostas não aparece no resultado, para ninguém ser identificado.</p></div>
                <div className="space-y-1 md:col-span-3"><Label>Texto de abertura</Label><Textarea rows={2} value={form.intro} onChange={(e) => setForm({ ...form, intro: e.target.value })} /></div>
                <div className="space-y-1 md:col-span-2"><Label>Setores que participam (nenhum marcado: todos)</Label>
                  <div className="flex flex-wrap gap-3 rounded-md border p-2 min-h-10">
                    {formSectors.length === 0 && <span className="text-sm text-muted-foreground">A empresa não tem setores cadastrados.</span>}
                    {formSectors.map((x) => (
                      <label key={x.id} className="flex items-center gap-2 text-sm"><Checkbox checked={form.sector_ids.includes(x.id)} onCheckedChange={(c) => setForm({ ...form, sector_ids: c ? [...form.sector_ids, x.id] : form.sector_ids.filter((y) => y !== x.id) })} />{x.name}</label>
                    ))}
                  </div></div>
                <div className="space-y-1"><Label>Comparar com</Label>
                  <Select value={form.previous_id || "none"} onValueChange={(v) => setForm({ ...form, previous_id: v === "none" ? "" : v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="none">Nenhuma</SelectItem>{prevOf.map((x) => <SelectItem key={x.id} value={x.id}>{x.title}</SelectItem>)}</SelectContent>
                  </Select></div>
              </div>
              <div className="flex items-center justify-between">
                <h3 className="font-medium">Perguntas ({form.questions.length}) · fatores: {dims.length}</h3>
                {!form.locked && <Button size="sm" variant="outline" onClick={() => setForm({ ...form, questions: [...form.questions, newQ()] })}><Plus className="h-4 w-4 mr-1" />Pergunta</Button>}
              </div>
              {form.locked && <p className="text-sm text-muted-foreground">A avaliação já tem respostas: as perguntas não mudam. Para mudar, faça uma nova avaliação.</p>}
              <p className="text-xs text-muted-foreground">Resposta de 1 (Nunca) a 5 (Sempre). Marque <b>"Sempre" é bom</b> nas perguntas positivas, como "A chefia ajuda você?". O peso (0,5 a 3) dá mais importância à pergunta no fator.</p>
              <datalist id="psy-dims">{dims.map((d) => <option key={d} value={d} />)}</datalist>
              <div className="space-y-2">
                {form.questions.map((q, k) => (
                  <div key={q.id} className="grid gap-2 md:grid-cols-[2rem_12rem_1fr_7rem_5rem_2rem] items-center">
                    <span className="text-xs text-muted-foreground">{k + 1}</span>
                    <Input list="psy-dims" placeholder="Fator" aria-label={`Fator da pergunta ${k + 1}`} value={q.dimension} disabled={form.locked} onChange={(e) => setQ(k, { dimension: e.target.value })} />
                    <Input placeholder="Pergunta" aria-label={`Pergunta ${k + 1}`} value={q.text} disabled={form.locked} onChange={(e) => setQ(k, { text: e.target.value })} />
                    <label className="flex items-center gap-2 text-xs"><Checkbox checked={q.reverse} disabled={form.locked} onCheckedChange={(c) => setQ(k, { reverse: !!c })} />"Sempre" é bom</label>
                    <Input type="number" step={0.5} min={0.5} max={3} aria-label={`Peso da pergunta ${k + 1}`} value={q.weight} disabled={form.locked} onChange={(e) => setQ(k, { weight: Number(e.target.value) || 1 })} />
                    {!form.locked ? <Button size="icon" variant="ghost" aria-label="Remover pergunta" onClick={() => setForm({ ...form, questions: form.questions.filter((_, i) => i !== k) })}><X className="h-4 w-4" /></Button> : <span />}
                  </div>
                ))}
              </div>
            </div>
          )}
          <DialogFooter><Button variant="outline" onClick={() => setForm(null)}>Cancelar</Button><Button onClick={save} disabled={busy === "save"}>{busy === "save" && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvar</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Divulgação */}
      <Dialog open={!!share} onOpenChange={(o) => !o && setShare(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Divulgar · {share?.s.title}</DialogTitle><DialogDescription>Envie o convite aos funcionários ou imprima o cartaz com o QR Code. O link não identifica quem responde.</DialogDescription></DialogHeader>
          {share && (
            <div className="space-y-3">
              <img src={share.qr} alt="QR Code da pesquisa" className="mx-auto w-48" />
              <div className="flex gap-2"><Input readOnly value={url(share.s)} onFocus={(e) => e.target.select()} /><Button size="icon" variant="outline" aria-label="Copiar link" onClick={() => { navigator.clipboard.writeText(url(share.s)); toast.success("Link copiado."); }}><Copy className="h-4 w-4" /></Button></div>
              <div className="grid grid-cols-3 gap-2">
                <Button variant="outline" onClick={() => invite(share.s, "whatsapp")} disabled={!!busy}>{busy === "inv-whatsapp" ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <MessageCircle className="h-4 w-4 mr-1" />}WhatsApp</Button>
                <Button variant="outline" onClick={() => invite(share.s, "email")} disabled={!!busy}>{busy === "inv-email" ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Mail className="h-4 w-4 mr-1" />}E-mail</Button>
                <Button variant="outline" onClick={() => invite(share.s, "sms")} disabled={!!busy}>{busy === "inv-sms" ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Smartphone className="h-4 w-4 mr-1" />}SMS</Button>
              </div>
              <p className="text-xs text-muted-foreground">O convite vai uma vez para cada funcionário ativo dos setores da avaliação, pelo canal conectado em Canais.</p>
              <div className="flex justify-between"><Button variant="outline" onClick={() => window.open(url(share.s), "_blank")}><Link2 className="h-4 w-4 mr-1" />Abrir</Button><Button onClick={printPoster}><FileText className="h-4 w-4 mr-1" />Cartaz</Button></div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Papel e planilha */}
      <Dialog open={!!paper} onOpenChange={(o) => !o && setPaper(null)}>
        <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Lançar respostas · {paper?.s.title}</DialogTitle><DialogDescription>Digite as folhas em papel, uma por vez, ou importe uma planilha. As respostas entram sem nome, como as do link.</DialogDescription></DialogHeader>
          {paper && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={async () => { const w = printWin(); if (w) printPaper(w, paper.s, companyName(paper.s.company_id), surveySectors(paper.s), await brand()); }}><FileText className="h-4 w-4 mr-1" />Imprimir questionário em branco</Button>
              </div>
              <div className="space-y-1"><Label>Setor marcado na folha</Label>
                <Select value={paper.sector || "none"} onValueChange={(v) => setPaper({ ...paper, sector: v === "none" ? "" : v })}>
                  <SelectTrigger className="max-w-xs"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="none">Não informado</SelectItem>{surveySectors(paper.s).map((x) => <SelectItem key={x.id} value={x.id}>{x.name}</SelectItem>)}</SelectContent>
                </Select></div>
              <div className="space-y-2">
                {paper.s.questions.map((q, k) => (
                  <div key={q.id} className="rounded-md border p-2">
                    <p className="text-sm mb-1">{k + 1}. {q.text}</p>
                    <div className="flex flex-wrap gap-1" role="radiogroup" aria-label={`Resposta da pergunta ${k + 1}`}>
                      {SCALE.map((label, i) => (
                        <Button key={label} size="sm" role="radio" aria-checked={paper.answers[q.id] === i + 1} variant={paper.answers[q.id] === i + 1 ? "default" : "outline"} onClick={() => setPaper({ ...paper, answers: { ...paper.answers, [q.id]: i + 1 } })}>{i + 1} {label}</Button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => addPaper(false)} disabled={!!busy}>Gravar e fechar</Button><Button onClick={() => addPaper(true)} disabled={!!busy}>{busy === "paper" && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Gravar e próxima folha</Button></div>
              <div className="border-t pt-3 space-y-2">
                <Label>Importar planilha (CSV)</Label>
                <p className="text-xs text-muted-foreground">Uma linha por questionário. Colunas: <b>setor</b> (nome) e uma coluna por pergunta, com o código ({paper.s.questions.slice(0, 3).map((q) => q.id).join(", ")}...) ou o número (1, 2, 3...), com respostas de 1 a 5.</p>
                <Input type="file" accept=".csv,text/csv" onChange={(e) => readFile(e.target.files?.[0])} />
                {paper.sheet && <Button onClick={importSheet} disabled={!!busy}>{busy === "sheet" ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <FileSpreadsheet className="h-4 w-4 mr-2" />}Importar {paper.sheet.trim().split(/\r?\n/).length - 1} linha(s)</Button>}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Resultado */}
      <Dialog open={!!view} onOpenChange={(o) => !o && setView(null)}>
        <DialogContent className="max-w-6xl max-h-[92vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Resultado · {view?.title}</DialogTitle>
            <DialogDescription>Nota de risco de 0 a 100 por fator (quanto maior, pior). Verde abaixo de 33,4; amarelo de 33,4 a 66,6; vermelho a partir de 66,7. As setas comparam com a avaliação anterior.</DialogDescription></DialogHeader>
          {view && (() => {
            const r = view.results;
            const d = r?.dimensions ?? [];
            return (
              <div className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={() => refresh(view)} disabled={!!busy}>{busy === "refresh" && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}Atualizar</Button>
                  <Button size="sm" onClick={() => toPgr(view)} disabled={!!busy || !r?.overall}>{busy === "pgr" && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}Levar ao PGR</Button>
                  <Button size="sm" variant="outline" onClick={() => analyze(view)} disabled={!!busy || !r?.overall}>{busy === "ai" ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Sparkles className="h-4 w-4 mr-1" />}Analisar com IA</Button>
                  <Button size="sm" variant="outline" onClick={async () => { const w = printWin(); if (w) printReport(w, view, companyName(view.company_id), await brand()); }}><FileText className="h-4 w-4 mr-1" />Relatório</Button>
                </div>
                <p className="text-sm text-muted-foreground">{r?.total ?? 0} resposta(s). Setor com menos de {r?.min_group ?? view.min_group} respostas fica oculto.{view.pgr_at ? ` Levada ao PGR em ${fmtDate(view.pgr_at)}.` : ""}</p>
                {!r?.overall ? <p className="text-sm">Ainda não há respostas suficientes para mostrar o resultado.</p> : (
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader><TableRow><TableHead>Setor</TableHead><TableHead className="text-center">Respostas</TableHead>{d.map((x) => <TableHead key={x} className="text-center text-xs min-w-24">{x}</TableHead>)}</TableRow></TableHeader>
                      <TableBody>
                        <TableRow className="font-medium"><TableCell>Empresa toda</TableCell><TableCell className="text-center">{r.total}</TableCell>{d.map((x) => <Cell key={x} v={r.overall?.[x]} prev={r.previous?.[x]} />)}</TableRow>
                        {r.previous && <TableRow className="text-muted-foreground"><TableCell>Avaliação anterior</TableCell><TableCell />{d.map((x) => <Cell key={x} v={r.previous?.[x]} />)}</TableRow>}
                        {r.sectors.map((x) => (
                          <TableRow key={x.sector_id ?? "-"}><TableCell>{x.name}</TableCell><TableCell className="text-center">{x.n}</TableCell>
                            {x.hidden ? <TableCell colSpan={d.length} className="text-xs text-muted-foreground">Poucas respostas: oculto para preservar o anonimato</TableCell> : d.map((k) => <Cell key={k} v={x.scores?.[k]} />)}
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
                {view.ai_summary && <Card><CardContent className="pt-4"><h4 className="font-medium mb-2 flex items-center gap-2"><Sparkles className="h-4 w-4" />Análise</h4><p className="text-sm whitespace-pre-wrap">{view.ai_summary}</p></CardContent></Card>}
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
