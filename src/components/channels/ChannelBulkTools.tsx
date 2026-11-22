/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Ferramentas de grupos e tarefas em massa do número conectado pela API BOB:
 * extrair membros de grupos para Contatos, conferir números, adicionar uma lista a um
 * grupo ou comunidade, mandar a mesma mensagem para vários números e criar vários grupos.
 * Quem executa é a própria API BOB (rotas /tools/* e /bulk/*): ela cuida do intervalo, da
 * pausa automática quando o WhatsApp limita o número e do relatório item a item.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { channelManage } from "@/components/tickets/ContactChannelMenu";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { AlertTriangle, Copy, Download, Loader2, Pause, Play, RefreshCw, Square, UserPlus } from "lucide-react";

type Group = { id: string; name: string; participants: number | null; is_community?: boolean };
type Kind = "group_add" | "send" | "group_create";
type Job = {
  id: string; kind: string; label?: string; status: string; intervalSeconds: number;
  total: number; done: number; failed: number; pending: number; lastError?: string; createdAt: number;
  items?: { target: string; status: string; detail?: string }[];
};

const KIND: Record<string, string> = { groupAdd: "Adicionar ao grupo", send: "Enviar mensagem", groupCreate: "Criar grupos" };
const STATUS: Record<string, string> = { running: "Rodando", paused: "Pausada", completed: "Concluída", cancelled: "Cancelada" };
const MIN_INTERVAL: Record<Kind, number> = { group_add: 10, send: 3, group_create: 30 };

const splitNumbers = (s: string) =>
  Array.from(new Set(s.split(/[\s,;]+/).map((p) => p.replace(/\D/g, "")).filter((p) => p.length >= 8 && p.length <= 15)));

export function ChannelBulkTools({ channelId, groups, loadGroups }: { channelId: string; groups: Group[] | null; loadGroups: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);

  // extração
  const [picked, setPicked] = useState<string[]>([]);
  const [excludeAdmins, setExcludeAdmins] = useState(false);
  const [tag, setTag] = useState("");
  const [extracted, setExtracted] = useState<{ total: number; created: number; updated: number; hidden: number; phones: string[] } | null>(null);

  // números
  const [numbers, setNumbers] = useState("");
  const [filter, setFilter] = useState<{ valid: string[]; invalid: string[] } | null>(null);

  // tarefa
  const [kind, setKind] = useState<Kind>("group_add");
  const [target, setTarget] = useState("");
  const [text, setText] = useState("");
  const [names, setNames] = useState("");
  const [interval, setIntervalSecs] = useState(20);
  const [invite, setInvite] = useState(true);
  const [label, setLabel] = useState("");

  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [job, setJob] = useState<Job | null>(null);

  const call = useCallback(async (action: string, args: Record<string, unknown> = {}, done?: string, silent = false) => {
    setBusy(action);
    const data = await channelManage({ action, channelId, args }, silent);
    setBusy(null);
    if (data && done) toast.success(done);
    return data ? (data.result ?? data) : null;
  }, [channelId]);

  const loadJobs = useCallback(async (silent = false) => {
    const r = await call("bulk_list", {}, undefined, silent);
    if (r) setJobs(r.jobs || []);
  }, [call]);

  useEffect(() => { loadJobs(true); }, [loadJobs]);

  // Enquanto houver tarefa rodando, atualiza a lista a cada 10 s
  const running = useMemo(() => !!jobs?.some((j) => j.status === "running"), [jobs]);
  useEffect(() => {
    if (!running) return;
    const t = window.setInterval(() => loadJobs(true), 10000);
    return () => window.clearInterval(t);
  }, [running, loadJobs]);

  const list = splitNumbers(numbers);
  const spin = (a: string) => busy === a && <Loader2 className="h-4 w-4 mr-2 animate-spin" />;

  const extract = async () => {
    setBusy("extract");
    const { data, error } = await db.functions.invoke("group-members-import", { body: { channel_id: channelId, groups: picked, exclude_admins: excludeAdmins, tag: tag.trim() } });
    setBusy(null);
    if (error || data?.success === false) { toast.error(error?.message || data?.error || "Não foi possível extrair."); return; }
    // Os telefones ficam prontos para conferir ou usar numa tarefa
    const phones: string[] = data.phones || [];
    setExtracted({ total: data.total, created: data.created, updated: data.updated, hidden: data.hidden, phones });
    if (phones.length) setNumbers(phones.join("\n"));
    toast.success(`${data.total} contatos salvos (${data.created} novos).`);
  };

  const start = async () => {
    const args: Record<string, unknown> = { kind, interval_seconds: interval, label: label.trim() };
    if (kind === "group_add") Object.assign(args, { group_id: target, numbers: list, invite_fallback: invite, invite_text: text.trim() });
    if (kind === "send") Object.assign(args, { numbers: list, text });
    if (kind === "group_create") Object.assign(args, { names: names.split("\n").map((n) => n.trim()).filter(Boolean), numbers: list });
    const r = await call("bulk_start", args, "Tarefa iniciada. A API BOB vai um item por vez.");
    if (r) loadJobs(true);
  };

  const control = async (id: string, op: "pause" | "resume" | "cancel") => {
    if (await call("bulk_control", { job_id: id, op }, op === "pause" ? "Tarefa pausada." : op === "resume" ? "Tarefa retomada." : "Tarefa cancelada.")) {
      loadJobs(true);
      if (job?.id === id) openJob(id);
    }
  };
  const openJob = async (id: string) => {
    const r = await call("bulk_job", { job_id: id });
    if (r) setJob(r);
  };

  const canStart =
    (kind === "group_add" && !!target && list.length > 0) ||
    (kind === "send" && list.length > 0 && text.trim() !== "") ||
    (kind === "group_create" && names.trim() !== "");

  const copy = (items: string[]) => { navigator.clipboard?.writeText(items.join("\n")); toast.success("Copiado."); };
  const csv = (items: string[]) => {
    const url = URL.createObjectURL(new Blob(["numero\n" + items.join("\n")], { type: "text/csv" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "numeros.csv" });
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <Alert>
        <AlertTriangle className="h-4 w-4" />
        <AlertDescription>
          Mandar mensagem para quem não pediu e adicionar desconhecidos em grupos é o que mais leva o WhatsApp a banir o número,
          e a LGPD exige base legal para usar o telefone de alguém. Use listas de quem autorizou o contato e mantenha intervalos longos.
        </AlertDescription>
      </Alert>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle>Extrair membros de grupos</CardTitle>
              <CardDescription>Salva os participantes em Contatos, sem repetir quem está em mais de um grupo. Nenhum marcado = todos os grupos.</CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={loadGroups}><RefreshCw className="h-4 w-4 mr-2" />Grupos</Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {groups && groups.length > 0 && (
            <div className="max-h-48 overflow-y-auto divide-y rounded border">
              {groups.map((g) => (
                <label key={g.id} className="flex items-center gap-2 px-3 py-2 text-sm cursor-pointer hover:bg-muted">
                  <Checkbox checked={picked.includes(g.id)} onCheckedChange={(v) => setPicked((p) => (v ? [...p, g.id] : p.filter((x) => x !== g.id)))} />
                  <span className="flex-1 truncate">{g.name || g.id}</span>
                  {g.is_community && <Badge variant="secondary">Comunidade</Badge>}
                  {g.participants != null && <span className="text-xs text-muted-foreground">{g.participants}</span>}
                </label>
              ))}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div><Label>Etiqueta nos contatos (opcional)</Label><Input value={tag} maxLength={60} placeholder="Ex.: Grupo Clientes SP" onChange={(e) => setTag(e.target.value)} /></div>
            <label className="flex items-center gap-2 text-sm sm:pt-6"><Switch checked={excludeAdmins} onCheckedChange={setExcludeAdmins} />Não incluir administradores</label>
          </div>
          <Button disabled={!!busy} onClick={extract}>{spin("extract")}<Download className="h-4 w-4 mr-2" />Extrair e salvar em Contatos</Button>
          {extracted && (
            <p className="text-sm text-muted-foreground">
              {extracted.total} contatos ({extracted.created} novos, {extracted.updated} atualizados).
              {extracted.hidden > 0 && ` ${extracted.hidden} com número oculto pelo WhatsApp ficaram de fora.`}
              {extracted.phones.length > 0 && " Os números já estão na lista abaixo."}
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Lista de números</CardTitle>
          <CardDescription>Um número por linha, com DDI (ex.: 5511999998888). Repetidos saem sozinhos.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Textarea rows={6} value={numbers} onChange={(e) => { setNumbers(e.target.value); setFilter(null); }} placeholder={"5511999998888\n5521988887777"} />
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-muted-foreground">{list.length} números</span>
            <Button variant="outline" size="sm" disabled={!!busy || !list.length} onClick={async () => { const r = await call("number_filter", { phones: list }); if (r) setFilter({ valid: r.valid || [], invalid: r.invalid || [] }); }}>{spin("number_filter")}Conferir quem tem WhatsApp</Button>
            {list.length > 0 && <Button variant="ghost" size="sm" onClick={() => csv(list)}><Download className="h-4 w-4 mr-1" />CSV</Button>}
          </div>
          {filter && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Badge>{filter.valid.length} com WhatsApp</Badge>
              <Badge variant="outline">{filter.invalid.length} sem WhatsApp</Badge>
              {filter.invalid.length > 0 && <Button size="sm" variant="outline" onClick={() => { setNumbers(filter.valid.join("\n")); setFilter(null); }}>Ficar só com quem tem</Button>}
              {filter.valid.length > 0 && <Button size="sm" variant="ghost" onClick={() => copy(filter.valid)}><Copy className="h-4 w-4 mr-1" />Copiar</Button>}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Nova tarefa em massa</CardTitle>
          <CardDescription>A API BOB faz um item por vez, varia o intervalo e pausa sozinha se o WhatsApp limitar o número.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label>O que fazer</Label>
              <Select value={kind} onValueChange={(v) => { const k = v as Kind; setKind(k); setIntervalSecs((s) => Math.max(s, MIN_INTERVAL[k])); }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="group_add">Adicionar a lista a um grupo ou comunidade</SelectItem>
                  <SelectItem value="send">Mandar a mesma mensagem para a lista</SelectItem>
                  <SelectItem value="group_create">Criar vários grupos</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Intervalo entre itens (segundos, mínimo {MIN_INTERVAL[kind]})</Label>
              <Input type="number" min={MIN_INTERVAL[kind]} max={600} value={interval} onChange={(e) => setIntervalSecs(Math.max(MIN_INTERVAL[kind], Math.min(600, Number(e.target.value) || 0)))} />
            </div>
          </div>

          {kind === "group_add" && (
            <>
              <div>
                <Label>Grupo ou comunidade de destino (o número precisa ser administrador)</Label>
                <Select value={target} onValueChange={setTarget}>
                  <SelectTrigger><SelectValue placeholder={groups ? "Escolha o grupo" : "Carregue os grupos acima"} /></SelectTrigger>
                  <SelectContent>
                    {(groups || []).map((g) => <SelectItem key={g.id} value={g.id}>{g.name || g.id}{g.is_community ? " (comunidade)" : ""}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <label className="flex items-center gap-2 text-sm"><Switch checked={invite} onCheckedChange={setInvite} />Quem não aceita ser adicionado recebe o link de convite no privado</label>
              {invite && <div><Label>Texto do convite (opcional)</Label><Input value={text} placeholder="Olá! Este é o convite para entrar no grupo:" onChange={(e) => setText(e.target.value)} /></div>}
            </>
          )}
          {kind === "send" && (
            <div>
              <Label>Mensagem</Label>
              <Textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="Use {{numero}} para o número de quem recebe." />
            </div>
          )}
          {kind === "group_create" && (
            <div>
              <Label>Nomes dos grupos (um por linha, até 50). Os números da lista entram em todos.</Label>
              <Textarea rows={4} value={names} onChange={(e) => setNames(e.target.value)} placeholder={"Turma A\nTurma B"} />
            </div>
          )}
          <div><Label>Nome da tarefa (opcional)</Label><Input value={label} maxLength={120} onChange={(e) => setLabel(e.target.value)} /></div>
          <Button disabled={!!busy || !canStart} onClick={start}>{spin("bulk_start")}<UserPlus className="h-4 w-4 mr-2" />Iniciar ({kind === "group_create" ? names.split("\n").filter((n) => n.trim()).length + " grupos" : list.length + " números"})</Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div><CardTitle>Tarefas</CardTitle><CardDescription>Ficam na memória da API BOB: reiniciar o servidor encerra as que estão rodando.</CardDescription></div>
            <Button variant="outline" size="sm" disabled={!!busy} onClick={() => loadJobs()}>{spin("bulk_list")}<RefreshCw className="h-4 w-4 mr-2" />Atualizar</Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {jobs && jobs.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma tarefa.</p>}
          {(jobs || []).map((j) => (
            <JobRow key={j.id} job={j} onOpen={() => openJob(j.id)} onControl={(op) => control(j.id, op)} />
          ))}
        </CardContent>
      </Card>

      <Dialog open={!!job} onOpenChange={(o) => !o && setJob(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{job?.label || KIND[job?.kind || ""] || "Tarefa"}</DialogTitle>
            <DialogDescription>{job && `${STATUS[job.status] || job.status} · ${job.done} feitos, ${job.failed} com falha, ${job.pending} pendentes`}</DialogDescription>
          </DialogHeader>
          {job?.lastError && <p className="text-sm text-destructive">{job.lastError}</p>}
          <div className="max-h-96 overflow-y-auto divide-y rounded border text-sm">
            {(job?.items || []).map((it) => (
              <div key={it.target} className="flex items-center justify-between gap-2 px-3 py-1.5">
                <span className="font-mono">{it.target}</span>
                <span className="truncate text-xs text-muted-foreground">{it.detail}</span>
                <Badge variant={it.status === "failed" ? "destructive" : it.status === "done" ? "default" : "outline"}>{it.status === "done" ? "feito" : it.status === "failed" ? "falhou" : it.status === "cancelled" ? "cancelado" : "pendente"}</Badge>
              </div>
            ))}
          </div>
          {job && (job.items || []).some((i) => i.status === "failed") && (
            <Button size="sm" variant="outline" onClick={() => copy((job.items || []).filter((i) => i.status === "failed").map((i) => i.target))}><Copy className="h-4 w-4 mr-1" />Copiar os que falharam</Button>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function JobRow({ job, onOpen, onControl }: { job: Job; onOpen: () => void; onControl: (op: "pause" | "resume" | "cancel") => void }) {
  const pct = job.total ? Math.round(((job.done + job.failed) / job.total) * 100) : 0;
  const live = job.status === "running" || job.status === "paused";
  return (
    <div className="rounded border p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button className="text-left font-medium hover:underline" onClick={onOpen}>{job.label || KIND[job.kind] || job.kind}</button>
        <div className="flex items-center gap-1">
          <Badge variant={job.status === "paused" ? "secondary" : "outline"}>{STATUS[job.status] || job.status}</Badge>
          {job.status === "running" && <Button size="icon" variant="ghost" title="Pausar" onClick={() => onControl("pause")}><Pause className="h-4 w-4" /></Button>}
          {job.status === "paused" && <Button size="icon" variant="ghost" title="Retomar" onClick={() => onControl("resume")}><Play className="h-4 w-4" /></Button>}
          {live && <Button size="icon" variant="ghost" title="Cancelar" onClick={() => onControl("cancel")}><Square className="h-4 w-4" /></Button>}
        </div>
      </div>
      <Progress value={pct} />
      <p className="text-xs text-muted-foreground">
        {KIND[job.kind] || job.kind} · {job.done} feitos · {job.failed} com falha · {job.pending} pendentes · a cada ~{job.intervalSeconds}s
      </p>
      {job.lastError && <p className="text-xs text-destructive">{job.lastError}</p>}
    </div>
  );
}
