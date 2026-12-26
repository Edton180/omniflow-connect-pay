import { AppLayout } from "@/components/layout/AppLayout";
import { useState, useEffect } from "react";
import { channelTypeLabel } from "@/lib/channels";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Progress } from "@/components/ui/progress";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { db, engine } from "@/lib/db";
import { 
  Send, Users, Search, MessageSquare, 
  Phone, Mail, Loader2, CheckCircle2, XCircle, Clock, 
  Filter, Image, Paperclip, X, Calendar, History, 
  BarChart3, Play, Pause, RefreshCw, FileText, RotateCcw,
  Info, Eye, AlertCircle, ListOrdered, Save, Check, Archive, ArchiveRestore, ShieldCheck, ShieldOff
} from "lucide-react";
import { SuperAdminTenantBar } from "@/components/common/SuperAdminTenantBar";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { TemplateSelector } from "@/components/broadcast/TemplateSelector";
import { InteractiveMessageBuilder, InteractiveButton } from "@/components/broadcast/InteractiveMessageBuilder";
import { SequencesPanel } from "@/components/sequences/SequencesPanel";
import { SheetAudience, type SheetRow } from "@/components/broadcast/SheetAudience";
import { SendWindowFields, EMPTY_WINDOW, windowPayload, type SendWindow } from "@/components/broadcast/SendWindowFields";
import { CampaignDetails } from "@/components/broadcast/CampaignDetails";
import { TemplatePicker } from "@/components/templates/TemplatePicker";
import { MessageTemplatesManager } from "@/components/templates/MessageTemplatesManager";
import { CampaignPermissions } from "@/components/broadcast/CampaignPermissions";

interface Contact {
  id: string;
  name: string;
  phone?: string;
  email?: string;
  avatar_url?: string;
  tags?: string[];
  metadata?: any;
  selected: boolean;
}

/** Tipos de canal que enviam disparos pelo servidor (mesma lista do ChannelManager). */
const BROADCAST_CHANNEL_TYPES = ["evolution_go", "whatsapp_bob", "whatsapp", "waba", "zapi", "twilio", "twilio_sms", "telegram", "facebook", "instagram", "webchat", "email"];

interface Channel {
  id: string;
  name: string;
  type: string;
  status: string;
}

interface BroadcastStatus {
  total: number;
  sent: number;
  failed: number;
  pending: number;
}

interface Campaign {
  id: string;
  name: string;
  message: string;
  status: string;
  total_contacts: number;
  sent_count: number;
  failed_count: number;
  scheduled_at: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  last_error?: string | null;
  created_by?: string | null;
  archived_at?: string | null;
  review_note?: string | null;
  ends_at?: string | null;
  channel: { name: string; type: string } | null;
}

type AccessLevel = "full" | "creator" | "none";

type ChannelFilterType = "all" | "telegram" | "whatsapp" | "email" | "webchat" | "facebook" | "instagram" | "twilio_sms";

