import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MessageCircle, Instagram, Facebook, Globe, Settings, CheckCircle, XCircle, Mail, Send, Trash2, Copy, Plus, Loader2, RefreshCw, QrCode } from "lucide-react";
import { evolutionGo, connectionLabel } from "./evolution-go/evolutionGo";
import { useToast } from "@/hooks/use-toast";
import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useNavigate } from "react-router-dom";

interface ChannelCardProps {
  channel: {
    id: string;
    name: string;
    type: string;
    icon: string;
    description: string;
    connected: boolean;
    status?: string;
    tenant_id: string;
  };
  onDelete?: () => void;
  onConnect?: () => void;
}

const getIcon = (type: string) => {
  const icons: Record<string, any> = {
    whatsapp: MessageCircle,
    waba: MessageCircle,
    evolution: MessageCircle,
    evolution_go: MessageCircle,
    twilio: MessageCircle,
    email: Mail,
    telegram: Send,
    instagram: Instagram,
    facebook: Facebook,
    webchat: Globe,
  };
  return icons[type] || MessageCircle;
};

const getColor = (type: string) => {
  const colors: Record<string, string> = {
    whatsapp: "bg-green-500",
    waba: "bg-green-500",
    evolution: "bg-emerald-500",
    evolution_go: "bg-emerald-600",
    twilio: "bg-red-500",
    email: "bg-red-500",
    telegram: "bg-blue-400",
    instagram: "bg-pink-500",
    facebook: "bg-blue-600",
    webchat: "bg-purple-500",
  };
  return colors[type] || "bg-gray-500";
};

