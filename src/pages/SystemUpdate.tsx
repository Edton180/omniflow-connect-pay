/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Super admin › Atualização: compara o código instalado com o último código do GitHub (não depende de
 * versão publicada), mostra o que mudou e atualiza com um clique o sistema todo ou só a Evolution Go
 * (pelo seu projeto ou pelo projeto oficial), com backup e volta automática. Os canais seguem no ar.
 */
import { useCallback, useEffect, useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ConfirmPasswordDialog, type PasswordAsk } from "@/components/ConfirmPasswordDialog";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { CheckCircle2, CloudDownload, KeyRound, ExternalLink, GitCommit, History, Loader2, RefreshCw, ShieldCheck, Smartphone, Terminal, XCircle } from "lucide-react";

type Status = {
  current: string; current_commit: string | null; available: boolean; install_type: "docker" | "git" | "pacote"; can_apply: boolean; how_to: string;
  branch: string; repo: string;
  latest: { sha: string; short: string; message: string; notes: string; date: string | null; published_at: string | null; author: string | null; url: string | null; version: string | null } | null;
  changes: { status: string | null; ahead_by: number; url: string | null; commits: { short: string; message: string; date: string | null }[] } | null;
  evolution?: {
    enabled: boolean; installed: string | null; source: string; installed_commit: string | null; repo_version: string | null;
    official: { sha?: string; short: string; message: string; date: string | null; url: string | null } | null;
    repo_update?: boolean; official_update?: boolean;
    official_changes?: { ahead_by: number; files: number; url: string | null; commits: { short: string; message: string; date: string | null }[] } | null;
  };
  whatsapp_bob?: {
    enabled: boolean; online: boolean; repo: string; branch: string; version: string | null; installed_commit: string | null;
    latest: { short: string; message: string; date: string | null; url: string | null } | null; update: boolean;
    error?: string | null; access?: "publico" | "token" | null;
    changes: { ahead_by: number; files: number; url: string | null; commits: { short: string; message: string; date: string | null }[] } | null;
  };
  pending_migrations: string[]; error: string | null;
  github?: { token: "painel" | "env" | null; access: GithubAccess[] };
  progress: { state: "running" | "done" | "error"; percent: number; message: string; at: string } | null;
  history: { at: string; from: string; to: string | null; status: "ok" | "erro"; error: string | null; backup: string | null }[];
  agent?: AgentStatus;
};

type GithubAccess = { repo: string; state: "publico" | "privado_ok" | "privado_sem_token" | "token_recusado" | "sem_internet"; ok: boolean; message: string };

const ACCESS_LABEL: Record<GithubAccess["state"], string> = {
  publico: "Público", privado_ok: "Privado, com token", privado_sem_token: "Privado, sem token", token_recusado: "Token recusado", sem_internet: "Sem resposta",
};

export type AgentStatus = {
  agent_online: boolean;
  agent_install: string;
  job: { state: "pending" | "running" | "done" | "error"; target: "sistema" | "evolution" | "whatsapp_bob" | null; message: string; updated_at: string } | null;
};

const TYPE: Record<string, string> = { docker: "Docker", git: "VPS (git)", pacote: "Pacote (cPanel, hospedagem, Windows)" };
const EVO_SOURCE: Record<string, string> = { omniflow: "pelo seu projeto", oficial: "último código oficial", "oficial-versao": "versão oficial publicada", manual: "versão escolhida à mão" };
const quando = (d: string | null | undefined) => (d ? new Date(d).toLocaleString("pt-BR") : "");

// Selos da Evolution Go com cor própria: com a cor da marca clara o selo e o botão ficavam brancos sem texto
const EVO_NOVA = "border-amber-500/60 bg-amber-500/10 text-amber-700 dark:text-amber-300";
const EVO_EM_DIA = "border-emerald-500/60 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300";

