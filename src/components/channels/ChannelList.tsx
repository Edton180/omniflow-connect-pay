import { useState, useEffect } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { ChannelCard } from "./ChannelCard";
import { QrCode, Trash2, MessageSquare, Info, Globe, HelpCircle, ExternalLink } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ChannelDocsDialog } from "./ChannelDocsDialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { EvolutionGoConnectDialog } from "./evolution-go/EvolutionGoConnectDialog";
import { evolutionGo } from "./evolution-go/evolutionGo";

export const ChannelList = () => {
  const { toast } = useToast();
  const { session, isSuperAdmin, effectiveTenantId } = useAuth();
  const [channels, setChannels] = useState<any[]>([]);
  const [tenants, setTenants] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [docsDialogOpen, setDocsDialogOpen] = useState(false);
  const [selectedDocsChannel, setSelectedDocsChannel] = useState("");
  const [evolutionGoChannel, setEvolutionGoChannel] = useState<{ id: string; name: string } | null>(null);
  const [formData, setFormData] = useState({
    name: "",
    type: "",
    config: {} as any,
    selectedTenantId: "" as string,
  });

  const openDocsDialog = (channelType: string) => {
    setSelectedDocsChannel(channelType);
    setDocsDialogOpen(true);
  };

  useEffect(() => {
    if (session?.user) {
      loadChannels();
      if (isSuperAdmin) {
        loadTenants();
      }
    }
  }, [session, isSuperAdmin, effectiveTenantId]);

  const loadTenants = async () => {
    try {
      const { data, error } = await supabase
        .from("tenants")
        .select("id, name")
        .order("name", { ascending: true });

      if (error) throw error;
      setTenants(data || []);
    } catch (error: any) {
      console.error("Error loading tenants:", error);
    }
  };

  const loadChannels = async () => {
    try {
      // Se for super_admin, carrega todos os canais
      if (isSuperAdmin) {
        const { data, error } = await supabase
          .from("channels")
          .select("*, tenants(name)")
          .order("created_at", { ascending: false });

        if (error) throw error;
        setChannels(data || []);
      } else {
        const tid = effectiveTenantId;

        if (!tid) {
          setLoading(false);
          setChannels([]);
          return;
        }

        const { data, error } = await supabase
          .from("channels")
          .select("*")
          .eq("tenant_id", tid)
          .order("created_at", { ascending: false });

        if (error) throw error;
        setChannels(data || []);
      }
    } catch (error: any) {
      console.error("Error loading channels:", error);
      toast({
        title: "Erro ao carregar canais",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const availableChannelTypes = [
    {
      type: "whatsapp",
      name: "WhatsApp Business API (WABA)",
      icon: "message-circle",
      description: "WhatsApp Business API Oficial da Meta (v24.0)",
    },
    {
      type: "evolution_go",
      name: "Evolution Go (WhatsApp)",
      icon: "smartphone",
      description: "WhatsApp nativo do OmniFlow via Evolution Go (QR Code ou código)",
    },
    {
      type: "evolution",
      name: "Evolution API (WhatsApp)",
      icon: "smartphone",
      description: "WhatsApp via Evolution API v2 self-hosted",
    },
    {
      type: "twilio",
      name: "Twilio WhatsApp",
      icon: "phone",
      description: "WhatsApp via Twilio Messaging API",
    },
    {
      type: "twilio_sms",
      name: "Twilio SMS",
      icon: "phone",
      description: "Envio e recebimento de SMS via Twilio",
    },
    {
      type: "telegram",
      name: "Telegram Bot",
      icon: "send",
      description: "Telegram Bot API v7.0+",
    },
    {
      type: "facebook",
      name: "Facebook Messenger",
      icon: "facebook",
      description: "Mensagens via Facebook Graph API v21.0",
    },
    {
      type: "instagram",
      name: "Instagram Direct",
      icon: "instagram",
      description: "Mensagens diretas do Instagram",
    },
    {
      type: "email",
      name: "Email",
      icon: "mail",
      description: "Atendimento por Email",
    },
    {
      type: "webchat",
      name: "Web Chat",
      icon: "globe",
      description: "Chat integrado ao seu site",
    },
  ];

  const handleNewChannel = () => {
    setFormData({ name: "", type: "", config: {}, selectedTenantId: "" });
    setDialogOpen(true);
  };

  const handleSaveChannel = async () => {
    try {
      if (!formData.name || !formData.type) {
        toast({
          title: "Campos obrigatórios",
          description: "Preencha o nome e tipo do canal",
          variant: "destructive",
        });
        return;
      }

      let tenantId: string | null = null;

      // Se for Super Admin e selecionou um tenant
      if (isSuperAdmin && formData.selectedTenantId) {
        tenantId = formData.selectedTenantId;
      } else {
        // Buscar tenant_id do usuário
        tenantId = effectiveTenantId || null;
      }

      if (!tenantId) {
        toast({
          title: "Erro",
          description: isSuperAdmin 
            ? "Selecione uma empresa para criar o canal" 
            : "Usuário não possui empresa associada. Entre em contato com o administrador.",
          variant: "destructive",
        });
        return;
      }

      const isEvolutionGo = formData.type === "evolution_go";
      const { api_key: evolutionGoKey, ...evolutionGoConfig } = formData.config || {};
      const config = isEvolutionGo
        ? {
            server: evolutionGoConfig.server === "custom" ? "custom" : "local",
            server_url: evolutionGoConfig.server === "custom" ? evolutionGoConfig.server_url || null : null,
            instance_name: evolutionGoConfig.instance_name || undefined,
          }
        : formData.config;

      const { data: created, error } = await supabase.from("channels").insert({
        tenant_id: tenantId,
        name: formData.name,
        type: formData.type,
        status: isEvolutionGo ? "pending" : "inactive",
        config,
        chatbot_config: {
          greeting_message: "Olá! Bem-vindo ao nosso atendimento.",
          main_menu_message: "Como posso ajudar você hoje?",
          timeout_message: "Não recebi resposta. Encerrando atendimento.",
          outside_hours_message: "Estamos fora do horário de atendimento.",
        },
      }).select("id, name").single();

      if (error) throw error;

      if (isEvolutionGo && created) {
        // Servidor próprio: valida e guarda a chave criptografada no backend
        if (config.server === "custom") {
          await evolutionGo.configure(created.id, {
            server: "custom",
            server_url: config.server_url || "",
            api_key: evolutionGoKey || "",
            instance_name: config.instance_name,
          });
        }
        setDialogOpen(false);
        loadChannels();
        setEvolutionGoChannel({ id: created.id, name: created.name });
        return;
      }

      toast({
        title: "Canal criado",
        description: "Canal criado com sucesso. Configure-o nas configurações avançadas.",
      });

      setDialogOpen(false);
      loadChannels();
    } catch (error: any) {
      toast({
        title: "Erro ao criar canal",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const handleDelete = async (channelId: string) => {
    if (!confirm("Tem certeza que deseja excluir este canal?")) return;

    try {
      const { error } = await supabase
        .from("channels")
        .delete()
        .eq("id", channelId);

      if (error) throw error;

      toast({
        title: "Canal excluído",
        description: "Canal removido com sucesso.",
      });
      loadChannels();
    } catch (error: any) {
      toast({
        title: "Erro ao excluir canal",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  if (loading) {
    return <div className="text-center py-8">Carregando canais...</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-2xl font-bold">Canais de Atendimento</h2>
          <p className="text-sm text-muted-foreground">
            Configure suas integrações de WhatsApp e outros canais
          </p>
        </div>
        <Button onClick={handleNewChannel}>
          Novo Canal
        </Button>
      </div>

      {/* Other Channels Section */}
      {channels.length > 0 && (
        <div className="space-y-4">
          <h3 className="text-lg font-semibold">Canais Configurados</h3>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-2">
            {channels.map((channel) => (
                <ChannelCard
                  key={channel.id}
                  channel={{
                    ...channel,
                    connected: channel.status === "active",
                    icon: channel.type,
                    description: availableChannelTypes.find((t) => t.type === channel.type)?.description || "",
                  }}
                  onDelete={() => handleDelete(channel.id)}
                  onConnect={channel.type === "evolution_go" ? () => setEvolutionGoChannel({ id: channel.id, name: channel.name }) : undefined}
                />
              ))}
          </div>
        </div>
      )}

      {/* Dialog para criar novo canal */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Criar Novo Canal</DialogTitle>
            <DialogDescription>
              Configure um novo canal de atendimento
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {/* Seletor de Tenant para Super Admin */}
            {isSuperAdmin && (
              <div>
                <Label>Empresa (Tenant)</Label>
                <Select
                  value={formData.selectedTenantId}
                  onValueChange={(value) => setFormData({ ...formData, selectedTenantId: value })}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione a empresa" />
                  </SelectTrigger>
                  <SelectContent>
                    {tenants.map((tenant) => (
                      <SelectItem key={tenant.id} value={tenant.id}>
                        {tenant.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div>
              <Label>Nome do Canal</Label>
              <Input
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="Ex: Atendimento Principal"
              />
            </div>
            <div>
              <Label>Tipo de Canal</Label>
              <Select
                value={formData.type}
                onValueChange={(value) => setFormData({ ...formData, type: value })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecione o tipo" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="telegram">Telegram Bot</SelectItem>
                  <SelectItem value="whatsapp">WhatsApp Business API (WABA)</SelectItem>
                  <SelectItem value="evolution">Evolution API (WhatsApp)</SelectItem>
                  <SelectItem value="twilio">Twilio WhatsApp</SelectItem>
                  <SelectItem value="twilio_sms">Twilio SMS</SelectItem>
                  <SelectItem value="webchat">Web Chat</SelectItem>
                  <SelectItem value="facebook">Facebook Messenger</SelectItem>
                  <SelectItem value="instagram">Instagram Direct</SelectItem>
                  <SelectItem value="email">Email</SelectItem>
                  <SelectItem value="zapi">Z-API WhatsApp</SelectItem>
                </SelectContent>
              </Select>
              {formData.type && (
                <Button 
                  type="button" 
                  variant="link" 
                  size="sm" 
                  className="mt-1 p-0 h-auto text-xs"
                  onClick={() => openDocsDialog(formData.type)}
                >
                  <HelpCircle className="h-3 w-3 mr-1" />
                  Como obter as credenciais?
                </Button>
              )}
            </div>

            {formData.type === "telegram" && (
              <>
                <Alert className="bg-blue-50 dark:bg-blue-950/30 border-blue-200">
                  <Info className="h-4 w-4 text-blue-600" />
                  <AlertDescription className="text-xs">
                    Abra @BotFather no Telegram, envie /newbot e copie o token.{" "}
                    <a 
                      href="https://t.me/BotFather" 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="underline font-medium"
                    >
                      Abrir BotFather
                    </a>
                  </AlertDescription>
                </Alert>
                <div>
                  <Label>Token do Bot</Label>
                  <Input
                    value={formData.config.bot_token || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, bot_token: e.target.value },
                      })
                    }
                    placeholder="123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11"
                  />
                </div>
              </>
            )}

            {formData.type === "whatsapp" && (
              <>
                <Alert className="bg-green-50 dark:bg-green-950/30 border-green-200">
                  <Info className="h-4 w-4 text-green-600" />
                  <AlertDescription className="text-xs">
                    Configure sua conta no Meta Business Suite.{" "}
                    <a 
                      href="https://developers.facebook.com/docs/whatsapp/cloud-api/get-started" 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="underline font-medium"
                    >
                      Ver documentação
                    </a>
                  </AlertDescription>
                </Alert>
                <div>
                  <Label>Phone Number ID</Label>
                  <Input
                    value={formData.config.phone_number_id || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, phone_number_id: e.target.value },
                      })
                    }
                    placeholder="ID do número de telefone"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    Encontrado em Meta Business Suite → WhatsApp → Configurações da API
                  </p>
                </div>
                <div>
                  <Label>Access Token (Permanente)</Label>
                  <Input
                    value={formData.config.access_token || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, access_token: e.target.value },
                      })
                    }
                    placeholder="Token de acesso da API"
                  />
                </div>
                <div>
                  <Label>Verify Token</Label>
                  <Input
                    value={formData.config.verify_token || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, verify_token: e.target.value },
                      })
                    }
                    placeholder="Crie um token seguro (ex: meutoken123)"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    Você define este valor. Use o mesmo ao configurar o webhook na Meta
                  </p>
                </div>
                <div>
                  <Label>App Secret</Label>
                  <Input
                    value={formData.config.app_secret || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, app_secret: e.target.value },
                      })
                    }
                    placeholder="Segredo da aplicação"
                  />
                </div>
              </>
            )}

            {formData.type === "evolution_go" && (
              <>
                <Alert className="bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200">
                  <Info className="h-4 w-4 text-emerald-600" />
                  <AlertDescription className="text-xs">
                    A Evolution Go roda junto com o OmniFlow neste servidor. Depois de salvar, é só ler o QR Code
                    (ou digitar o código no celular). Instância e webhook são criados sozinhos.
                  </AlertDescription>
                </Alert>
                <div>
                  <Label>Servidor</Label>
                  <Select
                    value={formData.config.server || "local"}
                    onValueChange={(value) => setFormData({ ...formData, config: { ...formData.config, server: value } })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="local">Servidor do OmniFlow (recomendado)</SelectItem>
                      <SelectItem value="custom">Meu servidor Evolution Go</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {formData.config.server === "custom" && (
                  <>
                    <div>
                      <Label>URL do servidor</Label>
                      <Input
                        value={formData.config.server_url || ""}
                        onChange={(e) => setFormData({ ...formData, config: { ...formData.config, server_url: e.target.value } })}
                        placeholder="https://evolution.seudominio.com"
                      />
                    </div>
                    <div>
                      <Label>Chave global (GLOBAL_API_KEY)</Label>
                      <Input
                        type="password"
                        value={formData.config.api_key || ""}
                        onChange={(e) => setFormData({ ...formData, config: { ...formData.config, api_key: e.target.value } })}
                        placeholder="Guardada criptografada"
                      />
                    </div>
                  </>
                )}
                <div>
                  <Label>Nome da instância (opcional)</Label>
                  <Input
                    value={formData.config.instance_name || ""}
                    onChange={(e) => setFormData({ ...formData, config: { ...formData.config, instance_name: e.target.value.replace(/[^A-Za-z0-9_.-]/g, "") } })}
                    placeholder="Gerado automaticamente"
                  />
                </div>
              </>
            )}

            {formData.type === "evolution" && (
              <>
                <Alert className="bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200">
                  <Info className="h-4 w-4 text-emerald-600" />
                  <AlertDescription className="text-xs">
                    Configure seu servidor Evolution API.{" "}
                    <a 
                      href="https://doc.evolution-api.com" 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="underline font-medium"
                    >
                      Ver documentação
                    </a>
                  </AlertDescription>
                </Alert>
                <div>
                  <Label>URL do Servidor</Label>
                  <Input
                    value={formData.config.server_url || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, server_url: e.target.value },
                      })
                    }
                    placeholder="https://evolution.seuservidor.com"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    URL base do seu servidor Evolution API
                  </p>
                </div>
                <div>
                  <Label>Nome da Instância</Label>
                  <Input
                    value={formData.config.instance_name || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, instance_name: e.target.value },
                      })
                    }
                    placeholder="minha-instancia"
                  />
                </div>
                <div>
                  <Label>API Key</Label>
                  <Input
                    value={formData.config.api_key || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, api_key: e.target.value },
                      })
                    }
                    placeholder="Chave de API do Evolution"
                  />
                </div>
              </>
            )}

            {formData.type === "twilio" && (
              <>
                <Alert className="bg-red-50 dark:bg-red-950/30 border-red-200">
                  <Info className="h-4 w-4 text-red-600" />
                  <AlertDescription className="text-xs">
                    Configure sua conta Twilio.{" "}
                    <a 
                      href="https://www.twilio.com/docs/whatsapp" 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="underline font-medium"
                    >
                      Ver documentação
                    </a>
                  </AlertDescription>
                </Alert>
                <div>
                  <Label>Account SID</Label>
                  <Input
                    value={formData.config.account_sid || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, account_sid: e.target.value },
                      })
                    }
                    placeholder="ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                  />
                </div>
                <div>
                  <Label>Auth Token</Label>
                  <Input
                    type="password"
                    value={formData.config.auth_token || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, auth_token: e.target.value },
                      })
                    }
                    placeholder="Token de autenticação"
                  />
                </div>
                <div>
                  <Label>Número WhatsApp</Label>
                  <Input
                    value={formData.config.whatsapp_number || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, whatsapp_number: e.target.value },
                      })
                    }
                    placeholder="+5511999999999"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    Número do WhatsApp configurado no Twilio (com código do país)
                  </p>
                </div>
                <div>
                  <Label>Messaging Service SID (Opcional)</Label>
                  <Input
                    value={formData.config.messaging_service_sid || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, messaging_service_sid: e.target.value },
                      })
                    }
                    placeholder="MGxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                  />
                </div>
              </>
            )}

            {formData.type === "twilio_sms" && (
              <>
                <Alert className="bg-purple-50 dark:bg-purple-950/30 border-purple-200">
                  <Info className="h-4 w-4 text-purple-600" />
                  <AlertDescription className="text-xs">
                    Configure sua conta Twilio para SMS.{" "}
                    <a 
                      href="https://www.twilio.com/docs/sms" 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="underline font-medium"
                    >
                      Ver documentação
                    </a>
                  </AlertDescription>
                </Alert>
                <div>
                  <Label>Account SID</Label>
                  <Input
                    value={formData.config.account_sid || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, account_sid: e.target.value },
                      })
                    }
                    placeholder="ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                  />
                </div>
                <div>
                  <Label>Auth Token</Label>
                  <Input
                    type="password"
                    value={formData.config.auth_token || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, auth_token: e.target.value },
                      })
                    }
                    placeholder="Token de autenticação"
                  />
                </div>
                <div>
                  <Label>Número de Origem (E.164)</Label>
                  <Input
                    value={formData.config.sms_number || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, sms_number: e.target.value },
                      })
                    }
                    placeholder="+15551234567"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    Número Twilio no formato E.164 (ex: +15551234567)
                  </p>
                </div>
              </>
            )}
            {formData.type === "facebook" && (
              <>
                <div>
                  <Label>Page ID</Label>
                  <Input
                    value={formData.config.page_id || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, page_id: e.target.value },
                      })
                    }
                    placeholder="ID da página do Facebook"
                  />
                </div>
                <div>
                  <Label>Page Access Token</Label>
                  <Input
                    value={formData.config.page_access_token || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, page_access_token: e.target.value },
                      })
                    }
                    placeholder="Token de acesso da página"
                  />
                </div>
                <div>
                  <Label>App Secret</Label>
                  <Input
                    value={formData.config.app_secret || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, app_secret: e.target.value },
                      })
                    }
                    placeholder="Segredo da aplicação"
                  />
                </div>
                <div>
                  <Label>Verify Token</Label>
                  <Input
                    value={formData.config.verify_token || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, verify_token: e.target.value },
                      })
                    }
                    placeholder="Token de verificação do webhook"
                  />
                </div>
              </>
            )}

            {formData.type === "instagram" && (
              <>
                <div>
                  <Label>Page ID</Label>
                  <Input
                    value={formData.config.page_id || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, page_id: e.target.value },
                      })
                    }
                    placeholder="ID da página conectada ao Instagram"
                  />
                </div>
                <div>
                  <Label>Access Token</Label>
                  <Input
                    value={formData.config.access_token || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, access_token: e.target.value },
                      })
                    }
                    placeholder="Token de acesso"
                  />
                </div>
                <div>
                  <Label>Instagram Account ID</Label>
                  <Input
                    value={formData.config.instagram_account_id || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, instagram_account_id: e.target.value },
                      })
                    }
                    placeholder="ID da conta do Instagram"
                  />
                </div>
              </>
            )}

            {formData.type === "email" && (
              <>
                <div>
                  <Label>IMAP Host</Label>
                  <Input
                    value={formData.config.imap_host || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, imap_host: e.target.value },
                      })
                    }
                    placeholder="imap.gmail.com"
                  />
                </div>
                <div>
                  <Label>IMAP Port</Label>
                  <Input
                    value={formData.config.imap_port || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, imap_port: e.target.value },
                      })
                    }
                    placeholder="993"
                  />
                </div>
                <div>
                  <Label>Email</Label>
                  <Input
                    value={formData.config.email || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, email: e.target.value },
                      })
                    }
                    placeholder="suporte@empresa.com"
                  />
                </div>
                <div>
                  <Label>Senha</Label>
                  <Input
                    type="password"
                    value={formData.config.password || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, password: e.target.value },
                      })
                    }
                    placeholder="Senha ou App Password"
                  />
                </div>
                <div>
                  <Label>SMTP Host</Label>
                  <Input
                    value={formData.config.smtp_host || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, smtp_host: e.target.value },
                      })
                    }
                    placeholder="smtp.gmail.com"
                  />
                </div>
                <div>
                  <Label>SMTP Port</Label>
                  <Input
                    value={formData.config.smtp_port || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, smtp_port: e.target.value },
                      })
                    }
                    placeholder="587"
                  />
                </div>
              </>
            )}

            {formData.type === "zapi" && (
              <>
                <Alert className="bg-green-50 dark:bg-green-950/30 border-green-200">
                  <Info className="h-4 w-4 text-green-600" />
                  <AlertDescription className="text-xs">
                    Configure sua instância Z-API.{" "}
                    <a 
                      href="https://z-api.io" 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="underline font-medium"
                    >
                      Acessar painel Z-API <ExternalLink className="h-3 w-3 inline" />
                    </a>
                  </AlertDescription>
                </Alert>
                <div>
                  <Label>Instance ID *</Label>
                  <Input
                    value={formData.config.instance_id || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, instance_id: e.target.value },
                      })
                    }
                    placeholder="ID da instância (ex: 3C2A1B4D5E6F)"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    Encontrado no painel Z-API → Sua instância → Instance ID
                  </p>
                </div>
                <div>
                  <Label>Token *</Label>
                  <Input
                    value={formData.config.token || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, token: e.target.value },
                      })
                    }
                    placeholder="Token de autenticação da instância"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    Token de segurança da instância Z-API
                  </p>
                </div>
                <div>
                  <Label>Client Token *</Label>
                  <Input
                    value={formData.config.client_token || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, client_token: e.target.value },
                      })
                    }
                    placeholder="Security Token do cliente"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    Token de segurança do cliente para validação de webhooks
                  </p>
                </div>
                <div>
                  <Label>URL Base (opcional)</Label>
                  <Input
                    value={formData.config.base_url || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, base_url: e.target.value },
                      })
                    }
                    placeholder="https://api.z-api.io (padrão)"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    Deixe vazio para usar a URL padrão. Altere apenas se usar Z-API self-hosted.
                  </p>
                </div>
                <div className="rounded-lg bg-blue-50 dark:bg-blue-950/30 p-4 space-y-2">
                  <h4 className="font-semibold text-sm flex items-center gap-2">
                    <Globe className="h-4 w-4" />
                    Webhook URL
                  </h4>
                  <p className="text-xs text-muted-foreground">
                    Após criar o canal, copie a URL de webhook abaixo e cole no painel da Z-API em 
                    Configurações → Webhooks:
                  </p>
                  <code className="text-xs bg-muted p-2 rounded block break-all">
                    {`${import.meta.env.VITE_SUPABASE_URL || 'https://your-project.supabase.co'}/functions/v1/zapi-webhook`}
                  </code>
                </div>
              </>
            )}

            {formData.type === "webchat" && (
              <>
                <div>
                  <Label>Cor Primária</Label>
                  <Input
                    type="color"
                    value={formData.config.primary_color || "#8B5CF6"}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, primary_color: e.target.value },
                      })
                    }
                  />
                </div>
                <div>
                  <Label>Título do Widget</Label>
                  <Input
                    value={formData.config.widget_title || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, widget_title: e.target.value },
                      })
                    }
                    placeholder="Atendimento Online"
                  />
                </div>
                <div>
                  <Label>Mensagem de Boas-vindas</Label>
                  <Textarea
                    value={formData.config.welcome_message || ""}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        config: { ...formData.config, welcome_message: e.target.value },
                      })
                    }
                    placeholder="Olá! Como podemos ajudar?"
                  />
                </div>
                <div className="rounded-lg bg-primary/5 p-4 space-y-2">
                  <h4 className="font-semibold text-sm flex items-center gap-2">
                    <Globe className="h-4 w-4" />
                    Após criar o canal
                  </h4>
                  <p className="text-xs text-muted-foreground">
                    Você receberá o código de instalação para adicionar o widget ao seu site. 
                    Também pode acessá-lo em "Configurações Avançadas" do canal.
                  </p>
                </div>
              </>
            )}

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setDialogOpen(false)}>
                Cancelar
              </Button>
              <Button onClick={handleSaveChannel}>Criar Canal</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Dialog de Documentação */}
      <ChannelDocsDialog 
        open={docsDialogOpen} 
        onOpenChange={setDocsDialogOpen} 
        channelType={selectedDocsChannel} 
      />
      <EvolutionGoConnectDialog
        channelId={evolutionGoChannel?.id ?? null}
        channelName={evolutionGoChannel?.name}
        open={!!evolutionGoChannel}
        onOpenChange={(o) => !o && setEvolutionGoChannel(null)}
        onChanged={loadChannels}
      />
    </div>
  );
};
