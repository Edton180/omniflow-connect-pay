/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Super admin › Domínios e SSL: domínio do sistema e da Evolution Go, conferência
 * de DNS e certificado, aplicação automática pelo servidor e renovação do HTTPS.
 */
import { useCallback, useEffect, useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/db";
import { CheckCircle2, CircleAlert, Copy, Globe, Loader2, Lock, RefreshCw, Server, ShieldCheck, XCircle } from "lucide-react";

type Status = { state?: "pending" | "applying" | "applied" | "error"; message?: string; updated_at?: string };
type Renewal = {
  state?: "pending" | "applying" | "ok" | "error";
  auto?: boolean;
  message?: string;
  updated_at?: string;
  last_renewal_at?: string;
  last_renewal_message?: string;
};
type Cert = { domain: string; valid: boolean; issuer?: string; expires_at?: string; days_left?: number; error?: string };
type Info = {
  mode: string;
  agent: boolean;
  server_ip: string | null;
  current: { system_domain: string; system_url: string; evolution_domain: string; evolution_enabled: boolean; acme_email: string; evolution_url?: string | null; evolution_suggested?: string };
  request: { system_domain?: string; evolution_domain?: string; requested_at?: string };
  status: Status;
  renewal?: Renewal;
};
type Check = {
  dns: { records: string[]; cname: string | null; server_ip: string | null; points_here: boolean; resolves: boolean };
  ssl: { valid: boolean; issuer?: string; expires_at?: string; days_left?: number; error?: string };
};

const fmtDate = (iso?: string) =>
  iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "";

const MODE_LABEL: Record<string, string> = { docker: "Docker", vps: "VPS (Nginx)", hospedagem: "Hospedagem (cPanel)" };

export default function SuperAdminDomains() {
  const { toast } = useToast();
  const [info, setInfo] = useState<Info | null>(null);
  const [system, setSystem] = useState("");
  const [evolution, setEvolution] = useState("");
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [checks, setChecks] = useState<Record<string, Check | "loading" | undefined>>({});
  const [certs, setCerts] = useState<Cert[] | null>(null);
  const [renewBefore, setRenewBefore] = useState(20);
  const [renewing, setRenewing] = useState(false);

  const load = useCallback(async (fill = false) => {
    const { data, error } = await db.functions.invoke("system-domain", { body: { action: "get" } });
    if (error) {
      toast({ title: "Erro", description: error.message, variant: "destructive" });
      return;
    }
    setInfo(data);
    if (fill) {
      setSystem(data.request?.system_domain || data.current.system_domain || "");
      // Sem domínio próprio ainda: já vem preenchido com o subdomínio sugerido (evolution.seudominio)
      setEvolution(data.request?.evolution_domain || data.current.evolution_domain || data.current.evolution_suggested || "");
      setEmail(data.current.acme_email || "");
    }
  }, [toast]);

  const loadCerts = useCallback(async () => {
    const { data, error } = await db.functions.invoke("system-domain", { body: { action: "certificates" } });
    if (error) {
      setCerts([]);
      return;
    }
    setCerts(data.certificates || []);
    if (data.renew_before_days) setRenewBefore(data.renew_before_days);
    setInfo((cur) => (cur ? { ...cur, renewal: data.renewal } : cur));
  }, []);

  useEffect(() => {
    load(true);
    loadCerts();
  }, [load, loadCerts]);

  // Acompanha a renovação pelo servidor e relê a validade quando ela termina
  const renewalState = info?.renewal?.state;
  useEffect(() => {
    if (renewalState !== "pending" && renewalState !== "applying") return;
    const t = window.setInterval(async () => {
      const { data } = await db.functions.invoke("system-domain", { body: { action: "get" } });
      if (!data) return;
      setInfo(data);
      if (data.renewal?.state !== "pending" && data.renewal?.state !== "applying") loadCerts();
    }, 5000);
    return () => window.clearInterval(t);
  }, [renewalState, loadCerts]);

  const renew = async () => {
    setRenewing(true);
    const { data, error } = await db.functions.invoke("system-domain", { body: { action: "renew" } });
    setRenewing(false);
    if (error) {
      toast({ title: "Não foi possível renovar", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Renovação pedida", description: data.message });
    load();
  };

  // Acompanha a aplicação pelo servidor
  useEffect(() => {
    if (info?.status?.state !== "pending" && info?.status?.state !== "applying") return;
    const t = window.setInterval(() => load(), 5000);
    return () => window.clearInterval(t);
  }, [info?.status?.state, load]);

  const check = async (domain: string) => {
    if (!domain) return;
    setChecks((c) => ({ ...c, [domain]: "loading" }));
    const { data, error } = await db.functions.invoke("system-domain", { body: { action: "check", domain } });
    if (error) {
      setChecks((c) => ({ ...c, [domain]: undefined }));
      toast({ title: "Erro", description: error.message, variant: "destructive" });
      return;
    }
    setChecks((c) => ({ ...c, [domain]: data }));
  };

  const save = async () => {
    setSaving(true);
    const { data, error } = await db.functions.invoke("system-domain", {
      body: { action: "save", system_domain: system, evolution_domain: evolution, acme_email: email },
    });
    setSaving(false);
    if (error) {
      toast({ title: "Não foi possível salvar", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: data.applied ? "Endereço atualizado" : "Pedido enviado ao servidor", description: data.message });
    load();
  };

  const copy = (text: string) => {
    navigator.clipboard.writeText(text);
    toast({ title: "Copiado" });
  };

  if (!info) {
    return (
      <AppLayout>
        <div className="flex justify-center py-24"><Loader2 className="h-8 w-8 animate-spin" /></div>
      </AppLayout>
    );
  }

  const st = info.status || {};
  const busy = st.state === "pending" || st.state === "applying";
  const rn = info.renewal || {};
  const renewBusy = rn.state === "pending" || rn.state === "applying";

  const DomainCheck = ({ domain }: { domain: string }) => {
    const c = checks[domain];
    if (!domain) return null;
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Button type="button" variant="outline" size="sm" onClick={() => check(domain)} disabled={c === "loading"}>
          {c === "loading" ? <Loader2 className="mr-2 h-3 w-3 animate-spin" /> : <RefreshCw className="mr-2 h-3 w-3" />}
          Verificar DNS e SSL
        </Button>
        {c && c !== "loading" && (
          <>
            {c.dns.points_here ? (
              <Badge className="bg-green-600"><CheckCircle2 className="mr-1 h-3 w-3" /> DNS aponta para este servidor</Badge>
            ) : c.dns.resolves ? (
              <Badge variant="destructive"><XCircle className="mr-1 h-3 w-3" /> Aponta para {c.dns.records.join(", ")}</Badge>
            ) : (
              <Badge variant="destructive"><XCircle className="mr-1 h-3 w-3" /> Não resolve ainda</Badge>
            )}
            {c.ssl.valid ? (
              <Badge variant="secondary"><Lock className="mr-1 h-3 w-3" /> SSL {c.ssl.issuer} · {c.ssl.days_left} dias</Badge>
            ) : (
              <Badge variant="outline">Sem certificado válido</Badge>
            )}
          </>
        )}
      </div>
    );
  };

  return (
    <AppLayout>
      <div className="p-4 md:p-8 space-y-6 max-w-4xl">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Globe className="h-6 w-6" /> Domínios e SSL</h1>
          <p className="text-muted-foreground">Endereço do sistema e da Evolution Go, com certificado HTTPS automático (Let's Encrypt).</p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2"><Server className="h-4 w-4" /> Servidor</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-3 text-sm">
            <div>
              <div className="text-muted-foreground">Endereço atual</div>
              <div className="font-medium break-all">{info.current.system_url}</div>
            </div>
            <div>
              <div className="text-muted-foreground">IP público</div>
              <div className="font-medium flex items-center gap-1">
                {info.server_ip || "não detectado"}
                {info.server_ip && <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => copy(info.server_ip!)}><Copy className="h-3 w-3" /></Button>}
              </div>
            </div>
            <div>
              <div className="text-muted-foreground">Instalação</div>
              <div className="font-medium">{MODE_LABEL[info.mode] || info.mode}</div>
            </div>
          </CardContent>
        </Card>

        {st.state && (
          <Alert variant={st.state === "error" ? "destructive" : "default"}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : st.state === "applied" ? <CheckCircle2 className="h-4 w-4" /> : <CircleAlert className="h-4 w-4" />}
            <AlertTitle>
              {st.state === "pending" && "Aguardando o servidor"}
              {st.state === "applying" && "Aplicando"}
              {st.state === "applied" && "Aplicado"}
              {st.state === "error" && "Não foi possível aplicar"}
            </AlertTitle>
            <AlertDescription>{st.message}</AlertDescription>
          </Alert>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="text-base">1. Aponte o DNS</CardTitle>
            <CardDescription>
              No painel do seu domínio, crie um registro <strong>A</strong> para cada endereço apontando para{" "}
              <strong>{info.server_ip || "o IP do servidor"}</strong>. A propagação leva de minutos a algumas horas.
            </CardDescription>
          </CardHeader>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">2. Informe os domínios</CardTitle>
            <CardDescription>
              {info.agent
                ? "Ao salvar, o servidor configura o proxy, emite os certificados e atualiza os webhooks dos canais em até 1 minuto."
                : "Na hospedagem, o endereço é atualizado na hora. Ative o SSL (AutoSSL) no painel da hospedagem."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="system">Domínio do sistema *</Label>
              <Input id="system" placeholder="atendimento.suaempresa.com.br" value={system} onChange={(e) => setSystem(e.target.value.trim().toLowerCase())} />
              <DomainCheck domain={system} />
            </div>

            {info.current.evolution_enabled && info.current.evolution_url && (
              <div className="rounded-lg border p-3 text-sm">
                <span className="text-muted-foreground">Endereço atual da Evolution Go: </span>
                <a className="font-medium underline break-all" href={`${info.current.evolution_url}/manager`} target="_blank" rel="noopener noreferrer">
                  {info.current.evolution_url}/manager
                </a>
              </div>
            )}

            {info.agent && info.current.evolution_enabled && (
              <div className="space-y-2">
                <Label htmlFor="evolution">Domínio da Evolution Go</Label>
                <Input id="evolution" placeholder={info.current.evolution_suggested || "evolution.suaempresa.com.br"} value={evolution} onChange={(e) => setEvolution(e.target.value.trim().toLowerCase())} />
                <p className="text-xs text-muted-foreground">
                  Preenchido automaticamente a partir do domínio do sistema. Crie o registro A desse endereço apontando para o
                  mesmo IP do sistema. Se o DNS ainda não existir, o domínio do sistema é aplicado e a Evolution Go entra
                  quando você salvar de novo. O OmniFlow continua falando com ela pela rede interna.
                </p>
                <DomainCheck domain={evolution} />
              </div>
            )}

            {info.agent && (
              <div className="space-y-2">
                <Label htmlFor="email">E-mail para o certificado</Label>
                <Input id="email" type="email" placeholder="ti@suaempresa.com.br" value={email} onChange={(e) => setEmail(e.target.value.trim())} />
                <p className="text-xs text-muted-foreground">Recebe os avisos do Let's Encrypt. A renovação é automática.</p>
              </div>
            )}

            <Alert>
              <CircleAlert className="h-4 w-4" />
              <AlertDescription>
                Depois de aplicar, o sistema passa a abrir em <strong>https://{system || "seu-dominio"}</strong>. Entre de novo pelo novo endereço.
              </AlertDescription>
            </Alert>

            <Button onClick={save} disabled={saving || busy || !system}>
              {(saving || busy) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {info.agent ? "Salvar e aplicar" : "Salvar endereço"}
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2"><ShieldCheck className="h-4 w-4" /> 3. Certificado HTTPS</CardTitle>
            <CardDescription>
              {info.agent
                ? info.mode === "docker"
                  ? "Renovação automática: o Caddy renova sozinho 30 dias antes de vencer, e o sistema confere duas vezes por dia."
                  : `Renovação automática: o certbot do servidor confere duas vezes por dia e renova 30 dias antes de vencer. Se faltarem ${renewBefore} dias ou menos, o próprio sistema pede a renovação.`
                : "Na hospedagem, o certificado é emitido e renovado pelo AutoSSL do painel da hospedagem."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {certs === null ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Lendo os certificados...</div>
            ) : certs.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum domínio com certificado ainda. Salve o domínio do sistema acima.</p>
            ) : (
              <div className="divide-y rounded-lg border">
                {certs.map((c) => (
                  <div key={c.domain} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
                    <div>
                      <div className="font-medium break-all">{c.domain}</div>
                      <div className="text-muted-foreground">
                        {c.valid
                          ? `${c.issuer || "Certificado"} · vence em ${fmtDate(c.expires_at)}`
                          : c.error || "Sem certificado válido"}
                      </div>
                    </div>
                    {!c.valid ? (
                      <Badge variant="destructive"><XCircle className="mr-1 h-3 w-3" /> Inválido ou ausente</Badge>
                    ) : (c.days_left ?? 0) <= renewBefore ? (
                      <Badge className="bg-amber-500"><CircleAlert className="mr-1 h-3 w-3" /> {c.days_left} dias</Badge>
                    ) : (
                      <Badge className="bg-green-600"><CheckCircle2 className="mr-1 h-3 w-3" /> {c.days_left} dias</Badge>
                    )}
                  </div>
                ))}
              </div>
            )}

            {rn.state && (
              <Alert variant={rn.state === "error" ? "destructive" : "default"}>
                {renewBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : rn.state === "ok" ? <CheckCircle2 className="h-4 w-4" /> : <CircleAlert className="h-4 w-4" />}
                <AlertTitle>
                  {rn.state === "pending" && "Aguardando o servidor renovar"}
                  {rn.state === "applying" && "Renovando"}
                  {rn.state === "ok" && (rn.auto ? "Renovação automática concluída" : "Renovação concluída")}
                  {rn.state === "error" && "A renovação falhou"}
                  {rn.updated_at && <span className="ml-2 font-normal text-muted-foreground">{fmtDate(rn.updated_at)}</span>}
                </AlertTitle>
                <AlertDescription>{rn.message}</AlertDescription>
              </Alert>
            )}
            {rn.last_renewal_at && rn.state !== "ok" && (
              <p className="text-xs text-muted-foreground">Última renovação: {fmtDate(rn.last_renewal_at)}</p>
            )}

            {info.agent && (
              <div className="flex flex-wrap gap-2">
                <Button onClick={renew} disabled={renewing || renewBusy || !certs?.length}>
                  {(renewing || renewBusy) ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}
                  Renovar agora
                </Button>
                <Button variant="outline" onClick={() => { setCerts(null); loadCerts(); }} disabled={certs === null}>
                  Conferir validade
                </Button>
              </div>
            )}
            {info.agent && (
              <p className="text-xs text-muted-foreground">
                O Let's Encrypt só troca o certificado quando faltam 30 dias ou menos. Antes disso, "Renovar agora" apenas confere
                e emite o que estiver faltando.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </AppLayout>
  );
}
