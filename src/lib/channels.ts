/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

/** Nome amigável de cada tipo de canal (nunca mostrar o valor técnico, como "evolution_go"). */
const TYPE_LABELS: Record<string, string> = {
  evolution_go: "WhatsApp",
  whatsapp_bob: "WhatsApp",
  evolution: "WhatsApp",
  whatsapp: "WhatsApp Oficial",
  waba: "WhatsApp Oficial",
  zapi: "WhatsApp (Z-API)",
  twilio: "WhatsApp (Twilio)",
  twilio_sms: "SMS",
  telegram: "Telegram",
  instagram: "Instagram",
  facebook: "Facebook",
  email: "E-mail",
  webchat: "WebChat",
};

export function channelTypeLabel(type?: string | null): string {
  if (!type) return "Canal";
  return TYPE_LABELS[type.toLowerCase()] ?? type.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export type ChannelRef = { id?: string; name?: string | null; type?: string | null } | null | undefined;

/**
 * Texto do canal de um atendimento: o nome que a empresa deu ao canal (ex.: "Vendas") quando existe,
 * senão o tipo. Com vários WhatsApps, é o nome que diz por qual número o contato chegou.
 */
export function channelDisplayName(channel: ChannelRef, fallbackType?: string | null): string {
  const name = channel?.name?.trim();
  if (name) return name;
  return channelTypeLabel(channel?.type ?? fallbackType);
}

/** Trecho do select que traz o canal de origem junto do atendimento. */
export const TICKET_CHANNEL_SELECT = "source_channel:channels(id, name, type)";
