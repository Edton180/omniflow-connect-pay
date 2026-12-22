/** Gatilhos do fluxo, como aparecem em "Quando o fluxo começa" e na lista de fluxos. */
export const TRIGGERS: Record<string, string> = {
  new_ticket: "Todo atendimento novo",
  keyword: "Quando o cliente escreve uma palavra",
  ad: "Atendimento novo vindo de anúncio",
  off_hours: "Atendimento novo fora do horário",
};

export function triggerLabel(type: string | null, value: string | null): string {
  if (type === "keyword") return `Palavras: ${value || ""}`;
  if (type === "ad") return value ? `Anúncios: ${value}` : "Qualquer anúncio";
  return TRIGGERS[type || "new_ticket"] || TRIGGERS.new_ticket;
}