export const ChannelCard = ({ channel, onDelete, onConnect }: ChannelCardProps) => {
  const Icon = getIcon(channel.type);
  const colorClass = getColor(channel.type);
  const { toast } = useToast();
  const navigate = useNavigate();
  const [queues, setQueues] = useState<any[]>([]);
  const [channelQueues, setChannelQueues] = useState<string[]>([]);
  const [showQueueSelect, setShowQueueSelect] = useState(false);
  const [testing, setTesting] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<'unknown' | 'connected' | 'failed'>('unknown');

  useEffect(() => {
    loadQueues();
    loadChannelQueues();
    // Verificar status inicial
    if (channel.status === 'active') {
      setConnectionStatus('connected');
    }
  }, [channel.id, channel.status]);

  const loadQueues = async () => {
    const { data } = await supabase
      .from("queues")
      .select("*")
      .eq("tenant_id", channel.tenant_id)
      .eq("is_active", true);
    setQueues(data || []);
  };

  const loadChannelQueues = async () => {
    const { data } = await supabase
      .from("channel_queues")
      .select("queue_id")
      .eq("channel_id", channel.id);
    setChannelQueues(data?.map(cq => cq.queue_id) || []);
  };

  // Função para testar conexão do canal
  const testConnection = async () => {
    setTesting(true);
    if (channel.type === "evolution_go") {
      // Status real consultado na Evolution Go pelo backend
      try {
        const { channel: updated } = await evolutionGo.status(channel.id);
        const ok = updated.config.connection_state === "open";
        setConnectionStatus(ok ? "connected" : "failed");
        toast({
          title: ok ? "Conexão OK" : "WhatsApp desconectado",
          description: ok ? `Número ${updated.config.phone ? "+" + updated.config.phone : ""} conectado` : connectionLabel(updated.config.connection_state).label,
          variant: ok ? "default" : "destructive",
        });
      } catch (error: any) {
        setConnectionStatus("failed");
        toast({ title: "Erro ao consultar a Evolution Go", description: error.message, variant: "destructive" });
      } finally {
        setTesting(false);
      }
      return;
    }
    try {
      // Buscar config do canal
      const { data: channelData } = await supabase
        .from("channels")
        .select("config, credentials_encrypted, type")
        .eq("id", channel.id)
        .single();

      if (!channelData) {
        throw new Error("Canal não encontrado");
      }

      let isConnected = false;
      const config = channelData.config as any;

      switch (channel.type) {
        case 'telegram':
          // Testar bot token via API Telegram
          const botToken = config?.bot_token || channelData.credentials_encrypted;
          if (botToken) {
            try {
              const response = await fetch(`https://api.telegram.org/bot${botToken}/getMe`);
              const data = await response.json();
              isConnected = data.ok === true;
            } catch {
              isConnected = false;
            }
          }
          break;

        case 'whatsapp':
        case 'waba':
          // Verificar se tem phone_number_id e access_token
          isConnected = !!(config?.phone_number_id && config?.access_token);
          break;

        case 'twilio':
          isConnected = !!(config?.account_sid && config?.auth_token && config?.whatsapp_number);
          break;

        case 'evolution':
          isConnected = !!(config?.server_url && config?.instance_name && config?.api_key);
          break;

        case 'facebook':
        case 'instagram':
          // Verificar se tem page_access_token
          isConnected = !!(config?.page_access_token || config?.access_token);
          break;

        case 'webchat':
          // WebChat está sempre conectado se configurado
          isConnected = true;
          break;

        case 'email':
          // Verificar se tem configuração SMTP
          isConnected = !!(config?.smtp_host && config?.smtp_user);
          break;

        default:
          isConnected = !!channelData.credentials_encrypted;
      }

      // Atualizar status no banco
      await supabase
        .from("channels")
        .update({ status: isConnected ? 'active' : 'inactive' })
        .eq("id", channel.id);

      setConnectionStatus(isConnected ? 'connected' : 'failed');

      toast({
        title: isConnected ? "Conexão OK" : "Conexão falhou",
        description: isConnected 
          ? `Canal ${channel.name} está funcionando corretamente` 
          : "Verifique as credenciais do canal",
        variant: isConnected ? "default" : "destructive",
      });

    } catch (error: any) {
      setConnectionStatus('failed');
      toast({
        title: "Erro ao testar conexão",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setTesting(false);
    }
  };

  const handleAddQueue = async (queueId: string) => {
    try {
      const { error } = await supabase
        .from("channel_queues")
        .insert({ channel_id: channel.id, queue_id: queueId });

      if (error) throw error;

      toast({
        title: "Fila adicionada",
        description: "Fila vinculada ao canal com sucesso",
      });
      
      loadChannelQueues();
      setShowQueueSelect(false);
    } catch (error: any) {
      toast({
        title: "Erro",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const handleRemoveQueue = async (queueId: string) => {
    try {
      const { error } = await supabase
        .from("channel_queues")
        .delete()
        .eq("channel_id", channel.id)
        .eq("queue_id", queueId);

      if (error) throw error;

      toast({
        title: "Fila removida",
        description: "Fila desvinculada do canal",
      });
      
      loadChannelQueues();
    } catch (error: any) {
      toast({
        title: "Erro",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const getWebhookUrl = () => {
    const baseUrl = import.meta.env.VITE_SUPABASE_URL;
    const webhookMap: Record<string, string> = {
      'telegram': `${baseUrl}/functions/v1/telegram-webhook`,
      'whatsapp': `${baseUrl}/functions/v1/waba-webhook`,
      'waba': `${baseUrl}/functions/v1/waba-webhook`,
      'twilio': `${baseUrl}/functions/v1/twilio-webhook`,
      'facebook': `${baseUrl}/functions/v1/facebook-webhook`,
      'instagram': `${baseUrl}/functions/v1/facebook-webhook`,
    };
    return webhookMap[channel.type] || null;
  };

  const webhookUrl = getWebhookUrl();

  const copyWebhook = () => {
    if (webhookUrl) {
      navigator.clipboard.writeText(webhookUrl);
      toast({ title: "Webhook copiado!", description: "URL copiada para a área de transferência" });
    }
  };

  return (
    <Card className="gradient-card hover-scale">
      <CardHeader>
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className={`h-12 w-12 rounded-lg ${colorClass} flex items-center justify-center text-white`}>
              <Icon className="h-6 w-6" />
            </div>
            <div>
              <CardTitle className="text-lg">{channel.name}</CardTitle>
              <CardDescription className="text-xs mt-1">
                {channel.description}
              </CardDescription>
            </div>
          </div>
          {connectionStatus === 'connected' || channel.connected ? (
            <CheckCircle className="h-5 w-5 text-emerald-500" />
          ) : connectionStatus === 'failed' ? (
            <XCircle className="h-5 w-5 text-destructive" />
          ) : (
            <XCircle className="h-5 w-5 text-muted-foreground" />
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">Status</span>
          <div className="flex items-center gap-2">
            <Badge variant={connectionStatus === 'connected' || channel.connected ? "default" : "secondary"}>
              {connectionStatus === 'connected' || channel.connected ? "Conectado" : "Desconectado"}
            </Badge>
            <Button
              size="icon"
              variant="ghost"
              className="h-6 w-6"
              onClick={testConnection}
              disabled={testing}
              title="Testar conexão"
            >
              {testing ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <RefreshCw className="h-3 w-3" />
              )}
            </Button>
          </div>
        </div>
        
        {webhookUrl && (
          <div className="space-y-2">
            <Label className="text-xs text-muted-foreground">Webhook URL</Label>
            <div className="flex gap-2">
              <Input
                readOnly
                value={webhookUrl}
                className="text-xs font-mono"
              />
              <Button
                size="icon"
                variant="outline"
                onClick={copyWebhook}
              >
                <Copy className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label className="text-xs text-muted-foreground">Filas Vinculadas</Label>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setShowQueueSelect(!showQueueSelect)}
            >
              <Plus className="h-3 w-3" />
            </Button>
          </div>

          {showQueueSelect && (
            <Select onValueChange={handleAddQueue}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder="Adicionar fila" />
              </SelectTrigger>
              <SelectContent>
                {queues
                  .filter(q => !channelQueues.includes(q.id))
                  .map((queue) => (
                    <SelectItem key={queue.id} value={queue.id}>
                      {queue.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          )}

          <div className="flex flex-wrap gap-1">
            {queues
              .filter(q => channelQueues.includes(q.id))
              .map((queue) => (
                <Badge
                  key={queue.id}
                  variant="secondary"
                  className="text-xs cursor-pointer"
                  onClick={() => handleRemoveQueue(queue.id)}
                >
                  {queue.name} ×
                </Badge>
              ))}
          </div>
        </div>

        <div className="flex gap-2 flex-wrap">
          <Button
            variant="secondary"
            className="flex-1"
            onClick={() => navigate(`/channels/${channel.id}/config`)}
          >
            <Settings className="mr-2 h-4 w-4" />
            Configurações
          </Button>
          {onConnect && (
            <Button variant="default" className="flex-1" onClick={onConnect}>
              <QrCode className="mr-2 h-4 w-4" />
              {channel.connected ? "Conexão" : "Conectar"}
            </Button>
          )}
          {channel.type === "webchat" && (
            <Button
              variant="outline"
              className="flex-1"
              onClick={() => navigate("/webchat-setup")}
            >
              <Globe className="mr-2 h-4 w-4" />
              Configurar Widget
            </Button>
          )}
          {onDelete && (
            <Button
              variant="destructive"
              size="icon"
              onClick={onDelete}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
};
