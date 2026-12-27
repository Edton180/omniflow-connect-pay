import { Megaphone } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { type Origin, originSummary, platformLabel } from "@/lib/origin";

/** Selo da origem (anúncio, UTM do site ou informada), com campanha, conjunto e anúncio no balão. */
export function OriginBadge({ origin, className }: { origin: Origin; className?: string }) {
  const lines = [
    ["Plataforma", platformLabel(origin)],
    ["Campanha", origin.campaign],
    ["Conjunto", origin.adset],
    ["Anúncio", origin.ad],
    ["Mídia", origin.medium],
  ].filter(([, v]) => v);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge variant="secondary" className={`max-w-full gap-1 font-normal ${className ?? ""}`}>
          <Megaphone className="h-3 w-3 shrink-0" aria-hidden />
          <span className="truncate">{originSummary(origin)}</span>
        </Badge>
      </TooltipTrigger>
      <TooltipContent className="max-w-xs text-left text-xs">
        {lines.map(([k, v]) => (
          <p key={k}><span className="text-muted-foreground">{k}:</span> {v}</p>
        ))}
        {origin.inherited && <p className="mt-1 text-muted-foreground">Veio da conversa anterior do mesmo contato.</p>}
        {origin.type === "manual" && <p className="mt-1 text-muted-foreground">Informada pela equipe.</p>}
        {origin.url && <p className="mt-1 break-all text-muted-foreground">{origin.url}</p>}
      </TooltipContent>
    </Tooltip>
  );
}
