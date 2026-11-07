import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MessageCircle, Globe, Settings, CheckCircle, XCircle, Mail, Send, Trash2, Copy, Plus, Loader2, RefreshCw, QrCode } from "lucide-react";
import { Facebook, Instagram } from "@/components/icons/brands";
import { engineFor, isQrEngine, connectionLabel } from "./evolution-go/evolutionGo";
import { useToast } from "@/hooks/use-toast";
import { useState, useEffect } from "react";
import { db } from "@/lib/db";
import { useAuth } from "@/hooks/useAuth";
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
    whatsapp_bob: MessageCircle,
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
    whatsapp_bob: "bg-teal-600",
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
    const { data } = await db
      .from("queues")
      .select("*")
      .eq("tenant_id", channel.tenant_id)
      .eq("is_active", true);
    setQueues(data || []);
  };

  const loadChannelQueues = async () => {
    const { data } = await db
      .from("channel_queues")
      .select("queue_id")
      .eq("channel_id", channel.id);
    setChannelQueues(data?.map(cq => cq.queue_id) || []);
  };

  // Função para testar conexão do canal
  const testConnection = async () => {
    setTesting(true);
    if (isQrEngine(channel.type)) {
      // Status real consultado na Evolution Go / API WhatsApp BOB pelo backend
      try {
        const { channel: updated } = await engineFor(channel.type).status(channel.id);
        const ok = updated.config.connection_state === "open";
        setConnectionStatus(ok ? "connected" : "failed");
        toast({
          title: ok ? "Conexão OK" : "WhatsApp desconectado",
          description: ok ? `Número ${updated.config.phone ? "+" + updated.config.phone : ""} conectado` : connectionLabel(updated.config.connection_state).label,
          variant: ok ? "default" : "destructive",
        });
      } catch (error: any) {
        setConnectionStatus("failed");
        toast({ title: channel.type === "whatsapp_bob" ? "Erro ao consultar a API WhatsApp BOB" : "Erro ao consultar a Evolution Go", description: error.message, variant: "destructive" });
      } finally {
        setTesting(false);
      }
      return;
    }
    try {
      // Confere as credenciais direto no provedor, pelo servidor
      const { data, error } = await db.functions.invoke("test-channel", { body: { channel_id: channel.id } });
      if (error) throw error;
      const isConnected = !!data?.success && data?.connected !== false;
      if (!isConnected && data?.error) throw new Error(data.error);
      const detail = [data?.name, data?.username, data?.phone].filter(Boolean).join(" · ");

      // Atualizar status no banco
      await db
        .from("channels")
        .update({ status: isConnected ? 'active' : 'inactive' })
        .eq("id", channel.id);

      setConnectionStatus(isConnected ? 'connected' : 'failed');

      toast({
        title: isConnected ? "Conexão OK" : "Conexão falhou",
        description: isConnected 
          ? (detail ? `${channel.name}: ${detail}` : `Canal ${channel.name} está funcionando corretamente`)
          : (data?.state ? `Situação: ${data.state}` : "Verifique as credenciais do canal"),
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
      const { error } = await db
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
      const { error } = await db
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

  // Endereço do webhook deste canal (gerado pelo servidor, com segredo próprio)
  const [webhookUrl, setWebhookUrl] = useState<string | null>(null);
  const [verifyToken, setVerifyToken] = useState<string | null>(null);
  const [registering, setRegistering] = useState(false);
  const autoRegister = ["telegram", "zapi", "facebook", "instagram"].includes(channel.type);
  const { hasRole } = useAuth();
  const isAdmin = hasRole("tenant_admin") || hasRole("super_admin");
  const hasWebhook = isAdmin && ["telegram", "whatsapp", "waba", "twilio", "twilio_sms", "facebook", "instagram", "zapi", "email"].includes(channel.type);

  useEffect(() => {
    if (!hasWebhook) return;
    db.functions.invoke("channel-webhook", { body: { channel_id: channel.id } }).then(({ data }) => {
      if (data?.url) setWebhookUrl(data.url);
      if (data?.verify_token) setVerifyToken(data.verify_token);
    });
  }, [channel.id, hasWebhook]);

  const registerWebhook = async () => {
    setRegistering(true);
    try {
      const { data, error } = await db.functions.invoke("channel-webhook", { body: { channel_id: channel.id, register: true } });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.error || "Não foi possível cadastrar o webhook");
      toast({ title: "Webhook cadastrado", description: data.registered || "Endereço cadastrado no provedor." });
    } catch (error: any) {
      toast({ title: "Erro ao cadastrar webhook", description: error.message, variant: "destructive" });
    } finally {
      setRegistering(false);
    }
  };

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
            {channel.type === "whatsapp_bob" ? (
              <img src="/images/api-whatsapp-bob-icon.png" alt="API WhatsApp BOB" className="h-12 w-12 rounded-lg object-cover" />
            ) : (
              <div className={`h-12 w-12 rounded-lg ${colorClass} flex items-center justify-center text-white`}>
                <Icon className="h-6 w-6" />
              </div>
            )}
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
              {autoRegister && (
                <Button size="icon" variant="outline" onClick={registerWebhook} disabled={registering} title="Cadastrar no provedor">
                  {registering ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                </Button>
              )}
            </div>
            {verifyToken && (
              <p className="text-xs text-muted-foreground">
                Token de verificação (painel da Meta): <code className="font-mono">{verifyToken}</code>
              </p>
            )}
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
