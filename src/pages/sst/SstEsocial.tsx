/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho › eSocial: eventos de SST (S-2210 CAT, S-2220 ASO, S-2221 toxicológico, S-2240 riscos
 * e S-3000 exclusão) gerados do que já está no sistema, conferidos com o leiaute oficial, assinados com o
 * certificado A1, enviados em lotes, com recibo, retificação, link do contador e assinatura de PDF.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { fmtDate } from "@/lib/sst";
import { ASO_KINDS } from "@/lib/sst-pcmso";
import { ACCIDENT_KINDS, fmtWhen } from "@/lib/sst-leaves";
import {
  COUNCILS, ENVIRONMENTS, EVENTS, LATERALITY, PLACE_TYPES, STATUS, TABLES_URL, download, emptyCat, fromBase64, toBase64,
  type CatData, type EsocialEvent, type EsocialPending, type EsocialStatusInfo,
} from "@/lib/sst-esocial";
import { toast } from "sonner";
import { AlertTriangle, Copy, Download, ExternalLink, FileCheck2, FileSignature, KeyRound, Link2, Loader2, Pencil, RefreshCw, RotateCcw, Send, Trash2, Upload, X } from "lucide-react";

type Company = { id: string; name: string; trade_name: string | null; esocial_key: string | null };
type Employee = { id: string; name: string; company_id: string; registration: string | null };

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.functions.invoke("sst-esocial", { body });
  if (error) throw error;
  return data as T;
}
const msg = (e: unknown) => (e as Error)?.message || "Não foi possível concluir.";

