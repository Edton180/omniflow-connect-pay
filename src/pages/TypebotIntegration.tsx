import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Bot, Copy, Check, ExternalLink, Zap, Globe, Eye, Code2, Paintbrush, Settings2, RefreshCw, MessageSquare, Link2 } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";

export default function TypebotIntegration() {
  const { profile, isSuperAdmin } = useAuth();
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState<string | null>(null);
  const [selectedChannels, setSelectedChannels] = useState<string[]>([]);

  const tenantId = profile?.tenant_id;

  const [config, setConfig] = useState({
    typebot_url: "",
    typebot_id: "",
    api_token: "",
    is_active: false,
    embed_position: "right" as "left" | "right",
    bubble_color: "#0066FF",
    bubble_text: "Fale conosco!",
    auto_open_delay: 0,
    hide_on_mobile: false,
    custom_css: "",
  });

  // Fetch channels for linking
  const { data: channels = [] } = useQuery({
    queryKey: ["channels-for-typebot", tenantId],
    queryFn: async () => {
      if (!tenantId && !isSuperAdmin) return [];
      const query = supabase.from("channels").select("id, name, type, status");
      if (tenantId) query.eq("tenant_id", tenantId);
      const { data } = await query.order("name");
      return data || [];
    },
    enabled: !!tenantId || isSuperAdmin,
  });

  // Load existing config from channel_configs
  const { data: existingConfig, isLoading } = useQuery({
    queryKey: ["typebot-config", tenantId],
    queryFn: async () => {
      if (!tenantId && !isSuperAdmin) return null;
      const query = supabase
        .from("channel_configs")
        .select("*")
        .eq("config_type", "typebot");
      if (tenantId) query.eq("tenant_id", tenantId);
      const { data } = await query.maybeSingle();
      return data;
    },
    enabled: !!tenantId || isSuperAdmin,
  });

  useEffect(() => {
    if (existingConfig?.config) {
      const c = existingConfig.config as any;
      setConfig(prev => ({
        ...prev,
        typebot_url: c.typebot_url || "",
        typebot_id: c.typebot_id || "",
        api_token: c.api_token || "",
        is_active: existingConfig.is_active ?? false,
        embed_position: c.embed_position || "right",
        bubble_color: c.bubble_color || "#0066FF",
        bubble_text: c.bubble_text || "Fale conosco!",
        auto_open_delay: c.auto_open_delay || 0,
        hide_on_mobile: c.hide_on_mobile || false,
        custom_css: c.custom_css || "",
      }));
      if (c.linked_channels && Array.isArray(c.linked_channels)) {
        setSelectedChannels(c.linked_channels);
      }
    }
  }, [existingConfig]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!tenantId && !isSuperAdmin) throw new Error("Tenant não encontrado");
      const payload = {
        config_type: "typebot",
        tenant_id: tenantId,
        is_active: config.is_active,
        config: {
          typebot_url: config.typebot_url,
          typebot_id: config.typebot_id,
          api_token: config.api_token,
          embed_position: config.embed_position,
          bubble_color: config.bubble_color,
          bubble_text: config.bubble_text,
          auto_open_delay: config.auto_open_delay,
          hide_on_mobile: config.hide_on_mobile,
          custom_css: config.custom_css,
          linked_channels: selectedChannels,
        },
      };

      if (existingConfig?.id) {
        const { error } = await supabase
          .from("channel_configs")
          .update(payload)
          .eq("id", existingConfig.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("channel_configs")
          .insert(payload);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success("Configuração do Typebot salva!");
      queryClient.invalidateQueries({ queryKey: ["typebot-config"] });
    },
    onError: (e: any) => toast.error("Erro: " + e.message),
  });

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopied(label);
    toast.success(`${label} copiado!`);
    setTimeout(() => setCopied(null), 2000);
  };

  const embedCode = `<!-- Typebot Embed -->
<script type="module">
  import Typebot from 'https://cdn.jsdelivr.net/npm/@typebot.io/js@0.3/dist/web.js'
  Typebot.initBubble({
    typebot: "${config.typebot_id}",
    apiHost: "${config.typebot_url || 'https://typebot.io'}",
    theme: {
      button: { backgroundColor: "${config.bubble_color}" },
      chatWindow: { backgroundColor: "#ffffff" },
    },
    previewMessage: {
      message: "${config.bubble_text}",
      autoShowDelay: ${config.auto_open_delay * 1000},
    },
  })
</script>`;

  return (
    <AppLayout>
      <div className="container mx-auto px-4 py-8 max-w-5xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center text-white shadow-lg">
              <Bot className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold">Integração Typebot</h1>
              <p className="text-sm text-muted-foreground">Chatbot visual com fluxos interativos</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Switch
              checked={config.is_active}
              onCheckedChange={(v) => setConfig(p => ({ ...p, is_active: v }))}
            />
            <Badge variant={config.is_active ? "default" : "secondary"}>
              {config.is_active ? "Ativo" : "Inativo"}
            </Badge>
          </div>
        </div>

        <Tabs defaultValue="config" className="space-y-6">
          <TabsList className="grid w-full grid-cols-5">
            <TabsTrigger value="config"><Settings2 className="h-4 w-4 mr-1.5" />Configuração</TabsTrigger>
            <TabsTrigger value="channels"><Link2 className="h-4 w-4 mr-1.5" />Canais</TabsTrigger>
            <TabsTrigger value="appearance"><Paintbrush className="h-4 w-4 mr-1.5" />Aparência</TabsTrigger>
            <TabsTrigger value="embed"><Code2 className="h-4 w-4 mr-1.5" />Embed</TabsTrigger>
            <TabsTrigger value="docs"><Globe className="h-4 w-4 mr-1.5" />Documentação</TabsTrigger>
          </TabsList>

          <TabsContent value="config">
            <Card>
              <CardHeader>
                <CardTitle>Conexão com Typebot</CardTitle>
                <CardDescription>Configure a URL do servidor e o ID do seu bot</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label>URL do Servidor Typebot</Label>
                  <Input
                    placeholder="https://typebot.io ou https://seu-typebot.com"
                    value={config.typebot_url}
                    onChange={(e) => setConfig(p => ({ ...p, typebot_url: e.target.value }))}
                  />
                  <p className="text-xs text-muted-foreground">URL da instância do Typebot (self-hosted ou cloud)</p>
                </div>

                <div className="space-y-2">
                  <Label>ID do Typebot (Slug)</Label>
                  <Input
                    placeholder="meu-chatbot-abc123"
                    value={config.typebot_id}
                    onChange={(e) => setConfig(p => ({ ...p, typebot_id: e.target.value }))}
                  />
                  <p className="text-xs text-muted-foreground">O slug público do seu bot (encontre nas configurações do Typebot)</p>
                </div>

                <div className="space-y-2">
                  <Label>API Token (opcional)</Label>
                  <Input
                    type="password"
                    placeholder="Token para API do Typebot"
                    value={config.api_token}
                    onChange={(e) => setConfig(p => ({ ...p, api_token: e.target.value }))}
                  />
                  <p className="text-xs text-muted-foreground">Necessário para recursos avançados como resultados de conversa</p>
                </div>

                <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
                  {saveMutation.isPending ? <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />}
                  Salvar Configuração
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="channels">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><Link2 className="h-5 w-5" /> Canais Vinculados</CardTitle>
                <CardDescription>Selecione quais canais de atendimento serão integrados com o Typebot</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {channels.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nenhum canal cadastrado. Crie canais na seção de Canais.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {channels.map((ch: any) => (
                      <label key={ch.id} className="flex items-center gap-3 p-3 border rounded-lg cursor-pointer hover:bg-muted/50 transition-colors">
                        <Checkbox
                          checked={selectedChannels.includes(ch.id)}
                          onCheckedChange={(checked) => {
                            setSelectedChannels(prev =>
                              checked ? [...prev, ch.id] : prev.filter((id: string) => id !== ch.id)
                            );
                          }}
                        />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">{ch.name}</p>
                          <p className="text-xs text-muted-foreground capitalize">{ch.type}</p>
                        </div>
                        <Badge variant={ch.status === "active" ? "default" : "secondary"} className="text-[10px]">
                          {ch.status === "active" ? "Ativo" : ch.status}
                        </Badge>
                      </label>
                    ))}
                  </div>
                )}
                {selectedChannels.length > 0 && (
                  <p className="text-xs text-muted-foreground">{selectedChannels.length} canal(is) vinculado(s)</p>
                )}
                <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
                  {saveMutation.isPending ? <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> : <Check className="mr-2 h-4 w-4" />}
                  Salvar Canais
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="appearance">
            <Card>
              <CardHeader>
                <CardTitle>Aparência do Widget</CardTitle>
                <CardDescription>Personalize como o chatbot aparece para os visitantes</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Posição do Botão</Label>
                    <Select value={config.embed_position} onValueChange={(v: "left" | "right") => setConfig(p => ({ ...p, embed_position: v }))}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="right">Direita</SelectItem>
                        <SelectItem value="left">Esquerda</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Cor do Botão</Label>
                    <div className="flex gap-2">
                      <Input
                        type="color"
                        value={config.bubble_color}
                        onChange={(e) => setConfig(p => ({ ...p, bubble_color: e.target.value }))}
                        className="w-14 h-10 p-1 cursor-pointer"
                      />
                      <Input
                        value={config.bubble_color}
                        onChange={(e) => setConfig(p => ({ ...p, bubble_color: e.target.value }))}
                        className="flex-1"
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label>Texto de Boas-vindas</Label>
                    <Input
                      value={config.bubble_text}
                      onChange={(e) => setConfig(p => ({ ...p, bubble_text: e.target.value }))}
                      placeholder="Fale conosco!"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Delay para Auto-Abrir (segundos)</Label>
                    <Input
                      type="number"
                      min={0}
                      value={config.auto_open_delay}
                      onChange={(e) => setConfig(p => ({ ...p, auto_open_delay: parseInt(e.target.value) || 0 }))}
                    />
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <Switch
                    checked={config.hide_on_mobile}
                    onCheckedChange={(v) => setConfig(p => ({ ...p, hide_on_mobile: v }))}
                  />
                  <Label>Ocultar em dispositivos móveis</Label>
                </div>

                <div className="space-y-2">
                  <Label>CSS Customizado</Label>
                  <Textarea
                    value={config.custom_css}
                    onChange={(e) => setConfig(p => ({ ...p, custom_css: e.target.value }))}
                    placeholder=".typebot-bubble { /* estilos */ }"
                    rows={4}
                  />
                </div>

                <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
                  Salvar Aparência
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="embed">
            <Card>
              <CardHeader>
                <CardTitle>Código de Embed</CardTitle>
                <CardDescription>Copie este código e cole no HTML do seu site para exibir o chatbot</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="relative">
                  <pre className="bg-muted p-4 rounded-lg text-xs overflow-x-auto whitespace-pre-wrap font-mono border">
                    {embedCode}
                  </pre>
                  <Button
                    size="sm"
                    variant="secondary"
                    className="absolute top-2 right-2"
                    onClick={() => copyToClipboard(embedCode, "Código embed")}
                  >
                    {copied === "Código embed" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  </Button>
                </div>

                <Card className="bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800">
                  <CardContent className="pt-4">
                    <div className="flex items-start gap-3">
                      <MessageSquare className="h-5 w-5 text-blue-500 mt-0.5" />
                      <div>
                        <p className="font-medium text-sm">Integração com WhatsApp & Telegram</p>
                        <p className="text-xs text-muted-foreground mt-1">
                          O Typebot pode ser conectado aos canais de atendimento do OmniFlow. Configure um webhook no Typebot 
                          para enviar resultados de conversas para o N8N ou diretamente para a API do sistema.
                        </p>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="docs">
            <div className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2"><Globe className="h-5 w-5" /> O que é o Typebot?</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-sm text-muted-foreground">
                  <p>
                    <strong className="text-foreground">Typebot</strong> é um construtor de chatbots conversacionais de código aberto. 
                    Ele permite criar fluxos visuais interativos com arrastar e soltar, sem necessidade de programação.
                  </p>
                  <ul className="list-disc pl-5 space-y-1">
                    <li>Crie fluxos de qualificação de leads</li>
                    <li>Automatize FAQ e suporte inicial</li>
                    <li>Colete dados de formulários conversacionais</li>
                    <li>Integre com WhatsApp, Telegram e WebChat</li>
                    <li>Use variáveis e lógica condicional avançada</li>
                    <li>Conecte com APIs externas (GPT, Google Sheets, etc.)</li>
                  </ul>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Como Integrar</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4 text-sm">
                  <div className="space-y-2">
                    <h4 className="font-semibold">1. Crie seu bot no Typebot</h4>
                    <p className="text-muted-foreground">Acesse <a href="https://typebot.io" target="_blank" rel="noopener" className="text-primary underline">typebot.io</a> ou sua instância self-hosted e crie um novo bot.</p>
                  </div>
                  <div className="space-y-2">
                    <h4 className="font-semibold">2. Configure a conexão</h4>
                    <p className="text-muted-foreground">Cole a URL do servidor e o ID (slug) do bot na aba "Configuração" acima.</p>
                  </div>
                  <div className="space-y-2">
                    <h4 className="font-semibold">3. Personalize a aparência</h4>
                    <p className="text-muted-foreground">Ajuste cores, posição e mensagem de boas-vindas na aba "Aparência".</p>
                  </div>
                  <div className="space-y-2">
                    <h4 className="font-semibold">4. Embed ou integre</h4>
                    <p className="text-muted-foreground">Use o código de embed na landing page ou conecte via webhook para receber resultados no sistema.</p>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Links Úteis</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {[
                    { label: "Documentação Oficial", url: "https://docs.typebot.io" },
                    { label: "API Reference", url: "https://docs.typebot.io/api-reference" },
                    { label: "GitHub (Open Source)", url: "https://github.com/baptisteArno/typebot.io" },
                    { label: "Typebot Cloud", url: "https://typebot.io" },
                  ].map((link) => (
                    <a
                      key={link.url}
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex items-center gap-2 text-sm text-primary hover:underline"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      {link.label}
                    </a>
                  ))}
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}
