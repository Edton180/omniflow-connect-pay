/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Boas-vindas da empresa nova: credenciais de acesso pelo WhatsApp do super admin
 * (API WhatsApp BOB) e por e-mail, enviadas assim que a empresa é cadastrada.
 */
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { db } from "@/lib/db";
import { useAuth } from "@/hooks/useAuth";

type Welcome = {
  welcome_enabled: boolean;
  welcome_channel_id: string;
  welcome_whatsapp_text: string;
  welcome_email_subject: string;
  welcome_email_text: string;
};

type Channel = { id: string; name: string; type: string; status: string | null };

const EMPTY: Welcome = {
  welcome_enabled: true,
  welcome_channel_id: "",
  welcome_whatsapp_text: "",
  welcome_email_subject: "",
  welcome_email_text: "",
};

/** Texto padrão usado quando o campo fica em branco (igual ao do servidor). */
const DEFAULT_WHATSAPP =
  "Olá, {nome}! 👋\n\nA conta da *{empresa}* no {sistema} está pronta.\n\n*Acesso:* {link}\n*E-mail:* {email}\n*Senha:* {senha}\n\nTroque a senha no primeiro acesso. Qualquer dúvida, responda esta mensagem.";
const DEFAULT_SUBJECT = "Bem-vindo ao {sistema} - acesso da {empresa}";
const DEFAULT_EMAIL =
  "Olá, {nome}!\n\nA conta da {empresa} no {sistema} está pronta.\n\nAcesso: {link}\nE-mail: {email}\nSenha: {senha}\n{vencimento}\n\nPor segurança, troque a senha no primeiro acesso.\n\nEquipe {sistema}";

/** Só canais de WhatsApp da empresa do super admin enviam (a API WhatsApp BOB primeiro). */
const WHATSAPP_TYPES = ["whatsapp_bob", "evolution_go", "waba", "whatsapp", "zapi", "twilio"];

const MARKS = ["{nome}", "{empresa}", "{email}", "{senha}", "{link}", "{vencimento}", "{sistema}"];

export function WelcomeSettingsTab() {
  const { profile } = useAuth();
  const [values, setValues] = useState<Welcome>(EMPTY);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    db.functions.invoke("system-settings", { body: { action: "get" } }).then(({ data }) => {
      const s = data?.settings || {};
      setValues({
        welcome_enabled: s.welcome_enabled !== false,
        welcome_channel_id: s.welcome_channel_id || "",
        welcome_whatsapp_text: s.welcome_whatsapp_text || "",
        welcome_email_subject: s.welcome_email_subject || "",
        welcome_email_text: s.welcome_email_text || "",
      });
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    if (!profile?.tenant_id) return;
    db.from("channels")
      .select("id, name, type, status")
      .eq("tenant_id", profile.tenant_id)
      .in("type", WHATSAPP_TYPES)
      .then(({ data }) => setChannels((data || []) as Channel[]));
  }, [profile?.tenant_id]);

  const save = async () => {
    setSaving(true);
    try {
      const { data, error } = await db.functions.invoke("system-settings", { body: { action: "save", settings: values } });
      if (error || !data?.success) throw new Error(error?.message || "Erro ao salvar");
      toast.success("Boas-vindas salvas");
    } catch (e: any) {
      toast.error(e?.message || "Erro ao salvar");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center p-8">
        <Loader2 className="h-5 w-5 animate-spin" />
      </div>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Boas-vindas da empresa nova</CardTitle>
        <CardDescription>
          Ao cadastrar uma empresa, o administrador dela recebe as credenciais pelo WhatsApp do super admin e por e-mail.
          Marcas disponíveis nos textos: {MARKS.join(" ")}.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <Label htmlFor="welcome-enabled">Enviar boas-vindas</Label>
            <p className="text-sm text-muted-foreground">Desligue para cadastrar empresas sem avisar ninguém.</p>
          </div>
          <Switch
            id="welcome-enabled"
            checked={values.welcome_enabled}
            onCheckedChange={(v) => setValues({ ...values, welcome_enabled: v })}
          />
        </div>

        <div className="space-y-2">
          <Label>Canal que envia o WhatsApp</Label>
          <Select
            value={values.welcome_channel_id || "auto"}
            onValueChange={(v) => setValues({ ...values, welcome_channel_id: v === "auto" ? "" : v })}
          >
            <SelectTrigger>
              <SelectValue placeholder="Escolher canal" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">Automático (o primeiro canal conectado do super admin)</SelectItem>
              {channels.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name} ({c.type})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-sm text-muted-foreground">
            Sem nenhum canal de WhatsApp no super admin, só o e-mail é enviado.
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="welcome-wa">Mensagem do WhatsApp</Label>
          <Textarea
            id="welcome-wa"
            rows={8}
            placeholder={DEFAULT_WHATSAPP}
            value={values.welcome_whatsapp_text}
            onChange={(e) => setValues({ ...values, welcome_whatsapp_text: e.target.value })}
          />
          <p className="text-sm text-muted-foreground">Em branco, vale o texto padrão mostrado acima.</p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="welcome-subject">Assunto do e-mail</Label>
          <Input
            id="welcome-subject"
            placeholder={DEFAULT_SUBJECT}
            value={values.welcome_email_subject}
            onChange={(e) => setValues({ ...values, welcome_email_subject: e.target.value })}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="welcome-email">Texto do e-mail</Label>
          <Textarea
            id="welcome-email"
            rows={10}
            placeholder={DEFAULT_EMAIL}
            value={values.welcome_email_text}
            onChange={(e) => setValues({ ...values, welcome_email_text: e.target.value })}
          />
          <p className="text-sm text-muted-foreground">
            O e-mail usa o SMTP de Configurações › E-mail (SMTP). Sem ele configurado, só o WhatsApp é enviado.
          </p>
        </div>

        <Button onClick={save} disabled={saving}>
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          Salvar
        </Button>
      </CardContent>
    </Card>
  );
}
