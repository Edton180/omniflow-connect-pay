/** Origem do atendimento, contato ou card (anúncio do Meta, Google, site com UTM ou informada à mão). */
export interface Origin {
  type?: "ad" | "utm" | "manual";
  platform?: string | null;
  source?: string | null;
  medium?: string | null;
  campaign?: string | null;
  adset?: string | null;
  ad?: string | null;
  ad_id?: string | null;
  url?: string | null;
  inherited?: boolean;
  from_ticket?: string;
  at?: string;
}

export const PLATFORM_LABEL: Record<string, string> = { meta: "Meta Ads", google: "Google Ads", other: "Outras origens" };

/** "Meta Ads · Instagram", "Google Ads", "Site", "Indicação"... */
export function platformLabel(o: Origin | null | undefined): string {
  if (!o) return "Sem origem";
  const p = o.platform || "";
  const base = PLATFORM_LABEL[p] || (p ? p.charAt(0).toUpperCase() + p.slice(1) : o.type === "manual" ? "Informada" : "Site");
  const src = o.source && o.platform === "meta" ? (o.source === "instagram" ? "Instagram" : "Facebook") : null;
  return src ? `${base} · ${src}` : base;
}

/** Linha curta para chips: plataforma › campanha › anúncio. */
export function originSummary(o: Origin | null | undefined): string {
  if (!o) return "Sem origem";
  return [platformLabel(o), o.campaign, o.ad].filter(Boolean).join(" › ");
}

export function parseOrigin(v: unknown): Origin | null {
  if (!v) return null;
  if (typeof v === "string") {
    try {
      return JSON.parse(v) as Origin;
    } catch {
      return null;
    }
  }
  return typeof v === "object" ? (v as Origin) : null;
}
