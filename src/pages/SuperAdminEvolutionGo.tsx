/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Super admin › Evolution Go: saúde do serviço, licença, versão, provisionamento
 * e canais conectados ao servidor.
 */
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { BadgeCheck, CircleAlert, ExternalLink, Loader2, RefreshCw, Rocket, Server, ShieldCheck, Smartphone, Terminal } from "lucide-react";
import { connectionLabel, evolutionGo, type EvolutionGoServerInfo } from "@/components/channels/evolution-go/evolutionGo";
import { db } from "@/lib/db";
import { ConfirmPasswordDialog, type PasswordAsk } from "@/components/ConfirmPasswordDialog";
import type { AgentStatus } from "@/pages/SystemUpdate";

const provisioningText: Record<string, string> = {
  connected: "Canal padrão conectado",
  provisioned: "Canal padrão criado, aguardando QR Code",
  license_required: "Aguardando ativação da licença",
  offline: "Serviço fora do ar",
  no_tenant: "Aguardando a primeira empresa",
  disabled: "Desligada no .env",
  error: "Erro",
};

export default function SuperAdminEvolutionGo() {
  const { toast } = useToast();
  const [params, setParams] = useSearchParams();
  const [info, setInfo] = useState<EvolutionGoServerInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setInfo(await evolutionGo.server());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Retorno da ativação da licença
  useEffect(() => {
    const license = params.get("license");
    if (!license) return;
    if (license === "active") toast({ title: "Licença ativada", description: "A Evolution Go está pronta para uso." });
    else toast({ title: "Licença não ativada", description: params.get("message") || "Tente novamente.", variant: "destructive" });
    params.delete("license");
    params.delete("message");
    setParams(params, { replace: true });
  }, [params, setParams, toast]);

  const provision = async () => {
    setBusy("provision");
    try {
      const res = await evolutionGo.provision();
      toast({ title: provisioningText[res.status] || res.status, description: res.message, variant: ["error", "offline"].includes(res.status) ? "destructive" : "default" });
      await load();
    } catch (e) {
      toast({ title: "Erro", description: (e as Error).message, variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  const activateLicense = async () => {
    setBusy("license");
    try {
      const res = await evolutionGo.registerLicense();
      if (res.status === "active") {
        toast({ title: "Licença já está ativa" });
        await load();
      } else if (res.register_url) {
        window.location.href = res.register_url;
      }
    } catch (e) {
      toast({ title: "Não foi possível iniciar a ativação", description: (e as Error).message, variant: "destructive" });
    } finally {
      setBusy(null);
    }
  };

  // Atualização da Evolution Go pelo agente do servidor
  const [agent, setAgent] = useState<AgentStatus | null>(null);
  const loadAgent = useCallback(async () => {
    const { data } = await db.functions.invoke("system-update", { body: { action: "status" } });
    if (data?.agent) setAgent(data.agent as AgentStatus);
  }, []);
  useEffect(() => { loadAgent(); }, [loadAgent]);
  const evoJob = agent?.job?.target === "evolution" ? agent.job : null;
  const evoRunning = evoJob?.state === "pending" || evoJob?.state === "running";
  useEffect(() => {
    if (!evoRunning) return;
    const t = setInterval(() => { loadAgent(); load(); }, 5000);
    return () => clearInterval(t);
  }, [evoRunning, loadAgent, load]);

  const [ask, setAsk] = useState<PasswordAsk | null>(null);
  const askEvolution = (source: "omniflow" | "oficial") => setAsk({
    title: "Atualizar a Evolution Go?", description: "Os números continuam conectados. Se a versão nova não subir, a anterior volta sozinha.", action: "Atualizar", run: (pw) => updateEvolution(source, pw),
  });
  const updateEvolution = async (source: "omniflow" | "oficial", password: string) => {
    setBusy("update-" + source);
    const { data, error } = await db.functions.invoke("system-update", { body: { action: "evolution", source, password } });
    setBusy(null);
    if (error || data?.success === false) {
      toast({ title: "Não foi possível pedir a atualização", description: error?.message || data?.error, variant: "destructive" });
      return;
    }
    toast({ title: "Atualização pedida", description: "O servidor começa em até 1 minuto. Os números continuam conectados." });
    if (data?.agent) setAgent(data.agent);
  };

  const licenseActive = info?.license?.status === "active";

  return (
    <AppLayout>
      <div className="space-y-6 p-4 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold">
              <Smartphone className="h-6 w-6 text-emerald-600" /> Evolution Go
            </h1>
            <p className="text-sm text-muted-foreground">API de WhatsApp da Evolution Foundation instalada junto com o OmniFlow.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={load} disabled={loading}>
              <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Atualizar
            </Button>
            <Button variant="outline" asChild disabled={!info?.online}>
              <a href="/evolution-go/painel" target="_blank" rel="noopener">
                <ExternalLink className="mr-2 h-4 w-4" /> Abrir painel da Evolution Go
              </a>
            </Button>
            <Button onClick={provision} disabled={!!busy || !info?.enabled}>
              {busy === "provision" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Rocket className="mr-2 h-4 w-4" />} Provisionar agora
            </Button>
          </div>
        </div>

        {error && (
          <Alert variant="destructive">
            <CircleAlert className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {info && !info.enabled && (
          <Alert>
            <Terminal className="h-4 w-4" />
            <AlertTitle>Evolution Go desligada</AlertTitle>
            <AlertDescription className="text-sm">
              Em VPS, instale com <code className="rounded bg-muted px-1">sudo bash scripts/install-evolution-go.sh</code> (ou use a instalação
              Docker completa). Hospedagens compartilhadas (cPanel) não rodam a Evolution Go; nelas use um servidor próprio na tela de canais.
            </AlertDescription>
          </Alert>
        )}

        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center gap-2">
                <Server className="h-4 w-4" /> Serviço
              </CardDescription>
              <CardTitle className="text-lg">
                {loading ? "…" : info?.online ? <Badge className="bg-emerald-500">Online</Badge> : <Badge variant="destructive">Fora do ar</Badge>}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-xs text-muted-foreground">
              <div>
                API: <span className="font-mono">{info?.url || "-"}</span>
              </div>
              <div>
                Webhooks para: <span className="font-mono">{info?.webhook_base_url || "-"}</span>
              </div>
              <div>Versão fixada no OmniFlow: {info?.pinned_version || "-"}</div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4" /> Licença
              </CardDescription>
              <CardTitle className="text-lg">
                {loading ? "…" : licenseActive ? <Badge className="bg-emerald-500">Ativa</Badge> : <Badge variant="secondary">Não ativada</Badge>}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs text-muted-foreground">
              <p>A Evolution Foundation exige uma licença (gratuita para começar) para liberar a API.</p>
              {!licenseActive && info?.online && (
                <Button size="sm" onClick={activateLicense} disabled={!!busy}>
                  {busy === "license" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <BadgeCheck className="mr-2 h-4 w-4" />} Ativar licença
                </Button>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardDescription className="flex items-center gap-2">
                <Rocket className="h-4 w-4" /> Provisionamento automático
              </CardDescription>
              <CardTitle className="text-lg">{info?.provisioning ? provisioningText[info.provisioning.status] || info.provisioning.status : "Ainda não executado"}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-1 text-xs text-muted-foreground">
              <p>{info?.provisioning?.message}</p>
              {info?.provisioning?.ran_at && <p>Última execução: {new Date(info.provisioning.ran_at).toLocaleString("pt-BR")}</p>}
              <p>Rotina automática: {info?.auto_provision ? "ligada (a cada 5 minutos)" : "desligada"}</p>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Canais no servidor</CardTitle>
            <CardDescription>Números de WhatsApp conectados pela Evolution Go, de todas as empresas.</CardDescription>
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
                    <TableCell>
                      <Badge variant={c.connection_state === "open" ? "default" : "secondary"}>{connectionLabel(c.connection_state).label}</Badge>
                    </TableCell>
                  </TableRow>
                ))}
                {!loading && !info?.channels?.length && (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center text-sm text-muted-foreground">
                      Nenhum canal Evolution Go ainda.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Atualizar a Evolution Go</CardTitle>
            <CardDescription>
              Sempre pelo GitHub, sem esperar versão nova: pela Evolution Go definida no seu projeto ou pelo último código oficial. A sessão dos números é mantida: não precisa ler o QR Code de novo. Se a nova não subir, a anterior volta sozinha.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => askEvolution("omniflow")} disabled={!!busy || evoRunning}>
                {busy === "update-omniflow" || evoRunning ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                Atualizar pelo meu projeto
              </Button>
              <Button variant="outline" onClick={() => askEvolution("oficial")} disabled={!!busy || evoRunning}>
                Atualizar pelo projeto oficial (último código)
              </Button>
            </div>
            {evoJob && (
              <Alert variant={evoJob.state === "error" ? "destructive" : "default"}>
                {evoJob.state === "error" ? <CircleAlert className="h-4 w-4" /> : evoJob.state === "done" ? <BadgeCheck className="h-4 w-4" /> : <Loader2 className="h-4 w-4 animate-spin" />}
                <AlertTitle>{evoJob.state === "done" ? "Atualizada" : evoJob.state === "error" ? "A atualização falhou" : "Atualizando…"}</AlertTitle>
                <AlertDescription>{evoJob.message}</AlertDescription>
              </Alert>
            )}
            {agent && !agent.agent_online && (
              <p className="text-xs text-muted-foreground">
                O agente de atualização do servidor ainda não respondeu. Rode uma vez no servidor:{" "}
                <code className="font-mono break-all">{agent.agent_install}</code>
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Manutenção pelo terminal</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 text-xs md:grid-cols-2">
            {[
              ["Status e licença", "bash scripts/evolution-go.sh status"],
              ["Logs em tempo real", "bash scripts/evolution-go.sh logs"],
              ["Atualizar (versão do OmniFlow)", "sudo bash scripts/evolution-go.sh update"],
              ["Atualizar (última oficial)", "sudo bash scripts/evolution-go.sh update --source oficial"],
              ["Backup", "sudo bash scripts/evolution-go.sh backup"],
              ["Reconectar instância", "php artisan evolution-go:reconnect NOME"],
            ].map(([label, cmd]) => (
              <div key={cmd} className="rounded-md border p-2">
                <div className="text-muted-foreground">{label}</div>
                <code className="font-mono">{cmd}</code>
              </div>
            ))}
            <a
              className="col-span-full inline-flex items-center gap-1 text-primary underline"
              href="https://github.com/Edton180/omniflow-connect-pay/blob/main/docs/evolution-go/README.md"
              target="_blank"
              rel="noreferrer"
            >
              Guia completo da Evolution Go <ExternalLink className="h-3 w-3" />
            </a>
          </CardContent>
        </Card>
      </div>
      <ConfirmPasswordDialog ask={ask} onClose={() => setAsk(null)} />
    </AppLayout>
  );
}
