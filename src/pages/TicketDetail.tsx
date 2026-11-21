import { useState, useEffect, useRef } from "react";
import { channelDisplayName, channelTypeLabel } from "@/lib/channels";
import { TicketChannelBadge } from "@/components/tickets/TicketChannelBadge";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import { temTelaAnterior } from "@/hooks/useVoltar";
import { getReadableForeground } from "@/lib/color-utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/db";
import { useAuth } from "@/hooks/useAuth";
import { ArrowLeft, Send, Paperclip, Phone, Mail, User, Clock, Loader2, X, Trash2, ArrowRight, UserCheck, FileText, Lock, Bot } from "lucide-react";
import { AITakeoverButton } from "@/components/tickets/AITakeoverButton";
import { CallButtons } from "@/components/calls/CallButtons";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { MediaUpload } from "@/components/tickets/MediaUpload";
import { AudioRecorder } from "@/components/chat/AudioRecorder";
import { StickerPicker } from "@/components/chat/StickerPicker";
import { ThemeToggle } from "@/components/ThemeToggle";
import { TicketStatusBadge } from "@/components/tickets/TicketStatusBadge";
import { AISuggestions } from "@/components/tickets/AISuggestions";
import { Switch } from "@/components/ui/switch";
import { ChannelActions } from "@/components/tickets/ChannelActions";
import { ContactChannelMenu } from "@/components/tickets/ContactChannelMenu";
import { TicketTasks } from "@/components/tasks/TicketTasks";
import { MessageExtras, MessageMenu, TemplateSender, useMessageCapabilities } from "@/components/tickets/MessageTools";
import { FlowSender } from "@/components/flows/FlowSender";

