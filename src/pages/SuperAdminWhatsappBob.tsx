/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Super admin › API WhatsApp BOB: saúde, painel próprio da BOB, commit instalado, atualização pelo
 * repositório da BOB e canais conectados. A BOB tem motor próprio e não tem chave de ativação; o uso comercial pede licença comercial do autor.
 */
import { useCallback, useEffect, useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { BadgeCheck, CircleAlert, Copy, Eye, EyeOff, ExternalLink, GitCommit, Info, KeyRound, LayoutDashboard, Loader2, RefreshCw, Rocket, Server, Terminal } from "lucide-react";
import { connectionLabel, whatsappBob, type WhatsappBobServerInfo } from "@/components/channels/evolution-go/evolutionGo";
import { db } from "@/lib/db";
import { ConfirmPasswordDialog, type PasswordAsk } from "@/components/ConfirmPasswordDialog";
import type { AgentStatus } from "@/pages/SystemUpdate";

const provisioningText: Record<string, string> = {
  connected: "Canal padrão conectado",
  provisioned: "Canal padrão criado, aguardando QR Code",
  license_required: "Serviço iniciando",
  offline: "Serviço fora do ar",
  no_tenant: "Aguardando a primeira empresa",
  disabled: "Não instalada",
  error: "Erro",
};

export default function SuperAdminWhatsappBob() {
  const { toast } = useToast();
  const [info, setInfo] = useState<WhatsappBobServerInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [agent, setAgent] = useState<AgentStatus | null>(null);
  const [apiKey, setApiKey] = useState<{ api_key: string | null; command: string } | null>(null);
  const [showKey, setShowKey] = useState(false);

  // A chave só é buscada quando o super admin pede para ver ou copiar
  const fetchKey = async () => {
    if (apiKey) return apiKey;
    const res = await whatsappBob.apiKey();
    setApiKey(res);
    return res;
  };
  const revealKey = async () => {
    try {
      await fetchKey();
      setShowKey((v) => !v);
    } catch (e) {
      toast({ title: "Não consegui ler a chave", description: (e as Error).message, variant: "destructive" });
    }
  };
  const copyKey = async () => {
    try {
      const res = await fetchKey();
      if (!res.api_key) return;
      await navigator.clipboard.writeText(res.api_key);
      toast({ title: "Chave copiada", description: "Cole no campo de chave do painel da BOB." });
    } catch (e) {
      toast({ title: "Não consegui copiar", description: (e as Error).message, variant: "destructive" });
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setInfo(await whatsappBob.server<WhatsappBobServerInfo>());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadAgent = useCallback(async () => {
    const { data } = await db.functions.invoke("system-update", { body: { action: "status" } });
    if (data?.agent) setAgent(data.agent as AgentStatus);
  }, []);

  useEffect(() => {
    load();
    loadAgent();
  }, [load, loadAgent]);

  const job = agent?.job?.target === "whatsapp_bob" ? agent.job : null;
  const running = job?.state === "pending" || job?.state === "running";
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => {
      loadAgent();
      load();
    }, 5000);
    return () => clearInterval(t);
  }, [running, loadAgent, load]);

  const provision = async () => {
    setBusy("provision");
    try {
      const res = await whatsappBob.provision();
      toast({ title: provisioningText[res.status] || res.status, description: res.message, variant: ["error", "offline"].includes(res.status) ? "destructive" : "default" });
      await load();
    } catch (e) {
      toast({ title: "Erro", description: (e as Error).message, variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  const [ask, setAsk] = useState<PasswordAsk | null>(null);
  const askUpdate = () => setAsk({
    title: "Atualizar a API WhatsApp BOB?", description: "Os números continuam conectados. Se a versão nova não subir, a anterior volta sozinha.", action: "Atualizar", run: update,
  });
  const update = async (password: string) => {
    setBusy("update");
    const { data, error } = await db.functions.invoke("system-update", { body: { action: "whatsapp_bob", password } });
    setBusy(null);
    if (error || data?.success === false) {
      toast({ title: "Não foi possível pedir a atualização", description: error?.message || data?.error, variant: "destructive" });
      return;
    }
    toast({ title: "Atualização pedida", description: "O servidor começa em até 1 minuto. Os números continuam conectados." });
    if (data?.agent) setAgent(data.agent);
  };

  const upd = info?.update;

  return (
    <AppLayout>
      <div className="space-y-6 p-4 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold">
              <img src="/images/api-whatsapp-bob.png" alt="Logo da API WhatsApp BOB" className="h-12 w-auto rounded-md" /> API WhatsApp BOB
            </h1>
            <p className="text-sm text-muted-foreground">API de WhatsApp livre, escrita em Go, criada por Edton Braz.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={load} disabled={loading}>
              <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Atualizar tela
            </Button>
            {info?.public_url && (
              <Button variant="outline" asChild disabled={!info?.online}>
                <a href={`${info.public_url}/swagger/index.html`} target="_blank" rel="noopener noreferrer">
                  <ExternalLink className="mr-2 h-4 w-4" /> Documentação da API
                </a>
              </Button>
            )}
            <Button onClick={provision} disabled={!!busy || !info?.enabled}>
              {busy === "provision" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Rocket className="mr-2 h-4 w-4" />} Criar canal padrão
            </Button>
          </div>
        </div>

        <Alert>
          <Info className="h-4 w-4" />
          <AlertTitle>API livre, com motor e painel próprios</AlertTitle>
          <AlertDescription className="text-sm">
            {info?.notice || "A API WhatsApp BOB tem motor próprio sobre a biblioteca whatsmeow e painel web próprio. Não há chave de ativação. O uso sem fins comerciais é gratuito; o uso comercial por empresas exige uma licença comercial do autor."}{" "}
            <a className="underline" href={info?.links?.bob || "https://github.com/Edton180/API-Whatsapp-BOB-"} target="_blank" rel="noreferrer">Repositório da BOB</a>
            {" · "}
            <a className="underline" href={info?.links?.license || "https://github.com/Edton180/API-Whatsapp-BOB-/blob/main/LICENSE"} target="_blank" rel="noreferrer">Licença</a>
            {" · "}
            <a className="underline" href={(info?.links as Record<string, string> | undefined)?.commercial_license || "https://github.com/Edton180/API-Whatsapp-BOB-/blob/main/LICENCA-COMERCIAL.md"} target="_blank" rel="noreferrer">Licença comercial</a>
          </AlertDescription>
        </Alert>

        {error && (
          <Alert variant="destructive">
            <CircleAlert className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {info && !info.enabled && (
          <Alert>
            <Terminal className="h-4 w-4" />
            <AlertTitle>A API WhatsApp BOB ainda não está instalada neste servidor</AlertTitle>
            <AlertDescription className="space-y-1 text-sm">
              <p>Ela roda ao lado da Evolution Go, sem mexer nos números já conectados. Rode uma vez no servidor (VPS ou Docker):</p>
              <code className="block break-all rounded bg-muted px-2 py-1 font-mono">{info.install_command}</code>
              <p>Hospedagens compartilhadas (cPanel) não rodam Docker; nelas use um servidor próprio da BOB na tela de canais.</p>
            </AlertDescription>
          </Alert>
        )}

        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center gap-2"><Server className="h-4 w-4" /> Serviço</CardDescription>
              <CardTitle className="text-lg">
                {loading ? "…" : info?.online ? <Badge className="bg-emerald-500">Online</Badge> : <Badge variant="destructive">Fora do ar</Badge>}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-xs text-muted-foreground">
              <div>API: <span className="font-mono">{info?.url || "-"}</span></div>
              <div>Webhooks para: <span className="font-mono">{info?.webhook_base_url || "-"}</span></div>
              <div>Versão: {upd?.version || "-"} · commit <span className="font-mono">{upd?.installed_commit || "-"}</span></div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center gap-2"><LayoutDashboard className="h-4 w-4" /> Painel da BOB</CardDescription>
              <CardTitle className="text-lg">{info?.online ? "Disponível" : "Fora do ar"}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs text-muted-foreground">
              <p>Instâncias, QR Code, webhooks, integrações e eventos ao vivo. Entre com a chave de acesso abaixo.</p>
              {info?.has_api_key ? (
                <div className="space-y-1">
                  <div className="flex items-center gap-1 text-foreground"><KeyRound className="h-3.5 w-3.5" /> Chave de acesso (GLOBAL_API_KEY)</div>
                  <div className="flex items-center gap-1">
                    <code className="min-w-0 flex-1 truncate rounded bg-muted px-2 py-1 font-mono" data-testid="bob-api-key">
                      {showKey && apiKey?.api_key ? apiKey.api_key : "••••••••••••••••"}
                    </code>
                    <Button size="icon" variant="outline" className="h-7 w-7" onClick={revealKey} aria-label={showKey ? "Esconder chave" : "Mostrar chave"} title={showKey ? "Esconder chave" : "Mostrar chave"}>
                      {showKey ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    </Button>
                    <Button size="icon" variant="outline" className="h-7 w-7" onClick={copyKey} aria-label="Copiar chave" title="Copiar chave">
                      <Copy className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ) : info?.enabled === false ? null : (
                <p>A chave aparece aqui depois da instalação. No servidor: <code className="break-all font-mono">sudo bash scripts/whatsapp-bob.sh chave</code></p>
              )}
              {info?.panel_url && (
                <Button size="sm" asChild disabled={!info?.online}>
                  <a href={info.panel_url} target="_blank" rel="noopener noreferrer">
                    <LayoutDashboard className="mr-2 h-4 w-4" /> Abrir painel da BOB
                  </a>
                </Button>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center gap-2"><Rocket className="h-4 w-4" /> Canal padrão</CardDescription>
              <CardTitle className="text-lg">{info?.provisioning ? provisioningText[info.provisioning.status] || info.provisioning.status : "Ainda não criado"}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-xs text-muted-foreground">
              <p>{info?.provisioning?.message}</p>
              {info?.provisioning?.ran_at && <p>Última execução: {new Date(info.provisioning.ran_at).toLocaleString("pt-BR")}</p>}
              <p>Você também pode criar canais da BOB em Canais › Novo canal.</p>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Atualizar a API WhatsApp BOB</CardTitle>
            <CardDescription>
              Puxa o código mais novo do repositório oficial da BOB ({upd?.repo || "Edton180/API-Whatsapp-BOB-"}). Faz backup antes, recompila só o
              que mudou e, se a versão nova não subir, volta sozinha para a anterior. Os números continuam conectados.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={askUpdate} disabled={!!busy || running || !info?.enabled || !upd?.update}>
                {busy === "update" || running ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                {upd?.update ? "Atualizar agora" : "Já está atualizada"}
              </Button>
              {upd?.latest && (
                <span className="text-xs text-muted-foreground">
                  Mais novo no repositório: <span className="font-mono">{upd.latest.short}</span> {upd.latest.message}
                </span>
              )}
            </div>
            {upd?.changes?.commits?.length ? (
              <div className="rounded-md border p-2 text-xs">
                <div className="mb-1 font-medium">O que muda ({upd.changes.ahead_by} commits, {upd.changes.files} arquivos)</div>
                <ul className="space-y-1">
                  {upd.changes.commits.map((c) => (
                    <li key={c.short} className="flex gap-2"><GitCommit className="h-3 w-3 shrink-0" /><span className="font-mono">{c.short}</span> {c.message}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {job && (
              <Alert variant={job.state === "error" ? "destructive" : "default"}>
                {job.state === "error" ? <CircleAlert className="h-4 w-4" /> : job.state === "done" ? <BadgeCheck className="h-4 w-4" /> : <Loader2 className="h-4 w-4 animate-spin" />}
                <AlertTitle>{job.state === "done" ? "Atualizada" : job.state === "error" ? "A atualização falhou" : "Atualizando…"}</AlertTitle>
                <AlertDescription>{job.message}</AlertDescription>
              </Alert>
            )}
            {agent && !agent.agent_online && (
              <p className="text-xs text-muted-foreground">
                O agente de atualização do servidor ainda não respondeu. Rode uma vez no servidor: <code className="break-all font-mono">{agent.agent_install}</code>
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Canais na API WhatsApp BOB</CardTitle>
            <CardDescription>Números conectados pela BOB, de todas as empresas.</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Canal</TableHead>
                  <TableHead>Instância</TableHead>
                  <TableHead>Número</TableHead>
                  <TableHead>Conexão</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(info?.channels || []).map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="font-medium">{c.name}</TableCell>
                    <TableCell className="font-mono text-xs">{c.instance || "-"}</TableCell>
                    <TableCell>{c.phone ? `+${c.phone}` : "-"}</TableCell>
                    <TableCell><Badge variant={c.connection_state === "open" ? "default" : "secondary"}>{connectionLabel(c.connection_state).label}</Badge></TableCell>
                  </TableRow>
                ))}
                {!loading && !info?.channels?.length && (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center text-sm text-muted-foreground">Nenhum canal da BOB ainda.</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Manutenção pelo terminal</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 text-xs md:grid-cols-2">
            {[
              ["Instalar", "sudo bash scripts/whatsapp-bob.sh instalar"],
              ["Status", "bash scripts/whatsapp-bob.sh status"],
              ["Atualizar", "sudo bash scripts/whatsapp-bob.sh atualizar"],
              ["Logs em tempo real", "bash scripts/whatsapp-bob.sh logs"],
              ["Backup", "sudo bash scripts/whatsapp-bob.sh backup"],
              ["Reconectar instância", "php artisan whatsapp-bob:reconnect NOME"],
            ].map(([label, cmd]) => (
              <div key={cmd} className="rounded-md border p-2">
                <div className="text-muted-foreground">{label}</div>
                <code className="font-mono">{cmd}</code>
              </div>
            ))}
            <a
              className="col-span-full inline-flex items-center gap-1 text-primary underline"
              href="https://github.com/Edton180/omniflow-connect-pay/blob/main/docs/whatsapp-bob/README.md"
              target="_blank"
              rel="noreferrer"
            >
              Guia da API WhatsApp BOB no OmniFlow <ExternalLink className="h-3 w-3" />
            </a>
          </CardContent>
        </Card>
      </div>
      <ConfirmPasswordDialog ask={ask} onClose={() => setAsk(null)} />
    </AppLayout>
  );
}
