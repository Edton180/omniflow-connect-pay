/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Super admin › Domínios e SSL: domínio do sistema e da Evolution Go, conferência
 * de DNS e certificado, e aplicação automática pelo servidor.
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
type Info = {
  mode: string;
  agent: boolean;
  server_ip: string | null;
  current: { system_domain: string; system_url: string; evolution_domain: string; evolution_enabled: boolean; acme_email: string; evolution_url?: string | null; evolution_suggested?: string };
  request: { system_domain?: string; evolution_domain?: string; requested_at?: string };
  status: Status;
  certificates?: Certs;
};
type Cert = { role: "system" | "evolution"; domain: string; state: "ok" | "expiring" | "expired" | "invalid"; valid: boolean; issuer?: string; expires_at?: string; days_left?: number; error?: string };
type Certs = {
  checked_at?: string;
  https?: boolean;
  certificates?: Cert[];
  issue_requested_at?: string | null;
  alert_days?: number;
  method?: { by: string; label: string; detail: string };
  renewal?: { state?: "pending" | "running" | "ok" | "error"; source?: "panel" | "auto" | null; message?: string; updated_at?: string; last_renewed_at?: string };
};
type Check = {
  dns: { records: string[]; cname: string | null; server_ip: string | null; points_here: boolean; resolves: boolean };
  ssl: { valid: boolean; issuer?: string; expires_at?: string; days_left?: number; error?: string };
};

const fmtDate = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "");
const ROLE_LABEL: Record<string, string> = { system: "Sistema", evolution: "Evolution Go" };

const MODE_LABEL: Record<string, string> = { docker: "Docker", vps: "VPS (Nginx)", hospedagem: "Hospedagem (cPanel)" };

export default function SuperAdminDomains() {
  const { toast } = useToast();
  const [info, setInfo] = useState<Info | null>(null);
  const [system, setSystem] = useState("");
  const [evolution, setEvolution] = useState("");
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);
  const [checks, setChecks] = useState<Record<string, Check | "loading" | undefined>>({});
  const [certBusy, setCertBusy] = useState<"check" | "renew" | null>(null);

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

  useEffect(() => {
    load(true);
  }, [load]);

  // Acompanha a aplicação (e a renovação do certificado) pelo servidor
  const renewalState = info?.certificates?.renewal?.state;
  useEffect(() => {
    const domainBusy = info?.status?.state === "pending" || info?.status?.state === "applying";
    const renewBusy = renewalState === "pending" || renewalState === "running";
    if (!domainBusy && !renewBusy) return;
    const t = window.setInterval(() => load(), 5000);
    return () => window.clearInterval(t);
  }, [info?.status?.state, renewalState, load]);

  const checkCertificates = async () => {
    setCertBusy("check");
    const { data, error } = await db.functions.invoke("system-domain", { body: { action: "certificates" } });
    setCertBusy(null);
    if (error) {
      toast({ title: "Erro", description: error.message, variant: "destructive" });
      return;
    }
    setInfo((i) => (i ? { ...i, certificates: data.certificates } : i));
  };

  const renew = async () => {
    setCertBusy("renew");
    const { data, error } = await db.functions.invoke("system-domain", { body: { action: "renew" } });
    setCertBusy(null);
    if (error) {
      toast({ title: "Não foi possível pedir a renovação", description: error.message, variant: "destructive" });
      return;
    }
    toast({ title: "Renovação pedida", description: data.message });
    load();
  };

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

        <CertificateCard
          certs={info.certificates}
          agent={info.agent}
          busy={certBusy}
          onCheck={checkCertificates}
          onRenew={renew}
        />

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
      </div>
    </AppLayout>
  );
}

function CertBadge({ cert }: { cert: Cert }) {
  if (cert.state === "ok") return <Badge className="bg-green-600"><CheckCircle2 className="mr-1 h-3 w-3" /> Válido · {cert.days_left} dias</Badge>;
  if (cert.state === "expiring") return <Badge className="bg-amber-500 text-black"><CircleAlert className="mr-1 h-3 w-3" /> Vence em {cert.days_left} dias</Badge>;
  if (cert.state === "expired") return <Badge variant="destructive"><XCircle className="mr-1 h-3 w-3" /> Vencido</Badge>;
  return <Badge variant="destructive"><XCircle className="mr-1 h-3 w-3" /> Sem certificado válido</Badge>;
}

