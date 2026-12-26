import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { OriginBadge } from "@/components/marketing/OriginBadge";
import type { Origin } from "@/lib/origin";

const PLATFORMS = [
  { value: "meta", label: "Meta Ads" },
  { value: "google", label: "Google Ads" },
  { value: "site", label: "Site" },
  { value: "indicacao", label: "Indicação" },
  { value: "evento", label: "Evento" },
  { value: "outro", label: "Outro" },
];

/**
 * Origem do card no formulário do CRM: mostra a que veio do anúncio ou do site e deixa informar,
 * trocar ou remover. A origem informada aqui fica marcada como "informada pela equipe".
 */
export function OriginEditor({ value, onChange }: { value: Origin | null; onChange: (o: Origin | null) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Origin>({});
  const start = () => {
    setDraft({ platform: value?.platform || "meta", campaign: value?.campaign || "", adset: value?.adset || "", ad: value?.ad || "" });
    setEditing(true);
  };
  const apply = () => {
    const o: Origin = { type: "manual", platform: draft.platform, campaign: draft.campaign?.trim() || null, adset: draft.adset?.trim() || null, ad: draft.ad?.trim() || null };
    onChange(o);
    setEditing(false);
  };

  if (!editing) {
    return (
      <div className="flex flex-wrap items-center gap-2">
        {value ? <OriginBadge origin={value} /> : <span className="text-sm text-muted-foreground">Sem origem</span>}
        <Button type="button" size="sm" variant="ghost" onClick={start}>{value ? "Alterar" : "Informar"}</Button>
        {value && <Button type="button" size="sm" variant="ghost" className="text-destructive" onClick={() => onChange(null)}>Remover</Button>}
      </div>
    );
  }
  return (
    <div className="grid gap-2 rounded-md border p-3 sm:grid-cols-2">
      <div className="space-y-1">
        <Label className="text-xs">De onde veio</Label>
        <Select value={draft.platform || "meta"} onValueChange={(v) => setDraft({ ...draft, platform: v })}>
          <SelectTrigger aria-label="De onde veio" className="text-left"><SelectValue /></SelectTrigger>
          <SelectContent>
            {PLATFORMS.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1">
        <Label className="text-xs" htmlFor="origin-campaign">Campanha</Label>
        <Input id="origin-campaign" value={draft.campaign || ""} onChange={(e) => setDraft({ ...draft, campaign: e.target.value })} placeholder="Ex.: Promoção de Natal" />
      </div>
      <div className="space-y-1">
        <Label className="text-xs" htmlFor="origin-adset">Conjunto / grupo</Label>
        <Input id="origin-adset" value={draft.adset || ""} onChange={(e) => setDraft({ ...draft, adset: e.target.value })} />
      </div>
      <div className="space-y-1">
        <Label className="text-xs" htmlFor="origin-ad">Anúncio</Label>
        <Input id="origin-ad" value={draft.ad || ""} onChange={(e) => setDraft({ ...draft, ad: e.target.value })} />
      </div>
      <div className="flex justify-end gap-2 sm:col-span-2">
        <Button type="button" size="sm" variant="outline" onClick={() => setEditing(false)}>Cancelar</Button>
        <Button type="button" size="sm" onClick={apply}>Usar esta origem</Button>
      </div>
    </div>
  );
}
