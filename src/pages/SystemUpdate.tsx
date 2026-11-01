/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Super admin › Atualização: versão instalada e a mais nova publicada no GitHub,
 * novidades, atualização com um clique (backup e reversão automáticos) e histórico.
 * Os canais continuam recebendo mensagens durante a atualização.
 */
import { useCallback, useEffect, useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { CheckCircle2, CloudDownload, ExternalLink, History, Loader2, RefreshCw, ShieldCheck, Terminal, XCircle } from "lucide-react";

type Status = {
  current: string; available: boolean; install_type: "docker" | "git" | "pacote"; can_apply: boolean; how_to: string;
  latest: { version: string; name: string; notes: string; published_at: string | null; url: string | null; asset: { size: number } | null } | null;
  pending_migrations: string[]; error: string | null;
  progress: { state: "running" | "done" | "error"; percent: number; message: string; at: string } | null;
  history: { at: string; from: string; to: string | null; status: "ok" | "erro"; error: string | null; backup: string | null }[];
  agent?: AgentStatus;
};

export type AgentStatus = {
  agent_online: boolean;
  agent_install: string;
  job: { state: "pending" | "running" | "done" | "error"; target: "sistema" | "evolution" | null; message: string; updated_at: string } | null;
};

const TYPE: Record<string, string> = { docker: "Docker", git: "VPS (git)", pacote: "Pacote (cPanel, hospedagem, Windows)" };

export default function SystemUpdate() {
  const [s, setS] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(false);

  const load = useCallback(async (action: "status" | "check" = "status") => {
    const { data, error } = await db.functions.invoke("system-update", { body: { action } });
    if (error) return toast.error(error.message);
    setS(data as Status);
  }, []);

  useEffect(() => { load(); }, [load]);

  // acompanha o andamento enquanto a atualização roda
  const job = s?.agent?.job?.target === "sistema" ? s.agent.job : null;
  const running = s?.progress?.state === "running" || job?.state === "pending" || job?.state === "running";
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => load(), 2500);
    return () => clearInterval(t);
  }, [running, load]);

  const apply = async () => {
    setAsk(false);
    setBusy(true);
    const { data, error } = await db.functions.invoke("system-update", { body: { action: "apply" } });
    setBusy(false);
    if (error || data?.success === false) return toast.error(error?.message || data?.error);
    toast.success("Atualização iniciada. Acompanhe o andamento aqui.");
    load();
  };

  const p = s?.progress;

  return (
    <AppLayout>
      <div className="container mx-auto p-6 space-y-6 max-w-4xl">
        <div className="flex items-start justify-between gap-2 flex-wrap">
          <div>
            <h1 className="text-3xl font-bold">Atualização do sistema</h1>
            <p className="text-muted-foreground">Versões novas publicadas no GitHub, aplicadas com backup e sem derrubar os canais.</p>
          </div>
          <Button variant="outline" onClick={() => load("check")}><RefreshCw className="h-4 w-4 mr-2" />Procurar versão nova</Button>
        </div>

        {!s ? <Loader2 className="h-6 w-6 animate-spin" /> : (
          <>
            <div className="grid gap-4 md:grid-cols-3">
              <Card><CardHeader className="pb-2"><CardDescription>Instalada</CardDescription></CardHeader><CardContent className="text-2xl font-bold">{s.current}</CardContent></Card>
              <Card><CardHeader className="pb-2"><CardDescription>Mais nova publicada</CardDescription></CardHeader>
                <CardContent className="text-2xl font-bold flex items-center gap-2">{s.latest?.version || "—"}{s.available && <Badge>Nova</Badge>}</CardContent></Card>
              <Card><CardHeader className="pb-2"><CardDescription>Tipo de instalação</CardDescription></CardHeader><CardContent className="text-sm font-medium">{TYPE[s.install_type]}</CardContent></Card>
            </div>

            {s.error && <Alert variant="destructive"><XCircle className="h-4 w-4" /><AlertTitle>Não foi possível consultar o GitHub</AlertTitle><AlertDescription>{s.error}</AlertDescription></Alert>}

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
                <CardTitle>{s.available ? `Versão ${s.latest?.version} disponível` : s.latest ? "Você está na versão mais nova" : "Atualizar pela versão mais recente do repositório"}</CardTitle>
                {s.latest?.published_at && <CardDescription>Publicada em {new Date(s.latest.published_at).toLocaleString("pt-BR")}</CardDescription>}
              </CardHeader>
              <CardContent className="space-y-4">
                {s.latest?.notes && <pre className="whitespace-pre-wrap text-sm bg-muted rounded-md p-3 max-h-80 overflow-auto font-sans">{s.latest.notes}</pre>}
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => setAsk(true)} disabled={(s.latest ? !s.available : !!s.can_apply) || busy || running}>
                    {busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <CloudDownload className="h-4 w-4 mr-2" />}Atualizar agora
                  </Button>
                  {!s.can_apply && (
                    <div className="flex items-start gap-2 rounded-md border p-3 text-sm"><Terminal className="h-4 w-4 mt-0.5" /><div>Ou no servidor: <code className="font-mono">{s.how_to}</code></div></div>
                  )}
                  {s.latest?.url && <Button variant="outline" asChild><a href={s.latest.url} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4 mr-2" />Ver no GitHub</a></Button>}
                </div>
                <div className="rounded-md bg-muted/50 p-3 text-sm space-y-1">
                  <p className="font-medium flex items-center gap-1"><ShieldCheck className="h-4 w-4" />Como a atualização protege seus dados</p>
                  <p>Confere o pacote (SHA-256) e o espaço livre, faz backup do banco e guarda cópia dos arquivos que serão trocados. O .env, os arquivos enviados e as conexões dos canais não são tocados. Se qualquer etapa falhar, tudo volta sozinho ao estado anterior.</p>
                </div>
                {s.pending_migrations.length > 0 && <p className="text-sm text-amber-600">Há {s.pending_migrations.length} atualização(ões) de banco pendente(s) nesta instalação: rode <code>php artisan omniflow:atualizar</code>.</p>}
              </CardContent>
            </Card>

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

      <AlertDialog open={ask} onOpenChange={setAsk}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{s?.latest?.version ? `Atualizar para a versão ${s.latest.version}?` : "Atualizar o sistema?"}</AlertDialogTitle>
            <AlertDialogDescription>O sistema continua no ar e os canais seguem recebendo. Leva de 1 a 5 minutos. Um backup é feito antes e, se algo falhar, a versão atual volta sozinha.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction onClick={apply}>Atualizar</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
}
