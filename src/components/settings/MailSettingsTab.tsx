/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * E-mail de saída do sistema (recuperação de senha, avisos de cobrança, convites).
 */
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Mail, Save, Send, Info } from "lucide-react";
import { toast } from "sonner";
import { db } from "@/lib/db";

type Mail = {
  enabled: boolean;
  host: string;
  port: number;
  encryption: "tls" | "ssl" | "none";
  username: string;
  password: string;
  from_address: string;
  from_name: string;
  has_password?: boolean;
  source?: "painel" | "env" | "nenhum";
  env_host?: string | null;
};

/** Servidores mais usados: preenchem servidor, porta e criptografia. */
const PRESETS: Record<string, { label: string; host: string; port: number; encryption: Mail["encryption"]; hint: string }> = {
  gmail: { label: "Gmail / Google Workspace", host: "smtp.gmail.com", port: 587, encryption: "tls", hint: "Ative a verificação em duas etapas e crie uma \"senha de app\" em myaccount.google.com/apppasswords. Use essa senha aqui." },
  outlook: { label: "Outlook / Microsoft 365", host: "smtp.office365.com", port: 587, encryption: "tls", hint: "Use o e-mail completo como usuário. No Microsoft 365 o administrador precisa liberar o SMTP autenticado da caixa." },
  hostinger: { label: "Hostinger", host: "smtp.hostinger.com", port: 465, encryption: "ssl", hint: "Use o e-mail e a senha criados no hPanel." },
  zoho: { label: "Zoho Mail", host: "smtp.zoho.com", port: 465, encryption: "ssl", hint: "Contas no Brasil podem usar smtp.zoho.com; contas da UE usam smtp.zoho.eu." },
  sendgrid: { label: "SendGrid", host: "smtp.sendgrid.net", port: 587, encryption: "tls", hint: "Usuário: apikey. Senha: a chave de API do SendGrid." },
  ses: { label: "Amazon SES", host: "email-smtp.us-east-1.amazonaws.com", port: 587, encryption: "tls", hint: "Troque a região no servidor e use as credenciais SMTP geradas no console do SES." },
  brevo: { label: "Brevo (Sendinblue)", host: "smtp-relay.brevo.com", port: 587, encryption: "tls", hint: "Use o login e a chave SMTP da conta Brevo." },
  cpanel: { label: "cPanel (e-mail do domínio)", host: "mail.seudominio.com.br", port: 465, encryption: "ssl", hint: "Troque pelo seu domínio. Os dados ficam em cPanel › Contas de e-mail › Configurar cliente de e-mail." },
};

const EMPTY: Mail = { enabled: true, host: "", port: 587, encryption: "tls", username: "", password: "", from_address: "", from_name: "" };

