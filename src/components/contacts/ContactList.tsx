import { useState, useEffect } from "react";
import { OriginBadge } from "@/components/marketing/OriginBadge";
import { parseOrigin } from "@/lib/origin";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/db";
import { Loader2, Search, Plus, User, Mail, Phone, Pencil, Trash2, MessageSquare, PlusCircle, Filter, Upload, Download, SlidersHorizontal, ImageDown, Merge, FileSpreadsheet } from "lucide-react";
import { SheetImportDialog } from "@/components/products/SheetImportDialog";
import { ContactDialog } from "./ContactDialog";
import { ContactImportDialog } from "./ContactImportDialog";
import { DuplicatesDialog } from "./DuplicatesDialog";
import { ContactFieldsManager } from "./customFields";
import { useAuth } from "@/hooks/useAuth";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type ChannelFilterType = "all" | "telegram" | "whatsapp" | "email" | "webchat";

export const ContactList = () => {
  const navigate = useNavigate();
  const { user, roles, isSuperAdmin, effectiveTenantId, hasRole } = useAuth();
  const canImportSheet = hasRole("tenant_admin") || isSuperAdmin;
  const [sheetOpen, setSheetOpen] = useState(false);
  const { toast } = useToast();
  const [contacts, setContacts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(() => new URLSearchParams(window.location.search).get("q") || "");
  const [channelFilter, setChannelFilter] = useState<ChannelFilterType>("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [fieldsOpen, setFieldsOpen] = useState(false);
  const [selectedContact, setSelectedContact] = useState<any>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [contactToDelete, setContactToDelete] = useState<any>(null);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [photosBusy, setPhotosBusy] = useState(false);
  const [dupsOpen, setDupsOpen] = useState(false);
  const [brokenAvatars, setBrokenAvatars] = useState<Set<string>>(new Set());

  // Busca a foto do WhatsApp de quem ainda não tem (importados, agenda, extraídos de grupos).
  // Quem manda mensagem já tem a foto buscada sozinha.
  const refreshPhotos = async () => {
    setPhotosBusy(true);
    const { data, error } = await db.functions.invoke("contact-photos-refresh", { body: {} });
    setPhotosBusy(false);
    if (error || data?.success === false) {
      toast({ title: "Fotos do WhatsApp", description: error?.message || data?.error || "Não foi possível buscar as fotos.", variant: "destructive" });
      return;
    }
    toast({ title: "Fotos do WhatsApp", description: data.queued ? `Buscando a foto de ${data.queued} contatos. Elas aparecem em alguns instantes.` : "Todos os contatos já têm foto." });
    if (data.queued) window.setTimeout(fetchContacts, 8000);
  };

  const fetchContacts = async () => {
    setLoading(true);
    try {
      const query = db
        .from("contacts")
        .select("*")
        .order("name");
 
      // Super Admin vê todos os contatos
      // Usuário normal é filtrado automaticamente por RLS
      const { data, error } = await query;

      if (error) throw error;
      setContacts(data || []);
    } catch (error: any) {
      toast({
        title: "Erro ao carregar contatos",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchContacts();
  }, []);

  // Detectar TODOS os canais compatíveis com o contato
  const getCompatibleChannels = (contact: any): string[] => {
    const channels: string[] = [];
    
    // WhatsApp - telefone válido (formato internacional)
    if (contact.phone && /^\+?\d{10,15}$/.test(contact.phone.replace(/\D/g, ''))) {
      channels.push("whatsapp");
    }
    
    // WABA (WhatsApp Business API) - tem whatsapp_id específico
    if (contact.metadata?.waba_contact_id || contact.metadata?.whatsapp_business_id) {
      channels.push("waba");
    }
    
    // Telegram - chat_id ou username
    if (contact.metadata?.telegram_chat_id || contact.metadata?.telegram_username) {
      channels.push("telegram");
    }
    
    // Email - validação básica
    if (contact.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email)) {
      channels.push("email");
    }
    
    // WebChat - session_id ou visitor_id
    if (contact.metadata?.webchat_session_id || contact.metadata?.visitor_id) {
      channels.push("webchat");
    }
    
    // Facebook - PSID ou fb_id
    if (contact.metadata?.facebook_psid || contact.metadata?.fb_id || contact.metadata?.facebook_id) {
      channels.push("facebook");
    }
    
    // Instagram - vários formatos de ID
    if (contact.metadata?.instagram_id || contact.metadata?.igsid || contact.metadata?.ig_user_id) {
      channels.push("instagram");
    }
    
    // SMS/Twilio
    if (contact.metadata?.twilio_sid || contact.metadata?.sms_enabled || contact.metadata?.twilio_phone_id) {
      channels.push("sms");
    }
    
    return channels;
  };

  const getContactChannel = (contact: any): ChannelFilterType => {
    if (contact.metadata?.telegram_chat_id) return "telegram";
    if (contact.metadata?.whatsapp_id || (contact.phone && !contact.metadata?.telegram_chat_id)) return "whatsapp";
    if (contact.email && !contact.phone) return "email";
    if (contact.metadata?.webchat_session_id) return "webchat";
    return "whatsapp";
  };

  // Renderiza múltiplos badges de canais compatíveis
  const getChannelBadges = (contact: any) => {
    const channels = getCompatibleChannels(contact);
    
    if (channels.length === 0) {
      return <Badge variant="outline" className="text-xs bg-muted text-muted-foreground">Sem canal</Badge>;
    }

    const badgeConfig: Record<string, { emoji: string; bg: string; text: string; border: string }> = {
      whatsapp: { emoji: "💬", bg: "bg-green-500/10", text: "text-green-600", border: "border-green-500/20" },
      waba: { emoji: "📲", bg: "bg-green-600/10", text: "text-green-700", border: "border-green-600/20" },
      telegram: { emoji: "📱", bg: "bg-blue-500/10", text: "text-blue-600", border: "border-blue-500/20" },
      email: { emoji: "📧", bg: "bg-orange-500/10", text: "text-orange-600", border: "border-orange-500/20" },
      webchat: { emoji: "🌐", bg: "bg-purple-500/10", text: "text-purple-600", border: "border-purple-500/20" },
      facebook: { emoji: "📘", bg: "bg-blue-600/10", text: "text-blue-700", border: "border-blue-600/20" },
      instagram: { emoji: "📸", bg: "bg-pink-500/10", text: "text-pink-600", border: "border-pink-500/20" },
      sms: { emoji: "💬", bg: "bg-teal-500/10", text: "text-teal-600", border: "border-teal-500/20" },
    };

    return (
      <div className="flex flex-wrap gap-1 mt-1">
        {channels.map((channel) => {
          const config = badgeConfig[channel];
          if (!config) return null;
          return (
            <Badge
              key={channel}
              variant="outline"
              className={`text-[10px] px-1.5 py-0 ${config.bg} ${config.text} ${config.border}`}
            >
              {config.emoji}
            </Badge>
          );
        })}
      </div>
    );
  };

  // Manter compatibilidade - retorna apenas o canal principal
  const getChannelBadge = (contact: any) => {
    const channel = getContactChannel(contact);
    switch (channel) {
      case "telegram":
        return <Badge variant="outline" className="text-xs bg-blue-500/10 text-blue-600 border-blue-500/20">📱 Telegram</Badge>;
      case "whatsapp":
        return <Badge variant="outline" className="text-xs bg-green-500/10 text-green-600 border-green-500/20">💬 WhatsApp</Badge>;
      case "email":
        return <Badge variant="outline" className="text-xs bg-orange-500/10 text-orange-600 border-orange-500/20">📧 Email</Badge>;
      case "webchat":
        return <Badge variant="outline" className="text-xs bg-purple-500/10 text-purple-600 border-purple-500/20">🌐 WebChat</Badge>;
      default:
        return null;
    }
  };

  const handleCreate = () => {
    setSelectedContact(null);
    setDialogOpen(true);
  };

  // "Novo contato" vindo da paleta de comandos (Ctrl+K) ou de outra tela (?new=true)
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    if (searchParams.get("new") === "true") {
      handleCreate();
      const params = new URLSearchParams(searchParams);
      params.delete("new");
      setSearchParams(params, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const handleEdit = (contact: any, e: React.MouseEvent) => {
    e.stopPropagation();
    setSelectedContact(contact);
    setDialogOpen(true);
  };

  const handleDeleteClick = (contact: any, e: React.MouseEvent) => {
    e.stopPropagation();
    setContactToDelete(contact);
    setDeleteDialogOpen(true);
  };

  const handleDelete = async () => {
    if (!contactToDelete) return;

    try {
      const { error } = await db
        .from("contacts")
        .delete()
        .eq("id", contactToDelete.id);

      if (error) throw error;

      toast({
        title: "Contato excluído",
        description: "O contato foi excluído com sucesso.",
      });

      fetchContacts();
    } catch (error: any) {
      toast({
        title: "Erro ao excluir contato",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setDeleteDialogOpen(false);
      setContactToDelete(null);
    }
  };

  const getTenantId = async (): Promise<string | null> => {
    return effectiveTenantId || roles.find(r => r.tenant_id)?.tenant_id || null;
  };

  const handleViewConversation = async (contact: any, e: React.MouseEvent) => {
    e.stopPropagation();
    
    try {
      let tenantId = await getTenantId();
      
      // Se super admin, usar o tenant do contato
      if (isSuperAdmin && contact.tenant_id) {
        tenantId = contact.tenant_id;
      }

      const { data: existingTicket } = await db
        .from("tickets")
        .select("*")
        .eq("contact_id", contact.id)
        .eq("tenant_id", tenantId)
        .in("status", ["open", "pending"])
        .maybeSingle();

      if (existingTicket) {
        navigate("/view-tickets", { state: { ticketId: existingTicket.id } });
      } else {
        toast({
          title: "Nenhuma conversa",
          description: "Este contato não possui conversas abertas",
          variant: "default",
        });
      }
    } catch (error: any) {
      toast({
        title: "Erro",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const handleStartConversation = async (contact: any, e: React.MouseEvent) => {
    e.stopPropagation();

    try {
      let tenantId = await getTenantId();
      
      // Se super admin, usar o tenant do contato
      if (isSuperAdmin && contact.tenant_id) {
        tenantId = contact.tenant_id;
      }

      const channel = contact.metadata?.telegram_chat_id ? "telegram" : 
                     contact.phone ? "whatsapp" : "email";

      const { data: newTicket, error } = await db
        .from("tickets")
        .insert({
          contact_id: contact.id,
          tenant_id: tenantId,
          channel: channel,
          status: "open",
          priority: "medium",
          assigned_to: user?.id,
        })
        .select()
        .single();

      if (error) throw error;

      toast({
        title: "Conversa iniciada",
        description: "Nova conversa criada com sucesso",
      });

      navigate("/view-tickets", { state: { ticketId: newTicket.id } });
    } catch (error: any) {
      toast({
        title: "Erro ao iniciar conversa",
        description: error.message,
        variant: "destructive",
      });
    }
  };

  const filteredContacts = contacts.filter(contact => {
    const matchesSearch = contact.name?.toLowerCase().includes(search.toLowerCase()) ||
      contact.phone?.includes(search) ||
      contact.email?.toLowerCase().includes(search.toLowerCase());
    
    const matchesChannel = channelFilter === "all" || getContactChannel(contact) === channelFilter;
    
    return matchesSearch && matchesChannel;
  });

  const exportContacts = () => {
    const csvContent = [
      ["Nome", "Telefone", "Email", "Tags", "Canal"].join(","),
      ...filteredContacts.map(c => [
        `"${c.name || ''}"`,
        `"${c.phone || ''}"`,
        `"${c.email || ''}"`,
        `"${c.tags?.join(';') || ''}"`,
        `"${getContactChannel(c)}"`,
      ].join(","))
    ].join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `contatos_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    
    toast({ title: "Exportado", description: `${filteredContacts.length} contatos exportados` });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-4 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Buscar por nome, telefone ou email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-10"
          />
        </div>
        
        {/* Channel Filter */}
        <Select value={channelFilter} onValueChange={(v) => setChannelFilter(v as ChannelFilterType)}>
          <SelectTrigger className="w-[180px]">
            <Filter className="h-4 w-4 mr-2" />
            <SelectValue placeholder="Filtrar por canal" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos os canais</SelectItem>
            <SelectItem value="telegram">📱 Telegram</SelectItem>
            <SelectItem value="whatsapp">💬 WhatsApp</SelectItem>
            <SelectItem value="email">📧 Email</SelectItem>
            <SelectItem value="webchat">🌐 WebChat</SelectItem>
          </SelectContent>
        </Select>
        
        <Button variant="outline" onClick={() => setFieldsOpen(true)}>
          <SlidersHorizontal className="mr-2 h-4 w-4" />
          Campos
        </Button>

        <Button variant="outline" onClick={() => setImportDialogOpen(true)}>
          <Upload className="mr-2 h-4 w-4" />
          Importar
        </Button>

        {canImportSheet && (
          <Button variant="outline" onClick={() => setSheetOpen(true)} title="Clientes com CPF/CNPJ, endereço, nascimento e limite, por planilha .xlsx ou .csv, com prévia">
            <FileSpreadsheet className="mr-2 h-4 w-4" />
            Planilha de clientes
          </Button>
        )}

        <Button variant="outline" onClick={() => setDupsOpen(true)} title="Acha e junta contatos com o mesmo telefone ou e-mail">
          <Merge className="mr-2 h-4 w-4" />
          Duplicados
        </Button>

        <Button variant="outline" onClick={refreshPhotos} disabled={photosBusy} title="Busca a foto de perfil do WhatsApp de quem ainda não tem">
          {photosBusy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ImageDown className="mr-2 h-4 w-4" />}
          Fotos do WhatsApp
        </Button>
        
        <Button variant="outline" onClick={exportContacts} disabled={filteredContacts.length === 0}>
          <Download className="mr-2 h-4 w-4" />
          Exportar
        </Button>
        
        <Button onClick={handleCreate}>
          <Plus className="mr-2 h-4 w-4" />
          Novo Contato
        </Button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center h-64">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      ) : filteredContacts.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center h-64">
            <User className="h-16 w-16 text-muted-foreground mb-4" />
            <p className="text-lg font-medium mb-2">Nenhum contato encontrado</p>
            <p className="text-sm text-muted-foreground mb-4">
              {search || channelFilter !== "all" ? "Tente ajustar seus filtros" : "Crie seu primeiro contato"}
            </p>
            {!search && channelFilter === "all" && (
              <Button onClick={handleCreate}>
                <Plus className="mr-2 h-4 w-4" />
                Criar Primeiro Contato
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredContacts.map((contact) => (
            <Card key={contact.id} className="gradient-card hover-scale">
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    {contact.avatar_url && !brokenAvatars.has(contact.id) ? (
                      <img
                        src={contact.avatar_url}
                        alt={contact.name}
                        loading="lazy"
                        className="h-10 w-10 rounded-full object-cover"
                        onError={() => setBrokenAvatars((b) => new Set(b).add(contact.id))}
                      />
                    ) : (
                      <div className="h-10 w-10 rounded-full bg-gradient-primary flex items-center justify-center text-primary-foreground">
                        <User className="h-5 w-5" />
                      </div>
                    )}
                    <div>
                      <CardTitle className="text-base">{contact.name}</CardTitle>
                      {getChannelBadges(contact)}
                    </div>
                  </div>
                  <div className="flex gap-1">
                    <Button size="icon" variant="ghost" onClick={(e) => handleEdit(contact, e)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button size="icon" variant="ghost" onClick={(e) => handleDeleteClick(contact, e)}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {contact.phone && (
                  <div className="flex items-center gap-2 text-sm">
                    <Phone className="h-4 w-4 text-muted-foreground" />
                    {contact.phone}
                  </div>
                )}
                {contact.email && (
                  <div className="flex items-center gap-2 text-sm">
                    <Mail className="h-4 w-4 text-muted-foreground" />
                    {contact.email}
                  </div>
                )}
                {parseOrigin(contact.origin) && (
                  <div className="text-xs" title="De onde o contato veio pela primeira vez">
                    <OriginBadge origin={parseOrigin(contact.origin)!} className="text-xs" />
                  </div>
                )}
                {contact.tags && contact.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {contact.tags.map((tag: string, index: number) => (
                      <Badge key={index} variant="secondary" className="text-xs">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                )}
                <div className="flex gap-2 pt-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className="flex-1"
                    onClick={(e) => handleViewConversation(contact, e)}
                  >
                    <MessageSquare className="h-4 w-4 mr-1" />
                    Ver Conversa
                  </Button>
                  <Button
                    size="sm"
                    variant="default"
                    className="flex-1"
                    onClick={(e) => handleStartConversation(contact, e)}
                  >
                    <PlusCircle className="h-4 w-4 mr-1" />
                    Nova Conversa
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <ContactDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        contact={selectedContact}
        onSuccess={fetchContacts}
      />

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirmar exclusão</AlertDialogTitle>
            <AlertDialogDescription>
              Tem certeza que deseja excluir o contato <strong>{contactToDelete?.name}</strong>?
              Esta ação não pode ser desfeita.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Excluir</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ContactFieldsManager open={fieldsOpen} onOpenChange={setFieldsOpen} tenantId={effectiveTenantId || roles.find(r => r.tenant_id)?.tenant_id || null} />

      <DuplicatesDialog open={dupsOpen} onOpenChange={setDupsOpen} onMerged={fetchContacts}
        tenantId={effectiveTenantId || roles.find(r => r.tenant_id)?.tenant_id || null} />

      {canImportSheet && <SheetImportDialog kind="customers" open={sheetOpen} onOpenChange={setSheetOpen} onDone={fetchContacts}
        tenantId={effectiveTenantId || roles.find(r => r.tenant_id)?.tenant_id || null} />}

      <ContactImportDialog
        open={importDialogOpen}
        onOpenChange={setImportDialogOpen}
        onSuccess={fetchContacts}
      />
    </div>
  );
};
