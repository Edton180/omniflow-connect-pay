import { useState, useEffect, useMemo, useRef } from "react";
import { TicketChannelBadge } from "@/components/tickets/TicketChannelBadge";
import { useNavigate, useLocation, useSearchParams } from "react-router-dom";
import { db } from "@/lib/db";
import { CustomActionsMenu } from "@/components/integrations/CustomActionsMenu";
import { DeleteConversationButton, deleteConversation, useCanDeleteConversation } from "@/components/tickets/DeleteConversation";
import { useAuth } from "@/hooks/useAuth";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { TenantSelector } from "@/components/common/TenantSelector";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ScheduleMessageDialog } from "@/components/scheduled/ScheduleMessageDialog";
import { exportConversationPdf } from "@/components/tickets/exportConversation";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Card } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ArrowLeft, Search, User, Clock, MessageCircle, Send, Phone, FileText, Paperclip, Loader2, Check, CheckCheck, X, Trash2, ArrowRight, RefreshCw, UserCheck, LayoutGrid, Lock, CheckCircle2, PanelRight, Pin, PinOff, Eye, EyeOff, ListChecks, MailWarning, MoreVertical, Download, Link2, Pause, Play, CalendarClock } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Textarea } from "@/components/ui/textarea";
import { MediaUpload } from "@/components/tickets/MediaUpload";
import { AudioRecorder } from "@/components/chat/AudioRecorder";
import { StickerPicker } from "@/components/chat/StickerPicker";
import { AudioPlayer, MessageExtras, MessageMenu, deletedLabel, TemplateSender, messagePayload, useMessageCapabilities } from "@/components/tickets/MessageTools";
import { QuickReplies } from "@/components/tickets/QuickReplies";
import { useNotifications } from "@/hooks/useNotifications";
import { TicketNotifications } from "@/components/tickets/TicketNotifications";
import { CallButtons } from "@/components/calls/CallButtons";
import { TicketPriorityIndicator } from "@/components/tickets/TicketPriorityIndicator";
import { TicketTimer } from "@/components/tickets/TicketTimer";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { AppLayout } from "@/components/layout/AppLayout";
import { MessageTime, PrivateNoteLabel, WabaWindowStrip, WithDaySeparators, privateNoteBubble, wabaWindow } from "@/components/tickets/ChatTimeline";
import { FlowSender } from "@/components/flows/FlowSender";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { isUnread, useInboxMarks } from "@/components/tickets/inboxMarks";
import { TicketContactPanel, ticketProtocol } from "@/components/tickets/TicketContactPanel";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TicketBoard, type BoardMode } from "@/components/tickets/TicketBoard";
import { NewTicketDialog } from "@/components/tickets/NewTicketDialog";

const BOARD_MODE_KEY = "omniflow:atendimentos:quadro";

/** Grupo (WhatsApp @g.us ou marcado no contato), robô (aberto, sem fila e sem atendente) ou individual. */
function ticketKind(t: any): "single" | "group" | "bot" {
  const phone = String(t.contact?.phone || "");
  if (phone.includes("@g.us") || t.contact?.metadata?.is_group) return "group";
  if (t.status !== "closed" && !t.assigned_to && !t.queue_id) return "bot";
  return "single";
}

const CLOSE_REASONS = ["Resolvido", "Venda feita", "Dúvida respondida", "Sem resposta do cliente", "Encaminhado a outro setor", "Spam ou engano"];

