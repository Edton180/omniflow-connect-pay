import { AppLayout } from "@/components/layout/AppLayout";
import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useVoltar } from "@/hooks/useVoltar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { ArrowLeft, Save, Settings, Clock, GitBranch, UserCog } from "lucide-react";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { BusinessHoursConfig } from "@/components/channels/BusinessHoursConfig";
import { ChannelAccountPanel } from "@/components/channels/ChannelAccountPanel";
import { OfficialCallsSettings } from "@/components/calls/OfficialCallsSettings";

interface ChatbotConfig {
  greeting_message: string;
  timeout_message: string;
  offline_message: string;
  timeout_seconds: number;
  is_active: boolean;
  // Mensagens do atendimento (vazias = não envia)
  accept_message?: string;
  transfer_message?: string;
  queue_position_message?: string;
  close_message?: string;
  auto_close_minutes?: number;
  auto_close_message?: string;
  default_reply_message?: string;
  default_media_reply_message?: string;
  birthday_message?: string;
  require_tag_to_close?: boolean;
  [key: string]: unknown;
}

/** Campos de texto das mensagens do atendimento, com exemplo e quando são enviados. */
const ATTENDANCE_FIELDS: { key: keyof ChatbotConfig; label: string; placeholder: string; hint: string }[] = [
  {
    key: "accept_message",
    label: "Ao assumir a conversa",
    placeholder: "Olá, {nome}! Sou {atendente} e vou continuar seu atendimento.",
    hint: "Enviada quando um atendente assume a conversa.",
  },
  {
    key: "transfer_message",
    label: "Ao transferir",
    placeholder: "{nome}, sua conversa foi transferida para {fila}. Já já alguém te responde.",
    hint: "Enviada quando a conversa passa para outro atendente ou outra fila.",
  },
  {
    key: "queue_position_message",
    label: "Posição na fila",
    placeholder: "Você é o {posicao}º da fila. Protocolo: {protocolo}.",
    hint: "Enviada quando o cliente abre uma conversa e ainda não há atendente.",
  },
  {
    key: "close_message",
    label: "Despedida ao encerrar",
    placeholder: "Obrigado pelo contato, {nome}! Seu protocolo é {protocolo}.",
    hint: "Enviada quando o atendimento é encerrado (antes da pesquisa de satisfação).",
  },
  {
    key: "default_reply_message",
    label: "Resposta padrão",
    placeholder: "Recebemos sua mensagem, {nome}! Em instantes um atendente vai te responder.",
    hint: "Enviada quando o cliente escreve, o robô não entende e ainda não há atendente (no máximo uma a cada 30 minutos).",
  },
  {
    key: "default_media_reply_message",
    label: "Resposta padrão para arquivos",
    placeholder: "Recebemos seu arquivo! Um atendente vai olhar e já te responde.",
    hint: "Usada no lugar da resposta padrão quando o cliente manda só foto, áudio, vídeo ou documento.",
  },
  {
    key: "birthday_message",
    label: "Aniversário do contato",
    placeholder: "Feliz aniversário, {primeiro_nome}! 🎉 Que seu dia seja incrível.",
    hint: "Enviada a partir das 9h no dia do aniversário (campo Aniversário do contato), uma vez por ano. Marcas extras: {primeiro_nome}, {idade}. Quem pediu para sair da divulgação não recebe.",
  },
];