export default function SstEsocialPage() {
  const { effectiveTenantId } = useAuth();
  const tenant = effectiveTenantId ?? "";
  const [info, setInfo] = useState<EsocialStatusInfo | null>(null);
  const [denied, setDenied] = useState(false);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [fresh, setFresh] = useState<Record<string, string>>({}); // link do contador: só na hora de criar
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [events, setEvents] = useState<EsocialEvent[]>([]);
  const [pending, setPending] = useState<EsocialPending | null>(null);
  const [company, setCompany] = useState("all");
  const [sel, setSel] = useState<string[]>([]);
  const [busy, setBusy] = useState("");
  const [loading, setLoading] = useState(true);
  const [certOpen, setCertOpen] = useState(false);
  const [cert, setCert] = useState<{ file: File | null; password: string }>({ file: null, password: "" });
  const [cat, setCat] = useState<{ ev: EsocialEvent | null; sourceId: string; d: CatData } | null>(null);
  const [tox, setTox] = useState<Record<string, string> | null>(null);
  const [errors, setErrors] = useState<EsocialEvent | null>(null);
  const [period, setPeriod] = useState({ from: "", to: "" });

  const load = useCallback(async () => {
    if (!tenant) return;
    try {
      const st = await call<EsocialStatusInfo>({ action: "status", tenant_id: tenant });
      setInfo(st);
    } catch { setDenied(true); setLoading(false); return; }
    const comp = company === "all" ? null : company;
    const [c, e, v, p] = await Promise.all([
      db.from("sst_companies").select("id, name, trade_name, esocial_key").eq("tenant_id", tenant).eq("is_active", true).order("name"),
      db.from("sst_employees").select("id, name, company_id, registration").eq("tenant_id", tenant).order("name"),
      (comp ? db.from("sst_esocial_events").select("*").eq("tenant_id", tenant).eq("company_id", comp) : db.from("sst_esocial_events").select("*").eq("tenant_id", tenant)).order("created_at", { ascending: false }).limit(500),
      call<EsocialPending>({ action: "pending", tenant_id: tenant, company_id: comp }).catch(() => null),
    ]);
    setCompanies((c.data as Company[]) || []);
    setEmployees((e.data as Employee[]) || []);
    setEvents(((v.data as any[]) || []).map((x) => ({ ...x, data: typeof x.data === "string" ? JSON.parse(x.data) : x.data, errors: typeof x.errors === "string" ? JSON.parse(x.errors) : x.errors })));
    setPending(p);
    setSel([]);
    setLoading(false);
  }, [tenant, company]);
  useEffect(() => { load(); }, [load]);

  const empName = useCallback((id: string | null) => employees.find((x) => x.id === id)?.name ?? "", [employees]);
  const companyName = (id: string) => { const c = companies.find((x) => x.id === id); return c ? c.trade_name || c.name : ""; };
  const ready = useMemo(() => events.filter((e) => e.status === "ready"), [events]);
  const waiting = events.filter((e) => e.status === "sent").length;

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try { await fn(); } catch (e) { toast.error(msg(e)); } finally { setBusy(""); }
  };

  const generate = (event: string, sourceId: string, quiet = false) => run("gen" + sourceId, async () => {
    const { event: ev } = await call<{ event: EsocialEvent }>({ action: "generate", tenant_id: tenant, event, source_id: sourceId });
    if (!quiet) {
      if (ev.status === "error") { toast.warning("Evento gerado, mas falta informação. Veja o que corrigir na fila."); }
      else toast.success(`${event} pronto para enviar.`);
    }
    await load();
  });

  const generateAll = (kind: "asos" | "exposures") => run("all-" + kind, async () => {
    const list = kind === "asos" ? (pending?.asos ?? []).map((a) => ["S-2220", a.id]) : (pending?.exposures ?? []).map((x) => ["S-2240", x.employee_id]);
    let ok = 0, bad = 0;
    for (const [event, id] of list) {
      try { const { event: ev } = await call<{ event: EsocialEvent }>({ action: "generate", tenant_id: tenant, event, source_id: id }); if (ev.status === "ready") ok++; else bad++; }
      catch { bad++; }
    }
    toast[bad ? "warning" : "success"](`${ok} evento(s) pronto(s)${bad ? `, ${bad} com informação faltando` : ""}.`);
    await load();
  });

  const send = (ids: string[]) => run("send", async () => {
    const r = await call<{ sent: number; rejected: number }>({ action: "send", tenant_id: tenant, ids });
    toast[r.rejected ? "warning" : "success"](`${r.sent} evento(s) enviado(s)${r.rejected ? `, ${r.rejected} recusado(s) na entrada` : ""}. O retorno chega em alguns minutos.`);
    await load();
  });

  const check = () => run("check", async () => {
    const r = await call<{ accepted: number; rejected: number; waiting: number }>({ action: "check", tenant_id: tenant });
    toast.success(`${r.accepted} aceito(s), ${r.rejected} recusado(s), ${r.waiting} ainda em processamento.`);
    await load();
  });

  const act = (action: "retify" | "exclude" | "delete", ev: EsocialEvent) => {
    const q = { retify: "Gerar a retificação deste evento com os dados atuais?", exclude: "Gerar o S-3000 para excluir este evento no eSocial?", delete: "Apagar este evento da fila?" }[action];
    if (!window.confirm(q)) return;
    run(action + ev.id, async () => {
      await call({ action, id: ev.id });
      toast.success(action === "delete" ? "Evento apagado." : "Evento gerado na fila.");
      await load();
    });
  };

  const xml = (ev: EsocialEvent) => run("xml" + ev.id, async () => {
    const r = await call<{ name: string; xml: string }>({ action: "xml", id: ev.id });
    download(r.name, r.xml, "application/xml");
  });

  const openCat = (ev: EsocialEvent | null, sourceId: string) => {
    const d = { ...emptyCat(), ...Object.fromEntries(Object.entries(ev?.data ?? {}).map(([k, v]) => [k, v == null ? "" : String(v)])) } as CatData;
    setCat({ ev, sourceId, d });
  };
  const lookupZip = async () => {
    const cep = (cat?.d.zip ?? "").replace(/\D/g, "");
    if (cep.length !== 8) return;
    try {
      const j = await (await fetch(`https://viacep.com.br/ws/${cep}/json/`)).json();
      if (!j.erro) setCat((c) => c && ({ ...c, d: { ...c.d, ibge: j.ibge || c.d.ibge, uf: j.uf || c.d.uf, street: c.d.street || j.logradouro, district: c.d.district || j.bairro } }));
    } catch { /* sem internet: digita o código */ }
  };
  const saveCat = () => cat && run("cat", async () => {
    const r = cat.ev
      ? await call<{ event: EsocialEvent }>({ action: "rebuild", id: cat.ev.id, data: cat.d })
      : await call<{ event: EsocialEvent }>({ action: "generate", tenant_id: tenant, event: "S-2210", source_id: cat.sourceId, data: cat.d });
    if (r.event.status === "error") { toast.warning("Ainda falta informação."); setErrors(r.event); }
    else { toast.success("CAT pronta para enviar."); setCat(null); }
    await load();
  });

  const saveTox = () => tox && run("tox", async () => {
    const r = await call<{ event: EsocialEvent }>({ action: "generate", tenant_id: tenant, event: "S-2221", data: tox });
    if (r.event.status === "error") { setErrors(r.event); toast.warning("Ainda falta informação."); } else { toast.success("Exame toxicológico pronto para enviar."); setTox(null); }
    await load();
  });

  const saveCert = () => run("cert", async () => {
    if (!cert.file) { toast.error("Escolha o arquivo .pfx."); return; }
    const st = await call<EsocialStatusInfo>({ action: "certificate", tenant_id: tenant, file: await toBase64(cert.file), password: cert.password });
    setInfo(st); setCertOpen(false); setCert({ file: null, password: "" });
    toast.success("Certificado guardado.");
  });

  const setEnv = (v: string) => run("env", async () => {
    if (v === "1" && !window.confirm("Enviar para a PRODUÇÃO do eSocial? Os eventos passam a valer oficialmente.")) return;
    setInfo(await call<EsocialStatusInfo>({ action: "environment", tenant_id: tenant, environment: Number(v) }));
  });

  const accountant = (c: Company, revoke = false) => run("key" + c.id, async () => {
    if (revoke && !window.confirm("Desativar o link do contador? O link atual para de funcionar.")) return;
    const { key } = await call<{ key: string | null }>({ action: "accountant_key", tenant_id: tenant, company_id: c.id, revoke });
    setFresh((f) => ({ ...f, [c.id]: key || "" }));
    if (key) { await navigator.clipboard?.writeText(`${window.location.origin}/contador/esocial/${key}`).catch(() => undefined); toast.success("Link criado e copiado."); }
    await load();
  });

  const exportZip = (c: Company) => run("zip" + c.id, async () => {
    const r = await call<{ name: string; base64: string; count: number }>({ action: "export", tenant_id: tenant, company_id: c.id, from: period.from || null, to: period.to || null });
    download(`esocial-sst-${(c.trade_name || c.name).replace(/\W+/g, "-").toLowerCase()}.zip`, fromBase64(r.base64), "application/zip");
    toast.success(`${r.count} XML no arquivo.`);
  });

  const signFile = async (file: File | undefined) => {
    if (!file) return;
    await run("sign", async () => {
      const r = await call<{ base64: string; holder: string }>({ action: "sign_file", tenant_id: tenant, file: await toBase64(file) });
      download(`${file.name}.p7s`, fromBase64(r.base64), "application/pkcs7-signature");
      toast.success(`Assinado por ${r.holder}. Guarde o .p7s junto com o arquivo.`);
    });
  };

  const setC = (k: keyof CatData, v: string) => setCat((c) => c && ({ ...c, d: { ...c.d, [k]: v } }));
  const field = (k: keyof CatData, label: string, props: Record<string, unknown> = {}) => (
    <div className="space-y-1"><Label htmlFor={`cat-${k}`}>{label}</Label><Input id={`cat-${k}`} value={cat?.d[k] ?? ""} onChange={(e) => setC(k, e.target.value)} {...props} /></div>
  );
  const pick = (k: keyof CatData, label: string, opts: Record<string, string>) => (
    <div className="space-y-1"><Label>{label}</Label>
      <Select value={cat?.d[k] ?? ""} onValueChange={(v) => setC(k, v)}><SelectTrigger aria-label={label}><SelectValue /></SelectTrigger>
        <SelectContent>{Object.entries(opts).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select></div>
  );

  return (
    <AppLayout>
      <div className="p-4 md:p-8 space-y-6 max-w-7xl mx-auto">
        <PageHeader icon={FileCheck2} title="eSocial (SST)" description="CAT, ASO, exame toxicológico e condições ambientais gerados do que já está no sistema, conferidos com o leiaute oficial e enviados com o seu certificado."
          actions={info ? (
            <div className="flex flex-wrap gap-2">
              <Select value={String(info.environment)} onValueChange={setEnv}><SelectTrigger className="w-60" aria-label="Ambiente"><SelectValue /></SelectTrigger>
                <SelectContent>{Object.entries(ENVIRONMENTS).map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select>
              <Button variant="outline" onClick={() => setCertOpen(true)}><KeyRound className="h-4 w-4 mr-2" />Certificado</Button>
            </div>
          ) : undefined} />
        {loading ? <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" /></div> : denied ? (
          <Card><CardContent className="py-10 text-center text-muted-foreground">Só administradores e gerentes usam o eSocial.</CardContent></Card>
        ) : (
          <>
            {!info?.certificate && (
              <Card className="border-amber-300 bg-amber-50 dark:bg-amber-950/30"><CardContent className="py-4 flex flex-wrap items-center gap-3 text-sm">
                <AlertTriangle className="h-5 w-5 text-amber-600" />
                <span className="flex-1">Para enviar ao eSocial e assinar arquivos, envie o certificado digital A1 (e-CNPJ da empresa ou do escritório com procuração eletrônica). Sem ele, os XML podem ser baixados para o contador transmitir.</span>
                <Button size="sm" onClick={() => setCertOpen(true)}><Upload className="h-4 w-4 mr-1" />Enviar certificado</Button>
              </CardContent></Card>
            )}
            <div className="flex flex-wrap items-center gap-3">
              <Select value={company} onValueChange={setCompany}><SelectTrigger className="w-72" aria-label="Empresa"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="all">Todas as empresas</SelectItem>{companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.trade_name || c.name}</SelectItem>)}</SelectContent></Select>
              <Badge variant="outline">{ready.length} pronto(s)</Badge>
              <Badge variant="secondary">{waiting} aguardando retorno</Badge>
              {!!info?.counts.error && <Badge variant="destructive">{info.counts.error} com informação faltando</Badge>}
            </div>
            <Tabs defaultValue="pending">
              <TabsList className="flex-wrap h-auto">
                <TabsTrigger value="pending">Pendências</TabsTrigger>
                <TabsTrigger value="queue">Fila e recibos</TabsTrigger>
                <TabsTrigger value="accountant">Contador</TabsTrigger>
                <TabsTrigger value="sign">Assinar arquivo</TabsTrigger>
              </TabsList>

              <TabsContent value="pending" className="space-y-4">
                <Card>
                  <CardHeader className="flex-row items-center justify-between space-y-0"><div><CardTitle className="text-base">ASO emitidos (S-2220)</CardTitle><CardDescription>Cada ASO vira um evento com os exames e o médico.</CardDescription></div>
                    {!!pending?.asos.length && <Button size="sm" onClick={() => generateAll("asos")} disabled={!!busy}>{busy === "all-asos" && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}Gerar todos</Button>}</CardHeader>
                  <CardContent className="p-0"><Table><TableBody>
                    {!pending?.asos.length && <TableRow><TableCell className="text-center text-muted-foreground py-6">Nenhum ASO pendente.</TableCell></TableRow>}
                    {pending?.asos.map((a) => (
                      <TableRow key={a.id}><TableCell>{empName(a.employee_id)}<div className="text-xs text-muted-foreground">{companyName(a.company_id)}</div></TableCell><TableCell>{ASO_KINDS[a.kind as keyof typeof ASO_KINDS] ?? a.kind}</TableCell><TableCell>{fmtDate(a.exam_date)}</TableCell>
                        <TableCell className="text-right"><Button size="sm" variant="outline" onClick={() => generate("S-2220", a.id)} disabled={!!busy}>{busy === "gen" + a.id && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}Gerar</Button></TableCell></TableRow>
                    ))}
                  </TableBody></Table></CardContent>
                </Card>
                <Card>
                  <CardHeader><CardTitle className="text-base">CATs emitidas (S-2210)</CardTitle><CardDescription>A CAT pede os códigos das tabelas do eSocial e os dados do atendimento médico. Prazo: 1º dia útil após o acidente; óbito, imediatamente.</CardDescription></CardHeader>
                  <CardContent className="p-0"><Table><TableBody>
                    {!pending?.cats.length && <TableRow><TableCell className="text-center text-muted-foreground py-6">Nenhuma CAT pendente.</TableCell></TableRow>}
                    {pending?.cats.map((a) => (
                      <TableRow key={a.id}><TableCell>{empName(a.employee_id)}<div className="text-xs text-muted-foreground">{companyName(a.company_id)}</div></TableCell><TableCell>{ACCIDENT_KINDS[a.kind as keyof typeof ACCIDENT_KINDS] ?? a.kind}</TableCell><TableCell>{fmtWhen(a.occurred_at)}</TableCell>
                        <TableCell className="text-right"><Button size="sm" variant="outline" onClick={() => openCat(null, a.id)}><Pencil className="h-4 w-4 mr-1" />Preencher</Button></TableCell></TableRow>
                    ))}
                  </TableBody></Table></CardContent>
                </Card>
                <Card>
                  <CardHeader className="flex-row items-center justify-between space-y-0"><div><CardTitle className="text-base">Condições ambientais (S-2240)</CardTitle><CardDescription>Funcionários sem envio ou com riscos, setor, cargo ou EPI alterados desde o último envio.</CardDescription></div>
                    {!!pending?.exposures.length && <Button size="sm" onClick={() => generateAll("exposures")} disabled={!!busy}>{busy === "all-exposures" && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}Gerar todos</Button>}</CardHeader>
                  <CardContent className="p-0"><Table><TableBody>
                    {!pending?.exposures.length && <TableRow><TableCell className="text-center text-muted-foreground py-6">Todos em dia.</TableCell></TableRow>}
                    {pending?.exposures.slice(0, 200).map((x) => (
                      <TableRow key={x.employee_id}><TableCell>{x.name}<div className="text-xs text-muted-foreground">{companyName(x.company_id)}</div></TableCell><TableCell>{x.changed ? <Badge variant="secondary">Mudou</Badge> : <Badge variant="outline">Primeiro envio</Badge>}</TableCell>
                        <TableCell className="text-right"><Button size="sm" variant="outline" onClick={() => generate("S-2240", x.employee_id)} disabled={!!busy}>{busy === "gen" + x.employee_id && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}Gerar</Button></TableCell></TableRow>
                    ))}
                  </TableBody></Table></CardContent>
                </Card>
                <Button variant="outline" onClick={() => setTox({ employee_id: "", exam_date: "", lab_cnpj: "", exam_code: "", doctor_name: "", doctor_crm: "", doctor_uf: "" })}>Exame toxicológico (S-2221)</Button>
              </TabsContent>

              <TabsContent value="queue">
                <Card>
                  <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
                    <CardDescription>Enviados no ambiente: {ENVIRONMENTS[(info?.environment ?? 2) as 1 | 2]}. O retorno é consultado sozinho a cada 10 minutos.</CardDescription>
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" onClick={check} disabled={!!busy || !waiting}>{busy === "check" ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <RefreshCw className="h-4 w-4 mr-1" />}Consultar retorno</Button>
                      <Button size="sm" onClick={() => send(sel.length ? sel : ready.map((e) => e.id))} disabled={!!busy || !ready.length || !info?.certificate}>{busy === "send" ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Send className="h-4 w-4 mr-1" />}{sel.length ? `Enviar ${sel.length}` : "Enviar prontos"}</Button>
                    </div>
                  </CardHeader>
                  <CardContent className="p-0 overflow-x-auto">
                    <Table>
                      <TableHeader><TableRow><TableHead className="w-8" /><TableHead>Evento</TableHead><TableHead>Funcionário</TableHead><TableHead>Situação</TableHead><TableHead>Recibo</TableHead><TableHead className="text-right">Ações</TableHead></TableRow></TableHeader>
                      <TableBody>
                        {!events.length && <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-10">Nenhum evento ainda. Gere pela aba <b>Pendências</b>.</TableCell></TableRow>}
                        {events.map((e) => (
                          <TableRow key={e.id}>
                            <TableCell>{e.status === "ready" && <Checkbox aria-label="Selecionar" checked={sel.includes(e.id)} onCheckedChange={(v) => setSel((s) => (v ? [...s, e.id] : s.filter((x) => x !== e.id)))} />}</TableCell>
                            <TableCell><div className="font-medium">{e.event}{e.ind_retif === 2 ? " (retificação)" : ""}</div><div className="text-xs text-muted-foreground">{EVENTS[e.event]} · {companyName(e.company_id)}</div></TableCell>
                            <TableCell>{empName(e.employee_id)}</TableCell>
                            <TableCell>
                              <Badge variant={STATUS[e.status].variant} className="whitespace-nowrap">{STATUS[e.status].label}</Badge>
                              {!!e.errors?.length && <button type="button" className="block text-xs text-destructive underline mt-1" onClick={() => setErrors(e)}>Ver {e.errors.length} mensagem(ns)</button>}
                            </TableCell>
                            <TableCell className="text-xs font-mono">{e.receipt ?? (e.sent_at ? `enviado ${fmtWhen(e.sent_at)}` : "")}</TableCell>
                            <TableCell className="text-right">
                              <div className="flex flex-wrap justify-end gap-1">
                                {e.event === "S-2210" && ["error", "ready", "rejected"].includes(e.status) && <Button size="sm" variant="outline" onClick={() => openCat(e, e.source_id ?? "")}><Pencil className="h-4 w-4 mr-1" />Completar</Button>}
                                {e.event !== "S-2210" && ["error", "rejected"].includes(e.status) && <Button size="sm" variant="outline" onClick={() => run("rb" + e.id, async () => { const r = await call<{ event: EsocialEvent }>({ action: "rebuild", id: e.id }); toast[r.event.status === "ready" ? "success" : "warning"](r.event.status === "ready" ? "Pronto para enviar." : "Ainda falta informação."); await load(); })} disabled={!!busy}><RefreshCw className="h-4 w-4 mr-1" />Refazer</Button>}
                                {e.status === "accepted" && e.event !== "S-3000" && <Button size="sm" variant="outline" onClick={() => act("retify", e)} disabled={!!busy}><RotateCcw className="h-4 w-4 mr-1" />Retificar</Button>}
                                {e.status === "accepted" && e.event !== "S-3000" && <Button size="sm" variant="ghost" onClick={() => act("exclude", e)} disabled={!!busy}><X className="h-4 w-4 mr-1" />Excluir</Button>}
                                <Button size="icon" variant="ghost" aria-label="Baixar XML" onClick={() => xml(e)} disabled={!!busy}><Download className="h-4 w-4" /></Button>
                                {["ready", "error", "rejected"].includes(e.status) && <Button size="icon" variant="ghost" aria-label="Apagar" onClick={() => act("delete", e)}><Trash2 className="h-4 w-4" /></Button>}
                              </div>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="accountant">
                <Card>
                  <CardHeader><CardTitle className="text-base">Contador</CardTitle><CardDescription>Um link de leitura por empresa: o contador vê os eventos enviados com recibo e baixa os XML, sem senha. Ou baixe tudo em ZIP.</CardDescription></CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex flex-wrap items-end gap-3">
                      <div className="space-y-1"><Label htmlFor="zip-from">ZIP de</Label><Input id="zip-from" type="date" value={period.from} onChange={(e) => setPeriod((p) => ({ ...p, from: e.target.value }))} /></div>
                      <div className="space-y-1"><Label htmlFor="zip-to">até</Label><Input id="zip-to" type="date" value={period.to} onChange={(e) => setPeriod((p) => ({ ...p, to: e.target.value }))} /></div>
                    </div>
                    <Table><TableBody>
                      {companies.filter((c) => company === "all" || c.id === company).map((c) => (
                        <TableRow key={c.id}>
                          <TableCell className="font-medium">{c.trade_name || c.name}</TableCell>
                          <TableCell className="text-xs">{fresh[c.id] ? <span className="font-mono break-all">{`${window.location.origin}/contador/esocial/${fresh[c.id]}`}</span> : c.esocial_key ? <span className="text-muted-foreground">Link ativo</span> : <span className="text-muted-foreground">Sem link</span>}</TableCell>
                          <TableCell className="text-right"><div className="flex flex-wrap justify-end gap-1">
                            {c.esocial_key ? <>
                              {fresh[c.id]
                                ? <Button size="sm" variant="outline" onClick={() => { navigator.clipboard?.writeText(`${window.location.origin}/contador/esocial/${fresh[c.id]}`); toast.success("Link copiado."); }}><Copy className="h-4 w-4 mr-1" />Copiar</Button>
                                : <Button size="sm" variant="outline" onClick={() => accountant(c)} disabled={!!busy}><Link2 className="h-4 w-4 mr-1" />Novo link</Button>}
                              <Button size="sm" variant="ghost" onClick={() => accountant(c, true)} disabled={!!busy}>Desativar</Button>
                            </> : <Button size="sm" variant="outline" onClick={() => accountant(c)} disabled={!!busy}><Link2 className="h-4 w-4 mr-1" />Criar link</Button>}
                            <Button size="sm" variant="outline" onClick={() => exportZip(c)} disabled={!!busy}>{busy === "zip" + c.id ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Download className="h-4 w-4 mr-1" />}ZIP</Button>
                          </div></TableCell>
                        </TableRow>
                      ))}
                    </TableBody></Table>
                  </CardContent>
                </Card>
              </TabsContent>

              <TabsContent value="sign">
                <Card>
                  <CardHeader><CardTitle className="text-base">Assinar arquivo com o certificado (ICP-Brasil)</CardTitle><CardDescription>Escolha o PDF do laudo, PGR ou PCMSO. Você recebe a assinatura digital (.p7s) para guardar e enviar junto com o arquivo. A conferência pode ser feita no validador oficial do ITI.</CardDescription></CardHeader>
                  <CardContent className="flex flex-wrap items-center gap-3">
                    <Label htmlFor="sign-file" className="sr-only">Arquivo</Label>
                    <Input id="sign-file" type="file" className="max-w-sm" disabled={!info?.certificate || !!busy} onChange={(e) => { signFile(e.target.files?.[0]); e.target.value = ""; }} />
                    {busy === "sign" && <Loader2 className="h-4 w-4 animate-spin" />}
                    {!info?.certificate && <span className="text-sm text-muted-foreground">Envie o certificado primeiro.</span>}
                    <FileSignature className="h-5 w-5 text-muted-foreground" />
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          </>
        )}
      </div>

      <Dialog open={certOpen} onOpenChange={setCertOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Certificado digital A1</DialogTitle><DialogDescription>O arquivo e a senha ficam guardados criptografados e nunca voltam para a tela.</DialogDescription></DialogHeader>
          {info?.certificate && <p className="text-sm">Atual: <b>{info.certificate.holder}</b> ({info.certificate.document}), válido até {fmtDate(info.certificate.valid_to)}.</p>}
          <div className="space-y-3">
            <div className="space-y-1"><Label htmlFor="pfx">Arquivo (.pfx ou .p12)</Label><Input id="pfx" type="file" accept=".pfx,.p12" onChange={(e) => setCert((c) => ({ ...c, file: e.target.files?.[0] ?? null }))} /></div>
            <div className="space-y-1"><Label htmlFor="pfx-pass">Senha</Label><Input id="pfx-pass" type="password" autoComplete="off" value={cert.password} onChange={(e) => setCert((c) => ({ ...c, password: e.target.value }))} /></div>
          </div>
          <DialogFooter className="gap-2">
            {info?.certificate && <Button variant="ghost" onClick={() => window.confirm("Remover o certificado?") && run("rmcert", async () => { setInfo(await call({ action: "remove_certificate", tenant_id: tenant })); setCertOpen(false); })}>Remover</Button>}
            <Button onClick={saveCert} disabled={!!busy}>{busy === "cert" && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}Guardar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!cat} onOpenChange={(o) => !o && setCat(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>CAT no eSocial (S-2210)</DialogTitle>
            <DialogDescription>Data, hora, tipo, CID e descrição vêm do acidente. Os códigos estão nas <a className="underline inline-flex items-center gap-1" href={TABLES_URL} target="_blank" rel="noreferrer">tabelas oficiais do eSocial<ExternalLink className="h-3 w-3" /></a> (13 a 17).</DialogDescription></DialogHeader>
          <div className="grid sm:grid-cols-2 gap-3">
            {field("situation_code", "Situação geradora (tabela 15 ou 16)", { inputMode: "numeric", maxLength: 11, placeholder: "9 dígitos" })}
            {field("agent_code", "Agente causador (tabela 14 ou 15)", { inputMode: "numeric", maxLength: 11, placeholder: "9 dígitos" })}
            {field("body_part_code", "Parte do corpo atingida (tabela 13)", { inputMode: "numeric", maxLength: 11, placeholder: "9 dígitos" })}
            {pick("laterality", "Lado", LATERALITY)}
            {field("injury_code", "Natureza da lesão (tabela 17)", { inputMode: "numeric", maxLength: 11, placeholder: "9 dígitos" })}
            {field("hours_worked", "Horas trabalhadas antes do acidente", { placeholder: "HH:MM" })}
            {pick("place_type", "Local", PLACE_TYPES)}
            {field("zip", "CEP do local", { inputMode: "numeric", onBlur: lookupZip, placeholder: cat?.d.place_type === "1" ? "o da empresa, se vazio" : "" })}
            {field("street", "Endereço", { placeholder: cat?.d.place_type === "1" ? "o da empresa, se vazio" : "" })}
            {field("number", "Número")}
            {field("district", "Bairro")}
            {field("ibge", "Código IBGE do município", { inputMode: "numeric", maxLength: 7, placeholder: "preenche pelo CEP" })}
            {field("uf", "UF", { maxLength: 2 })}
            {cat?.d.place_type === "3" && field("third_cnpj", "CNPJ do estabelecimento de terceiros", { inputMode: "numeric" })}
            {field("care_date", "Data do atendimento", { type: "date" })}
            {field("care_time", "Hora do atendimento", { placeholder: "HH:MM" })}
            {field("treatment_days", "Dias de tratamento", { inputMode: "numeric" })}
            {pick("hospitalized", "Houve internação?", { N: "Não", S: "Sim" })}
            {field("diagnosis", "Diagnóstico provável")}
            {field("doctor_name", "Médico ou dentista do atendimento")}
            {pick("doctor_oc", "Conselho", COUNCILS)}
            {field("doctor_number", "Número no conselho")}
            {field("doctor_uf", "UF do conselho", { maxLength: 2 })}
            {pick("police", "Comunicado à polícia?", { N: "Não", S: "Sim" })}
            {field("last_day", "Último dia trabalhado", { type: "date" })}
            {field("death_date", "Data do óbito (se houve)", { type: "date" })}
            {field("origin_receipt", "Recibo da CAT de origem (reabertura ou óbito)")}
          </div>
          <DialogFooter><Button onClick={saveCat} disabled={!!busy}>{busy === "cat" && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}Gerar CAT</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!tox} onOpenChange={(o) => !o && setTox(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Exame toxicológico (S-2221)</DialogTitle><DialogDescription>Para motoristas profissionais com CNH C, D ou E. Os dados estão no laudo do laboratório.</DialogDescription></DialogHeader>
          {tox && <div className="grid sm:grid-cols-2 gap-3">
            <div className="space-y-1 sm:col-span-2"><Label>Funcionário</Label>
              <Select value={tox.employee_id} onValueChange={(v) => setTox({ ...tox, employee_id: v })}><SelectTrigger aria-label="Funcionário"><SelectValue placeholder="Escolha" /></SelectTrigger>
                <SelectContent>{employees.filter((x) => company === "all" || x.company_id === company).map((x) => <SelectItem key={x.id} value={x.id}>{x.name}</SelectItem>)}</SelectContent></Select></div>
            {([["exam_date", "Data do exame", "date"], ["lab_cnpj", "CNPJ do laboratório", "text"], ["exam_code", "Código do exame (ex.: AB123456789)", "text"], ["doctor_name", "Médico responsável", "text"], ["doctor_crm", "CRM", "text"], ["doctor_uf", "UF do CRM", "text"]] as const).map(([k, l, t]) => (
              <div key={k} className="space-y-1"><Label htmlFor={`tox-${k}`}>{l}</Label><Input id={`tox-${k}`} type={t} value={tox[k] ?? ""} onChange={(e) => setTox({ ...tox, [k]: e.target.value })} /></div>
            ))}
          </div>}
          <DialogFooter><Button onClick={saveTox} disabled={!!busy || !tox?.employee_id}>{busy === "tox" && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}Gerar</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!errors} onOpenChange={(o) => !o && setErrors(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{errors?.event}: o que corrigir</DialogTitle><DialogDescription>Corrija no cadastro indicado e clique em Refazer (ou Completar, na CAT).</DialogDescription></DialogHeader>
          <ul className="list-disc pl-5 space-y-1 text-sm">{errors?.errors?.map((m, i) => <li key={i}>{m}</li>)}</ul>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