export default function TicketDetail() {
  const { id } = useParams();
  // z-index relative para ficar acima dos efeitos de tema
  const navigate = useNavigate();
  const location = useLocation();
  // Veio do quadro de tickets (ou de outra tela do sistema): volta para ela, com os filtros dela.
  // Aberto direto por um link: abre o ticket no chat de Atendimentos.
  const voltar = () => {
    if ((location.state as { from?: string } | null)?.from && temTelaAnterior()) navigate(-1);
    else navigate("/view-tickets", { state: { ticketId: id } });
  };
  const { toast } = useToast();
  const { user, profile, effectiveTenantId } = useAuth();
  const [ticket, setTicket] = useState<any>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [messageText, setMessageText] = useState("");
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [mediaType, setMediaType] = useState<string | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [forwardDialogOpen, setForwardDialogOpen] = useState(false);
  const [forwardTarget, setForwardTarget] = useState<"agent" | "queue" | "bot">("agent");
  const [selectedAgent, setSelectedAgent] = useState("");
  const [selectedQueue, setSelectedQueue] = useState("");
  const [agents, setAgents] = useState<any[]>([]);
  const [queues, setQueues] = useState<any[]>([]);
  const [tenant, setTenant] = useState<any>(null);
  const [isSignatureEnabled, setIsSignatureEnabled] = useState(false);
  const [canToggleSignature, setCanToggleSignature] = useState(true);
  const [isPrivateNote, setIsPrivateNote] = useState(false);
  const [replyTo, setReplyTo] = useState<any>(null);
  const caps = useMessageCapabilities(id);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const fetchTenantConfig = async () => {
    try {
      const tid = effectiveTenantId || profile?.tenant_id;
      if (!tid) return;
      
      const { data, error } = await db
        .from("tenants")
        .select("allow_agent_signature, force_agent_signature")
        .eq("id", tid)
        .single();
      
      if (error) throw error;

      setTenant(data);
      
      // Se force_agent_signature estiver ativo, força assinatura e desabilita toggle
      if (data?.force_agent_signature) {
        setIsSignatureEnabled(true);
        setCanToggleSignature(false);
      } else if (data?.allow_agent_signature) {
        // Se allow_agent_signature está ativo mas force não, habilita por padrão mas permite toggle
        setIsSignatureEnabled(true);
        setCanToggleSignature(true);
      } else {
        // Se assinatura não está permitida, desabilita tudo
        setIsSignatureEnabled(false);
        setCanToggleSignature(false);
      }
    } catch (error: any) {
      console.error("Erro ao buscar configuração do tenant:", error);
    }
  };

  const fetchMessages = async () => {
    try {
      const { data: messagesData, error: messagesError } = await db
        .from("messages")
        .select("*")
        .eq("ticket_id", id)
        .order("created_at", { ascending: true });

      if (messagesError) throw messagesError;
      setMessages(messagesData || []);
    } catch (error: any) {
      console.error("Erro ao carregar mensagens:", error);
    }
  };

  const fetchTicketData = async () => {
    setLoading(true);
    try {
      const { data: ticketData, error: ticketError } = await db
        .from("tickets")
        .select(`
          *,
          contact:contacts(name, phone, email, avatar_url, tags, metadata),
          queue:queues(name, color),
          source_channel:channels(id, name, type),
          assigned:profiles(full_name, avatar_url)
        `)
        .eq("id", id)
        .single();

      if (ticketError) throw ticketError;
      setTicket(ticketData);

      const { data: messagesData, error: messagesError } = await db
        .from("messages")
        .select("*")
        .eq("ticket_id", id)
        .order("created_at", { ascending: true });

      if (messagesError) throw messagesError;
      setMessages(messagesData || []);

      scrollToBottom();
    } catch (error: any) {
      toast({
        title: "Erro ao carregar ticket",
        description: error.message,
        variant: "destructive",
      });
      navigate("/view-tickets");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (id) {
      fetchTicketData();
      fetchTenantConfig();
    }
  }, [id]);

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Realtime subscription for messages and ticket updates
  useEffect(() => {
    if (!id) return;

    console.log('🔌 Configurando subscrição realtime para ticket:', id);

    const messagesChannel = db
      .channel(`messages-${id}`, {
        config: {
          broadcast: { self: true },
        },
      })
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `ticket_id=eq.${id}`,
        },
        (payload) => {
          console.log('✅ Nova mensagem recebida:', payload.new);
          // Só adicionar se for de contato (mensagens próprias são carregadas via reload)
          if (payload.new.is_from_contact) {
            setMessages((prev) => {
              // Evita duplicatas
              if (prev.some(msg => msg.id === payload.new.id)) {
                return prev;
              }
              return [...prev, payload.new];
            });
            setTimeout(scrollToBottom, 100);
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "messages",
          filter: `ticket_id=eq.${id}`,
        },
        (payload) => {
          console.log('🔄 Mensagem atualizada:', payload.new);
          setMessages((prev) =>
            prev.map((msg) => (msg.id === payload.new.id ? payload.new : msg))
          );
        }
      )
      .subscribe((status) => {
        console.log('📡 Status da subscrição de mensagens:', status);
      });

    const ticketChannel = db
      .channel(`ticket-${id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "tickets",
          filter: `id=eq.${id}`,
        },
        (payload) => {
          console.log('🎫 Ticket atualizado:', payload.new);
          setTicket((prev: any) => ({ ...prev, ...payload.new }));
        }
      )
      .subscribe((status) => {
        console.log('📡 Status da subscrição de ticket:', status);
      });

    return () => {
      console.log('🔌 Removendo subscrições realtime');
      db.removeChannel(messagesChannel);
      db.removeChannel(ticketChannel);
    };
  }, [id]);

  const handleSendMessage = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if ((!messageText.trim() && !mediaUrl) || !user) return;

    setSending(true);
    try {
      // Adicionar assinatura do agente se habilitado
      let finalMessage = messageText.trim();
      
      console.log('🔍 Debug assinatura:', {
        isSignatureEnabled,
        profileName: profile?.full_name,
        canToggle: canToggleSignature,
        allowSignature: tenant?.allow_agent_signature,
        forceSignature: tenant?.force_agent_signature
      });
      
      if (isSignatureEnabled && profile?.full_name) {
        finalMessage = finalMessage ? `[${profile.full_name}]\n${finalMessage}` : `[${profile.full_name}]`;
      }
      const { data: insertedMessage, error: insertError } = await db
        .from("messages")
        .insert([
          {
            ticket_id: id,
            sender_id: user.id,
            content: finalMessage || "[Mídia]",
            is_from_contact: false,
            is_private: isPrivateNote,
            media_url: mediaUrl,
            media_type: mediaType,
            status: "sending",
            ...(replyTo && !isPrivateNote ? { payload: { reply_to_message_id: replyTo.id } } : {}),
          },
        ])
        .select()
        .single();

      if (insertError) throw insertError;

      // Update ticket's last_message
      await db
        .from("tickets")
        .update({ last_message: finalMessage || "[Mídia enviada]" })
        .eq("id", id);

      // O servidor envia pelo canal do ticket assim que a mensagem é gravada com
      // status "sending"; o status (enviada, entregue, lida, falhou) chega em tempo real.
      // Nota interna não sai do sistema.
      if (isPrivateNote) {
        await db.from("messages").update({ status: "sent" }).eq("id", insertedMessage.id);
      }

      setMessageText("");
      setMediaUrl(null);
      setMediaType(null);
      setIsPrivateNote(false);
      setReplyTo(null);
      // Aguardar 500ms para garantir que dados foram persistidos
      await new Promise(resolve => setTimeout(resolve, 500));
      // Recarregar mensagens para garantir que mídia apareça
      await fetchMessages();
      setTimeout(scrollToBottom, 100);
    } catch (error: any) {
      toast({
        title: "Erro ao enviar mensagem",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setSending(false);
    }
  };

  const handleDeleteTicket = async () => {
    try {
      // Deletar mensagens associadas
      await db.from("messages").delete().eq("ticket_id", id);

      // Deletar o ticket
      const { error } = await db.from("tickets").delete().eq("id", id);

      if (error) throw error;

      toast({
        title: "Ticket deletado",
        description: "O ticket e suas mensagens foram removidos com sucesso.",
      });

      navigate("/view-tickets");
    } catch (error: any) {
      toast({
        title: "Erro ao deletar ticket",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const handleStatusChange = async (newStatus: string) => {
    try {
      console.log("🔄 Iniciando mudança de status para:", newStatus);
      console.log("📊 Profile tenant_id:", profile?.tenant_id);
      console.log("🎫 Ticket atual:", ticket);
      
      const updates: any = { 
        status: newStatus,
        updated_at: new Date().toISOString()
      };
      
      // Add closed_at timestamp when closing ticket
      if (newStatus === "closed") {
        updates.closed_at = new Date().toISOString();
      }

      const { error } = await db
        .from("tickets")
        .update(updates)
        .eq("id", id);

      if (error) throw error;

      // Update local ticket state
      setTicket((prev: any) => ({ ...prev, ...updates }));

      // A pesquisa de satisfação ao encerrar é enviada pelo servidor (Configurações › Avaliações)

      toast({
        title: "Status atualizado",
        description: "O status do ticket foi atualizado com sucesso.",
      });
    } catch (error: any) {
      console.error("❌ Erro ao atualizar status:", error);
      toast({
        title: "Erro ao atualizar status",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const loadAgentsAndQueues = async () => {
    if (!profile?.tenant_id) return;

    try {
      // Load agents
      const { data: agentsData } = await db
        .from("profiles")
        .select("id, full_name")
        .eq("tenant_id", effectiveTenantId || profile?.tenant_id || '')
        .order("full_name");

      if (agentsData) setAgents(agentsData);

      // Load queues
      const { data: queuesData } = await db
        .from("queues")
        .select("id, name")
        .eq("tenant_id", effectiveTenantId || profile?.tenant_id || '')
        .eq("is_active", true)
        .order("name");

      if (queuesData) setQueues(queuesData);
    } catch (error: any) {
      console.error("Error loading agents/queues:", error);
    }
  };

  useEffect(() => {
    if (forwardDialogOpen) {
      loadAgentsAndQueues();
    }
  }, [forwardDialogOpen, profile]);

  const handleForward = async () => {
    if (!id) return;

    try {
      const updates: any = {};

      if (forwardTarget === "agent" && selectedAgent) {
        updates.assigned_to = selectedAgent;
      } else if (forwardTarget === "queue" && selectedQueue) {
        updates.queue_id = selectedQueue;
        updates.assigned_to = null;
      } else if (forwardTarget === "bot") {
        updates.assigned_to = null;
        updates.status = "open";
        updates.bot_state = { step: "initial" };
      }

      const { error } = await db
        .from("tickets")
        .update(updates)
        .eq("id", id);

      if (error) throw error;

      setForwardDialogOpen(false);
      setSelectedAgent("");
      setSelectedQueue("");
      
      toast({
        title: "Ticket encaminhado",
        description: "O ticket foi encaminhado com sucesso.",
      });

      // Reload ticket data
      await fetchTicketData();
    } catch (error: any) {
      toast({
        title: "Erro ao encaminhar",
        description: error.message,
        variant: "destructive",
      });
    }
  };


  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!ticket) return null;

  const isWaba = ["whatsapp", "waba"].includes(ticket.channel);
  const lastInbound = messages.filter((m) => m.is_from_contact).reduce((max: number, m) => Math.max(max, new Date(m.created_at).getTime()), 0);
  const wabaWindowOpen = lastInbound > 0 && Date.now() - lastInbound < 24 * 3600 * 1000;

  return (
    <div className="min-h-screen bg-background flex flex-col relative z-10">
      <header className="border-b bg-card sticky top-0 z-40">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Button variant="ghost" size="icon" onClick={voltar} aria-label="Voltar" title="Voltar">
                <ArrowLeft className="h-5 w-5" />
              </Button>
              <div className="flex items-center gap-2">
                <div>
                  <h1 className="text-lg font-bold">#{ticket.id.slice(0, 8)}</h1>
                  <p className="text-xs text-muted-foreground">{ticket.contact?.name}</p>
                </div>
                <div className="flex items-center gap-2">
                  <TicketChannelBadge
                    channel={ticket.source_channel?.type || ticket.channel}
                    name={ticket.source_channel?.name}
                  />
                  {ticket.queue && (
                    <Badge 
                      style={{ 
                        backgroundColor: ticket.queue.color,
                        color: getReadableForeground(ticket.queue.color)
                      }}
                    >
                      {ticket.queue.name}
                    </Badge>
                  )}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {/* AI Takeover Button */}
              {profile?.tenant_id && user && (
                <AITakeoverButton
                  ticketId={ticket.id}
                  tenantId={effectiveTenantId || profile?.tenant_id || ''}
                  userId={user.id}
                />
              )}
              <CallButtons channelId={ticket.channel_id} phone={ticket.contact?.phone} />
              <ChannelActions
                channel={ticket.channel}
                ticketId={ticket.id}
                contactId={ticket.contact_id}
                onMessageSent={fetchMessages}
              />
              <ContactChannelMenu ticketId={ticket.id} contact={ticket.contact} onChanged={fetchTicketData} />
              <Button
                variant="outline"
                size="sm"
                onClick={() => setForwardDialogOpen(true)}
              >
                <ArrowRight className="h-4 w-4 mr-2" />
                Encaminhar
              </Button>
              <Select value={ticket.status} onValueChange={handleStatusChange}>
                <SelectTrigger className="w-48">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-popover">
                  <SelectItem value="open">Aberto</SelectItem>
                  <SelectItem value="in_progress">Em Atendimento</SelectItem>
                  <SelectItem value="pending">Pendente</SelectItem>
                  <SelectItem value="resolved">Resolvido</SelectItem>
                  <SelectItem value="closed">Fechado</SelectItem>
                </SelectContent>
              </Select>
              <TicketStatusBadge status={ticket.status} />
              <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
                <AlertDialogTrigger asChild>
                  <Button variant="destructive" size="icon">
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Confirmar exclusão</AlertDialogTitle>
                    <AlertDialogDescription>
                      Tem certeza que deseja deletar este ticket? Esta ação não pode ser desfeita e todas as mensagens associadas também serão removidas.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    <AlertDialogAction onClick={handleDeleteTicket} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
                      Deletar
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
              <ThemeToggle />
            </div>
          </div>
        </div>
      </header>

      <div className="flex-1 container mx-auto px-4 py-6 grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Chat Area */}
        <div className="lg:col-span-2 flex flex-col h-[calc(100vh-200px)]">
          <Card className="flex-1 flex flex-col">
            <CardContent className="flex-1 flex flex-col p-0">
              {/* Messages */}
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {messages.length === 0 ? (
                  <div className="flex items-center justify-center h-full">
                    <p className="text-muted-foreground">Nenhuma mensagem ainda</p>
                  </div>
                ) : (
                  messages.map((message) => (
                    <div
                      key={message.id}
                      className={`group flex items-start gap-1 ${message.is_from_contact ? "justify-start" : "justify-end flex-row-reverse"}`}
                    >
                      <div
                        className={`max-w-[70%] rounded-lg p-3 ${
                          message.is_private
                            ? "bg-yellow-100 dark:bg-yellow-900 border-l-4 border-yellow-500"
                            : message.is_from_contact
                            ? "bg-muted"
                            : "bg-primary text-primary-foreground"
                        }`}
                      >
                        {message.is_private && (
                          <div className="flex items-center gap-1 text-xs text-yellow-700 dark:text-yellow-300 mb-1">
                            <Lock className="h-3 w-3" />
                            <span>Nota Privada</span>
                          </div>
                        )}
                        <MessageExtras message={message} all={messages} position="top" />
                        {message.media_url && !message.deleted_at && (
                          <div className="mb-2">
                            {message.media_type === 'image' && (
                              <img 
                                src={message.media_url} 
                                alt="Mídia" 
                                className="rounded-lg max-w-full h-auto max-h-96 object-contain"
                              />
                            )}
                            {message.media_type === 'audio' && (
                              <audio controls className="w-full">
                                <source src={message.media_url} />
                              </audio>
                            )}
                            {message.media_type === 'video' && (
                              <video controls className="w-full rounded-lg max-h-96">
                                <source src={message.media_url} />
                              </video>
                            )}
                            {message.media_type === 'sticker' && (
                              <img 
                                src={message.media_url} 
                                alt="Sticker" 
                                className="rounded-lg w-32 h-32 object-contain"
                              />
                            )}
                            {message.media_type === 'document' && (
                              <a 
                                href={message.media_url} 
                                target="_blank" 
                                rel="noopener noreferrer"
                                className={`flex items-center gap-2 text-sm underline ${
                                  message.is_from_contact ? 'text-foreground' : 'text-primary-foreground'
                                }`}
                              >
                                <FileText className="h-4 w-4" />
                                Abrir documento
                              </a>
                            )}
                          </div>
                        )}
                        {message.deleted_at
                          ? <p className="text-sm italic opacity-70">Mensagem apagada</p>
                          : <p className="text-sm whitespace-pre-wrap wrap-break-word">{message.content}</p>}
                        <MessageExtras message={message} all={messages} position="bottom" />
                        <p
                          className={`text-xs mt-1 ${
                            message.is_from_contact ? "text-muted-foreground" : "opacity-70"
                          }`}
                        >
                          {formatDistanceToNow(new Date(message.created_at), {
                            addSuffix: true,
                            locale: ptBR,
                          })}
                        </p>
                      </div>
                      <MessageMenu message={message} caps={caps} onReply={setReplyTo} onChanged={fetchMessages} />
                    </div>
                  ))
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Input */}
              <div className="border-t p-4 space-y-2">
                <div className="flex items-center gap-2 mb-2">
                  <Switch
                    id="private-note"
                    checked={isPrivateNote}
                    onCheckedChange={setIsPrivateNote}
                  />
                  <Label htmlFor="private-note" className="text-sm cursor-pointer">
                    {isPrivateNote ? "Nota Privada (visível apenas para agentes)" : "Mensagem Pública"}
                  </Label>
                </div>
                {(replyTo || isWaba) && (
                  <div className="flex items-center gap-2">
                    {replyTo && (
                      <div className="flex-1 flex items-center gap-2 rounded-md border-l-4 border-primary bg-muted px-3 py-1 text-sm">
                        <span className="flex-1 line-clamp-1">Respondendo: {replyTo.content || "[Mídia]"}</span>
                        <Button type="button" size="icon" variant="ghost" className="h-6 w-6" onClick={() => setReplyTo(null)}><X className="h-3 w-3" /></Button>
                      </div>
                    )}
                    {isWaba && !replyTo && (
                      <p className={`flex-1 text-xs ${wabaWindowOpen ? "text-muted-foreground" : "text-destructive"}`}>
                        {wabaWindowOpen ? "Janela de 24 h aberta: pode enviar mensagens livres." : "Janela de 24 h fechada: envie um template aprovado para retomar a conversa."}
                      </p>
                    )}
                    {isWaba && ticket.channel_id && <TemplateSender ticket={ticket} windowOpen={wabaWindowOpen} onSent={fetchMessages} />}
                    {isWaba && ticket.channel_id && <FlowSender ticket={ticket} windowOpen={wabaWindowOpen} onSent={fetchMessages} />}
                  </div>
                )}
                <form onSubmit={handleSendMessage} className="flex gap-2">
                  <MediaUpload onMediaSelect={(url, type) => {
                    setMediaUrl(url);
                    setMediaType(type);
                  }} />
                  <StickerPicker
                    onStickerSelect={(sticker) => setMessageText(messageText + sticker)}
                    ticketId={ticket.id}
                    tenantId={effectiveTenantId}
                    senderId={user?.id}
                    onStickerSent={fetchMessages}
                  />
                  <AudioRecorder onAudioRecorded={(url) => {
                    setMediaUrl(url);
                    setMediaType("audio");
                  }} />
                  <AISuggestions 
                    messages={messages}
                    onSelectSuggestion={(suggestion) => setMessageText(suggestion)}
                  />
                  {tenant?.allow_agent_signature && profile?.full_name && canToggleSignature && (
                    <Button
                      type="button"
                      size="icon"
                      variant={isSignatureEnabled ? "default" : "outline"}
                      onClick={() => setIsSignatureEnabled(!isSignatureEnabled)}
                      title={isSignatureEnabled ? "Remover assinatura" : "Adicionar assinatura"}
                    >
                      <UserCheck className="h-4 w-4" />
                    </Button>
                  )}
                  
                  {tenant?.force_agent_signature && profile?.full_name && (
                    <div className="flex items-center gap-2 px-3 py-2 bg-muted rounded-md text-xs text-muted-foreground">
                      <UserCheck className="h-3 w-3" />
                      Assinatura obrigatória
                    </div>
                  )}
                  <Input
                    value={messageText}
                    onChange={(e) => setMessageText(e.target.value)}
                    placeholder="Digite sua mensagem..."
                    disabled={sending || ticket.status === "closed"}
                    className="flex-1"
                    onKeyPress={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        handleSendMessage();
                      }
                    }}
                  />
                  <Button type="submit" disabled={sending || (!messageText.trim() && !mediaUrl) || ticket.status === "closed"}>
                    {sending ? (
                      <Loader2 className="h-5 w-5 animate-spin" />
                    ) : (
                      <Send className="h-5 w-5" />
                    )}
                  </Button>
                </form>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Sidebar */}
        <div className="space-y-4">
          {/* Contact Info */}
          <Card className="gradient-card">
            <CardHeader>
              <CardTitle className="text-base">Informações do Contato</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-3">
                <Avatar>
                  <AvatarImage src={ticket.contact?.avatar_url} />
                  <AvatarFallback>
                    <User className="h-5 w-5" />
                  </AvatarFallback>
                </Avatar>
                <div>
                  <p className="font-medium">{ticket.contact?.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {channelDisplayName(ticket.source_channel, ticket.channel)}
                    {ticket.source_channel?.name ? ` · ${channelTypeLabel(ticket.source_channel.type || ticket.channel)}` : ""}
                  </p>
                </div>
              </div>
              {ticket.contact?.phone && (
                <div className="flex items-center gap-2 text-sm">
                  <Phone className="h-4 w-4 text-muted-foreground" />
                  {ticket.contact.phone}
                </div>
              )}
              {ticket.contact?.email && (
                <div className="flex items-center gap-2 text-sm">
                  <Mail className="h-4 w-4 text-muted-foreground" />
                  {ticket.contact.email}
                </div>
              )}
            </CardContent>
          </Card>

          <TicketTasks ticketId={ticket.id} contactId={ticket.contact_id} contactName={ticket.contact?.name} />

          {/* Ticket Info */}
          <Card className="gradient-card">
            <CardHeader>
              <CardTitle className="text-base">Detalhes do Ticket</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Criado em</span>
                <div className="flex items-center gap-1">
                  <Clock className="h-3 w-3" />
                  {formatDistanceToNow(new Date(ticket.created_at), {
                    addSuffix: true,
                    locale: ptBR,
                  })}
                </div>
              </div>
              {ticket.queue && (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Fila</span>
                  <div className="flex items-center gap-1">
                    <div
                      className="w-2 h-2 rounded-full"
                      style={{ backgroundColor: ticket.queue.color }}
                    />
                    {ticket.queue.name}
                  </div>
                </div>
              )}
              {ticket.assigned && (
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">Responsável</span>
                  <div className="flex items-center gap-2">
                    <Avatar className="h-5 w-5">
                      <AvatarImage src={ticket.assigned.avatar_url} />
                      <AvatarFallback>
                        <User className="h-3 w-3" />
                      </AvatarFallback>
                    </Avatar>
                    {ticket.assigned.full_name}
                  </div>
                </div>
              )}
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Prioridade</span>
                <Badge>
                  {({ low: "Baixa", medium: "Média", high: "Alta", urgent: "Urgente" } as Record<string, string>)[ticket.priority] || ticket.priority}
                </Badge>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Forward Dialog */}
      <Dialog open={forwardDialogOpen} onOpenChange={setForwardDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Encaminhar Ticket</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Encaminhar para</Label>
              <Select value={forwardTarget} onValueChange={(v) => setForwardTarget(v as "agent" | "queue" | "bot")}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="agent">Agente</SelectItem>
                  <SelectItem value="queue">Fila</SelectItem>
                  <SelectItem value="bot">Bot</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {forwardTarget === "agent" && (
              <div>
                <Label>Selecionar Agente</Label>
                <Select value={selectedAgent} onValueChange={setSelectedAgent}>
                  <SelectTrigger>
                    <SelectValue placeholder="Escolha um agente" />
                  </SelectTrigger>
                  <SelectContent>
                    {agents.map((agent) => (
                      <SelectItem key={agent.id} value={agent.id}>
                        {agent.full_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {forwardTarget === "queue" && (
              <div>
                <Label>Selecionar Fila</Label>
                <Select value={selectedQueue} onValueChange={setSelectedQueue}>
                  <SelectTrigger>
                    <SelectValue placeholder="Escolha uma fila" />
                  </SelectTrigger>
                  <SelectContent>
                    {queues.map((queue) => (
                      <SelectItem key={queue.id} value={queue.id}>
                        {queue.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {forwardTarget === "bot" && (
              <p className="text-sm text-muted-foreground">
                O ticket será encaminhado para o bot e o fluxo será reiniciado.
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setForwardDialogOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleForward}>
              Encaminhar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
