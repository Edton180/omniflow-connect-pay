import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowLeft, LogOut, Globe, Copy, Check, Loader2, MessageCircle } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useVoltar } from "@/hooks/useVoltar";
import { useAuth } from "@/hooks/useAuth";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { db } from "@/lib/db";
import { useToast } from "@/hooks/use-toast";
import { ThemeToggle } from "@/components/ThemeToggle";
import { TenantSelector } from "@/components/common/TenantSelector";
import { useServerDetection } from "@/hooks/useServerDetection";

type FieldMode = "off" | "optional" | "required";

const FIELD_MODES: { value: FieldMode; label: string }[] = [
  { value: "off", label: "Não pedir" },
  { value: "optional", label: "Opcional" },
  { value: "required", label: "Obrigatório" },
];

export default function WebChatSetup() {
  const navigate = useNavigate();
  const voltar = useVoltar("/channels");
  const { signOut } = useAuth();
  const { tenantId, tenants, isSuperAdmin, setSelectedTenantId, loading: tenantLoading, hasAccess } = useTenantAccess();
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const { domain, channelCode, loading: detecting } = useServerDetection(tenantId || undefined);
  
  const [settings, setSettings] = useState({
    welcome_message: "Olá! Como podemos ajudar?",
    offline_message: "No momento não temos atendentes disponíveis. Deixe sua mensagem!",
    theme_color: "#8B5CF6",
    position: "bottom-right",
    show_agent_name: true,
    auto_open: false,
    pre_chat_enabled: true,
    header_title: "Suporte",
    pre_chat_title: "Olá! 👋",
    pre_chat_text: "Preencha seus dados para iniciar o atendimento",
    pre_chat_email: "optional" as FieldMode,
    pre_chat_phone: "off" as FieldMode,
  });

  useEffect(() => {
    if (tenantId) loadSettings(tenantId);
  }, [tenantId]);

  const loadSettings = async (tid: string) => {
    try {
      const { data: channel } = await db
        .from("channels")
        .select("config")
        .eq("tenant_id", tid)
        .eq("type", "webchat")
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();

      if (channel?.config) {
        const config = channel.config as any;
        setSettings({
          welcome_message: config.welcome_message || settings.welcome_message,
          offline_message: config.offline_message || settings.offline_message,
          theme_color: config.theme_color || settings.theme_color,
          position: config.position || settings.position,
          show_agent_name: config.show_agent_name ?? settings.show_agent_name,
          auto_open: config.auto_open ?? settings.auto_open,
          pre_chat_enabled: config.pre_chat_enabled ?? settings.pre_chat_enabled,
          header_title: config.header_title || settings.header_title,
          pre_chat_title: config.pre_chat_title || settings.pre_chat_title,
          pre_chat_text: config.pre_chat_text || settings.pre_chat_text,
          pre_chat_email: config.pre_chat_email || settings.pre_chat_email,
          pre_chat_phone: config.pre_chat_phone || settings.pre_chat_phone,
        });
      }
    } catch (error: any) {
      console.error("Error loading settings:", error);
    }
  };

  const generateEmbedCode = () => {
    if (!tenantId) return "";
    const projectUrl = window.location.origin;

    return `<!-- OmniFlow Web Chat -->
<script>
  (function() {
    window.omniflowConfig = {
      apiUrl: '${projectUrl}/api/webchat',
      tenantId: '${tenantId}',
      welcomeMessage: '${settings.welcome_message.replace(/'/g, "\\'")}',
      offlineMessage: '${settings.offline_message.replace(/'/g, "\\'")}',
      themeColor: '${settings.theme_color}',
      position: '${settings.position}',
      showAgentName: ${settings.show_agent_name},
      autoOpen: ${settings.auto_open},
      preChatEnabled: ${settings.pre_chat_enabled},
      headerTitle: ${JSON.stringify(settings.header_title)},
      preChatTitle: ${JSON.stringify(settings.pre_chat_title)},
      preChatText: ${JSON.stringify(settings.pre_chat_text)},
      preChatEmail: '${settings.pre_chat_email}',
      preChatPhone: '${settings.pre_chat_phone}'
    };
    
    var script = document.createElement('script');
    script.src = '${projectUrl}/webchat.js';
    script.async = true;
    document.head.appendChild(script);
  })();
</script>`;
  };

  const embedCode = generateEmbedCode();

  const handleCopy = () => {
    navigator.clipboard.writeText(embedCode);
    setCopied(true);
    toast({ title: "Código copiado!", description: "Cole no seu site antes do </body>" });
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSave = async () => {
    if (!tenantId) return;
    setLoading(true);
    try {
      const { data: existing } = await db
        .from("channels").select("id").eq("tenant_id", tenantId).eq("type", "webchat").order("created_at", { ascending: true }).limit(1).maybeSingle();

      const channelData = { tenant_id: tenantId, name: "Web Chat", type: "webchat", status: "active", config: settings };

      if (existing) {
        const { error } = await db.from("channels").update({ config: settings }).eq("id", existing.id);
        if (error) throw error;
      } else {
        const { error } = await db.from("channels").insert(channelData);
        if (error) throw error;
      }
      toast({ title: "Configurações salvas com sucesso!" });
    } catch (error: any) {
      toast({ title: "Erro ao salvar", description: error.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  if (tenantLoading) return <div className="min-h-screen flex items-center justify-center bg-background"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  if (!hasAccess) return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div className="text-center">
        <h2 className="text-xl font-bold mb-2">Acesso Restrito</h2>
        <p className="text-muted-foreground">Você não tem permissão para acessar esta página.</p>
        <Button onClick={() => navigate("/dashboard")} className="mt-4">Voltar ao Dashboard</Button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card sticky top-0 z-50">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" onClick={voltar}><ArrowLeft className="h-5 w-5" /></Button>
            <div className="h-10 w-10 rounded-lg bg-gradient-primary flex items-center justify-center text-primary-foreground shadow-glow"><Globe className="w-6 h-6" /></div>
            <div>
              <h1 className="text-xl font-bold">Web Chat</h1>
              <p className="text-xs text-foreground/60">Configure o chat para seu site</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {isSuperAdmin && tenants.length > 0 && <TenantSelector tenants={tenants} value={tenantId} onChange={setSelectedTenantId} />}
            <ThemeToggle />
            <Button variant="outline" size="icon" onClick={() => signOut()}><LogOut className="h-4 w-4" /></Button>
          </div>
        </div>
      </header>

      <div className="container mx-auto px-4 py-8">
        <div className="grid lg:grid-cols-3 gap-6">
          {/* Settings column */}
          <div className="lg:col-span-2 space-y-6">
            <Card>
              <CardHeader><CardTitle>Personalização</CardTitle><CardDescription>Customize a aparência e comportamento do chat</CardDescription></CardHeader>
              <CardContent className="space-y-4">
                <div>
                  <Label>Mensagem de Boas-vindas</Label>
                  <Textarea value={settings.welcome_message} onChange={(e) => setSettings({ ...settings, welcome_message: e.target.value })} rows={2} />
                </div>
                <div>
                  <Label>Mensagem Offline</Label>
                  <Textarea value={settings.offline_message} onChange={(e) => setSettings({ ...settings, offline_message: e.target.value })} rows={2} placeholder="Mensagem quando fora do horário de atendimento" />
                </div>
                <div>
                  <Label>Cor do Tema</Label>
                  <div className="flex gap-2">
                    <Input type="color" value={settings.theme_color} onChange={(e) => setSettings({ ...settings, theme_color: e.target.value })} className="w-20 h-10" />
                    <Input value={settings.theme_color} onChange={(e) => setSettings({ ...settings, theme_color: e.target.value })} />
                  </div>
                </div>
                <div className="flex items-center justify-between">
                  <div><Label>Mostrar Nome do Atendente</Label><p className="text-xs text-muted-foreground">Exibir quem está respondendo</p></div>
                  <Switch checked={settings.show_agent_name} onCheckedChange={(checked) => setSettings({ ...settings, show_agent_name: checked })} />
                </div>
                <div className="flex items-center justify-between">
                  <div><Label>Formulário Pré-Chat</Label><p className="text-xs text-muted-foreground">Pedir nome, e-mail e WhatsApp antes de iniciar</p></div>
                  <Switch checked={settings.pre_chat_enabled} onCheckedChange={(checked) => setSettings({ ...settings, pre_chat_enabled: checked })} />
                </div>
                {settings.pre_chat_enabled && (
                  <div className="space-y-3 rounded-lg border p-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <Label>Título do formulário</Label>
                        <Input value={settings.pre_chat_title} maxLength={80} onChange={(e) => setSettings({ ...settings, pre_chat_title: e.target.value })} />
                      </div>
                      <div>
                        <Label>Título do chat</Label>
                        <Input value={settings.header_title} maxLength={60} onChange={(e) => setSettings({ ...settings, header_title: e.target.value })} />
                      </div>
                    </div>
                    <div>
                      <Label>Texto do formulário</Label>
                      <Input value={settings.pre_chat_text} maxLength={200} onChange={(e) => setSettings({ ...settings, pre_chat_text: e.target.value })} />
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {([["pre_chat_email", "E-mail"], ["pre_chat_phone", "WhatsApp"]] as const).map(([key, label]) => (
                        <div key={key}>
                          <Label>{label}</Label>
                          <Select value={settings[key]} onValueChange={(v) => setSettings({ ...settings, [key]: v as FieldMode })}>
                            <SelectTrigger><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {FIELD_MODES.map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
                            </SelectContent>
                          </Select>
                        </div>
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground">O nome é sempre pedido. Com o WhatsApp, o visitante cai no mesmo contato quando falar pelo WhatsApp depois. Salve e copie o código de novo.</p>
                  </div>
                )}
                <div className="flex items-center justify-between">
                  <div><Label>Abrir Automaticamente</Label><p className="text-xs text-muted-foreground">Chat abre ao carregar a página</p></div>
                  <Switch checked={settings.auto_open} onCheckedChange={(checked) => setSettings({ ...settings, auto_open: checked })} />
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle>Código de Instalação</CardTitle><CardDescription>Cole este código no seu site antes do tag {`</body>`}</CardDescription></CardHeader>
              <CardContent className="space-y-4">
                <div className="relative">
                  <Textarea value={embedCode || "Aguardando..."} readOnly rows={15} className="font-mono text-xs" />
                  <Button variant="outline" size="sm" className="absolute top-2 right-2" onClick={handleCopy} disabled={!embedCode || detecting}>
                    {copied ? <><Check className="h-4 w-4 mr-1" />Copiado</> : <><Copy className="h-4 w-4 mr-1" />Copiar</>}
                  </Button>
                </div>
                <div className="rounded-lg bg-primary/5 p-4 space-y-2">
                  <h4 className="font-semibold text-sm">Como instalar:</h4>
                  <ol className="text-xs text-muted-foreground space-y-1 list-decimal list-inside">
                    <li>Copie o código acima</li>
                    <li>Abra o HTML do seu site</li>
                    <li>Cole o código antes do tag {`</body>`}</li>
                    <li>Salve e atualize seu site</li>
                    <li>O chat aparecerá automaticamente</li>
                  </ol>
                </div>
              </CardContent>
            </Card>

            <div className="flex gap-2">
              <Button variant="outline" onClick={() => navigate("/channels")} className="flex-1">Cancelar</Button>
              <Button onClick={handleSave} disabled={loading || detecting} className="flex-1">{loading ? "Salvando..." : "Salvar Configurações"}</Button>
            </div>
          </div>

          {/* Preview column */}
          <div className="lg:col-span-1">
            <Card className="sticky top-24">
              <CardHeader><CardTitle className="flex items-center gap-2"><MessageCircle className="h-4 w-4" />Preview do Widget</CardTitle></CardHeader>
              <CardContent className="space-y-4">
                <div className="relative bg-muted/50 rounded-lg p-4 min-h-[400px] flex flex-col justify-end items-end">
                  <div className="w-full bg-background rounded-xl shadow-lg overflow-hidden border mb-3">
                    <div className="px-3 py-2 text-white text-sm font-semibold flex justify-between items-center" style={{ background: settings.theme_color }}>
                      <span>💬 Suporte</span>
                      <span className="text-xs opacity-75">✕</span>
                    </div>
                    <div className="p-3 bg-muted/30 space-y-2 min-h-[120px]">
                      <div className="flex">
                        <div className="bg-background rounded-xl px-3 py-2 text-xs shadow-sm max-w-[80%]">
                          {settings.welcome_message || "Olá!"}
                        </div>
                      </div>
                      <div className="flex justify-end">
                        <div className="rounded-xl px-3 py-2 text-xs text-white max-w-[80%]" style={{ background: settings.theme_color }}>
                          Preciso de ajuda
                        </div>
                      </div>
                    </div>
                    <div className="p-2 border-t flex gap-1">
                      <div className="flex-1 border rounded-full px-3 py-1 text-xs text-muted-foreground">Digite...</div>
                      <div className="w-7 h-7 rounded-full flex items-center justify-center text-white text-xs" style={{ background: settings.theme_color }}>➤</div>
                    </div>
                  </div>
                  <div className="w-12 h-12 rounded-full flex items-center justify-center text-white text-lg shadow-lg cursor-default" style={{ background: settings.theme_color }}>💬</div>
                </div>
                
                {/* Live Test Widget */}
                <div className="border-t pt-4">
                  <h4 className="font-semibold text-sm mb-2">🧪 Teste ao Vivo</h4>
                  <p className="text-xs text-muted-foreground mb-3">Teste o webchat real com as configurações atuais diretamente aqui.</p>
                  <Button variant="outline" className="w-full" onClick={() => {
                    const testWindow = window.open("", "webchat_test", "width=420,height=650");
                    if (testWindow) {
                      testWindow.document.write(`<!DOCTYPE html><html><head><title>Teste WebChat</title><style>body{margin:0;font-family:sans-serif;background:#f5f5f5;display:flex;align-items:center;justify-content:center;min-height:100vh}</style></head><body><div style="text-align:center;padding:20px"><h2>WebChat Test</h2><p>O widget aparecerá no canto inferior direito.</p></div>${embedCode?.replace?.(/</g,"<") || ""}</body></html>`);
                      testWindow.document.close();
                    }
                  }}>
                    <Globe className="h-4 w-4 mr-2" /> Abrir Teste em Nova Janela
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