export default function ChannelConfig() {
  const { id } = useParams();
  const navigate = useNavigate();
  const voltar = useVoltar("/channels");
  const { session } = useAuth();
  const [loading, setLoading] = useState(false);
  const [channel, setChannel] = useState<any>(null);
  // Campo em branco = a mensagem não é enviada. Os textos de exemplo ficam só como dica (placeholder):
  // antes eles entravam como valor e eram gravados no primeiro "Salvar", mesmo sem ninguém escrever nada.
  const [chatbotConfig, setChatbotConfig] = useState<ChatbotConfig>({
    greeting_message: "",
    timeout_message: "",
    offline_message: "",
    timeout_seconds: 60,
    is_active: true,
  });

  useEffect(() => {
    if (id) {
      loadChannel();
    }
  }, [id, session]);

  const loadChannel = async () => {
    if (!id) return;

    try {
      const { data, error } = await db
        .from("channels")
        .select("*")
        .eq("id", id)
        .maybeSingle();

      if (error) throw error;
      
      if (!data) {
        toast.error("Canal não encontrado");
        navigate("/channels");
        return;
      }
      
      setChannel(data);

      // Carregar configurações do chatbot
      if (data?.chatbot_config && typeof data.chatbot_config === 'object') {
        const config = data.chatbot_config as any;
        // Mostra o que está salvo, inclusive em branco (antes o texto padrão voltava no lugar)
        setChatbotConfig({
          ...config,
          greeting_message: config.greeting_message ?? "",
          timeout_message: config.timeout_message ?? "",
          offline_message: config.offline_message ?? "",
          timeout_seconds: config.timeout_seconds || 60,
          is_active: config.is_active !== false,
        });
      }
    } catch (error: any) {
      console.error("Error loading channel:", error);
      toast.error("Erro ao carregar canal: " + error.message);
      navigate("/channels");
    }
  };

  const saveChatbotConfig = async () => {
    if (!id) return;

    setLoading(true);
    try {
      // Relê o que está gravado e troca só os campos desta tela: assim não apaga o que outra
      // aba ou outra pessoa salvou no mesmo canal (ex.: horários dentro de chatbot_config).
      const { data: current, error: readError } = await db.from("channels").select("chatbot_config").eq("id", id).maybeSingle();
      if (readError) throw readError;
      const saved = { ...((current?.chatbot_config as Record<string, unknown>) || {}), ...chatbotConfig };
      const { data, error } = await db
        .from("channels")
        .update({ chatbot_config: saved as any })
        .eq("id", id)
        .select("id");

      if (error) throw error;
      if (!data?.length) throw new Error("o canal não foi alterado (sem permissão para editar este canal)");
      toast.success("Configurações do chatbot salvas com sucesso!");
    } catch (error: any) {
      console.error("Error saving chatbot config:", error);
      toast.error("Erro ao salvar configurações: " + error.message);
    } finally {
      setLoading(false);
    }
  };

  if (!channel) {
    return (
      <AppLayout>
      <div className="flex items-center justify-center min-h-[60vh]">
        <p>Carregando...</p>
      </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <header className="border-b bg-card sticky top-14 z-30">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" onClick={voltar}>
              <ArrowLeft className="h-5 w-5" />
            </Button>
            <Settings className="h-6 w-6 text-primary" />
            <div>
              <h1 className="text-xl font-bold">Configurar Canal: {channel.name}</h1>
              <p className="text-xs text-muted-foreground">
                Configure comportamento, horários e menus do canal
              </p>
            </div>
          </div>
        </div>
      </header>

      <div className="container mx-auto px-4 py-8">
        <Tabs defaultValue="behavior" className="space-y-6">
          <TabsList className="grid w-full grid-cols-2 md:grid-cols-4 h-auto">
            <TabsTrigger value="behavior">
              <Settings className="h-4 w-4 mr-2" />
              Comportamento
            </TabsTrigger>
            <TabsTrigger value="hours">
              <Clock className="h-4 w-4 mr-2" />
              Horários
            </TabsTrigger>
            <TabsTrigger value="menus">
              <GitBranch className="h-4 w-4 mr-2" />
              Menus & Roteamento
            </TabsTrigger>
            <TabsTrigger value="account">
              <UserCog className="h-4 w-4 mr-2" />
              Conta e API
            </TabsTrigger>
          </TabsList>

          {/* Bloco A - Fluxo e Chatbot */}
          <TabsContent value="behavior" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Configurações de Fluxo e Chatbot</CardTitle>
                <CardDescription>
                  Configure mensagens automáticas e comportamento do chatbot
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="greeting">Mensagem de Saudação</Label>
                  <Textarea
                    id="greeting"
                    placeholder="Ex.: Olá, {name}! Bem-vindo ao nosso atendimento. Como posso ajudar? (em branco = não envia)"
                    value={chatbotConfig.greeting_message}
                    onChange={(e) =>
                      setChatbotConfig({ ...chatbotConfig, greeting_message: e.target.value })
                    }
                    rows={3}
                  />
                  <p className="text-xs text-muted-foreground">
                    Esta mensagem será enviada quando o cliente iniciar uma conversa
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="timeout">Mensagem de Timeout</Label>
                  <Textarea
                    id="timeout"
                    placeholder="Ex.: Desculpe, não recebi sua resposta. (em branco = não envia)"
                    value={chatbotConfig.timeout_message}
                    onChange={(e) =>
                      setChatbotConfig({ ...chatbotConfig, timeout_message: e.target.value })
                    }
                    rows={3}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="offline">Mensagem Fora de Horário</Label>
                  <Textarea
                    id="offline"
                    placeholder="Ex.: No momento estamos fora do horário de atendimento. Retornaremos em breve! (em branco = usa o aviso padrão)"
                    value={chatbotConfig.offline_message}
                    onChange={(e) =>
                      setChatbotConfig({ ...chatbotConfig, offline_message: e.target.value })
                    }
                    rows={3}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="timeout_seconds">Tempo de Timeout (segundos)</Label>
                  <Input
                    id="timeout_seconds"
                    type="number"
                    min="30"
                    max="300"
                    value={chatbotConfig.timeout_seconds}
                    onChange={(e) =>
                      setChatbotConfig({
                        ...chatbotConfig,
                        timeout_seconds: parseInt(e.target.value) || 60,
                      })
                    }
                  />
                  <p className="text-xs text-muted-foreground">
                    Tempo que o sistema aguarda resposta do usuário (30-300 segundos)
                  </p>
                </div>

                <div className="flex items-center space-x-2">
                  <Switch
                    id="chatbot_active"
                    checked={chatbotConfig.is_active}
                    onCheckedChange={(checked) =>
                      setChatbotConfig({ ...chatbotConfig, is_active: checked })
                    }
                  />
                  <Label htmlFor="chatbot_active">Respostas automáticas ligadas</Label>
                </div>
                <p className="text-xs text-muted-foreground">
                  Desligado, o canal não responde nada sozinho: sem saudação, menu, robô de IA, resposta padrão,
                  posição na fila nem aviso de fora do horário. As mensagens de quando um atendente assume,
                  transfere ou encerra continuam valendo.
                </p>

                <Button onClick={saveChatbotConfig} disabled={loading} className="w-full">
                  <Save className="mr-2 h-4 w-4" />
                  {loading ? "Salvando..." : "Salvar Configurações"}
                </Button>
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Mensagens do atendimento</CardTitle>
                <CardDescription>
                  Avisos automáticos ao cliente durante o atendimento. Deixe em branco para não enviar.
                  Marcas: {"{nome}"}, {"{atendente}"}, {"{fila}"}, {"{posicao}"}, {"{protocolo}"}.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {ATTENDANCE_FIELDS.map((f) => (
                  <div className="space-y-2" key={String(f.key)}>
                    <Label htmlFor={String(f.key)}>{f.label}</Label>
                    <Textarea
                      id={String(f.key)}
                      placeholder={f.placeholder}
                      value={String(chatbotConfig[f.key] ?? "")}
                      onChange={(e) => setChatbotConfig({ ...chatbotConfig, [f.key]: e.target.value })}
                      rows={2}
                    />
                    <p className="text-xs text-muted-foreground">{f.hint}</p>
                  </div>
                ))}

                <div className="space-y-2">
                  <Label htmlFor="auto_close_minutes">Encerrar sozinho após (minutos sem resposta)</Label>
                  <Input
                    id="auto_close_minutes"
                    type="number"
                    min="0"
                    value={chatbotConfig.auto_close_minutes ?? 0}
                    onChange={(e) =>
                      setChatbotConfig({ ...chatbotConfig, auto_close_minutes: Math.max(0, parseInt(e.target.value) || 0) })
                    }
                  />
                  <p className="text-xs text-muted-foreground">
                    0 = nunca. A conversa aberta sem nenhuma mensagem nesse tempo é encerrada pelo sistema.
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="auto_close_message">Mensagem ao encerrar sozinho</Label>
                  <Textarea
                    id="auto_close_message"
                    placeholder="Como não tivemos retorno, encerramos este atendimento. É só mandar uma mensagem para voltar a falar com a gente."
                    value={String(chatbotConfig.auto_close_message ?? "")}
                    onChange={(e) => setChatbotConfig({ ...chatbotConfig, auto_close_message: e.target.value })}
                    rows={2}
                  />
                  <p className="text-xs text-muted-foreground">Em branco, vale a despedida ao encerrar.</p>
                </div>

                <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
                  <div className="space-y-0.5">
                    <Label htmlFor="require_tag_to_close">Exigir etiqueta para encerrar</Label>
                    <p className="text-xs text-muted-foreground">
                      O atendente só encerra a conversa depois de etiquetar o contato. O encerramento automático não é afetado.
                    </p>
                  </div>
                  <Switch
                    id="require_tag_to_close"
                    checked={Boolean(chatbotConfig.require_tag_to_close)}
                    onCheckedChange={(v) => setChatbotConfig({ ...chatbotConfig, require_tag_to_close: v })}
                  />
                </div>

                <Button onClick={saveChatbotConfig} disabled={loading} className="w-full">
                  <Save className="mr-2 h-4 w-4" />
                  {loading ? "Salvando..." : "Salvar Configurações"}
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Bloco B - Disponibilidade */}
          <TabsContent value="hours" className="space-y-6">
            <BusinessHoursConfig channelId={id!} />
          </TabsContent>

          {/* Bloco C - Menus & Roteamento */}
          <TabsContent value="menus" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Menus agora são fluxos do robô</CardTitle>
                <CardDescription>
                  O menu automático desta conexão é feito em Fluxos do robô, com blocos de menu, perguntas, filas, IA e integrações.
                  Os menus que já existiam foram convertidos em fluxos com o mesmo comportamento.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Button onClick={() => navigate("/flows")}>
                  <GitBranch className="mr-2 h-4 w-4" />
                  Abrir Fluxos do robô
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Bloco D - Funções de gestão da API do canal */}
          <TabsContent value="account" className="space-y-6">
            {["waba", "whatsapp"].includes(channel?.type) && <OfficialCallsSettings channelId={id!} />}
            <ChannelAccountPanel channelId={id!} />
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}
