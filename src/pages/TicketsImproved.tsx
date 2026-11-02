import { useState, useEffect } from "react";
import { TicketChannelBadge } from "@/components/tickets/TicketChannelBadge";
import { useNavigate, useLocation } from "react-router-dom";
import { db } from "@/lib/db";
import { useAuth } from "@/hooks/useAuth";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { TenantSelector } from "@/components/common/TenantSelector";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Card } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ArrowLeft, Search, User, Clock, MessageCircle, Send, Phone, Mail, LogOut, FileText, Paperclip, Loader2, Check, CheckCheck, X, Trash2, ArrowRight, RefreshCw, UserCheck } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Textarea } from "@/components/ui/textarea";
import { MediaUpload } from "@/components/tickets/MediaUpload";
import { AudioRecorder } from "@/components/chat/AudioRecorder";
import { StickerPicker } from "@/components/chat/StickerPicker";
import { MessageExtras, MessageMenu, messagePayload, useMessageCapabilities } from "@/components/tickets/MessageTools";
import { QuickReplies } from "@/components/tickets/QuickReplies";
import { TagsManager } from "@/components/contacts/TagsManager";
import { useNotifications } from "@/hooks/useNotifications";
import { TicketNotifications } from "@/components/tickets/TicketNotifications";
import { TicketPriorityIndicator } from "@/components/tickets/TicketPriorityIndicator";
import { TicketTimer } from "@/components/tickets/TicketTimer";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export default function TicketsImproved() {
  const navigate = useNavigate();
  const location = useLocation();
  const { signOut, user, profile } = useAuth();
  const { tenantId, tenants, isSuperAdmin, setSelectedTenantId, loading: tenantLoading } = useTenantAccess();
  const { toast } = useToast();
  const [tickets, setTickets] = useState<any[]>([]);
  const [filteredTickets, setFilteredTickets] = useState<any[]>([]);
  const [selectedTicket, setSelectedTicket] = useState<any>(null);
  // Celular: mostra a lista ou a conversa (no computador as duas ficam lado a lado)
  const [mobileView, setMobileView] = useState<"list" | "chat">("list");
  const [messages, setMessages] = useState<any[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [messageText, setMessageText] = useState("");
  const [sending, setSending] = useState(false);
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [mediaType, setMediaType] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<any | null>(null);
  const caps = useMessageCapabilities(selectedTicket?.id);
  const [forwardDialogOpen, setForwardDialogOpen] = useState(false);
  const [statusDialogOpen, setStatusDialogOpen] = useState(false);
  const [forwardTarget, setForwardTarget] = useState<"agent" | "queue" | "bot">("agent");
  const [selectedAgent, setSelectedAgent] = useState("");
  const [selectedQueue, setSelectedQueue] = useState("");
  const [newStatus, setNewStatus] = useState("");
  const [agents, setAgents] = useState<any[]>([]);
  const [queues, setQueues] = useState<any[]>([]);
  const [queueFilter, setQueueFilter] = useState<string>("all");
  const [tenant, setTenant] = useState<any>(null);
  const [isSignatureEnabled, setIsSignatureEnabled] = useState(false);
  const [canToggleSignature, setCanToggleSignature] = useState(true);

  // Enable push notifications
  useNotifications();

  useEffect(() => {
    console.log("TicketsImproved montado, user:", user?.id, "tenantId:", tenantId);
    if (user?.id && tenantId) {
      loadTickets();
      loadQueues();
    }
  }, [user?.id, tenantId]);

  // Carregar configuração do tenant quando profile estiver disponível
  useEffect(() => {
    if (profile?.tenant_id) {
      fetchTenantConfig();
    }
  }, [profile?.tenant_id]);

  // Handle ticket selection from navigation state
  useEffect(() => {
    if (location.state?.ticketId && tickets.length > 0) {
      const ticket = tickets.find(t => t.id === location.state.ticketId);
      if (ticket) {
        setSelectedTicket(ticket);
        setMobileView("chat");
      }
    }
  }, [location.state, tickets]);

  useEffect(() => {
    console.log("Filtros mudaram - tickets:", tickets.length, "filter:", statusFilter, "queueFilter:", queueFilter, "search:", searchTerm);
    filterTickets();
  }, [tickets, searchTerm, statusFilter, queueFilter]);

  useEffect(() => {
    if (selectedTicket) {
      loadMessages(selectedTicket.id);
    }
  }, [selectedTicket]);

  // Realtime subscription for tickets
  useEffect(() => {
    if (!user?.id) return;
    
    console.log('🔌 Configurando subscrição realtime de tickets');
    
    const channel = db
      .channel('tickets-changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'tickets'
        },
        async (payload) => {
          const newData = payload.new as any;
          const oldData = payload.old as any;
          
          console.log('🔄 Ticket change detectado:', {
            event: payload.eventType,
            ticketId: newData?.id || oldData?.id,
            status: newData?.status || oldData?.status,
          });
          
          // Update local state instead of full reload to keep UI stable
          if (payload.eventType === 'INSERT' && newData) {
            // Fetch the full ticket with relations
            const { data: fullTicket } = await db
              .from("tickets")
              .select("*, contact:contacts(name, phone, avatar_url, metadata, tags), queue:queues(id, name, color), source_channel:channels(id, name, type)")
              .eq("id", newData.id)
              .single();
            if (fullTicket) {
              setTickets(prev => [fullTicket, ...prev.filter(t => t.id !== fullTicket.id)]);
            }
          } else if (payload.eventType === 'UPDATE' && newData) {
            setTickets(prev => prev.map(t => 
              t.id === newData.id ? { ...t, ...newData } : t
            ));
            // Keep selectedTicket in sync
            setSelectedTicket((prev: any) => 
              prev?.id === newData.id ? { ...prev, ...newData } : prev
            );
          } else if (payload.eventType === 'DELETE' && oldData) {
            setTickets(prev => prev.filter(t => t.id !== oldData.id));
          }
        }
      )
      .subscribe((status) => {
        console.log('📡 Status da subscrição de tickets:', status);
      });

    return () => {
      console.log('🔌 Removendo subscrição de tickets');
      db.removeChannel(channel);
    };
  }, [user?.id, statusFilter, queueFilter, searchTerm]);

  // Realtime subscription for messages
  useEffect(() => {
    if (!selectedTicket?.id) return;

    console.log('🔌 Configurando subscrição realtime para ticket:', selectedTicket.id);

    const channel = db
      .channel(`messages-${selectedTicket.id}`, {
        config: {
          broadcast: { self: true },
        },
      })
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages',
          filter: `ticket_id=eq.${selectedTicket.id}`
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
            // Auto scroll para nova mensagem
            setTimeout(() => {
              const chatArea = document.getElementById('chat-messages');
              if (chatArea) {
                chatArea.scrollTop = chatArea.scrollHeight;
              }
            }, 100);
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'messages',
          filter: `ticket_id=eq.${selectedTicket.id}`
        },
        (payload) => {
          console.log('🔄 Mensagem atualizada:', payload.new);
          setMessages((prev) => 
            prev.map((msg) => msg.id === payload.new.id ? payload.new : msg)
          );
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'DELETE',
          schema: 'public',
          table: 'messages',
          filter: `ticket_id=eq.${selectedTicket.id}`
        },
        (payload) => {
          console.log('🗑️ Mensagem deletada:', payload.old);
          setMessages((prev) => 
            prev.filter((msg) => msg.id !== payload.old.id)
          );
        }
      )
      .subscribe((status) => {
        console.log('📡 Status da subscrição:', status);
      });

    return () => {
      console.log('🔌 Removendo subscrição realtime');
      db.removeChannel(channel);
    };
  }, [selectedTicket?.id]);

  const loadTickets = async () => {
    try {
      if (!user?.id) {
        console.log("Usuário não autenticado");
        return;
      }

      console.log("Carregando tickets para user:", user.id);

      const { data: userRole, error: roleError } = await db
        .from("user_roles")
        .select("tenant_id")
        .eq("user_id", user.id)
        .not("tenant_id", "is", null)
        .limit(1)
        .maybeSingle();

      console.log("User role:", userRole, "Error:", roleError);

      // Usar tenantId do hook useTenantAccess (já inclui lógica de Super Admin)
      const effectiveTenantId = tenantId || userRole?.tenant_id;

      if (!effectiveTenantId) {
        console.log("Sem tenant_id");
        return;
      }

      const { data, error } = await db
        .from("tickets")
        .select(`
          *,
          contact:contacts(name, phone, avatar_url, metadata, tags),
          queue:queues(id, name, color),
          source_channel:channels(id, name, type)
        `)
        .eq("tenant_id", effectiveTenantId)
        .order("updated_at", { ascending: false });

      console.log("Tickets carregados:", data?.length, "Error:", error);
      console.log("Exemplo de ticket com fila:", data?.find(t => t.queue_id)?.queue);

      if (error) throw error;
      
      setTickets(data || []);
      console.log("Estado tickets atualizado:", data?.length);
      
      if (data && data.length > 0 && !selectedTicket) {
        setSelectedTicket(data[0]);
      }
    } catch (error: any) {
      console.error("Erro ao carregar tickets:", error);
      toast({
        title: "Erro ao carregar tickets",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const filterTickets = () => {
    console.log("🔍 Filtrando tickets:", {
      totalTickets: tickets.length,
      statusFilter,
      queueFilter,
      searchTerm
    });

    // Criar nova array para forçar re-render
    let filtered = [...tickets];

    if (statusFilter !== "all") {
      filtered = filtered.filter(t => t.status === statusFilter);
      console.log(`✅ Filtrados por status ${statusFilter}:`, filtered.length);
    }

    if (queueFilter !== "all") {
      filtered = filtered.filter(t => t.queue_id === queueFilter);
      console.log(`✅ Filtrados por fila ${queueFilter}:`, filtered.length);
    }

    if (searchTerm) {
      filtered = filtered.filter(t =>
        t.contact?.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        t.last_message?.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }

    console.log("📋 Tickets filtrados finais:", filtered.length);
    setFilteredTickets(filtered);
  };

  const loadQueues = async () => {
    try {
      if (!user?.id) return;

      const { data: userRole } = await db
        .from("user_roles")
        .select("tenant_id")
        .eq("user_id", user.id)
        .not("tenant_id", "is", null)
        .limit(1)
        .maybeSingle();

      if (!userRole?.tenant_id) return;

      const { data, error } = await db
        .from("queues")
        .select("*")
        .eq("tenant_id", userRole.tenant_id)
        .eq("is_active", true);

      if (error) throw error;
      setQueues(data || []);
    } catch (error: any) {
      console.error("Erro ao carregar filas:", error);
    }
  };

  const fetchTenantConfig = async () => {
    try {
      // Use effectiveTenantId from useTenantAccess which handles SuperAdmin fallback
      const tenantIdToUse = profile?.tenant_id || tenantId;
      if (!tenantIdToUse) return;
      
      const { data, error } = await db
        .from("tenants")
        .select("allow_agent_signature, force_agent_signature")
        .eq("id", tenantIdToUse)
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

  const loadMessages = async (ticketId: string) => {
    try {
      const { data, error } = await db
        .from("messages")
        .select("*")
        .eq("ticket_id", ticketId)
        .order("created_at", { ascending: true });

      if (error) throw error;
      setMessages(data || []);
    } catch (error: any) {
      console.error("Error loading messages:", error);
    }
  };

  const handleSendMessage = async () => {
    if ((!messageText.trim() && !mediaUrl) || !selectedTicket || !user) return;

    setSending(true);
    try {
      // Adicionar assinatura do agente se habilitado
      let finalMessage = messageText.trim();
      
      if (isSignatureEnabled && profile?.full_name) {
        finalMessage = finalMessage ? `[${profile.full_name}]\n${finalMessage}` : `[${profile.full_name}]`;
      }

      // Insert message into database primeiro para obter o ID
      const { data: insertedMessage, error: insertError } = await db
        .from("messages")
        .insert([
          {
            ticket_id: selectedTicket.id,
            sender_id: user.id,
            content: finalMessage || '[Mídia]',
            is_from_contact: false,
            media_url: mediaUrl,
            media_type: mediaType,
            status: 'sending',
            ...(replyTo ? { payload: { reply_to_message_id: replyTo.id } } : {}),
          },
        ])
        .select()
        .single();

      if (insertError) throw insertError;

      // Update ticket
      await db
        .from("tickets")
        .update({ 
          last_message: finalMessage || '[Mídia enviada]',
          updated_at: new Date().toISOString()
        })
        .eq("id", selectedTicket.id);

      // O servidor envia pelo canal do ticket (status "sending" → enviada/falhou em tempo real)

      setMessageText("");
      setMediaUrl(null);
      setMediaType(null);
      setReplyTo(null);
      // Aguardar 300ms para garantir que dados foram persistidos
      await new Promise(resolve => setTimeout(resolve, 300));
      // Recarregar mensagens para garantir que mídia apareça
      await loadMessages(selectedTicket.id);
      
      // Atualizar apenas o ticket selecionado localmente para manter UI estável
      // NÃO chamar loadTickets() aqui - confiar no realtime para atualizar a lista
      setTickets(prev => prev.map(t => 
        t.id === selectedTicket.id 
          ? { ...t, last_message: finalMessage || '[Mídia enviada]', updated_at: new Date().toISOString() }
          : t
      ));
      
      // Scroll para o final
      setTimeout(() => {
        const chatArea = document.getElementById('chat-messages');
        if (chatArea) {
          chatArea.scrollTop = chatArea.scrollHeight;
        }
      }, 100);
    } catch (error: any) {
      toast({
        title: "Erro ao enviar",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setSending(false);
    }
  };

  const getStatusBadge = (status: string) => {
    const colors: Record<string, string> = {
      open: "bg-green-500",
      in_progress: "bg-yellow-500 !text-yellow-950",
      pending: "bg-orange-500",
      closed: "bg-gray-500",
    };
    const labels: Record<string, string> = {
      open: "Aberto",
      in_progress: "Atendendo",
      pending: "Pendente",
      closed: "Fechado",
    };
    return <Badge className={`${colors[status]} text-white`}>{labels[status] || status}</Badge>;
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/');
  };

  const loadAgentsAndQueues = async () => {
    try {
      const { data: userRole } = await db
        .from("user_roles")
        .select("tenant_id")
        .eq("user_id", user?.id)
        .not("tenant_id", "is", null)
        .limit(1)
        .maybeSingle();

      if (!userRole?.tenant_id) return;

      // Load agents
      const { data: agentsData } = await db
        .from("profiles")
        .select("id, full_name")
        .eq("tenant_id", userRole.tenant_id)
        .order("full_name");

      if (agentsData) setAgents(agentsData);

      // Load queues
      const { data: queuesData } = await db
        .from("queues")
        .select("id, name")
        .eq("tenant_id", userRole.tenant_id)
        .eq("is_active", true)
        .order("name");

      if (queuesData) setQueues(queuesData);
    } catch (error: any) {
      console.error("Error loading agents/queues:", error);
    }
  };

  const handleForward = async () => {
    if (!selectedTicket) return;

    try {
      const updates: any = {
        updated_at: new Date().toISOString()
      };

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
        .eq("id", selectedTicket.id);

      if (error) throw error;

      setForwardDialogOpen(false);
      setSelectedAgent("");
      setSelectedQueue("");
      
      toast({
        title: "Ticket encaminhado",
        description: "O ticket foi encaminhado com sucesso.",
      });

      // Update local ticket state
      setSelectedTicket({ ...selectedTicket, ...updates });

      // Reload tickets and re-apply filters
      await loadTickets();
      setTimeout(() => filterTickets(), 150);
    } catch (error: any) {
      toast({
        title: "Erro ao encaminhar",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const handleStatusChange = async () => {
    if (!selectedTicket || !newStatus) return;

    try {
      console.log("🔄 Mudando status do ticket para:", newStatus);
      console.log("🎫 Ticket selecionado:", selectedTicket);
      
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
        .eq("id", selectedTicket.id);

      if (error) throw error;

      // A pesquisa de satisfação ao encerrar é enviada pelo servidor (Configurações › Avaliações)

      toast({
        title: "Status atualizado",
        description: "O status do ticket foi atualizado com sucesso.",
      });

      // Optimistic update - immediately reflect in UI
      const updatedStatus = updates.status;
      setSelectedTicket((prev: any) => prev ? { ...prev, status: updatedStatus, ...updates } : null);
      setTickets(prev => prev.map(t => t.id === selectedTicket.id ? { ...t, status: updatedStatus, ...updates } : t));
    } catch (error: any) {
      toast({
        title: "Erro ao atualizar status",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  useEffect(() => {
    if (forwardDialogOpen) {
      loadAgentsAndQueues();
    }
  }, [forwardDialogOpen]);

  return (
    <div className="h-screen flex flex-col bg-background">
      {/* Header */}
      <header className="border-b bg-card min-h-14 flex flex-wrap items-center gap-2 px-2 sm:px-4 py-2 justify-between">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => navigate("/dashboard")}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <h1 className="text-lg font-bold">Atendimentos</h1>
          {/* Super Admin Tenant Selector */}
          {isSuperAdmin && tenants.length > 0 && (
            <TenantSelector
              tenants={tenants}
              value={tenantId}
              onChange={setSelectedTenantId}
              showLabel={false}
            />
          )}
        </div>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Button variant="outline" size="icon" onClick={handleSignOut}>
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </header>

      <div className="flex flex-1 overflow-hidden">
        {/* Sidebar - Lista de Tickets */}
        <div className={`${mobileView === "chat" ? "hidden md:flex" : "flex"} w-full md:w-80 lg:w-96 shrink-0 border-r flex-col bg-card`}>
          {/* Filtros e Busca */}
          <div className="p-3 border-b space-y-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Buscar contatos..."
                className="pl-9"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>

            {/* Filtro por Fila */}
            <Select value={queueFilter} onValueChange={setQueueFilter}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Filtrar por fila" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas as filas</SelectItem>
                {queues.map((queue) => (
                  <SelectItem key={queue.id} value={queue.id}>
                    {queue.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Tabs value={statusFilter} onValueChange={setStatusFilter} className="w-full">
              <TabsList className="grid w-full grid-cols-4 h-auto">
                <TabsTrigger value="all" className="text-[11px] px-1 flex-col gap-0.5 h-auto py-1">
                  Todos
                  <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                    {tickets.length}
                  </Badge>
                </TabsTrigger>
                <TabsTrigger value="open" className="text-[11px] px-1 flex-col gap-0.5 h-auto py-1">
                  Abertos
                  <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                    {tickets.filter(t => t.status === 'open').length}
                  </Badge>
                </TabsTrigger>
                <TabsTrigger value="pending" className="text-[11px] px-1 flex-col gap-0.5 h-auto py-1">
                  Pendentes
                  <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                    {tickets.filter(t => t.status === 'pending').length}
                  </Badge>
                </TabsTrigger>
                <TabsTrigger value="closed" className="text-[11px] px-1 flex-col gap-0.5 h-auto py-1">
                  Fechados
                  <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                    {tickets.filter(t => t.status === 'closed').length}
                  </Badge>
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          {/* Lista de Tickets */}
          <div className="flex-1 overflow-y-auto">
            {filteredTickets.length === 0 ? (
              <div className="p-4 text-center text-muted-foreground">
                <p className="text-sm">Nenhum ticket encontrado</p>
                {tickets.length > 0 && (
                  <p className="text-xs mt-1">Total: {tickets.length} tickets</p>
                )}
              </div>
            ) : (
              filteredTickets.map((ticket) => (
              <div
                key={ticket.id}
                onClick={() => { setSelectedTicket(ticket); setMobileView("chat"); }}
                className={`p-3 border-b cursor-pointer hover:bg-muted/50 transition-colors ${
                  selectedTicket?.id === ticket.id ? 'bg-muted' : ''
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="relative">
                    <Avatar className="h-10 w-10">
                      <AvatarImage src={ticket.contact?.avatar_url} />
                      <AvatarFallback>
                        <User className="h-5 w-5" />
                      </AvatarFallback>
                    </Avatar>
                    {ticket.status === 'open' && (
                      <span className="absolute -bottom-1 -right-1 w-3 h-3 bg-green-500 rounded-full border-2 border-white" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between mb-1">
                      <span className="font-medium text-sm truncate">
                        {ticket.contact?.name || 'Sem nome'}
                      </span>
                      <span className="text-xs text-muted-foreground whitespace-nowrap ml-2">
                        {formatDistanceToNow(new Date(ticket.updated_at), {
                          addSuffix: false,
                          locale: ptBR,
                        })}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground truncate">
                      {ticket.last_message || 'Sem mensagens'}
                    </p>
                    <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                      {getStatusBadge(ticket.status)}
                      {(ticket.channel || ticket.source_channel) && (
                        <TicketChannelBadge
                          channel={ticket.source_channel?.type || ticket.channel}
                          name={ticket.source_channel?.name}
                          size="sm"
                        />
                      )}
                      {ticket.queue && (
                        <Badge 
                          variant="outline" 
                          className="text-xs"
                          style={{ 
                            borderColor: ticket.queue.color,
                            color: ticket.queue.color
                          }}
                        >
                          {ticket.queue.name}
                        </Badge>
                      )}
                    </div>
                    {ticket.contact?.tags && ticket.contact.tags.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {ticket.contact.tags.slice(0, 2).map((tag: string) => (
                          <Badge key={tag} variant="outline" className="text-xs">
                            {tag}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
              ))
            )}
          </div>
        </div>

        {/* Área de Chat */}
        {selectedTicket ? (
          <div className={`${mobileView === "list" ? "hidden md:flex" : "flex"} flex-1 min-w-0 flex-col`}>
            {/* Header do Chat */}
            <div className="border-b p-3 md:p-4 bg-card">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <Button variant="ghost" size="icon" className="md:hidden shrink-0" onClick={() => setMobileView("list")} title="Voltar para a lista">
                    <ArrowLeft className="h-5 w-5" />
                  </Button>
                  <Avatar className="h-10 w-10">
                    <AvatarImage src={selectedTicket.contact?.avatar_url} />
                    <AvatarFallback>
                      <User className="h-5 w-5" />
                    </AvatarFallback>
                  </Avatar>
                    <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-semibold">{selectedTicket.contact?.name}</h3>
                      {selectedTicket.contact?.metadata?.online && (
                        <div className="flex items-center gap-1">
                          <div className="h-2 w-2 bg-green-500 rounded-full" />
                          <span className="text-xs text-green-600 dark:text-green-400">Online</span>
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      {selectedTicket.contact?.phone && (
                        <span className="flex items-center gap-1">
                          <Phone className="h-3 w-3" />
                          {selectedTicket.contact.phone}
                        </span>
                      )}
                      {selectedTicket.contact?.email && (
                        <span className="flex items-center gap-1">
                          <Mail className="h-3 w-3" />
                          {selectedTicket.contact.email}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 mt-1.5">
                      {(selectedTicket.channel || selectedTicket.source_channel) && (
                        <TicketChannelBadge
                          channel={selectedTicket.source_channel?.type || selectedTicket.channel}
                          name={selectedTicket.source_channel?.name}
                          size="sm"
                        />
                      )}
                      {selectedTicket.queue && (
                        <Badge 
                          variant="outline" 
                          className="text-xs"
                          style={{ 
                            borderColor: selectedTicket.queue.color,
                            color: selectedTicket.queue.color
                          }}
                        >
                          {selectedTicket.queue.name}
                        </Badge>
                      )}
                    </div>
                    {selectedTicket.contact && (
                      <TagsManager 
                        contactId={selectedTicket.contact.id}
                        currentTags={selectedTicket.contact.tags || []}
                        onTagsChange={loadTickets}
                      />
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {getStatusBadge(selectedTicket.status)}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setStatusDialogOpen(true)}
                  >
                    <RefreshCw className="h-4 w-4 mr-1" />
                    Status
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setForwardDialogOpen(true)}
                  >
                    <ArrowRight className="h-4 w-4 mr-1" />
                    Encaminhar
                  </Button>
                </div>
              </div>
            </div>

            {/* Mensagens */}
            <div id="chat-messages" className="flex-1 overflow-y-auto p-4 space-y-4 bg-muted/20">
              {messages.map((message) => (
                <div
                  key={message.id}
                  className={`flex ${message.is_from_contact ? "justify-start" : "justify-end"} group`}
                >
                  <div
                    className={`max-w-[70%] rounded-2xl px-4 py-2 relative ${
                      message.is_from_contact
                        ? "bg-card text-card-foreground shadow-sm border"
                        : "bg-primary text-primary-foreground"
                    }`}
                  >
                    <MessageExtras message={message} all={messages} position="top" />
                    {message.media_url && !message.deleted_at && (
                      <div className="mb-2">
                        {message.media_type === 'image' && (
                          <img 
                            src={message.media_url} 
                            alt="Mídia" 
                            className="rounded-lg max-w-full h-auto"
                          />
                        )}
                        {message.media_type === 'audio' && (
                          <audio controls className="w-full">
                            <source src={message.media_url} />
                          </audio>
                        )}
                        {message.media_type === 'video' && (
                          <video controls className="w-full rounded-lg">
                            <source src={message.media_url} />
                          </video>
                        )}
                        {message.media_type === 'sticker' && (
                          <img
                            src={message.media_url}
                            alt="Figurinha"
                            loading="lazy"
                            className="h-32 w-32 object-contain"
                          />
                        )}
                        {message.media_type === 'document' && (
                          <a 
                            href={message.media_url} 
                            target="_blank" 
                            rel="noopener noreferrer"
                            className="flex items-center gap-2 text-sm underline"
                          >
                            <FileText className="h-4 w-4" />
                            Abrir documento
                          </a>
                        )}
                      </div>
                    )}
                    <p className="text-sm whitespace-pre-wrap wrap-break-word">
                      {message.deleted_at ? (
                        <span className="italic opacity-60">{messagePayload(message).deleted_scope === "me" ? "Você apagou esta mensagem (só no sistema)" : "Mensagem apagada"}</span>
                      ) : message.media_type === 'sticker' && message.content === '[Figurinha]' ? null : (
                        message.content
                      )}
                    </p>
                    <div className="flex items-center justify-between gap-2 mt-1">
                      <div className="flex items-center gap-1">
                        <Clock className="h-3 w-3 opacity-70" />
                        <span className="text-xs opacity-70">
                          {formatDistanceToNow(new Date(message.created_at), {
                            addSuffix: true,
                            locale: ptBR,
                          })}
                        </span>
                      </div>
                      {!message.is_from_contact && !message.deleted_at && (
                        <div className="flex items-center gap-1">
                          {message.status === 'sending' && (
                            <Loader2 className="h-3 w-3 animate-spin opacity-70" />
                          )}
                          {message.status === 'sent' && (
                            <Check className="h-3 w-3 opacity-70" />
                          )}
                          {message.status === 'delivered' && (
                            <CheckCheck className="h-3 w-3 opacity-70" />
                          )}
                          {message.status === 'read' && (
                            <CheckCheck className="h-3 w-3 text-blue-500" />
                          )}
                          {message.status === 'failed' && (
                            <X className="h-3 w-3 text-red-500" />
                          )}
                        </div>
                      )}
                    </div>
                    <MessageExtras message={message} all={messages} position="bottom" />
                    <div className={`absolute top-1 ${message.is_from_contact ? "-right-9" : "-left-9"}`}>
                      <MessageMenu message={message} caps={caps} onReply={setReplyTo} onChanged={() => loadMessages(selectedTicket.id)} />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Input de Mensagem */}
            <div className="border-t p-4 bg-card">
              {replyTo && (
                <div className="mb-2 flex items-center gap-2 rounded-md border-l-4 border-primary bg-muted px-3 py-1 text-sm">
                  <span className="flex-1 line-clamp-1">Respondendo: {replyTo.content || "[Mídia]"}</span>
                  <Button type="button" size="icon" variant="ghost" className="h-6 w-6" onClick={() => setReplyTo(null)}><X className="h-3 w-3" /></Button>
                </div>
              )}
              {mediaUrl && (
                <div className="mb-2 p-2 bg-muted rounded-lg flex items-center justify-between">
                  <span className="text-sm">Mídia anexada</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setMediaUrl(null);
                      setMediaType(null);
                    }}
                  >
                    Remover
                  </Button>
                </div>
              )}
              <div className="flex gap-2 items-end">
                <MediaUpload
                  onMediaSelect={(url, type) => {
                    setMediaUrl(url);
                    setMediaType(type);
                  }}
                />
                {tenantId && (
                  <QuickReplies
                    tenantId={tenantId}
                    onSelectReply={(message) => setMessageText(messageText + message)}
                  />
                )}
                <StickerPicker
                  onStickerSelect={(sticker) => setMessageText(messageText + sticker)}
                  ticketId={selectedTicket.id}
                  tenantId={tenantId}
                  senderId={user?.id}
                  onStickerSent={() => loadMessages(selectedTicket.id)}
                />
                <AudioRecorder onAudioRecorded={(url) => {
                  setMediaUrl(url);
                  setMediaType("audio");
                }} />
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
                <Textarea
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                  onKeyPress={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendMessage();
                    }
                  }}
                  placeholder="Digite sua mensagem..."
                  className="resize-none"
                  rows={1}
                  disabled={selectedTicket.status === "closed"}
                />
                <Button
                  onClick={handleSendMessage}
                  disabled={sending || (!messageText.trim() && !mediaUrl) || selectedTicket.status === "closed"}
                  size="icon"
                  className="shrink-0 ml-auto"
                >
                  <Send className="h-5 w-5" />
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="hidden md:flex flex-1 items-center justify-center">
            <div className="text-center text-muted-foreground">
              <MessageCircle className="h-16 w-16 mx-auto mb-4 opacity-50" />
              <p>Selecione um ticket para iniciar</p>
            </div>
          </div>
        )}
      </div>

      {/* Dialog de Encaminhar */}
      <Dialog open={forwardDialogOpen} onOpenChange={setForwardDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Encaminhar Atendimento</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Encaminhar para</Label>
              <Select value={forwardTarget} onValueChange={(value: any) => setForwardTarget(value)}>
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
              <div className="space-y-2">
                <Label>Selecione o Agente</Label>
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
              <div className="space-y-2">
                <Label>Selecione a Fila</Label>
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
                O atendimento será encaminhado para o bot automático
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

      {/* Dialog de Mudar Status */}
      <Dialog open={statusDialogOpen} onOpenChange={setStatusDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Alterar Status do Atendimento</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Novo Status</Label>
              <Select value={newStatus} onValueChange={setNewStatus}>
                <SelectTrigger>
                  <SelectValue placeholder="Escolha um status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="open">Aberto</SelectItem>
                  <SelectItem value="pending">Pendente</SelectItem>
                  <SelectItem value="closed">Fechado</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {newStatus === "closed" && (
              <p className="text-sm text-muted-foreground">
                Ao fechar o ticket, a avaliação será enviada automaticamente ao cliente (se configurado).
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setStatusDialogOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleStatusChange}>
              Atualizar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