export default function TicketsImproved() {
  const navigate = useNavigate();
  const location = useLocation();
  const { user, profile } = useAuth();
  const marks = useInboxMarks(user?.id);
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
  const [unreadOnly, setUnreadOnly] = useState(false);
  // Tipo de conversa: individuais, grupos ou com o robô (ainda sem fila e sem atendente)
  const [kindFilter, setKindFilter] = useState<"all" | "single" | "group" | "bot">("all");
  const [chatSearch, setChatSearch] = useState<string | null>(null); // null = busca fechada
  const [resolveOpen, setResolveOpen] = useState(false);
  // Motivos cadastrados pela empresa (Configurações › Atendimento); sem cadastro, os sugeridos
  const [closeReasons, setCloseReasons] = useState<string[]>(CLOSE_REASONS);
  const [closeReason, setCloseReason] = useState("");
  const [selectMode, setSelectMode] = useState(false);
  const [checked, setChecked] = useState<string[]>([]);
  const [messageText, setMessageText] = useState("");
  const [sending, setSending] = useState(false);
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [mediaType, setMediaType] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<any | null>(null);
  const caps = useMessageCapabilities(selectedTicket?.id);
  const [forwardDialogOpen, setForwardDialogOpen] = useState(false);
  const [statusDialogOpen, setStatusDialogOpen] = useState(false);
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [forwardTarget, setForwardTarget] = useState<"agent" | "queue" | "bot">("agent");
  const [selectedAgent, setSelectedAgent] = useState("");
  const [selectedQueue, setSelectedQueue] = useState("");
  const [newStatus, setNewStatus] = useState("");
  const [agents, setAgents] = useState<any[]>([]);
  const [queues, setQueues] = useState<any[]>([]);
  const [queueFilter, setQueueFilter] = useState<string>("all");
  const [tenant, setTenant] = useState<any>(null);
  const [isSignatureEnabled, setIsSignatureEnabled] = useState(false);
  const [isPrivateNote, setIsPrivateNote] = useState(false);
  // Painel do contato ao lado da conversa (telas largas); lembra se ficou aberto
  const [contactPanelOpen, setContactPanelOpen] = useState(() => {
    try { return localStorage.getItem("inbox_contact_panel") !== "0"; } catch { return true; }
  });
  const [contactSheetOpen, setContactSheetOpen] = useState(false);
  // Em telas largas (2xl) o painel fica ao lado da conversa; nas menores abre por cima
  const toggleContactPanel = () => {
    if (!window.matchMedia("(min-width: 1536px)").matches) return setContactSheetOpen(true);
    setContactPanelOpen((open) => {
      try { localStorage.setItem("inbox_contact_panel", open ? "0" : "1"); } catch { /* sem storage */ }
      return !open;
    });
  };
  const [canToggleSignature, setCanToggleSignature] = useState(true);
  const [loadingTickets, setLoadingTickets] = useState(true);
  const stateReloadDone = useRef<Set<string>>(new Set());
  const [newTicketOpen, setNewTicketOpen] = useState(false);

  // Quadro de tickets (lista e kanban) dentro de Atendimentos: ?visao=quadro&modo=lista|kanban
  const [searchParams, setSearchParams] = useSearchParams();
  const view: "chat" | "board" = searchParams.get("visao") === "quadro" ? "board" : "chat";
  const storedMode = (() => {
    try { return localStorage.getItem(BOARD_MODE_KEY); } catch { return null; }
  })();
  const boardMode: BoardMode = (searchParams.get("modo") || storedMode) === "lista" ? "lista" : "kanban";

  const setView = (next: "chat" | "board", mode: BoardMode = boardMode) => {
    const params = new URLSearchParams(searchParams);
    params.delete("new");
    if (next === "board") {
      params.set("visao", "quadro");
      params.set("modo", mode);
      try { localStorage.setItem(BOARD_MODE_KEY, mode); } catch { /* navegador sem armazenamento */ }
    } else {
      params.delete("visao");
      params.delete("modo");
    }
    // Abrir o quadro cria uma entrada no histórico (o Voltar do navegador volta ao chat);
    // trocar lista/kanban dentro do quadro só substitui a entrada atual.
    const abrindoQuadro = next === "board" && view !== "board";
    setSearchParams(params, { replace: !abrindoQuadro, state: abrindoQuadro ? { fromChat: true } : null });
  };

  // Voltar do quadro de tickets para o chat de Atendimentos (o menu lateral cuida do resto)
  const handleBack = () => {
    if ((location.state as { fromChat?: boolean } | null)?.fromChat) navigate(-1);
    else setView("chat");
  };

  // "Novo ticket" vindo do Dashboard ou da paleta de comandos (?new=true)
  useEffect(() => {
    if (searchParams.get("new") === "true") {
      setNewTicketOpen(true);
      const params = new URLSearchParams(searchParams);
      params.delete("new");
      setSearchParams(params, { replace: true });
    }
  }, [searchParams]);

  // Enable push notifications
  useNotifications();

  useEffect(() => {
    if (user?.id && tenantId) {
      loadTickets();
      loadQueues();
    }
  }, [user?.id, tenantId]);

  // Sem empresa selecionada não há o que carregar: tira o "carregando" do quadro
  useEffect(() => {
    if (!tenantLoading && !tenantId) setLoadingTickets(false);
  }, [tenantLoading, tenantId]);

  // Carregar configuração do tenant quando profile estiver disponível
  useEffect(() => {
    if (profile?.tenant_id) {
      fetchTenantConfig();
    }
  }, [profile?.tenant_id]);

  // Handle ticket selection from navigation state
  useEffect(() => {
    const wanted = location.state?.ticketId || searchParams.get("ticket");
    if (!wanted || loadingTickets) return;
    const ticket = tickets.find(t => t.id === wanted);
    if (ticket) {
      setSelectedTicket(ticket);
      setMobileView("chat");
      // Abre no chat e limpa o pedido, para não voltar a selecionar este ticket a cada atualização
      const params = new URLSearchParams(location.search);
      params.delete("visao");
      params.delete("modo");
      params.delete("ticket");
      const qs = params.toString();
      navigate({ pathname: location.pathname, search: qs ? `?${qs}` : "" }, { replace: true, state: null });
    } else if (!stateReloadDone.current.has(wanted)) {
      // Ticket recém-criado que ainda não está na lista: recarrega uma vez
      stateReloadDone.current.add(wanted);
      loadTickets();
    }
  }, [location.state, location.search, tickets, loadingTickets]);

  useEffect(() => {
    filterTickets();
  }, [tickets, searchTerm, statusFilter, queueFilter, unreadOnly, kindFilter, marks.pinned, marks.seen]);

  useEffect(() => { if (!loadingTickets) marks.seedIfEmpty(tickets); }, [tickets, loadingTickets, marks.seedIfEmpty]);

  // A conversa aberta conta como lida (também quando chega mensagem nova com ela aberta)
  const openTicketState = tickets.find((t) => t.id === selectedTicket?.id);
  useEffect(() => {
    if (openTicketState) marks.markSeen([openTicketState]);
  }, [openTicketState?.id, openTicketState?.updated_at, marks.markSeen]);

  useEffect(() => {
    if (selectedTicket) {
      loadMessages(selectedTicket.id);
    }
  }, [selectedTicket]);

  // Trocar de conversa volta para mensagem ao cliente (a nota interna não passa de uma para outra)
  useEffect(() => { setIsPrivateNote(false); setChatSearch(null); }, [selectedTicket?.id]);

  // Realtime subscription for tickets
  useEffect(() => {
    if (!user?.id) return;
    
    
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
          
          
          // Update local state instead of full reload to keep UI stable
          if (payload.eventType === 'INSERT' && newData) {
            // Fetch the full ticket with relations
            const { data: fullTicket } = await db
              .from("tickets")
              .select("*, contact:contacts(id, name, phone, email, avatar_url, metadata, tags), queue:queues(id, name, color), source_channel:channels(id, name, type), assigned_user:profiles!tickets_assigned_to_fkey(id, full_name)")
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
      });

    return () => {
      db.removeChannel(channel);
    };
  }, [user?.id, statusFilter, queueFilter, searchTerm]);

  // Realtime subscription for messages
  useEffect(() => {
    if (!selectedTicket?.id) return;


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
          setMessages((prev) => 
            prev.filter((msg) => msg.id !== payload.old.id)
          );
        }
      )
      .subscribe((status) => {
      });

    return () => {
      db.removeChannel(channel);
    };
  }, [selectedTicket?.id]);

  const loadTickets = async () => {
    setLoadingTickets(true);
    try {
      if (!user?.id) {
        return;
      }


      const { data: userRole, error: roleError } = await db
        .from("user_roles")
        .select("tenant_id")
        .eq("user_id", user.id)
        .not("tenant_id", "is", null)
        .limit(1)
        .maybeSingle();


      // Usar tenantId do hook useTenantAccess (já inclui lógica de Super Admin)
      const effectiveTenantId = tenantId || userRole?.tenant_id;

      if (!effectiveTenantId) {
        return;
      }

      const { data, error } = await db
        .from("tickets")
        .select(`
          *,
          contact:contacts(id, name, phone, email, avatar_url, metadata, tags),
          queue:queues(id, name, color),
          source_channel:channels(id, name, type),
          assigned_user:profiles!tickets_assigned_to_fkey(id, full_name)
        `)
        .eq("tenant_id", effectiveTenantId)
        .order("updated_at", { ascending: false });


      if (error) throw error;
      
      setTickets(data || []);
      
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
    } finally {
      setLoadingTickets(false);
    }
  };

  const filterTickets = () => {

    // Criar nova array para forçar re-render
    let filtered = [...tickets];

    if (statusFilter !== "all") {
      filtered = filtered.filter(t => t.status === statusFilter);
    }

    if (queueFilter !== "all") {
      filtered = filtered.filter(t => t.queue_id === queueFilter);
    }

    if (searchTerm) {
      filtered = filtered.filter(t =>
        t.contact?.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        t.last_message?.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }

    if (unreadOnly) {
      filtered = filtered.filter(t => isUnread(t, marks.seen));
    }

    if (kindFilter !== "all") {
      filtered = filtered.filter(t => ticketKind(t) === kindFilter);
    }

    // Fixadas primeiro (a ordem de cada grupo continua a da mais recente)
    filtered.sort((a, b) => Number(marks.pinned.includes(b.id)) - Number(marks.pinned.includes(a.id)));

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
        .select("allow_agent_signature, force_agent_signature, require_close_reason")
        .eq("id", tenantIdToUse)
        .single();
      
      if (error) throw error;

      setTenant(data);
      const { data: reasons } = await db.from("close_reasons").select("name").eq("tenant_id", tenantIdToUse).order("position");
      setCloseReasons(reasons?.length ? reasons.map((r: any) => r.name) : CLOSE_REASONS);
      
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

  // hide = "Enviar e encerrar" (atendimento oculto): sai a mensagem e a conversa encerra sem despedida nem pesquisa
  // Super admin numa conversa de outra empresa: suporte discreto (sem assinatura e sem assumir)
  const supportMode = !!(isSuperAdmin && selectedTicket?.tenant_id && selectedTicket.tenant_id !== profile?.tenant_id);

  const handleSendMessage = async (hide = false) => {
    if ((!messageText.trim() && !mediaUrl) || !selectedTicket || !user) return;

    setSending(true);
    try {
      // Adicionar assinatura do agente se habilitado
      let finalMessage = messageText.trim();
      
      if (isSignatureEnabled && profile?.full_name && !supportMode) {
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
            is_private: isPrivateNote,
            media_url: mediaUrl,
            media_type: mediaType,
            status: 'sending',
            ...(replyTo && !isPrivateNote ? { payload: { reply_to_message_id: replyTo.id } } : {}),
          },
        ])
        .select()
        .single();

      if (insertError) throw insertError;

      // Nota interna não sai do sistema e não vira a última mensagem do atendimento
      if (isPrivateNote) {
        await db.from("messages").update({ status: "sent" }).eq("id", insertedMessage.id);
        setIsPrivateNote(false);
        setMessageText("");
        setMediaUrl(null);
        setMediaType(null);
        setReplyTo(null);
        await loadMessages(selectedTicket.id);
        return;
      }

      // Update ticket
      const now = new Date().toISOString();
      const hidden = hide ? {
        status: "closed", closed_at: now, close_reason: "Atendimento oculto",
        bot_state: { ...(typeof selectedTicket.bot_state === "object" && selectedTicket.bot_state ? selectedTicket.bot_state : {}), hidden_at: now },
      } : {};
      const { error: closeError } = await db
        .from("tickets")
        .update({ 
          last_message: finalMessage || '[Mídia enviada]',
          updated_at: now,
          ...hidden,
        })
        .eq("id", selectedTicket.id);
      if (hide && closeError) {
        // A mensagem já saiu; só o encerramento foi recusado (ex.: o canal exige etiqueta)
        toast({ title: "Mensagem enviada, mas o atendimento não foi encerrado", description: closeError.message, variant: "destructive" });
      } else if (hide) {
        setTickets(prev => prev.map(t => t.id === selectedTicket.id ? { ...t, ...hidden } : t));
        setSelectedTicket((prev: any) => prev?.id === selectedTicket.id ? { ...prev, ...hidden } : prev);
        toast({ title: "Enviada e encerrada", description: "A conversa só volta para a fila se o cliente responder." });
      }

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

  /** Muda o status de um ticket (chat, lista ou kanban) e reflete na hora em todas as visões. */
  const changeTicketStatus = async (ticket: any, status: string, extra: Record<string, unknown> = {}) => {
    if (!ticket || !status) return;
    const updates: any = {
      status,
      updated_at: new Date().toISOString(),
      // Motivo antigo não vale para um novo encerramento nem para ticket reaberto
      close_reason: null,
      paused_at: null,
      ...extra,
    };
    // Ao fechar registra o horário; ao reabrir limpa
    updates.closed_at = status === "closed" ? new Date().toISOString() : null;

    try {
      const { error } = await db
        .from("tickets")
        .update(updates)
        .eq("id", ticket.id);

      if (error) throw error;

      // A pesquisa de satisfação ao encerrar é enviada pelo servidor (Configurações › Avaliações)

      toast({
        title: "Status atualizado",
        description: "O status do ticket foi atualizado com sucesso.",
      });

      setSelectedTicket((prev: any) => prev?.id === ticket.id ? { ...prev, ...updates } : prev);
      setTickets(prev => prev.map(t => t.id === ticket.id ? { ...t, ...updates } : t));
    } catch (error: any) {
      toast({
        title: "Erro ao atualizar status",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  /** Pausar: o atendimento sai do transbordo e do encerramento automático até o cliente responder. */
  const togglePause = async (ticket: any) => {
    const updates = { paused_at: ticket.paused_at ? null : new Date().toISOString() };
    const { error } = await db.from("tickets").update(updates).eq("id", ticket.id);
    if (error) {
      toast({ title: "Não foi possível pausar", description: error.message, variant: "destructive" });
      return;
    }
    setSelectedTicket((prev: any) => prev?.id === ticket.id ? { ...prev, ...updates } : prev);
    setTickets(prev => prev.map(t => t.id === ticket.id ? { ...t, ...updates } : t));
    toast({ title: updates.paused_at ? "Atendimento pausado" : "Atendimento retomado", description: updates.paused_at ? "Volta sozinho quando o cliente responder." : undefined });
  };

  // Aceitar: o atendente assume o atendimento que estava aguardando (espiar é só abrir sem aceitar)
  const acceptTicket = async (ticket: any) => {
    if (!user?.id) return;
    const updates = { assigned_to: user.id, status: "open", updated_at: new Date().toISOString() };
    const { error } = await db.from("tickets").update(updates).eq("id", ticket.id);
    if (error) {
      toast({ title: "Não foi possível aceitar", description: error.message, variant: "destructive" });
      return;
    }
    const assigned_user = { id: user.id, full_name: profile?.full_name };
    setTickets(prev => prev.map(t => t.id === ticket.id ? { ...t, ...updates, assigned_user } : t));
    setSelectedTicket((prev: any) => prev?.id === ticket.id ? { ...prev, ...updates, assigned_user } : prev);
    toast({ title: "Atendimento aceito", description: "Agora ele é seu." });
  };

  // Ações em lote da lista
  const checkedTickets = () => tickets.filter(t => checked.includes(t.id));
  const endSelection = () => { setChecked([]); setSelectMode(false); };
  const bulkResolve = async () => {
    const ids = checked.filter(id => tickets.find(t => t.id === id)?.status !== "closed");
    if (!ids.length) return endSelection();
    const updates = { status: "closed", closed_at: new Date().toISOString(), updated_at: new Date().toISOString(), close_reason: null };
    const { error } = await db.from("tickets").update(updates).in("id", ids);
    if (error) {
      toast({ title: "Não foi possível resolver", description: error.message, variant: "destructive" });
      return;
    }
    setTickets(prev => prev.map(t => ids.includes(t.id) ? { ...t, ...updates } : t));
    setSelectedTicket((prev: any) => prev && ids.includes(prev.id) ? { ...prev, ...updates } : prev);
    toast({ title: `${ids.length} atendimento(s) resolvido(s)` });
    endSelection();
  };

  const handleStatusChange = async () => {
    if (!selectedTicket || !newStatus) return;
    // Motivo obrigatório: encerrar passa pela janela de Resolver, que pede o motivo
    if (newStatus === "closed" && tenant?.require_close_reason) {
      setStatusDialogOpen(false);
      setCloseReason("");
      setResolveOpen(true);
      return;
    }
    await changeTicketStatus(selectedTicket, newStatus);
    setStatusDialogOpen(false);
  };

  // Ações do quadro de tickets (lista e kanban)
  const openTicketInChat = (ticket: any) => {
    setSelectedTicket(ticket);
    setMobileView("chat");
    setView("chat");
  };

  const forwardFromBoard = (ticket: any) => {
    setSelectedTicket(ticket);
    setForwardDialogOpen(true);
  };

  // Apagar conversa: só administradores; o servidor apaga também os arquivos (libera espaço)
  const canDeleteConversation = useCanDeleteConversation();
  const removeTicket = (id: string) => {
    setTickets(prev => prev.filter(t => t.id !== id));
    setSelectedTicket((prev: any) => prev?.id === id ? null : prev);
  };
  const deleteTicket = async (ticket: any) => {
    if (await deleteConversation(ticket.id)) removeTicket(ticket.id);
  };

  // No quadro valem a busca e a fila; o status vira coluna (kanban) ou aba (lista)
  const boardTickets = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return tickets.filter(t =>
      (queueFilter === "all" || t.queue_id === queueFilter) &&
      (!term ||
        t.contact?.name?.toLowerCase().includes(term) ||
        t.contact?.phone?.toLowerCase().includes(term) ||
        t.last_message?.toLowerCase().includes(term))
    );
  }, [tickets, searchTerm, queueFilter]);

  useEffect(() => {
    if (forwardDialogOpen) {
      loadAgentsAndQueues();
    }
  }, [forwardDialogOpen]);

  const waba = wabaWindow(selectedTicket?.channel, messages);
  const chatTerm = (chatSearch || "").trim().toLowerCase();
  const shownMessages = chatTerm ? messages.filter((m) => (m.content || "").toLowerCase().includes(chatTerm)) : messages;

  return (
    <AppLayout>
    <div className="h-[calc(100dvh-3.5rem)] flex flex-col bg-background">
      {/* Header */}
      <header className="border-b bg-card min-h-14 flex flex-wrap items-center gap-2 px-2 sm:px-4 py-2 justify-between">
        <div className="flex items-center gap-3">
          {view === "board" && (
            <Button variant="ghost" size="icon" onClick={handleBack} title="Voltar para Atendimentos" aria-label="Voltar para Atendimentos">
              <ArrowLeft className="h-5 w-5" />
            </Button>
          )}
          <h1 className="text-lg font-bold">{view === "board" ? "Atendimentos · quadro de tickets" : "Atendimentos"}</h1>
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
          {/* Botão discreto: alterna entre o chat e o quadro de tickets (lista e kanban) */}
          <Button
            variant="ghost"
            size="icon"
            className={`h-9 w-9 hover:text-foreground ${view === "board" ? "bg-muted text-foreground" : "text-muted-foreground"}`}
            onClick={() => setView(view === "board" ? "chat" : "board")}
            title={view === "board" ? "Voltar para o chat" : "Quadro de tickets (lista e kanban)"}
            aria-label={view === "board" ? "Voltar para o chat" : "Abrir quadro de tickets"}
          >
            {view === "board" ? <MessageCircle className="h-4 w-4" /> : <LayoutGrid className="h-4 w-4" />}
          </Button>
        </div>
      </header>

      {view === "board" ? (
        <div className="flex flex-1 overflow-hidden">
          <TicketBoard
            tickets={boardTickets}
            loading={loadingTickets}
            mode={boardMode}
            onModeChange={(m) => setView("board", m)}
            onOpen={openTicketInChat}
            onStatusChange={changeTicketStatus}
            onForward={forwardFromBoard}
            onDetails={(t) => navigate(`/tickets/${t.id}`, { state: { from: "quadro" } })}
            onDelete={canDeleteConversation ? deleteTicket : undefined}
            onNewTicket={() => setNewTicketOpen(true)}
            onRefresh={loadTickets}
            filters={
              <>
                <div className="relative flex-1 min-w-0">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Buscar nome, telefone ou mensagem..."
                    className="pl-9 h-9"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>
                <Select value={queueFilter} onValueChange={setQueueFilter}>
                  <SelectTrigger className="w-40 h-9 shrink-0">
                    <SelectValue placeholder="Fila" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todas as filas</SelectItem>
                    {queues.map((queue) => (
                      <SelectItem key={queue.id} value={queue.id}>{queue.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </>
            }
          />
        </div>
      ) : (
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

            <div className="flex items-center gap-1" role="group" aria-label="Tipo de conversa">
              {([["all", "Todas"], ["single", "Individuais"], ["group", "Grupos"], ["bot", "Robô"]] as const).map(([k, label]) => (
                <Button key={k} size="sm" variant={kindFilter === k ? "secondary" : "ghost"} className="h-7 px-2 text-xs" aria-pressed={kindFilter === k} onClick={() => setKindFilter(k)}>
                  {label}
                  {k !== "all" && (() => { const n = tickets.filter(t => t.status !== "closed" && ticketKind(t) === k).length; return n > 0 ? <span className="ml-1 font-semibold">{n}</span> : null; })()}
                </Button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <Button size="sm" variant={unreadOnly ? "secondary" : "ghost"} className="h-7 px-2 text-xs" onClick={() => setUnreadOnly(!unreadOnly)} aria-pressed={unreadOnly}>
                <span className="mr-1.5 h-2 w-2 rounded-full bg-primary" />
                Não lidas
                {(() => { const n = tickets.filter(t => isUnread(t, marks.seen)).length; return n > 0 ? <span className="ml-1 font-semibold">{n}</span> : null; })()}
              </Button>
              <Button size="sm" variant={selectMode ? "secondary" : "ghost"} className="ml-auto h-7 px-2 text-xs" onClick={() => (selectMode ? endSelection() : setSelectMode(true))}>
                <ListChecks className="mr-1 h-3.5 w-3.5" />
                {selectMode ? "Cancelar" : "Selecionar"}
              </Button>
            </div>
          </div>

          {selectMode && (
            <div className="flex flex-wrap items-center gap-1.5 border-b bg-muted/40 px-3 py-2 text-xs">
              <Checkbox
                checked={filteredTickets.length > 0 && filteredTickets.every(t => checked.includes(t.id))}
                onCheckedChange={(v) => setChecked(v ? filteredTickets.map(t => t.id) : [])}
                aria-label="Selecionar todas"
              />
              <span className="mr-auto">{checked.length} selecionada(s)</span>
              <Button size="sm" className="h-7 bg-emerald-600 px-2 text-xs text-white hover:bg-emerald-700" disabled={!checked.length || !!tenant?.require_close_reason} title={tenant?.require_close_reason ? "A empresa exige motivo: resolva um por vez" : undefined} onClick={bulkResolve}>Resolver</Button>
              <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={!checked.length} onClick={() => { marks.markSeen(checkedTickets()); endSelection(); }}>Marcar lidas</Button>
              <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={!checked.length} onClick={() => { marks.togglePin(checked); endSelection(); }}>Fixar</Button>
            </div>
          )}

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
              filteredTickets.map((ticket) => {
              const unread = selectedTicket?.id !== ticket.id && isUnread(ticket, marks.seen);
              const pinned = marks.pinned.includes(ticket.id);
              const waiting = ticket.status === "pending" && !ticket.assigned_to;
              return (
              <div
                key={ticket.id}
                onClick={() => {
                  if (selectMode) { setChecked(prev => prev.includes(ticket.id) ? prev.filter(id => id !== ticket.id) : [...prev, ticket.id]); return; }
                  setSelectedTicket(ticket); setMobileView("chat");
                }}
                className={`group/card relative p-3 border-b cursor-pointer hover:bg-muted/50 transition-colors ${
                  selectedTicket?.id === ticket.id ? 'bg-muted' : ''
                }`}
              >
                <div className="flex items-start gap-3">
                  {selectMode && (
                    <Checkbox className="mt-3" checked={checked.includes(ticket.id)} aria-label={`Selecionar ${ticket.contact?.name || "atendimento"}`} onClick={(e) => e.stopPropagation()}
                      onCheckedChange={(v) => setChecked(prev => v ? [...prev, ticket.id] : prev.filter(id => id !== ticket.id))} />
                  )}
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
                      <span className={`flex min-w-0 items-center gap-1 text-sm ${unread ? "font-bold" : "font-medium"}`}>
                        {pinned && <Pin className="h-3 w-3 shrink-0 fill-current text-muted-foreground" aria-label="Fixada" />}
                        <span className="truncate">{ticket.contact?.name || 'Sem nome'}</span>
                      </span>
                      <span className={`flex items-center gap-1.5 text-xs whitespace-nowrap ml-2 ${unread ? "font-semibold text-primary" : "text-muted-foreground"}`}>
                        {unread && <span className="h-2 w-2 rounded-full bg-primary" aria-label="Não lida" />}
                        {formatDistanceToNow(new Date(ticket.updated_at), {
                          addSuffix: false,
                          locale: ptBR,
                        })}
                      </span>
                    </div>
                    <p className={`text-xs truncate ${unread ? "text-foreground" : "text-muted-foreground"}`}>
                      {ticket.last_message || 'Sem mensagens'}
                    </p>
                    <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                      {getStatusBadge(ticket.status)}
                      {ticket.paused_at && ticket.status !== "closed" && (
                        <Badge variant="outline" className="gap-1 border-amber-500 text-[10px] text-amber-600"><Pause className="h-3 w-3" />Pausado</Badge>
                      )}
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
                    {waiting && !selectMode && (
                      <div className="mt-2 flex gap-2">
                        <Button size="sm" className="h-7 px-3 text-xs" onClick={(e) => { e.stopPropagation(); acceptTicket(ticket); setSelectedTicket(ticket); setMobileView("chat"); }}>
                          Aceitar
                        </Button>
                        <Button size="sm" variant="outline" className="h-7 px-3 text-xs" onClick={(e) => { e.stopPropagation(); setSelectedTicket(ticket); setMobileView("chat"); }} title="Ver a conversa sem assumir o atendimento">
                          <Eye className="mr-1 h-3 w-3" />Espiar
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
                {!selectMode && (
                  <div className="absolute right-2 bottom-2 hidden gap-1 group-hover/card:flex">
                    <Button size="icon" variant="ghost" className="h-7 w-7 bg-background/80" title={pinned ? "Desafixar" : "Fixar no topo"} onClick={(e) => { e.stopPropagation(); marks.togglePin([ticket.id]); }}>
                      {pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
                    </Button>
                    {!unread && ticket.status !== "closed" && (
                      <Button size="icon" variant="ghost" className="h-7 w-7 bg-background/80" title="Marcar como não lida" onClick={(e) => { e.stopPropagation(); marks.markUnread([ticket.id]); if (selectedTicket?.id === ticket.id) setSelectedTicket(null); }}>
                        <MailWarning className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                )}
              </div>
              );
              })
            )}
          </div>
        </div>

        {/* Área de Chat */}
        {selectedTicket ? (
          <div className={`${mobileView === "list" ? "hidden md:flex" : "flex"} flex-1 min-w-0 flex-col`}>
            {/* Cabeçalho do atendimento: quem é, por onde veio e as ações principais numa linha */}
            <div className="border-b px-3 py-2 md:px-4 bg-card">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <Button variant="ghost" size="icon" className="md:hidden shrink-0" onClick={() => setMobileView("list")} title="Voltar para a lista">
                    <ArrowLeft className="h-5 w-5" />
                  </Button>
                  <button type="button" className="relative shrink-0" onClick={toggleContactPanel} title="Dados do contato">
                    <Avatar className="h-10 w-10">
                      <AvatarImage src={selectedTicket.contact?.avatar_url} />
                      <AvatarFallback>
                        <User className="h-5 w-5" />
                      </AvatarFallback>
                    </Avatar>
                    {selectedTicket.contact?.metadata?.online && (
                      <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-card bg-emerald-500" title="Online" />
                    )}
                  </button>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <h3 className="font-semibold truncate">{selectedTicket.contact?.name}</h3>
                      <span className="font-mono text-xs text-muted-foreground" title="Protocolo do atendimento">{ticketProtocol(selectedTicket.id)}</span>
                      {selectedTicket.paused_at && selectedTicket.status !== "closed" && (
                        <Badge variant="outline" className="gap-1 border-amber-500 text-amber-600"><Pause className="h-3 w-3" />Pausado</Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                      {selectedTicket.contact?.phone && (
                        <span className="flex items-center gap-1">
                          <Phone className="h-3 w-3" />
                          {selectedTicket.contact.phone}
                        </span>
                      )}
                      {(selectedTicket.channel || selectedTicket.source_channel) && (
                        <TicketChannelBadge
                          channel={selectedTicket.source_channel?.type || selectedTicket.channel}
                          name={selectedTicket.source_channel?.name}
                          size="sm"
                        />
                      )}
                      {selectedTicket.queue && (
                        <span className="flex items-center gap-1">
                          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: selectedTicket.queue.color }} />
                          {selectedTicket.queue.name}
                        </span>
                      )}
                      {selectedTicket.assigned_user?.full_name && <span>· {selectedTicket.assigned_user.full_name}</span>}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {getStatusBadge(selectedTicket.status)}
                  <CallButtons channelId={selectedTicket.channel_id} phone={selectedTicket.contact?.phone} tenantId={selectedTicket.tenant_id} contactId={selectedTicket.contact_id} ticketId={selectedTicket.id} />
                  {selectedTicket.status !== "closed" ? (
                    <Button size="sm" className="bg-emerald-600 text-white hover:bg-emerald-700" onClick={() => { setCloseReason(""); setResolveOpen(true); }} title="Encerrar o atendimento">
                      <CheckCircle2 className="h-4 w-4 mr-1" />
                      Resolver
                    </Button>
                  ) : (
                    <Button size="sm" variant="outline" onClick={() => changeTicketStatus(selectedTicket, "open")}>
                      <RefreshCw className="h-4 w-4 mr-1" />
                      Reabrir
                    </Button>
                  )}
                  <Button variant="outline" size="sm" onClick={() => setForwardDialogOpen(true)}>
                    <ArrowRight className="h-4 w-4 mr-1" />
                    <span className="hidden 2xl:inline">Encaminhar</span>
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" size="icon" className="h-9 w-9" title="Mais ações" aria-label="Mais ações">
                        <MoreVertical className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => setChatSearch("")}><Search className="mr-2 h-4 w-4" />Buscar na conversa</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setStatusDialogOpen(true)}><RefreshCw className="mr-2 h-4 w-4" />Mudar status</DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => setScheduleOpen(true)}><CalendarClock className="mr-2 h-4 w-4" />Agendar mensagem</DropdownMenuItem>
                      {selectedTicket.status !== "closed" && (
                        <DropdownMenuItem onSelect={() => togglePause(selectedTicket)}>
                          {selectedTicket.paused_at ? <><Play className="mr-2 h-4 w-4" />Retomar atendimento</> : <><Pause className="mr-2 h-4 w-4" />Pausar atendimento</>}
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuItem onSelect={() => {
                        const ok = exportConversationPdf({ contact: selectedTicket.contact?.name || "Contato", protocol: ticketProtocol(selectedTicket.id), company: selectedTicket.source_channel?.name || "", messages });
                        if (!ok) toast({ title: "Libere as janelas (pop-up) deste site para exportar", variant: "destructive" });
                      }}><Download className="mr-2 h-4 w-4" />Exportar conversa (PDF)</DropdownMenuItem>
                      <DropdownMenuItem onSelect={async () => {
                        const link = `${window.location.origin}/view-tickets?ticket=${selectedTicket.id}`;
                        try { await navigator.clipboard.writeText(link); toast({ title: "Link copiado", description: "Quem tiver acesso a este atendimento abre a conversa direto." }); }
                        catch { toast({ title: "Copie o link", description: link }); }
                      }}><Link2 className="mr-2 h-4 w-4" />Copiar link do atendimento</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <CustomActionsMenu ticketId={selectedTicket.id} />
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9"
                    onClick={toggleContactPanel}
                    title="Dados do contato"
                  >
                    <PanelRight className="h-4 w-4" />
                  </Button>
                  <DeleteConversationButton ticketId={selectedTicket.id} contactName={selectedTicket.contact?.name} compact onDeleted={() => removeTicket(selectedTicket.id)} />
                </div>
              </div>
            </div>

            <div className="flex flex-1 min-h-0">
            <div className="flex flex-1 min-w-0 flex-col">
            {/* Mensagens */}
            {chatSearch !== null && (
              <div className="flex items-center gap-2 border-b bg-card px-3 py-2">
                <Search className="h-4 w-4 text-muted-foreground" />
                <Input autoFocus value={chatSearch} onChange={(e) => setChatSearch(e.target.value)} placeholder="Buscar nesta conversa..." className="h-8"
                  onKeyDown={(e) => { if (e.key === "Escape") setChatSearch(null); }} />
                {chatSearch.trim() && <span className="whitespace-nowrap text-xs text-muted-foreground">{shownMessages.length} de {messages.length}</span>}
                <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setChatSearch(null)} aria-label="Fechar busca"><X className="h-4 w-4" /></Button>
              </div>
            )}
            <div id="chat-messages" className="flex-1 overflow-y-auto p-4 space-y-4 bg-muted/20">
              <WithDaySeparators messages={shownMessages}>{(message) => (
                <div
                  className={`flex ${message.is_from_contact ? "justify-start" : "justify-end"} group`}
                >
                  <div
                    className={`max-w-[70%] rounded-2xl px-4 py-2 relative ${
                      message.is_private
                        ? privateNoteBubble
                        : message.is_from_contact
                        ? "bg-card text-card-foreground shadow-sm border"
                        : "bg-primary text-primary-foreground"
                    }`}
                  >
                    {message.is_private && <PrivateNoteLabel />}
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
                          <AudioPlayer src={message.media_url} />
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
                        <span className="italic opacity-60">{deletedLabel(message)}</span>
                      ) : message.media_type === 'sticker' && message.content === '[Figurinha]' ? null : (
                        message.content
                      )}
                    </p>
                    <div className="flex items-center justify-end gap-1 mt-1">
                      <MessageTime at={message.created_at} className="opacity-70" />
                      {!message.is_from_contact && !message.is_private && !message.deleted_at && (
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
                            <CheckCheck className={`h-3 w-3 ${message.is_from_contact ? "text-sky-500" : "text-sky-300"}`} />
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
              )}</WithDaySeparators>
            </div>

            {/* Input de Mensagem */}
            <div className={`border-t p-4 ${isPrivateNote ? "bg-amber-50 dark:bg-amber-950/30" : "bg-card"}`}>
              {/* Espiando: conversa aguardando aberta sem aceitar; dá para aceitar daqui (também no celular) */}
              {selectedTicket.status === "pending" && !selectedTicket.assigned_to && !supportMode && (
                <div className="mb-2 flex flex-wrap items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100" data-testid="espiando">
                  <Eye className="h-4 w-4 shrink-0" />
                  <span className="flex-1">Você está espiando: o atendimento continua na fila. Se responder, ele passa a ser seu.</span>
                  <Button size="sm" className="h-7 px-3 text-xs" onClick={() => acceptTicket(selectedTicket)}>Aceitar</Button>
                </div>
              )}
              {waba.isWaba && !replyTo && (
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <WabaWindowStrip windowOpen={waba.windowOpen} closesAt={waba.closesAt} />
                  {selectedTicket.channel_id && <TemplateSender ticket={selectedTicket} windowOpen={waba.windowOpen} onSent={() => loadMessages(selectedTicket.id)} />}
                  {selectedTicket.channel_id && <FlowSender ticket={selectedTicket} windowOpen={waba.windowOpen} onSent={() => loadMessages(selectedTicket.id)} />}
                </div>
              )}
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
                    queueId={selectedTicket?.queue_id}
                    onSelectReply={(message, media) => {
                      const name = selectedTicket?.contact?.name || "";
                      const vars: Record<string, string> = { nome: name, primeiro_nome: name.split(" ")[0] || "", telefone: selectedTicket?.contact?.phone || "" };
                      setMessageText(messageText + message.replace(/\{\{\s*(nome|primeiro_nome|telefone)\s*\}\}/g, (_, k: string) => vars[k]));
                      if (media) { setMediaUrl(media.url); setMediaType(media.type); }
                    }}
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
                <Button
                  type="button"
                  size="icon"
                  variant={isPrivateNote ? "default" : "outline"}
                  className={isPrivateNote ? "bg-amber-500 text-white hover:bg-amber-600" : ""}
                  onClick={() => setIsPrivateNote(!isPrivateNote)}
                  title={isPrivateNote ? "Voltar a mensagem para o cliente" : "Nota interna (só a equipe vê)"}
                  aria-pressed={isPrivateNote}
                >
                  <Lock className="h-4 w-4" />
                </Button>
                {supportMode && (
                  <div className="flex items-center gap-2 px-3 py-2 bg-muted rounded-md text-xs text-muted-foreground" title="Você responde sem assumir a conversa e sem assinatura: o cliente e a equipe da empresa não veem que o suporte entrou.">
                    <Eye className="h-3 w-3" />
                    Modo suporte
                  </div>
                )}
                {!supportMode && tenant?.allow_agent_signature && profile?.full_name && canToggleSignature && (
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
                
                {!supportMode && tenant?.force_agent_signature && profile?.full_name && (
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
                  placeholder={isPrivateNote ? "Nota interna: só a equipe vê, não vai para o cliente" : selectedTicket.status === "closed" ? "Atendimento encerrado: use o cadeado para deixar uma nota interna" : "Digite sua mensagem..."}
                  className="resize-none"
                  rows={1}
                  disabled={selectedTicket.status === "closed" && !isPrivateNote}
                />
                {!isPrivateNote && selectedTicket.status !== "closed" && (
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className="shrink-0 ml-auto"
                    onClick={() => handleSendMessage(true)}
                    disabled={sending || (!messageText.trim() && !mediaUrl)}
                    title="Enviar e encerrar (atendimento oculto): sem despedida nem pesquisa; a conversa só volta para a fila se o cliente responder"
                    aria-label="Enviar e encerrar"
                  >
                    <EyeOff className="h-5 w-5" />
                  </Button>
                )}
                <Button
                  onClick={() => handleSendMessage()}
                  disabled={sending || (!messageText.trim() && !mediaUrl) || (selectedTicket.status === "closed" && !isPrivateNote)}
                  size="icon"
                  className={!isPrivateNote && selectedTicket.status !== "closed" ? "shrink-0" : "shrink-0 ml-auto"}
                >
                  <Send className="h-5 w-5" />
                </Button>
              </div>
            </div>
            </div>
            {contactPanelOpen && (
              <div className="hidden 2xl:flex">
                <TicketContactPanel ticket={selectedTicket} onClose={toggleContactPanel} onTagsChange={loadTickets} />
              </div>
            )}
            <Sheet open={contactSheetOpen} onOpenChange={setContactSheetOpen}>
              <SheetContent side="right" className="w-80 p-0 sm:max-w-80">
                <SheetTitle className="sr-only">Dados do contato</SheetTitle>
                <TicketContactPanel ticket={selectedTicket} onTagsChange={loadTickets} />
              </SheetContent>
            </Sheet>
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
      )}

      <NewTicketDialog
        open={newTicketOpen}
        onOpenChange={setNewTicketOpen}
        onCreated={(ticket) => {
          // Abre a conversa do ticket criado aqui mesmo, no chat
          stateReloadDone.current.delete(ticket.id);
          navigate("/view-tickets", { replace: true, state: { ticketId: ticket.id } });
        }}
      />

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

      {/* Resolver: encerra com o motivo (vai para os relatórios) */}
      <Dialog open={resolveOpen} onOpenChange={setResolveOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Resolver atendimento</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Label>Motivo do encerramento</Label>
            <div className="flex flex-wrap gap-2">
              {closeReasons.map((r) => (
                <Button key={r} type="button" size="sm" variant={closeReason === r ? "default" : "outline"} onClick={() => setCloseReason(r)}>{r}</Button>
              ))}
            </div>
            <Input value={closeReason} onChange={(e) => setCloseReason(e.target.value.slice(0, 120))} placeholder={tenant?.require_close_reason ? "Ou escreva o motivo (obrigatório)" : "Ou escreva o motivo (opcional)"} />
            <p className="text-xs text-muted-foreground">Ao encerrar, a avaliação é enviada ao cliente (se estiver ligada em Configurações).</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResolveOpen(false)}>Cancelar</Button>
            <Button className="bg-emerald-600 text-white hover:bg-emerald-700" disabled={!!tenant?.require_close_reason && !closeReason.trim()} onClick={async () => {
              await changeTicketStatus(selectedTicket, "closed", { close_reason: closeReason.trim() || null });
              setResolveOpen(false);
            }}>
              <CheckCircle2 className="h-4 w-4 mr-1" />Resolver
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
      <ScheduleMessageDialog open={scheduleOpen} onOpenChange={setScheduleOpen} contact={selectedTicket?.contact || null} channelId={selectedTicket?.channel_id} />
    </div>
    </AppLayout>
  );
}