export default function BroadcastMessages() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user, isSuperAdmin, effectiveTenantId, loading: authLoading } = useAuth();
  
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedChannel, setSelectedChannel] = useState<string>("");
  const [message, setMessage] = useState("");
  const [campaignName, setCampaignName] = useState("");
  const [selectAll, setSelectAll] = useState(false);
  const [tagFilter, setTagFilter] = useState<string>("all");
  const [channelFilter, setChannelFilter] = useState<ChannelFilterType>("all");
  const [availableTags, setAvailableTags] = useState<string[]>([]);
  const [broadcastStatus, setBroadcastStatus] = useState<BroadcastStatus | null>(null);
  const [tenantId, setTenantId] = useState<string | null>(null);
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [mediaType, setMediaType] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [scheduledAt, setScheduledAt] = useState<string>("");
  const [sendInterval, setSendInterval] = useState<string>("5");
  const [activeCampaign, setActiveCampaign] = useState<string | null>(null);
  // WhatsApp oficial: modelo aprovado para quem está fora da janela de 24 h
  const [templateOpen, setTemplateOpen] = useState(false);
  const [template, setTemplate] = useState<{ name: string; language: string; category: string; params: Record<string, string> } | null>(null);
  const [audience, setAudience] = useState<"contacts" | "sheet">("contacts");
  const [sheetRows, setSheetRows] = useState<SheetRow[] | null>(null);
  const [sheetVars, setSheetVars] = useState<string[]>([]);
  const [sendWindow, setSendWindow] = useState<SendWindow>(EMPTY_WINDOW);
  const [access, setAccess] = useState<{ level: AccessLevel; approval: boolean; userId: string | null; templates: "full" | "own" | "use" }>({ level: "none", approval: false, userId: null, templates: "use" });
  const [permissionsOpen, setPermissionsOpen] = useState(false);
  const [details, setDetails] = useState<Campaign | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [rejecting, setRejecting] = useState<Campaign | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [estimate, setEstimate] = useState<{ total: number; via_text: number; via_template: number; skipped: number; free_service_left: number; estimated_cost: number; currency: string; blocked: boolean } | null>(null);

  // Acompanha o envio feito pelo servidor
  useEffect(() => {
    if (!activeCampaign) return;
    const tick = async () => {
      const { data } = await db.functions.invoke("broadcast", { body: { action: "status", id: activeCampaign } });
      const c = data?.campaign;
      if (!c) return;
      setBroadcastStatus({ total: c.total_contacts, sent: c.sent_count, failed: c.failed_count, pending: c.pending_count });
      if (!["running", "scheduled", "waiting_window"].includes(c.status)) {
        setActiveCampaign(null);
        loadCampaigns(c.tenant_id);
        if (c.status === "completed") {
          toast({ title: "Disparo concluído", description: `${c.sent_count} enviados, ${c.failed_count} falhas.` });
        }
      }
    };
    tick();
    const timer = setInterval(tick, 4000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeCampaign]);

  // Motor em Go no ar: números da campanha chegam na hora, a cada envio
  useEffect(() => {
    return engine.subscribe((ev) => {
      if (ev.type !== "campaign" || !ev.payload?.id) return;
      const p = ev.payload;
      setCampaigns((prev) => prev.map((c) => (c.id === p.id ? { ...c, status: p.status, sent_count: p.sent_count, failed_count: p.failed_count } : c)));
      if (p.id === activeCampaign) {
        const total = Number(p.total_contacts) || 0;
        setBroadcastStatus({ total, sent: p.sent_count, failed: p.failed_count, pending: Math.max(0, total - p.sent_count - p.failed_count) });
      }
    });
  }, [activeCampaign]);

  // Histórico se atualiza sozinho enquanto houver campanha em envio
  useEffect(() => {
    if (!tenantId || !campaigns.some((c) => c.status === "running")) return;
    const timer = setInterval(() => loadCampaigns(tenantId), 10000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tenantId, campaigns]);

  useEffect(() => {
    if (authLoading || !user?.id) return;
    if (isSuperAdmin && !effectiveTenantId) return;
    loadTenantAndData();
  }, [authLoading, user?.id, isSuperAdmin, effectiveTenantId]);

  const loadTenantAndData = async () => {
    setLoading(true);
    try {
      const tid = effectiveTenantId;

      if (!tid) {
        toast({
          title: "Erro",
          description: isSuperAdmin 
            ? "Nenhuma empresa cadastrada no sistema" 
            : "Você não está associado a nenhuma empresa",
          variant: "destructive",
        });
        if (!isSuperAdmin) navigate("/dashboard");
        setLoading(false);
        return;
      }

      setTenantId(tid);
      const { data: acc } = await db.functions.invoke("broadcast", { body: { action: "access", tenant_id: tid } });
      setAccess({ level: (acc?.level ?? "none") as AccessLevel, approval: !!acc?.approval, userId: acc?.user_id ?? null, templates: acc?.templates ?? "use" });
      await Promise.all([
        loadContacts(tid),
        loadChannels(tid),
        loadCampaigns(tid),
      ]);
    } catch (error: any) {
      console.error("Error loading data:", error);
      toast({
        title: "Erro ao carregar dados",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const loadContacts = async (tid: string | null) => {
    if (!tid) return;

    const { data, error } = await db
      .from("contacts")
      .select("id, name, phone, email, avatar_url, tags, metadata")
      .eq("tenant_id", tid)
      .order("name");

    if (error) throw error;

    const contactsWithSelection = (data || []).map(c => ({
      ...c,
      selected: false,
    }));

    setContacts(contactsWithSelection);

    const tags = new Set<string>();
    data?.forEach(contact => {
      contact.tags?.forEach((tag: string) => tags.add(tag));
    });
    setAvailableTags(Array.from(tags));
  };

  const loadChannels = async (tid: string | null) => {
    if (!tid) return;

    const { data, error } = await db
      .from("channels")
      .select("id, name, type, status")
      .eq("tenant_id", tid)
      .in("type", BROADCAST_CHANNEL_TYPES)
      .order("name");

    if (error) throw error;
    // Conectados primeiro; os desconectados aparecem desativados para o usuário entender o motivo
    const list = (data || []) as Channel[];
    list.sort((a, b) => Number(b.status === "active") - Number(a.status === "active"));
    setChannels(list);
    setSelectedChannel((current) => {
      if (current && list.some((c) => c.id === current && c.status === "active")) return current;
      const active = list.filter((c) => c.status === "active");
      return active.length === 1 ? active[0].id : "";
    });
  };

  const loadCampaigns = async (tid: string | null) => {
    if (!tid) return;

    const { data, error } = await db
      .from("broadcast_campaigns")
      .select("*, channel:channels(name, type)")
      .eq("tenant_id", tid)
      .order("created_at", { ascending: false })
      .limit(50);

    if (error) {
      console.error("Error loading campaigns:", error);
      return;
    }
    setCampaigns(data || []);
  };

  const getContactChannel = (contact: Contact): ChannelFilterType => {
    if (contact.metadata?.telegram_chat_id) return "telegram";
    if (contact.metadata?.whatsapp_id || (contact.phone && !contact.metadata?.telegram_chat_id)) return "whatsapp";
    if (contact.email && !contact.phone) return "email";
    if (contact.metadata?.webchat_session_id) return "webchat";
    return "whatsapp";
  };

  const handleSelectAll = (checked: boolean) => {
    setSelectAll(checked);
    // Marca só quem aparece na lista (busca, canal e etiqueta)
    const visible = new Set(filteredContacts.map(c => c.id));
    setContacts(prev => prev.map(c => visible.has(c.id) ? { ...c, selected: checked } : c));
  };

  const handleSelectContact = (contactId: string, checked: boolean) => {
    setContacts(prev => prev.map(c => 
      c.id === contactId ? { ...c, selected: checked } : c
    ));
    setSelectAll(false);
  };

  const filteredContacts = contacts.filter(contact => {
    const matchesSearch = contact.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      contact.phone?.includes(searchTerm) ||
      contact.email?.toLowerCase().includes(searchTerm.toLowerCase());
    
    const matchesTag = !tagFilter || tagFilter === "all" || contact.tags?.includes(tagFilter);
    
    const matchesChannel = channelFilter === "all" || getContactChannel(contact) === channelFilter;
    
    return matchesSearch && matchesTag && matchesChannel;
  });

  const selectedCount = contacts.filter(c => c.selected).length;
  const selectedChannelType = channels.find((c) => c.id === selectedChannel)?.type;
  const isOfficialWhatsapp = selectedChannelType === "waba" || selectedChannelType === "whatsapp";
  const selectedIdsKey = contacts.filter((c) => c.selected).map((c) => c.id).join(",");

  // Troca de canal: o modelo é de um número só
  useEffect(() => {
    setTemplate(null);
    setEstimate(null);
  }, [selectedChannel]);

  // Prévia: quantos estão na janela de 24 h, quantos recebem modelo e quanto deve custar
  useEffect(() => {
    if (!isOfficialWhatsapp || !selectedIdsKey) {
      setEstimate(null);
      return;
    }
    const timer = setTimeout(async () => {
      const { data } = await db.functions.invoke("waba-costs", {
        body: {
          action: "estimate",
          channel_id: selectedChannel,
          contact_ids: selectedIdsKey.split(","),
          template_category: template?.category ?? null,
          has_text: !!message.trim() || !!mediaUrl,
        },
      });
      setEstimate(data?.estimate ?? null);
    }, 500);
    return () => clearTimeout(timer);
  }, [isOfficialWhatsapp, selectedChannel, selectedIdsKey, template, message, mediaUrl]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    try {
      const fileExt = file.name.split(".").pop();
      const fileName = `${Date.now()}.${fileExt}`;
      const filePath = `broadcast/${tenantId}/${fileName}`;

      const { error: uploadError } = await db.storage
        .from("ticket-media")
        .upload(filePath, file, { upsert: true });

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = db.storage
        .from("ticket-media")
        .getPublicUrl(filePath);

      setMediaUrl(publicUrl);
      
      if (file.type.startsWith("image/")) {
        setMediaType("image");
      } else if (file.type.startsWith("video/")) {
        setMediaType("video");
      } else if (file.type.startsWith("audio/")) {
        setMediaType("audio");
      } else {
        setMediaType("document");
      }

      toast({
        title: "Arquivo enviado",
        description: "O arquivo foi carregado com sucesso.",
      });
    } catch (error: any) {
      console.error("Upload error:", error);
      toast({
        title: "Erro ao enviar arquivo",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setUploading(false);
    }
  };

  const removeMedia = () => {
    setMediaUrl(null);
    setMediaType(null);
  };

  const handleSendBroadcast = async (saveAs: "send" | "draft" = "send") => {
    const selectedContacts = contacts.filter(c => c.selected);
    
    if (audience === "contacts" ? selectedContacts.length === 0 : !sheetRows?.length) {
      toast({
        title: audience === "contacts" ? "Selecione contatos" : "Importe a planilha",
        description: audience === "contacts"
          ? "Você precisa selecionar pelo menos um contato para enviar."
          : "Envie a planilha e diga qual coluna é o telefone.",
        variant: "destructive",
      });
      return;
    }

    if (!selectedChannel) {
      toast({
        title: "Selecione um canal",
        description: "Você precisa selecionar um canal de envio.",
        variant: "destructive",
      });
      return;
    }

    if (!message.trim() && !mediaUrl && !(isOfficialWhatsapp && template)) {
      toast({
        title: "Digite uma mensagem",
        description: "A mensagem não pode estar vazia.",
        variant: "destructive",
      });
      return;
    }

    // O servidor grava a campanha e envia pela fila: continua mesmo com a página fechada
    setSending(true);
    try {
      const { data, error } = await db.functions.invoke("broadcast", {
        body: {
          action: "create",
          tenant_id: tenantId,
          channel_id: selectedChannel,
          name: campaignName || `Campanha ${format(new Date(), "dd/MM HH:mm")}`,
          message: message.trim(),
          media_url: mediaUrl,
          media_type: mediaType,
          template_name: isOfficialWhatsapp ? template?.name ?? null : null,
          template_language: isOfficialWhatsapp ? template?.language ?? null : null,
          template_params: isOfficialWhatsapp && template ? template.params : null,
          scheduled_at: scheduledAt ? new Date(scheduledAt).toISOString() : null,
          interval_seconds: Number(sendInterval),
          ...(audience === "sheet" ? { rows: sheetRows } : { contact_ids: selectedContacts.map((c) => c.id) }),
          ...windowPayload(sendWindow),
          save_as: saveAs,
        },
      });
      if (error) throw error;
      const campaign = data.campaign;

      if (campaign.status === "draft") {
        toast({ title: "Rascunho salvo", description: "Dispare quando quiser pelo Histórico." });
      } else if (campaign.status === "pending_approval") {
        toast({ title: "Enviada para aprovação", description: "Um gestor de campanhas precisa aprovar antes do envio." });
      } else if (campaign.status === "scheduled") {
        toast({
          title: "Campanha agendada",
          description: `Será enviada em ${format(new Date(scheduledAt), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}, mesmo com o sistema fechado.`,
        });
      } else {
        setActiveCampaign(campaign.id);
        setBroadcastStatus({ total: campaign.total_contacts, sent: 0, failed: 0, pending: campaign.total_contacts });
        toast({
          title: "Disparo iniciado",
          description: "O servidor começa a enviar em até 1 minuto. Pode fechar esta página.",
        });
      }
      loadCampaigns(tenantId);
      resetForm();
    } catch (error: any) {
      toast({
        title: "Erro ao criar campanha",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setSending(false);
    }
  };

  const ACTION_DONE: Record<string, string> = {
    pause: "Campanha pausada", resume: "Campanha retomada", cancel: "Campanha cancelada", launch: "Campanha disparada",
    approve: "Campanha aprovada", reject: "Campanha recusada", archive: "Campanha arquivada", unarchive: "Campanha desarquivada",
  };

  const campaignAction = async (id: string, action: keyof typeof ACTION_DONE, note?: string) => {
    const { data, error } = await db.functions.invoke("broadcast", { body: { action, id, note } });
    if (error) {
      toast({ title: "Não foi possível", description: error.message, variant: "destructive" });
      return;
    }
    const status = data?.campaign?.status;
    toast({ title: action === "launch" && status === "pending_approval" ? "Enviada para aprovação" : ACTION_DONE[action] });
    loadCampaigns(tenantId);
  };

  const canManage = (c: Campaign) => access.level === "full" || (access.level === "creator" && c.created_by === access.userId);

  const resetForm = () => {
    setMessage("");
    setCampaignName("");
    setMediaUrl(null);
    setMediaType(null);
    setTemplate(null);
    setScheduledAt("");
    setSendWindow(EMPTY_WINDOW);
    setContacts(prev => prev.map(c => ({ ...c, selected: false })));
    setSelectAll(false);
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "draft": return <Badge variant="secondary">Rascunho</Badge>;
      case "pending_approval": return <Badge variant="outline" className="border-amber-500 text-amber-600">Aguardando aprovação</Badge>;
      case "rejected": return <Badge variant="destructive">Recusada</Badge>;
      case "waiting_window": return <Badge variant="outline" className="border-blue-500 text-blue-500">Esperando horário</Badge>;
      case "scheduled": return <Badge variant="outline" className="border-blue-500 text-blue-500">Agendado</Badge>;
      case "running": return <Badge variant="default" className="bg-yellow-500 text-yellow-950">Enviando</Badge>;
      case "completed": return <Badge variant="default" className="bg-green-500">Concluído</Badge>;
      case "paused": return <Badge variant="secondary">Pausado</Badge>;
      case "cancelled": return <Badge variant="outline">Cancelado</Badge>;
      case "failed": return <Badge variant="destructive">Falhou</Badge>;
      default: return <Badge variant="secondary">{status}</Badge>;
    }
  };

  if (loading) {
    return (
      <AppLayout>
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
      </AppLayout>
    );
  }

  if (access.level === "none" && !isSuperAdmin) {
    return (
      <AppLayout>
        <div className="container mx-auto px-4 py-12 max-w-lg">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><ShieldOff className="h-5 w-5" /> Sem acesso aos disparos</CardTitle>
              <CardDescription>Peça a um administrador da empresa para liberar o acesso em Disparo em Massa › Permissões.</CardDescription>
            </CardHeader>
            <CardContent>
              <Button variant="outline" onClick={() => navigate("/dashboard")}>Voltar</Button>
            </CardContent>
          </Card>
        </div>
      </AppLayout>
    );
  }

  const visibleCampaigns = campaigns.filter((c) => (showArchived ? !!c.archived_at : !c.archived_at));
  const pendingApproval = campaigns.filter((c) => c.status === "pending_approval").length;
  const audienceCount = audience === "sheet" ? sheetRows?.length ?? 0 : selectedCount;
  const needsApproval = access.level === "creator" && access.approval;

  return (
    <AppLayout>
      <header className="border-b bg-card sticky top-14 z-30">
        <div className="container mx-auto px-4 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-linear-to-br from-primary to-primary/70 flex items-center justify-center text-white shadow-lg">
              <Send className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold">Disparo em Massa</h1>
              <p className="text-xs text-muted-foreground">Envie mensagens para múltiplos contatos</p>
            </div>
          </div>
          {access.level === "full" && (
            <Button variant="outline" size="sm" onClick={() => setPermissionsOpen(true)}>
              <ShieldCheck className="h-4 w-4 mr-2" /> Permissões
            </Button>
          )}
        </div>
      </header>

      <div className="container mx-auto px-4 py-6">
        <SuperAdminTenantBar className="mb-4" />
        <Tabs defaultValue="send" className="space-y-4">
          <TabsList>
            <TabsTrigger value="send" className="flex items-center gap-2">
              <Send className="h-4 w-4" />
              Novo Disparo
            </TabsTrigger>
            <TabsTrigger value="history" className="flex items-center gap-2">
              <History className="h-4 w-4" />
              Histórico
              {access.level === "full" && pendingApproval > 0 && <Badge className="ml-1 h-5 px-1.5 bg-amber-500">{pendingApproval}</Badge>}
            </TabsTrigger>
            <TabsTrigger value="sequences" className="flex items-center gap-2">
              <ListOrdered className="h-4 w-4" />
              Sequências
            </TabsTrigger>
            <TabsTrigger value="templates" className="flex items-center gap-2">
              <FileText className="h-4 w-4" />
              Modelos
            </TabsTrigger>
          </TabsList>

          <TabsContent value="send">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Left Panel - Contact Selection */}
              <div className="lg:col-span-2 space-y-4">
                <Tabs value={audience} onValueChange={(v) => setAudience(v as "contacts" | "sheet")}>
                  <TabsList>
                    <TabsTrigger value="contacts"><Users className="h-4 w-4 mr-2" /> Contatos</TabsTrigger>
                    <TabsTrigger value="sheet"><FileText className="h-4 w-4 mr-2" /> Planilha</TabsTrigger>
                  </TabsList>
                </Tabs>
                {audience === "sheet" ? (
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2"><FileText className="h-5 w-5" /> Público por planilha</CardTitle>
                      <CardDescription>Cada linha vira um envio; as colunas viram variáveis da mensagem.</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <SheetAudience onChange={(rows, vars) => { setSheetRows(rows); setSheetVars(vars); }} />
                    </CardContent>
                  </Card>
                ) : (
                <Card>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <div>
                        <CardTitle className="flex items-center gap-2">
                          <Users className="h-5 w-5" />
                          Selecionar Contatos
                        </CardTitle>
                        <CardDescription>
                          {selectedCount} de {contacts.length} contatos selecionados
                        </CardDescription>
                      </div>
                      <div className="flex items-center gap-2">
                        <Checkbox
                          id="broadcast-select-all"
                          checked={selectAll}
                          onCheckedChange={(checked) => handleSelectAll(checked as boolean)}
                        />
                        <Label htmlFor="broadcast-select-all" className="cursor-pointer">Selecionar todos</Label>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {/* Filters */}
                    <div className="flex gap-4 flex-wrap">
                      <div className="relative flex-1 min-w-[200px]">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                        <Input
                          placeholder="Pesquisar contatos..."
                          value={searchTerm}
                          onChange={(e) => setSearchTerm(e.target.value)}
                          className="pl-9"
                        />
                      </div>
                      
                      <Select value={channelFilter} onValueChange={(v) => setChannelFilter(v as ChannelFilterType)}>
                        <SelectTrigger className="w-[180px]">
                          <Filter className="h-4 w-4 mr-2" />
                          <SelectValue placeholder="Filtrar por canal" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">Todos os canais</SelectItem>
                          <SelectItem value="telegram">Telegram</SelectItem>
                          <SelectItem value="whatsapp">WhatsApp</SelectItem>
                          <SelectItem value="email">Email</SelectItem>
                          <SelectItem value="webchat">WebChat</SelectItem>
                          <SelectItem value="facebook">Facebook</SelectItem>
                          <SelectItem value="instagram">Instagram</SelectItem>
                        </SelectContent>
                      </Select>

                      {availableTags.length > 0 && (
                        <Select value={tagFilter} onValueChange={setTagFilter}>
                          <SelectTrigger className="w-[180px]">
                            <SelectValue placeholder="Filtrar por tag" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">Todas as tags</SelectItem>
                            {availableTags.map(tag => (
                              <SelectItem key={tag} value={tag}>{tag}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    </div>

                    {/* Contact List */}
                    <ScrollArea className="h-[400px] border rounded-lg">
                      {filteredContacts.length === 0 ? (
                        <div className="p-8 text-center text-muted-foreground">
                          <Users className="h-12 w-12 mx-auto mb-4 opacity-50" />
                          <p>Nenhum contato encontrado</p>
                        </div>
                      ) : (
                        <div className="p-2 space-y-1">
                          {filteredContacts.map(contact => (
                            <div
                              key={contact.id}
                              className={`flex items-center gap-3 p-3 rounded-lg cursor-pointer transition-colors ${
                                contact.selected 
                                  ? "bg-primary/10 border border-primary/20" 
                                  : "hover:bg-muted"
                              }`}
                              onClick={() => handleSelectContact(contact.id, !contact.selected)}
                            >
                              <Checkbox
                                checked={contact.selected}
                                onCheckedChange={(checked) => handleSelectContact(contact.id, checked as boolean)}
                              />
                              <Avatar className="h-10 w-10">
                                <AvatarImage src={contact.avatar_url || undefined} />
                                <AvatarFallback>
                                  {contact.name?.charAt(0).toUpperCase() || "C"}
                                </AvatarFallback>
                              </Avatar>
                              <div className="flex-1 min-w-0">
                                <p className="font-medium truncate">{contact.name}</p>
                                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                                  {contact.phone && (
                                    <span className="flex items-center gap-1">
                                      <Phone className="h-3 w-3" />
                                      {contact.phone}
                                    </span>
                                  )}
                                  {contact.email && (
                                    <span className="flex items-center gap-1">
                                      <Mail className="h-3 w-3" />
                                      {contact.email}
                                    </span>
                                  )}
                                </div>
                              </div>
                              <Badge variant="outline" className="text-xs">
                                {getContactChannel(contact) === "telegram" && "📱 Telegram"}
                                {getContactChannel(contact) === "whatsapp" && "💬 WhatsApp"}
                                {getContactChannel(contact) === "email" && "📧 Email"}
                                {getContactChannel(contact) === "webchat" && "🌐 WebChat"}
                              </Badge>
                            </div>
                          ))}
                        </div>
                      )}
                    </ScrollArea>
                  </CardContent>
                </Card>
                )}
              </div>

              {/* Right Panel - Message Composition */}
              <div className="space-y-4">
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <MessageSquare className="h-5 w-5" />
                      Compor Mensagem
                    </CardTitle>
                  </CardHeader>
                  <Dialog open={templateOpen} onOpenChange={setTemplateOpen}>
                    <DialogContent className="max-w-lg">
                      <DialogHeader>
                        <DialogTitle>Modelo aprovado</DialogTitle>
                      </DialogHeader>
                      {selectedChannel && (
                        <TemplateSelector
                          channelId={selectedChannel}
                          onCancel={() => setTemplateOpen(false)}
                          onSelect={(t, vars) => {
                            setTemplate({ name: t.template_name, language: t.language, category: t.category, params: vars });
                            setTemplateOpen(false);
                          }}
                        />
                      )}
                    </DialogContent>
                  </Dialog>
                  <CardContent className="space-y-4">
                    <div>
                      <Label>Nome da Campanha</Label>
                      <Input
                        value={campaignName}
                        onChange={(e) => setCampaignName(e.target.value)}
                        placeholder="Ex: Promoção Dezembro"
                      />
                    </div>

                    <div>
                      <Label>Canal de Envio</Label>
                      <Select value={selectedChannel || undefined} onValueChange={setSelectedChannel} disabled={channels.length === 0}>
                        <SelectTrigger>
                          <SelectValue placeholder={channels.length === 0 ? "Nenhum canal cadastrado" : "Selecione o canal"} />
                        </SelectTrigger>
                        <SelectContent>
                          {channels.map(channel => (
                            <SelectItem key={channel.id} value={channel.id} disabled={channel.status !== "active"}>
                              {channel.name} · {channelTypeLabel(channel.type)}
                              {channel.status !== "active" ? " (desconectado)" : ""}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {channels.length === 0 ? (
                        <p className="text-xs text-muted-foreground mt-1">
                          Cadastre e conecte um canal em Canais para fazer disparos.
                        </p>
                      ) : !channels.some((c) => c.status === "active") ? (
                        <p className="text-xs text-destructive mt-1">
                          Nenhum canal conectado agora. Conecte o WhatsApp em Canais e volte aqui.
                        </p>
                      ) : null}
                    </div>

                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <Label>Mensagem</Label>
                        <TemplatePicker tenantId={tenantId} use="campaign" onPick={(t) => {
                          setMessage(t.message);
                          if (t.media_url) { setMediaUrl(t.media_url); setMediaType(t.media_type || "document"); }
                        }} />
                      </div>
                      <Textarea
                        value={message}
                        onChange={(e) => setMessage(e.target.value)}
                        placeholder="Digite sua mensagem aqui..."
                        rows={5}
                        className="resize-none"
                      />
                      <p className="text-xs text-muted-foreground mt-1">
                        {message.length} caracteres
                      </p>
                    </div>

                    {isOfficialWhatsapp && (
                      <div className="space-y-2 rounded-lg border p-3">
                        <Label className="flex items-center gap-2">
                          <FileText className="h-4 w-4" />
                          Modelo aprovado (WhatsApp oficial)
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          A mensagem acima vai só para quem escreveu nas últimas 24 h. Para os demais a Meta exige um modelo aprovado.
                          Sem modelo, esses contatos são pulados.
                        </p>
                        {template ? (
                          <div className="flex items-center justify-between gap-2 text-sm">
                            <span className="truncate">
                              {template.name} <Badge variant="outline" className="ml-1 text-xs">{template.category.toLowerCase()}</Badge>
                            </span>
                            <Button variant="ghost" size="icon" onClick={() => setTemplate(null)} aria-label="Remover modelo">
                              <X className="h-4 w-4" />
                            </Button>
                          </div>
                        ) : (
                          <Button variant="outline" size="sm" onClick={() => setTemplateOpen(true)}>
                            Escolher modelo
                          </Button>
                        )}
                        {estimate && (
                          <div className="text-xs bg-muted rounded p-2 space-y-1">
                            <p>{estimate.via_text} na janela de 24 h (mensagem livre) · {estimate.via_template} por modelo{estimate.skipped ? ` · ${estimate.skipped} serão pulados` : ""}</p>
                            <p>Custo estimado na Meta: {estimate.estimated_cost.toLocaleString("pt-BR", { minimumFractionDigits: 2 })} {estimate.currency} · {estimate.free_service_left} respostas grátis restantes no mês</p>
                            {estimate.blocked && <p className="text-destructive">Limite de gastos do mês atingido: os envios por modelo ficam pausados.</p>}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Media Upload */}
                    <div>
                      <Label>Mídia (opcional)</Label>
                      {mediaUrl ? (
                        <div className="border rounded-lg p-3 mt-2 relative">
                          {mediaType === "image" && (
                            <img src={mediaUrl} alt="Preview" className="max-h-32 rounded" />
                          )}
                          {mediaType !== "image" && (
                            <div className="flex items-center gap-2 text-sm">
                              <Paperclip className="h-4 w-4" />
                              <span>Arquivo anexado</span>
                            </div>
                          )}
                          <Button
                            variant="ghost"
                            size="icon"
                            className="absolute top-1 right-1"
                            onClick={removeMedia}
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        </div>
                      ) : (
                        <div className="flex gap-2 mt-2">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={uploading}
                            onClick={() => document.getElementById("media-upload")?.click()}
                          >
                            {uploading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Image className="h-4 w-4 mr-2" />}
                            Imagem
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={uploading}
                            onClick={() => document.getElementById("file-upload")?.click()}
                          >
                            <Paperclip className="h-4 w-4 mr-2" />
                            Arquivo
                          </Button>
                          <input
                            id="media-upload"
                            type="file"
                            accept="image/*,video/*"
                            className="hidden"
                            onChange={handleFileUpload}
                          />
                          <input
                            id="file-upload"
                            type="file"
                            accept=".pdf,.doc,.docx"
                            className="hidden"
                            onChange={handleFileUpload}
                          />
                        </div>
                      )}
                    </div>

                    {/* Schedule */}
                    <div>
                      <Label className="flex items-center gap-2">
                        <Calendar className="h-4 w-4" />
                        Agendar (opcional)
                      </Label>
                      <Input
                        type="datetime-local"
                        value={scheduledAt}
                        onChange={(e) => setScheduledAt(e.target.value)}
                        min={format(new Date(), "yyyy-MM-dd'T'HH:mm")}
                      />
                    </div>

                    {/* Speed */}
                    <div>
                      <Label>Intervalo entre mensagens</Label>
                      <Select value={sendInterval} onValueChange={setSendInterval}>
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="3">3 segundos</SelectItem>
                          <SelectItem value="5">5 segundos (recomendado)</SelectItem>
                          <SelectItem value="10">10 segundos</SelectItem>
                          <SelectItem value="20">20 segundos</SelectItem>
                          <SelectItem value="30">30 segundos</SelectItem>
                          <SelectItem value="60">1 minuto</SelectItem>
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground mt-1">
                        O servidor envia com uma pequena variação no intervalo. Intervalos maiores reduzem o risco de bloqueio do número.
                      </p>
                    </div>

                    <SendWindowFields value={sendWindow} onChange={setSendWindow} />

                    <div className="text-xs text-muted-foreground bg-muted p-3 rounded-lg">
                      <p className="font-medium mb-1">Variáveis disponíveis:</p>
                      <p>{"{{nome}}"} - Nome do contato</p>
                      <p>{"{{primeiro_nome}}"} - Primeiro nome</p>
                      <p>{"{{telefone}}"} - Telefone do contato</p>
                      <p>{"{{email}}"} - E-mail do contato</p>
                      {audience === "sheet" && sheetVars.map((v) => <p key={v}>{`{{${v}}}`} - coluna da planilha</p>)}
                    </div>

                    {needsApproval && (
                      <p className="text-xs text-amber-700 bg-amber-50 dark:bg-amber-950/30 p-2 rounded">
                        Suas campanhas passam pela aprovação de um gestor antes do envio.
                      </p>
                    )}
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        onClick={() => handleSendBroadcast("draft")}
                        disabled={sending || audienceCount === 0 || !selectedChannel}
                      >
                        <Save className="h-4 w-4 mr-2" /> Rascunho
                      </Button>
                      <Button
                        onClick={() => handleSendBroadcast("send")}
                        disabled={sending || audienceCount === 0 || !selectedChannel || (!message.trim() && !mediaUrl && !(isOfficialWhatsapp && template))}
                        className="flex-1"
                      >
                        {sending ? (
                          <>
                            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                            Enviando...
                          </>
                        ) : needsApproval ? (
                          <>
                            <ShieldCheck className="h-4 w-4 mr-2" />
                            Enviar para aprovação ({audienceCount})
                          </>
                        ) : scheduledAt ? (
                          <>
                            <Calendar className="h-4 w-4 mr-2" />
                            Agendar para {audienceCount} contatos
                          </>
                        ) : (
                          <>
                            <Send className="h-4 w-4 mr-2" />
                            Enviar para {audienceCount} contatos
                          </>
                        )}
                      </Button>
                    </div>
                  </CardContent>
                </Card>

                {/* Broadcast Status */}
                {broadcastStatus && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-sm">Status do Envio</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <Progress 
                        value={((broadcastStatus.sent + broadcastStatus.failed) / broadcastStatus.total) * 100} 
                      />
                      <div className="grid grid-cols-3 gap-2 text-sm">
                        <div className="flex items-center gap-1 text-green-600">
                          <CheckCircle2 className="h-4 w-4" />
                          <span>{broadcastStatus.sent}</span>
                        </div>
                        <div className="flex items-center gap-1 text-red-600">
                          <XCircle className="h-4 w-4" />
                          <span>{broadcastStatus.failed}</span>
                        </div>
                        <div className="flex items-center gap-1 text-yellow-600">
                          <Clock className="h-4 w-4" />
                          <span>{broadcastStatus.pending}</span>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )}
              </div>
            </div>
          </TabsContent>

          <TabsContent value="history">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="flex items-center gap-2">
                    <BarChart3 className="h-5 w-5" />
                    Histórico de Campanhas
                  </CardTitle>
                  <div className="flex gap-2">
                    <Button variant={showArchived ? "default" : "outline"} size="sm" onClick={() => setShowArchived((v) => !v)}>
                      <Archive className="h-4 w-4 mr-2" />
                      {showArchived ? "Ver ativas" : "Arquivadas"}
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => loadCampaigns(tenantId)}>
                      <RefreshCw className="h-4 w-4 mr-2" />
                      Atualizar
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                {visibleCampaigns.length === 0 ? (
                  <div className="text-center py-12 text-muted-foreground">
                    <History className="h-12 w-12 mx-auto mb-4 opacity-50" />
                    <p>{showArchived ? "Nenhuma campanha arquivada" : "Nenhuma campanha realizada ainda"}</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {visibleCampaigns.map(campaign => (
                      <div key={campaign.id} className="border rounded-lg p-4 hover:bg-muted/50 transition-colors">
                        <div className="flex items-start justify-between gap-4">
                          <div className="flex-1">
                            <div className="flex items-center gap-2 mb-1">
                              <h4 className="font-semibold">{campaign.name}</h4>
                              {getStatusBadge(campaign.status)}
                            </div>
                            <p className="text-sm text-muted-foreground line-clamp-2 mb-2">
                              {campaign.message}
                            </p>
                            {campaign.last_error && (campaign.failed_count > 0 || campaign.status === "completed") && (
                              <p className="text-xs text-red-600 mb-2 line-clamp-2">{campaign.failed_count > 0 ? "Última falha: " : ""}{campaign.last_error}</p>
                            )}
                            {campaign.review_note && (
                              <p className="text-xs text-muted-foreground mb-2">Observação do gestor: {campaign.review_note}</p>
                            )}
                            <div className="flex items-center gap-4 text-xs text-muted-foreground">
                              <span>📅 {format(new Date(campaign.created_at), "dd/MM/yyyy HH:mm")}</span>
                              {campaign.channel && (
                                <span>📱 {campaign.channel.name}</span>
                              )}
                            </div>
                          </div>
                          <div className="text-right text-sm">
                            <div className="flex items-center gap-2 mb-1">
                              <span className="text-green-600">{campaign.sent_count || 0} ✓</span>
                              <span className="text-red-600">{campaign.failed_count || 0} ✗</span>
                            </div>
                            <p className="text-xs text-muted-foreground">
                              de {campaign.total_contacts} contatos
                            </p>
                            {campaign.scheduled_at && campaign.status === "scheduled" && (
                              <p className="text-xs text-blue-500 mt-1">
                                Agendado: {format(new Date(campaign.scheduled_at), "dd/MM HH:mm")}
                              </p>
                            )}
                            {campaign.ends_at && !["completed", "cancelled", "rejected"].includes(campaign.status) && (
                              <p className="text-xs text-muted-foreground mt-1">Prazo: {format(new Date(campaign.ends_at), "dd/MM HH:mm")}</p>
                            )}
                            <div className="flex flex-wrap justify-end gap-1 mt-2">
                              <Button size="sm" variant="outline" onClick={() => setDetails(campaign)}>
                                <BarChart3 className="h-3 w-3 mr-1" /> Detalhes
                              </Button>
                              {access.level === "full" && campaign.status === "pending_approval" && (
                                <>
                                  <Button size="sm" onClick={() => campaignAction(campaign.id, "approve")}>
                                    <Check className="h-3 w-3 mr-1" /> Aprovar
                                  </Button>
                                  <Button size="sm" variant="outline" onClick={() => { setRejectNote(""); setRejecting(campaign); }}>
                                    <X className="h-3 w-3 mr-1" /> Recusar
                                  </Button>
                                </>
                              )}
                              {canManage(campaign) && (
                                <>
                                  {campaign.status === "draft" && (
                                    <Button size="sm" onClick={() => campaignAction(campaign.id, "launch")}>
                                      <Send className="h-3 w-3 mr-1" /> Disparar
                                    </Button>
                                  )}
                                  {["running", "scheduled", "waiting_window"].includes(campaign.status) && (
                                    <Button size="sm" variant="outline" onClick={() => campaignAction(campaign.id, "pause")}>
                                      <Pause className="h-3 w-3 mr-1" /> Pausar
                                    </Button>
                                  )}
                                  {campaign.status === "paused" && (
                                    <Button size="sm" variant="outline" onClick={() => campaignAction(campaign.id, "resume")}>
                                      <Play className="h-3 w-3 mr-1" /> Continuar
                                    </Button>
                                  )}
                                  {["running", "scheduled", "paused", "waiting_window", "draft", "pending_approval"].includes(campaign.status) && (
                                    <Button size="sm" variant="ghost" onClick={() => campaignAction(campaign.id, "cancel")}>
                                      <X className="h-3 w-3 mr-1" /> Cancelar
                                    </Button>
                                  )}
                                  {["completed", "cancelled", "failed", "rejected", "draft"].includes(campaign.status) && (
                                    <Button size="sm" variant="ghost" onClick={() => campaignAction(campaign.id, campaign.archived_at ? "unarchive" : "archive")}>
                                      {campaign.archived_at ? <ArchiveRestore className="h-3 w-3 mr-1" /> : <Archive className="h-3 w-3 mr-1" />}
                                      {campaign.archived_at ? "Desarquivar" : "Arquivar"}
                                    </Button>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="sequences">
            <SequencesPanel tenantId={tenantId} channels={channels} contacts={contacts} tags={availableTags} />
          </TabsContent>

          <TabsContent value="templates">
            <MessageTemplatesManager tenantId={tenantId} userId={access.userId ?? undefined} level={access.templates} />
          </TabsContent>
        </Tabs>
      </div>
      <CampaignDetails campaignId={details?.id ?? null} name={details?.name} onClose={() => setDetails(null)} />
      <CampaignPermissions tenantId={tenantId} open={permissionsOpen} onOpenChange={setPermissionsOpen} onSaved={() => loadTenantAndData()} />
      <Dialog open={!!rejecting} onOpenChange={(o) => !o && setRejecting(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Recusar campanha</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">A campanha "{rejecting?.name}" não será enviada. Diga o motivo para quem criou (opcional).</p>
          <Textarea value={rejectNote} onChange={(e) => setRejectNote(e.target.value)} placeholder="Ex.: ajuste o texto da promoção" maxLength={500} />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRejecting(null)}>Voltar</Button>
            <Button variant="destructive" onClick={async () => { if (rejecting) await campaignAction(rejecting.id, "reject", rejectNote.trim() || undefined); setRejecting(null); }}>Recusar</Button>
          </div>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