export function MailSettingsTab() {
  const [mail, setMail] = useState<Mail>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testTo, setTestTo] = useState("");
  const [hint, setHint] = useState("");

  useEffect(() => {
    db.functions.invoke("mail-settings", { body: { action: "get" } }).then(({ data }) => {
      if (data?.settings) setMail({ ...EMPTY, ...data.settings, password: "" });
      setLoading(false);
    });
  }, []);

  const set = <K extends keyof Mail>(k: K, v: Mail[K]) => setMail((m) => ({ ...m, [k]: v }));

  const preset = (key: string) => {
    const p = PRESETS[key];
    if (!p) return;
    setMail((m) => ({ ...m, host: p.host, port: p.port, encryption: p.encryption }));
    setHint(p.hint);
  };

  const save = async () => {
    setSaving(true);
    const { data, error } = await db.functions.invoke("mail-settings", { body: { action: "save", settings: mail } });
    setSaving(false);
    if (error || data?.success === false) return toast.error(data?.error || error?.message || "Não foi possível salvar.");
    setMail({ ...EMPTY, ...data.settings, password: "" });
    toast.success("E-mail de saída salvo.");
  };

  const test = async () => {
    setTesting(true);
    const { data, error } = await db.functions.invoke("mail-settings", { body: { action: "test", to: testTo } });
    setTesting(false);
    if (error || data?.success === false) return toast.error(data?.error || error?.message || "O teste falhou.");
    toast.success(data.message);
  };

  if (loading) {
    return <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2"><Mail className="h-5 w-5" />E-mail de saída (SMTP)</CardTitle>
            {mail.source === "painel" && <Badge>Em uso: configurado aqui</Badge>}
            {mail.source === "env" && <Badge variant="secondary">Em uso: arquivo .env ({mail.env_host})</Badge>}
            {mail.source === "nenhum" && <Badge variant="destructive">Não configurado</Badge>}
          </div>
          <CardDescription>
            Usado na recuperação de senha ("Esqueceu a senha?"), nos avisos de cobrança e nos convites. Sem isso, ninguém consegue
            recuperar a senha pelo e-mail.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between rounded-lg border p-3">
            <div>
              <Label htmlFor="mail-enabled">Usar esta configuração</Label>
              <p className="text-xs text-muted-foreground">Desligado, o sistema volta a usar as variáveis MAIL_* do arquivo .env.</p>
            </div>
            <Switch id="mail-enabled" checked={mail.enabled} onCheckedChange={(v) => set("enabled", v)} />
          </div>

          <div className="space-y-2">
            <Label>Provedor (preenche servidor e porta)</Label>
            <Select onValueChange={preset}>
              <SelectTrigger><SelectValue placeholder="Escolha para preencher, ou digite abaixo" /></SelectTrigger>
              <SelectContent>
                {Object.entries(PRESETS).map(([k, p]) => <SelectItem key={k} value={k}>{p.label}</SelectItem>)}
              </SelectContent>
            </Select>
            {hint && (
              <Alert><Info className="h-4 w-4" /><AlertDescription>{hint}</AlertDescription></Alert>
            )}
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="mail-host">Servidor SMTP</Label>
              <Input id="mail-host" value={mail.host} onChange={(e) => set("host", e.target.value)} placeholder="smtp.seuprovedor.com" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="mail-port">Porta</Label>
              <Input id="mail-port" type="number" value={mail.port} onChange={(e) => set("port", Number(e.target.value) || 587)} />
            </div>
          </div>

          <div className="space-y-2">
            <Label>Criptografia</Label>
            <Select value={mail.encryption} onValueChange={(v) => set("encryption", v as Mail["encryption"])}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="tls">TLS / STARTTLS (porta 587)</SelectItem>
                <SelectItem value="ssl">SSL (porta 465)</SelectItem>
                <SelectItem value="none">Nenhuma (só servidor interno)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="mail-user">Usuário</Label>
              <Input id="mail-user" value={mail.username} onChange={(e) => set("username", e.target.value)} placeholder="contato@suaempresa.com.br" autoComplete="off" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="mail-pass">Senha</Label>
              <Input id="mail-pass" type="password" value={mail.password} onChange={(e) => set("password", e.target.value)} placeholder={mail.has_password ? "•••••••• (deixe em branco para manter)" : "Senha ou chave SMTP"} autoComplete="new-password" />
            </div>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="mail-from">E-mail do remetente</Label>
              <Input id="mail-from" type="email" value={mail.from_address} onChange={(e) => set("from_address", e.target.value)} placeholder="Igual ao usuário, se vazio" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="mail-from-name">Nome do remetente</Label>
              <Input id="mail-from-name" value={mail.from_name} onChange={(e) => set("from_name", e.target.value)} placeholder="Nome do sistema, se vazio" />
            </div>
          </div>

          <Button onClick={save} disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}Salvar
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Testar envio</CardTitle>
          <CardDescription>Salve primeiro. O teste usa a configuração salva.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 sm:flex-row">
          <Input type="email" value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="seu@email.com" />
          <Button variant="outline" onClick={test} disabled={testing || !testTo}>
            {testing ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Send className="h-4 w-4 mr-2" />}Enviar teste
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
