/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Painel do contato ao lado da conversa (Atendimentos): dados do cliente, etiquetas,
 * dados do atendimento e anotações. Recolhe pelo botão do cabeçalho.
 */
import { Link } from "react-router-dom";
import { OriginBadge } from "@/components/marketing/OriginBadge";
import { parseOrigin } from "@/lib/origin";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { db } from "@/lib/db";
import { useAuth } from "@/hooks/useAuth";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { format } from "date-fns";
import { ExternalLink, Mail, Phone, User, X } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { TagsManager } from "@/components/contacts/TagsManager";
import { ContactNotes } from "@/components/contacts/ContactNotes";
import { TicketChannelBadge } from "@/components/tickets/TicketChannelBadge";

// shortcut: ticket vem da consulta da tela (tipo solto), tipar quando a tela ganhar tipos próprios
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Ticket = any;

/** Número curto do atendimento para o cliente e a equipe citarem (8 primeiros caracteres do id). */
export const ticketProtocol = (id: string) => `#${id.slice(0, 8).toUpperCase()}`;

/**
 * Carteira: atendente dono do contato. Atendimento novo dele vai primeiro para esse atendente, se estiver
 * online na fila. Na carteira múltipla (Configurações › Atendimento) cada fila tem o seu dono.
 */
function WalletOwner({ contactId }: { contactId: string }) {
  const { hasRole, isSuperAdmin } = useAuth();
  const canEdit = isSuperAdmin || hasRole("tenant_admin") || hasRole("supervisor");
  const qc = useQueryClient();
  const key = ["contact-owner", contactId];
  const { data } = useQuery({
    queryKey: key,
    queryFn: async () => {
      const { data: c } = await db.from("contacts").select("owner_id, owner_until, tenant_id").eq("id", contactId).maybeSingle();
      const contact = c as { owner_id: string | null; owner_until: string | null; tenant_id: string } | null;
      const [{ data: t }, { data: team }, { data: queues }, { data: wallets }] = await Promise.all([
        db.from("tenants").select("wallet_mode").eq("id", contact?.tenant_id ?? "").maybeSingle(),
        db.from("profiles").select("id, full_name").order("full_name"),
        db.from("queues").select("id, name").order("name"),
        db.from("contact_wallets").select("id, queue_id, user_id, expires_at").eq("contact_id", contactId),
      ]);
      return {
        contact,
        multiple: (t as { wallet_mode?: string } | null)?.wallet_mode === "multiple",
        team: (team || []) as { id: string; full_name: string | null }[],
        queues: (queues || []) as { id: string; name: string }[],
        wallets: (wallets || []) as { id: string; queue_id: string; user_id: string; expires_at: string | null }[],
      };
    },
  });
  if (!data?.contact) return null;
  const nameOf = (id?: string | null) => data.team.find((p) => p.id === id)?.full_name || "Sem nome";
  const until = (d?: string | null) => (d ? ` (até ${format(new Date(d), "dd/MM/yyyy")})` : "");
  const pick = (value: string | null, label: string, onChange: (v: string | null) => void) => (
    <Select value={value ?? "none"} onValueChange={(v) => onChange(v === "none" ? null : v)}>
      <SelectTrigger className="h-7 w-40 text-xs" aria-label={label}><SelectValue placeholder="Sem carteira" /></SelectTrigger>
      <SelectContent>
        <SelectItem value="none">Sem carteira</SelectItem>
        {data.team.map((p) => <SelectItem key={p.id} value={p.id}>{p.full_name || "Sem nome"}</SelectItem>)}
      </SelectContent>
    </Select>
  );
  const refresh = () => qc.invalidateQueries({ queryKey: key });

  if (data.multiple) {
    return (
      <div className="space-y-1 text-right" data-testid="wallet-queues">
        {data.queues.map((q) => {
          const w = data.wallets.find((x) => x.queue_id === q.id);
          return (
            <div key={q.id} className="flex items-center justify-end gap-2 text-xs">
              <span className="text-muted-foreground">{q.name}</span>
              {canEdit ? pick(w?.user_id ?? null, `Carteira na fila ${q.name}`, async (v) => {
                if (!v) { if (w) await db.from("contact_wallets").delete().eq("id", w.id); }
                else if (w) await db.from("contact_wallets").update({ user_id: v }).eq("id", w.id);
                else await db.from("contact_wallets").insert({ tenant_id: data.contact!.tenant_id, contact_id: contactId, queue_id: q.id, user_id: v });
                refresh();
              }) : <span>{w ? nameOf(w.user_id) + until(w.expires_at) : "Sem carteira"}</span>}
            </div>
          );
        })}
        {!data.queues.length && <span className="text-xs text-muted-foreground">Cadastre filas para usar a carteira múltipla</span>}
      </div>
    );
  }
  const owner = data.contact.owner_id;
  if (!canEdit) return <>{owner ? nameOf(owner) + until(data.contact.owner_until) : "Sem carteira"}</>;
  return (
    <div className="flex flex-col items-end gap-0.5">
      {pick(owner, "Carteira do atendente", async (v) => {
        await db.from("contacts").update({ owner_id: v }).eq("id", contactId);
        refresh();
      })}
      {owner && data.contact.owner_until && <span className="text-[11px] text-muted-foreground">até {format(new Date(data.contact.owner_until), "dd/MM/yyyy")}</span>}
    </div>
  );
}

/** Robô desligado para o contato (bloco "Desligar robô" dos fluxos): aqui a equipe liga de novo. */
function BotSwitch({ contactId }: { contactId: string }) {
  const qc = useQueryClient();
  const { data: off } = useQuery({
    queryKey: ["contact-bot", contactId],
    queryFn: async () => !!((await db.from("contacts").select("bot_disabled").eq("id", contactId).maybeSingle()).data as { bot_disabled?: boolean } | null)?.bot_disabled,
  });
  return (
    <label className="flex items-center gap-2">
      <Switch checked={!off} aria-label="Robô responde este contato" onCheckedChange={async (on) => {
        await db.from("contacts").update({ bot_disabled: !on }).eq("id", contactId);
        qc.invalidateQueries({ queryKey: ["contact-bot", contactId] });
      }} />
      <span className="text-xs">{off ? "Desligado" : "Ligado"}</span>
    </label>
  );
}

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
        {parseOrigin(ticket.origin) && <Row label="Origem"><OriginBadge origin={parseOrigin(ticket.origin)!} /></Row>}
        <Row label="Fila">{ticket.queue?.name || "Sem fila"}</Row>
        <Row label="Responsável">{ticket.assigned_user?.full_name || "Ninguém"}</Row>
        {ticket.contact_id && <Row label="Carteira"><WalletOwner contactId={ticket.contact_id} /></Row>}
        {ticket.contact_id && <Row label="Robô"><BotSwitch contactId={ticket.contact_id} /></Row>}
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
