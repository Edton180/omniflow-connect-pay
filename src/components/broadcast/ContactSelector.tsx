import { useState, useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Search, Users, Phone, Mail, Filter } from "lucide-react";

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

interface ContactSelectorProps {
  contacts: Contact[];
  onSelectContact: (contactId: string, checked: boolean) => void;
  onSelectAll: (checked: boolean) => void;
  selectAll: boolean;
  availableTags: string[];
  searchTerm: string;
  onSearchChange: (term: string) => void;
  tagFilter: string;
  onTagFilterChange: (tag: string) => void;
  channelFilter: string;
  onChannelFilterChange: (channel: string) => void;
}

export function ContactSelector({
  contacts,
  onSelectContact,
  onSelectAll,
  selectAll,
  availableTags,
  searchTerm,
  onSearchChange,
  tagFilter,
  onTagFilterChange,
  channelFilter,
  onChannelFilterChange,
}: ContactSelectorProps) {
  const getContactChannel = (contact: Contact): string => {
    if (contact.metadata?.telegram_chat_id) return "telegram";
    if (contact.metadata?.whatsapp_id || (contact.phone && !contact.metadata?.telegram_chat_id)) return "whatsapp";
    if (contact.email && !contact.phone) return "email";
    if (contact.metadata?.webchat_session_id) return "webchat";
    return "whatsapp";
  };

  const filteredContacts = useMemo(() => {
    return contacts.filter(contact => {
      const matchesSearch = 
        contact.name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        contact.phone?.includes(searchTerm) ||
        contact.email?.toLowerCase().includes(searchTerm.toLowerCase());
      
      const matchesTag = !tagFilter || tagFilter === "all" || contact.tags?.includes(tagFilter);
      const matchesChannel = channelFilter === "all" || getContactChannel(contact) === channelFilter;
      
      return matchesSearch && matchesTag && matchesChannel;
    });
  }, [contacts, searchTerm, tagFilter, channelFilter]);

  const selectedCount = contacts.filter(c => c.selected).length;

  const getChannelBadge = (channel: string) => {
    const config: Record<string, { color: string; label: string }> = {
      telegram: { color: "bg-blue-500", label: "Telegram" },
      whatsapp: { color: "bg-green-500", label: "WhatsApp" },
      email: { color: "bg-gray-500", label: "Email" },
      webchat: { color: "bg-purple-500", label: "WebChat" },
    };
    const { color, label } = config[channel] || { color: "bg-gray-500", label: channel };
    return <Badge className={`${color} text-white text-xs`}>{label}</Badge>;
  };

  return (
    <Card className="h-full flex flex-col">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5" />
            Contatos
          </CardTitle>
          <Badge variant="secondary">
            {selectedCount} de {contacts.length} selecionados
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="flex-1 flex flex-col space-y-4">
        {/* Filters */}
        <div className="space-y-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar contatos..."
              value={searchTerm}
              onChange={(e) => onSearchChange(e.target.value)}
              className="pl-10"
            />
          </div>
          
          <div className="flex gap-2">
            <Select value={tagFilter} onValueChange={onTagFilterChange}>
              <SelectTrigger className="flex-1">
                <SelectValue placeholder="Filtrar por tag" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas as tags</SelectItem>
                {availableTags.map(tag => (
                  <SelectItem key={tag} value={tag}>{tag}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={channelFilter} onValueChange={onChannelFilterChange}>
              <SelectTrigger className="flex-1">
                <SelectValue placeholder="Canal" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os canais</SelectItem>
                <SelectItem value="telegram">Telegram</SelectItem>
                <SelectItem value="whatsapp">WhatsApp</SelectItem>
                <SelectItem value="email">Email</SelectItem>
                <SelectItem value="webchat">WebChat</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Select All */}
        <div className="flex items-center gap-2 p-2 bg-muted/30 rounded-lg">
          <Checkbox
            id="select-all"
            checked={selectAll}
            onCheckedChange={(checked) => onSelectAll(!!checked)}
          />
          <label htmlFor="select-all" className="text-sm font-medium cursor-pointer">
            Selecionar todos os contatos filtrados ({filteredContacts.length})
          </label>
        </div>

        {/* Contact List */}
        <ScrollArea className="flex-1 -mx-2 px-2">
          <div className="space-y-2">
            {filteredContacts.map(contact => (
              <div
                key={contact.id}
                className={`flex items-center gap-3 p-3 rounded-lg border transition-colors cursor-pointer ${
                  contact.selected ? "bg-primary/10 border-primary" : "hover:bg-muted/50"
                }`}
                onClick={() => onSelectContact(contact.id, !contact.selected)}
              >
                <Checkbox
                  checked={contact.selected}
                  onCheckedChange={(checked) => onSelectContact(contact.id, !!checked)}
                  onClick={(e) => e.stopPropagation()}
                />
                <Avatar className="h-10 w-10">
                  <AvatarImage src={contact.avatar_url} />
                  <AvatarFallback>
                    {contact.name?.charAt(0)?.toUpperCase() || "?"}
                  </AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0">
                  <div className="font-medium text-sm truncate">{contact.name}</div>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    {contact.phone && (
                      <span className="flex items-center gap-1">
                        <Phone className="h-3 w-3" />
                        {contact.phone}
                      </span>
                    )}
                    {contact.email && (
                      <span className="flex items-center gap-1 truncate">
                        <Mail className="h-3 w-3" />
                        {contact.email}
                      </span>
                    )}
                  </div>
                </div>
                {getChannelBadge(getContactChannel(contact))}
              </div>
            ))}

            {filteredContacts.length === 0 && (
              <div className="text-center py-8 text-muted-foreground">
                <Users className="h-12 w-12 mx-auto mb-2 opacity-50" />
                <p>Nenhum contato encontrado</p>
              </div>
            )}
          </div>
        </ScrollArea>
      </CardContent>
    </Card>
  );
}