function CertificateCard({ certs, agent, busy, onCheck, onRenew }: {
  certs?: Certs;
  agent: boolean;
  busy: "check" | "renew" | null;
  onCheck: () => void;
  onRenew: () => void;
}) {
  const list = certs?.certificates || [];
  const renewal = certs?.renewal || {};
  const renewing = renewal.state === "pending" || renewal.state === "running";
  const problem = list.some((c) => c.state !== "ok");
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2"><ShieldCheck className="h-4 w-4" /> Certificado HTTPS</CardTitle>
        <CardDescription>
          Renovação automática por <strong>{certs?.method?.label || "Let's Encrypt"}</strong>. {certs?.method?.detail}
          {" "}O sistema confere a validade duas vezes por dia e avisa os super administradores por e-mail se faltarem{" "}
          {certs?.alert_days ?? 14} dias ou menos.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {list.length === 0 ? (
          <p className="text-muted-foreground">
            {certs?.checked_at ? "Nenhum domínio próprio em uso ainda: o sistema abre pelo IP, sem certificado." : "Ainda não conferido. Clique em Conferir agora."}
          </p>
        ) : (
          <div className="divide-y rounded-lg border">
            {list.map((c) => (
              <div key={c.role + c.domain} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <div className="min-w-0">
                  <div className="font-medium break-all">{c.domain}</div>
                  <div className="text-xs text-muted-foreground">
                    {ROLE_LABEL[c.role] || c.role}
                    {c.valid && c.expires_at && <> · vence em {fmtDate(c.expires_at)}{c.issuer ? ` · emitido por ${c.issuer}` : ""}</>}
                    {!c.valid && c.error && <> · {c.error}</>}
                  </div>
                </div>
                <CertBadge cert={c} />
              </div>
            ))}
          </div>
        )}

        {certs?.issue_requested_at && certs.https === false && (
          <Alert>
            <CircleAlert className="h-4 w-4" />
            <AlertDescription>O domínio já aponta para este servidor: a emissão do certificado foi pedida automaticamente em {fmtDate(certs.issue_requested_at)}.</AlertDescription>
          </Alert>
        )}

        {renewal.state && (
          <Alert variant={renewal.state === "error" ? "destructive" : "default"}>
            {renewing ? <Loader2 className="h-4 w-4 animate-spin" /> : renewal.state === "ok" ? <CheckCircle2 className="h-4 w-4" /> : <CircleAlert className="h-4 w-4" />}
            <AlertTitle>
              {renewal.state === "pending" && (renewal.source === "auto" ? "Renovação pedida automaticamente" : "Renovação aguardando o servidor")}
              {renewal.state === "running" && "Renovando"}
              {renewal.state === "ok" && `Última conferência da renovação${renewal.updated_at ? ` · ${fmtDate(renewal.updated_at)}` : ""}`}
              {renewal.state === "error" && "A renovação falhou"}
            </AlertTitle>
            <AlertDescription>
              {renewal.message}
              {renewal.last_renewed_at && <span className="block text-xs text-muted-foreground mt-1">Certificado trocado pela última vez em {fmtDate(renewal.last_renewed_at)}.</span>}
            </AlertDescription>
          </Alert>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onCheck} disabled={busy !== null}>
            {busy === "check" ? <Loader2 className="mr-2 h-3 w-3 animate-spin" /> : <RefreshCw className="mr-2 h-3 w-3" />}
            Conferir agora
          </Button>
          {agent && (
            <Button type="button" variant={problem ? "default" : "outline"} size="sm" onClick={onRenew} disabled={busy !== null || renewing}>
              {busy === "renew" || renewing ? <Loader2 className="mr-2 h-3 w-3 animate-spin" /> : <Lock className="mr-2 h-3 w-3" />}
              Renovar agora
            </Button>
          )}
          {certs?.checked_at && <span className="text-xs text-muted-foreground">Conferido em {fmtDate(certs.checked_at)}</span>}
        </div>
      </CardContent>
    </Card>
  );
}