export default function SystemUpdate() {
  const [s, setS] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState<PasswordAsk | null>(null);
  const [token, setToken] = useState("");
  const [savingToken, setSavingToken] = useState(false);

  const load = useCallback(async (action: "status" | "check" = "status") => {
    const { data, error } = await db.functions.invoke("system-update", { body: { action } });
    if (error) return toast.error(error.message);
    setS(data as Status);
  }, []);

  useEffect(() => { load(); }, [load]);

  // acompanha o andamento enquanto a atualização roda
  const job = s?.agent?.job?.target === "sistema" ? s.agent.job : null;
  const evoJob = s?.agent?.job?.target === "evolution" ? s.agent.job : null;
  const evoRunning = evoJob?.state === "pending" || evoJob?.state === "running";
  const bobJob = s?.agent?.job?.target === "whatsapp_bob" ? s.agent.job : null;
  const bobRunning = bobJob?.state === "pending" || bobJob?.state === "running";
  const running = s?.progress?.state === "running" || job?.state === "pending" || job?.state === "running" || evoRunning || bobRunning;
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => load(), 2500);
    return () => clearInterval(t);
  }, [running, load]);

  const apply = async (password: string) => {
    setBusy(true);
    // Sem código novo, só chega aqui para repetir uma atualização que falhou: reaplica o mesmo código
    const { data, error } = await db.functions.invoke("system-update", { body: { action: "apply", force: !s?.available, password } });
    setBusy(false);
    if (error || data?.success === false) return toast.error(error?.message || data?.error);
    toast.success("Atualização iniciada. Acompanhe o andamento aqui.");
    load();
  };

  const updateEvolution = async (source: "omniflow" | "oficial", password: string) => {
    setBusy(true);
    const { data, error } = await db.functions.invoke("system-update", { body: { action: "evolution", source, password } });
    setBusy(false);
    if (error || data?.success === false) return toast.error(error?.message || data?.error);
    toast.success("Atualização da Evolution Go pedida. Os números continuam conectados.");
    load();
  };

  const updateBob = async (password: string) => {
    setBusy(true);
    const { data, error } = await db.functions.invoke("system-update", { body: { action: "whatsapp_bob", password } });
    setBusy(false);
    if (error || data?.success === false) return toast.error(error?.message || data?.error);
    toast.success("Atualização da API WhatsApp BOB pedida. Os números continuam conectados.");
    load();
  };

  const saveToken = async (value: string, password: string) => {
    setSavingToken(true);
    const { data, error } = await db.functions.invoke("system-update", { body: { action: "token", token: value, password } });
    setSavingToken(false);
    if (error || data?.success === false) return toast.error(error?.message || data?.error);
    setToken("");
    toast.success(value ? "Token conferido e salvo. As atualizações já usam ele." : "Token removido.");
    load("check");
  };

  const askApply = () => setAsk({
    title: s?.latest ? `Atualizar para o código ${s.latest.short}${s.latest.version ? ` (versão ${s.latest.version})` : ""}?` : "Atualizar o sistema?",
    description: "Os canais seguem conectados e nenhuma conversa é perdida. Leva de 1 a 5 minutos. Um backup é feito antes e, se algo falhar, o código atual volta sozinho.",
    action: "Atualizar",
    run: apply,
  });
  const askEvolution = (source: "omniflow" | "oficial") => setAsk({
    title: "Atualizar a Evolution Go?", description: "Os números continuam conectados. Se a versão nova não subir, a anterior volta sozinha.", action: "Atualizar", run: (pw) => updateEvolution(source, pw),
  });
  const askBob = () => setAsk({
    title: "Atualizar a API WhatsApp BOB?", description: "Os números continuam conectados. Se a versão nova não subir, a anterior volta sozinha.", action: "Atualizar", run: updateBob,
  });
  const askToken = (value: string) => setAsk({
    title: value ? "Salvar o token do GitHub?" : "Remover o token do GitHub?", description: "O token define de onde o sistema baixa as atualizações privadas.", action: value ? "Salvar" : "Remover", run: (pw) => saveToken(value, pw),
  });

  const p = s?.progress;
  const failed = job?.state === "error" || p?.state === "error";
  const bob = s?.whatsapp_bob;
  const evo = s?.evolution;

  return (
    <AppLayout>
      <div className="container mx-auto p-6 space-y-6 max-w-4xl">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold">Atualização do sistema</h1>
            <p className="text-muted-foreground">Sempre pelo último código do GitHub, sem esperar versão nova. Com backup, volta automática e sem derrubar os canais.</p>
          </div>
          <Button variant="outline" onClick={() => load("check")}><RefreshCw className="h-4 w-4 mr-2" />Procurar atualização</Button>
        </div>

        {!s ? <Loader2 className="h-6 w-6 animate-spin" /> : (
          <>
            <div className="grid gap-4 md:grid-cols-3">
              <Card><CardHeader className="pb-2"><CardDescription>Instalado</CardDescription></CardHeader>
                <CardContent><p className="text-2xl font-bold">{s.current}</p><p className="text-xs text-muted-foreground font-mono">{s.current_commit ? `código ${s.current_commit}` : "código não identificado"}</p></CardContent></Card>
              <Card><CardHeader className="pb-2"><CardDescription>Último código no GitHub ({s.branch})</CardDescription></CardHeader>
                <CardContent><p className="text-2xl font-bold flex items-center gap-2">{s.latest?.version || "—"}{s.available && <Badge>Novo</Badge>}</p>
                  <p className="text-xs text-muted-foreground font-mono">{s.latest ? `código ${s.latest.short}` : ""}</p></CardContent></Card>
              <Card><CardHeader className="pb-2"><CardDescription>Tipo de instalação</CardDescription></CardHeader><CardContent className="text-sm font-medium">{TYPE[s.install_type]}</CardContent></Card>
            </div>

            {s.error && <Alert variant="destructive"><XCircle className="h-4 w-4" /><AlertTitle>Não foi possível consultar o GitHub</AlertTitle><AlertDescription>{s.error}</AlertDescription></Alert>}

            {s.github && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2"><KeyRound className="h-5 w-5" />Acesso ao GitHub</CardTitle>
                  <CardDescription>
                    Com o repositório público a atualização funciona sem nada. Com ele privado, salve um token de leitura (GitHub › Settings › Developer settings ›
                    Fine-grained tokens, com acesso ao omniflow-connect-pay e ao API-Whatsapp-BOB-, Contents: Read-only). Ele fica criptografado no banco e vale
                    para o botão, para o <code>instalar.sh --atualizar</code> e para a API WhatsApp BOB.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <ul className="space-y-2">
                    {s.github.access.map((a) => (
                      <li key={a.repo} className="flex items-start gap-2 text-sm">
                        {a.ok ? <CheckCircle2 className="h-4 w-4 mt-0.5 text-green-600 shrink-0" /> : <XCircle className="h-4 w-4 mt-0.5 text-destructive shrink-0" />}
                        <span><Badge variant={a.ok ? "secondary" : "destructive"} className="mr-2">{ACCESS_LABEL[a.state]}</Badge>{a.message}</span>
                      </li>
                    ))}
                  </ul>
                  <p className="text-xs text-muted-foreground">
                    {s.github.token === "painel" ? "Token salvo neste painel." : s.github.token === "env" ? "Usando o token OMNIFLOW_UPDATE_TOKEN do .env (um token salvo aqui passa a valer no lugar dele)." : "Nenhum token salvo."}
                  </p>
                  <div className="flex gap-2 flex-wrap">
                    <Input type="password" autoComplete="off" placeholder="github_pat_… ou ghp_…" value={token} onChange={(e) => setToken(e.target.value)} className="max-w-sm" />
                    <Button onClick={() => askToken(token)} disabled={!token.trim() || savingToken}>
                      {savingToken ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : null}Conferir e salvar
                    </Button>
                    {s.github.token === "painel" && <Button variant="outline" onClick={() => askToken("")} disabled={savingToken}>Remover token</Button>}
                  </div>
                </CardContent>
              </Card>
            )}

            {job && (
              <Card>
                <CardHeader><CardTitle className="flex items-center gap-2">
                  {job.state === "done" ? <CheckCircle2 className="h-5 w-5 text-green-600" /> : job.state === "error" ? <XCircle className="h-5 w-5 text-destructive" /> : <Loader2 className="h-5 w-5 animate-spin" />}
                  {job.state === "done" ? "Atualização concluída" : job.state === "error" ? "A última atualização falhou" : "Atualizando pelo servidor…"}
                </CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  <p className="text-sm">{job.message}</p>
                  <p className="text-xs text-muted-foreground">Atualizado em {new Date(job.updated_at).toLocaleString("pt-BR")}. Durante a troca o site pode ficar fora por 1 ou 2 minutos; os números do WhatsApp continuam conectados.</p>
                </CardContent>
              </Card>
            )}

            {!s.can_apply && s.agent && !s.agent.agent_online && (
              <Alert>
                <Terminal className="h-4 w-4" />
                <AlertTitle>Ative o agente de atualização uma vez</AlertTitle>
                <AlertDescription>
                  Nesta instalação ({TYPE[s.install_type]}) quem aplica a atualização é o agente do servidor. Ele ainda não respondeu.
                  Rode uma vez no servidor: <code className="font-mono break-all">{s.agent.agent_install}</code>. Depois disso os botões funcionam sozinhos.
                </AlertDescription>
              </Alert>
            )}

            {p && p.state !== "done" && (
              <Card>
                <CardHeader><CardTitle className="flex items-center gap-2">{p.state === "running" ? <Loader2 className="h-5 w-5 animate-spin" /> : <XCircle className="h-5 w-5 text-destructive" />}{p.state === "running" ? "Atualizando…" : "A última atualização falhou"}</CardTitle></CardHeader>
                <CardContent className="space-y-2"><Progress value={p.percent} /><p className="text-sm">{p.message}</p>
                  {p.state === "running" && <p className="text-xs text-muted-foreground">Os canais continuam recebendo mensagens. A fila de envios só espera alguns segundos durante a troca dos arquivos.</p>}</CardContent>
              </Card>
            )}

            <Card>
              <CardHeader>
                <CardTitle>{s.available ? (s.changes?.ahead_by ? `${s.changes.ahead_by} atualização(ões) nova(s) no GitHub` : "Há código novo no GitHub") : s.latest ? "Você está com o código mais novo" : "Atualizar pelo código mais recente do repositório"}</CardTitle>
                {s.latest && <CardDescription>Última alteração em {quando(s.latest.date)}{s.latest.author ? ` por ${s.latest.author}` : ""}: {s.latest.message}</CardDescription>}
              </CardHeader>
              <CardContent className="space-y-4">
                {s.available && s.changes && s.changes.commits.length > 0 && (
                  <div className="rounded-md bg-muted p-3 max-h-80 overflow-auto space-y-1">
                    {s.changes.commits.map((c) => (
                      <p key={c.short} className="text-sm flex gap-2"><GitCommit className="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" /><span className="font-mono text-xs mt-0.5 text-muted-foreground">{c.short}</span><span>{c.message}</span></p>
                    ))}
                    {s.changes.ahead_by > s.changes.commits.length && <p className="text-xs text-muted-foreground">e mais {s.changes.ahead_by - s.changes.commits.length}.</p>}
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button onClick={askApply} disabled={(s.latest ? !(s.available || failed) : !!s.can_apply) || busy || running}>
                    {busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <CloudDownload className="h-4 w-4 mr-2" />}{!s.available && failed ? "Atualizar de novo" : "Atualizar agora"}
                  </Button>
                  {!s.can_apply && (
                    <div className="flex items-start gap-2 rounded-md border p-3 text-sm"><Terminal className="h-4 w-4 mt-0.5" /><div>Ou no servidor: <code className="font-mono">{s.how_to}</code></div></div>
                  )}
                  {(s.changes?.url || s.latest?.url) && <Button variant="outline" asChild><a href={(s.changes?.url || s.latest?.url) as string} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4 mr-2" />Ver no GitHub</a></Button>}
                </div>
                <div className="rounded-md bg-muted/50 p-3 text-sm space-y-1">
                  <p className="font-medium flex items-center gap-1"><ShieldCheck className="h-4 w-4" />Como a atualização protege seus dados</p>
                  <p>Faz backup do banco e guarda o código atual antes de trocar. O .env, as conversas, os arquivos enviados e as conexões dos canais (sessões do WhatsApp incluídas) não são tocados. Se qualquer etapa falhar, o sistema volta sozinho para o código que estava funcionando.</p>
                </div>
                {s.pending_migrations.length > 0 && <p className="text-sm text-amber-600">Há {s.pending_migrations.length} atualização(ões) de banco pendente(s) nesta instalação: rode <code>php artisan omniflow:atualizar</code>.</p>}
              </CardContent>
            </Card>

            {evo?.enabled && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2"><Smartphone className="h-5 w-5" />Atualizar só a Evolution Go</CardTitle>
                  <CardDescription>
                    Instalada: {evo.installed || "—"}{evo.installed_commit ? ` (código ${evo.installed_commit})` : ""}, {EVO_SOURCE[evo.source] || evo.source}.
                    As sessões dos números ficam guardadas: não precisa ler o QR Code de novo.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="rounded-md border p-3 space-y-2">
                      <p className="text-sm font-medium">Pelo seu projeto</p>
                      <p className="text-xs text-muted-foreground">Usa a Evolution Go definida no seu repositório ({s.repo}): {evo.repo_version || "—"}.</p>
                      <Badge variant="outline" className={evo.repo_update ? EVO_NOVA : EVO_EM_DIA}>{evo.repo_update ? `Nova: ${evo.repo_version}` : "Em dia com o seu projeto"}</Badge>
                      <Button size="sm" variant="outline" onClick={() => askEvolution("omniflow")} disabled={busy || running || (evo.source === "omniflow" && !evo.repo_update)}>
                        {evoRunning ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <RefreshCw className="h-4 w-4 mr-2" />}Atualizar pelo meu projeto
                      </Button>
                    </div>
                    <div className="rounded-md border p-3 space-y-2">
                      <p className="text-sm font-medium">Pelo projeto oficial</p>
                      <p className="text-xs text-muted-foreground">
                        Último código do GitHub da Evolution Foundation{evo.official ? `: ${evo.official.short}, ${quando(evo.official.date)} (${evo.official.message})` : ""}. Compila no servidor (alguns minutos) com a versão atual no ar.
                      </p>
                      <Badge variant="outline" className={evo.official_update ? EVO_NOVA : EVO_EM_DIA}>
                        {evo.official_update ? (evo.official_changes ? `${evo.official_changes.ahead_by} mudança(s), ${evo.official_changes.files} arquivo(s)` : "Há código novo") : "Em dia com o oficial"}
                      </Badge>
                      {evo.official_changes && evo.official_changes.commits.length > 0 && (
                        <ul className="max-h-40 overflow-y-auto space-y-1 text-xs">
                          {evo.official_changes.commits.map((c) => (
                            <li key={c.short} className="flex gap-2"><code className="font-mono text-muted-foreground">{c.short}</code><span>{c.message}</span></li>
                          ))}
                        </ul>
                      )}
                      <p className="text-xs text-muted-foreground">Só o que mudou é recompilado: as dependências e as partes sem mudança ficam guardadas no servidor.</p>
                      <Button size="sm" variant="outline" onClick={() => askEvolution("oficial")} disabled={busy || running || (evo.source === "oficial" && !evo.official_update)}>
                        {evoRunning ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <CloudDownload className="h-4 w-4 mr-2" />}Atualizar pelo oficial
                      </Button>
                    </div>
                  </div>
                  {evoJob && (
                    <Alert variant={evoJob.state === "error" ? "destructive" : "default"}>
                      {evoJob.state === "done" ? <CheckCircle2 className="h-4 w-4" /> : evoJob.state === "error" ? <XCircle className="h-4 w-4" /> : <Loader2 className="h-4 w-4 animate-spin" />}
                      <AlertTitle>{evoJob.state === "done" ? "Evolution Go atualizada" : evoJob.state === "error" ? "A atualização da Evolution Go falhou" : "Atualizando a Evolution Go…"}</AlertTitle>
                      <AlertDescription>{evoJob.message}</AlertDescription>
                    </Alert>
                  )}
                  <p className="text-xs text-muted-foreground">Se a versão nova não subir, a anterior volta sozinha. No servidor: <code className="font-mono">sudo bash scripts/evolution-go.sh update --source omniflow|oficial</code></p>
                </CardContent>
              </Card>
            )}

            {bob?.enabled && (
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2"><Smartphone className="h-5 w-5" />Atualizar só a API WhatsApp BOB</CardTitle>
                  <CardDescription>
                    Instalada: {bob.version || "—"}{bob.installed_commit ? ` (código ${bob.installed_commit})` : ""}. Puxa o último código do repositório {bob.repo} ({bob.branch}).
                    As sessões dos números ficam guardadas.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  {bob.latest ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={bob.update ? "default" : "secondary"}>
                        {bob.update ? (bob.changes ? `${bob.changes.ahead_by} mudança(s), ${bob.changes.files} arquivo(s)` : "Há código novo") : "Em dia com o repositório da BOB"}
                      </Badge>
                      {bob.access && <span className="text-xs text-muted-foreground">{bob.access === "token" ? "Repositório lido com o token do .env" : "Repositório público (sem token)"}</span>}
                    </div>
                  ) : (
                    <Alert variant="destructive">
                      <XCircle className="h-4 w-4" />
                      <AlertTitle>Não consegui ler o repositório da BOB</AlertTitle>
                      <AlertDescription>{bob.error || "O GitHub não respondeu. Tente de novo em alguns minutos."}</AlertDescription>
                    </Alert>
                  )}
                  {bob.changes && bob.changes.commits.length > 0 && (
                    <ul className="max-h-40 overflow-y-auto space-y-1 text-xs">
                      {bob.changes.commits.map((c) => (
                        <li key={c.short} className="flex gap-2"><code className="font-mono text-muted-foreground">{c.short}</code><span>{c.message}</span></li>
                      ))}
                    </ul>
                  )}
                  <div>
                    <Button size="sm" onClick={askBob} disabled={busy || running || !bob.update}>
                      {bobRunning ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <RefreshCw className="h-4 w-4 mr-2" />}Atualizar a API WhatsApp BOB
                    </Button>
                  </div>
                  {bobJob && (
                    <Alert variant={bobJob.state === "error" ? "destructive" : "default"}>
                      {bobJob.state === "done" ? <CheckCircle2 className="h-4 w-4" /> : bobJob.state === "error" ? <XCircle className="h-4 w-4" /> : <Loader2 className="h-4 w-4 animate-spin" />}
                      <AlertTitle>{bobJob.state === "done" ? "API WhatsApp BOB atualizada" : bobJob.state === "error" ? "A atualização da BOB falhou" : "Atualizando a API WhatsApp BOB…"}</AlertTitle>
                      <AlertDescription>{bobJob.message}</AlertDescription>
                    </Alert>
                  )}
                  <p className="text-xs text-muted-foreground">Se a versão nova não subir, a anterior volta sozinha. No servidor: <code className="font-mono">sudo bash scripts/whatsapp-bob.sh atualizar</code></p>
                </CardContent>
              </Card>
            )}

            <Card>
              <CardHeader><CardTitle className="flex items-center gap-2"><History className="h-5 w-5" />Histórico</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                {s.history.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma atualização feita pelo painel ainda.</p> : s.history.map((h, i) => (
                  <div key={i} className="flex items-start gap-2 border-b pb-2 text-sm">
                    {h.status === "ok" ? <CheckCircle2 className="h-4 w-4 text-green-600 mt-0.5" /> : <XCircle className="h-4 w-4 text-destructive mt-0.5" />}
                    <div><p>{new Date(h.at).toLocaleString("pt-BR")} · {h.from} → {h.to || "não aplicada"}</p>
                      {h.error && <p className="text-xs text-destructive">{h.error}</p>}
                      {h.backup && <p className="text-xs text-muted-foreground">Backup: {h.backup}</p>}</div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </>
        )}
      </div>

      <ConfirmPasswordDialog ask={ask} onClose={() => setAsk(null)} />
    </AppLayout>
  );
}
