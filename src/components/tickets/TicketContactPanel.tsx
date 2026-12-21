/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Painel do contato ao lado da conversa (Atendimentos): dados do cliente, etiquetas,
 * dados do atendimento e anotações. Recolhe pelo botão do cabeçalho.
 */
import { Link } from "react-router-dom";
import { format } from "date-fns";
import { ExternalLink, Mail, Phone, User, X } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { TagsManager } from "@/components/contacts/TagsManager";
import { ContactNotes } from "@/components/contacts/ContactNotes";
import { TicketChannelBadge } from "@/components/tickets/TicketChannelBadge";

// shortcut: ticket vem da consulta da tela (tipo solto), tipar quando a tela ganhar tipos próprios
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Ticket = any;

/** Número curto do atendimento para o cliente e a equipe citarem (8 primeiros caracteres do id). */
export const ticketProtocol = (id: string) => `#${id.slice(0, 8).toUpperCase()}`;

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 py-1 text-sm">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 text-right">{children}</span>
    </div>
  );
}

export function TicketContactPanel({ ticket, onClose, onTagsChange }: { ticket: Ticket; onClose?: () => void; onTagsChange: () => void }) {
  const contact = ticket.contact || {};
  return (
    <aside className="flex h-full w-80 shrink-0 flex-col overflow-y-auto border-l bg-card" aria-label="Dados do contato">
      <div className="flex min-h-12 items-center justify-between border-b px-4 py-2">
        <span className="text-sm font-semibold">Contato</span>
        {onClose && (
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onClose} aria-label="Fechar painel do contato">
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>

      <div className="flex flex-col items-center gap-2 border-b px-4 py-5 text-center">
        <Avatar className="h-16 w-16">
          <AvatarImage src={contact.avatar_url} />
          <AvatarFallback><User className="h-7 w-7" /></AvatarFallback>
        </Avatar>
        <p className="font-semibold">{contact.name || "Sem nome"}</p>
        {contact.phone && <a href={`tel:${contact.phone}`} className="flex items-center gap-1 text-sm text-muted-foreground hover:underline"><Phone className="h-3 w-3" />{contact.phone}</a>}
        {contact.email && <a href={`mailto:${contact.email}`} className="flex items-center gap-1 text-sm text-muted-foreground hover:underline"><Mail className="h-3 w-3" />{contact.email}</a>}
        {ticket.contact_id && (
          <div className="w-full pt-1">
            <TagsManager contactId={ticket.contact_id} currentTags={contact.tags || []} onTagsChange={onTagsChange} />
          </div>
        )}
      </div>

      <div className="border-b px-4 py-3">
        <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Atendimento</p>
        <Row label="Protocolo"><span className="font-mono">{ticketProtocol(ticket.id)}</span></Row>
        <Row label="Aberto em">{format(new Date(ticket.created_at), "dd/MM/yyyy HH:mm")}</Row>
        {(ticket.channel || ticket.source_channel) && (
          <Row label="Canal"><TicketChannelBadge channel={ticket.source_channel?.type || ticket.channel} name={ticket.source_channel?.name} size="sm" /></Row>
        )}
        <Row label="Fila">{ticket.queue?.name || "Sem fila"}</Row>
        <Row label="Responsável">{ticket.assigned_user?.full_name || "Ninguém"}</Row>
        {ticket.status === "closed" && ticket.close_reason && <Row label="Motivo do encerramento">{ticket.close_reason}</Row>}
        <Button variant="link" size="sm" className="h-auto px-0 pt-2" asChild>
          <Link to={`/tickets/${ticket.id}`} state={{ from: "chat" }}><ExternalLink className="mr-1 h-3 w-3" />Detalhes do ticket</Link>
        </Button>
      </div>

      {ticket.contact_id && (
        <div className="px-4 py-3">
          <ContactNotes contactId={ticket.contact_id} />
        </div>
      )}
    </aside>
  );
}
