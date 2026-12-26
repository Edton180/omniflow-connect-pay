/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Dias da semana e faixa de horário em que a campanha pode enviar, e o prazo final: fora da
 * faixa a campanha espera; depois do prazo, quem não recebeu não recebe mais.
 */
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Clock } from "lucide-react";

export interface SendWindow {
  days: number[]; // 0 = domingo ... 6 = sábado; vazio = todos
  from: string;
  until: string;
  endsAt: string; // datetime-local
}

export const EMPTY_WINDOW: SendWindow = { days: [], from: "", until: "", endsAt: "" };

const DAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

export function windowPayload(w: SendWindow) {
  return {
    send_days: w.days.length && w.days.length < 7 ? w.days : [],
    send_from: w.from || null,
    send_until: w.until || null,
    ends_at: w.endsAt ? new Date(w.endsAt).toISOString() : null,
  };
}

export function SendWindowFields({ value, onChange }: { value: SendWindow; onChange: (w: SendWindow) => void }) {
  const toggle = (d: number) => onChange({ ...value, days: value.days.includes(d) ? value.days.filter((x) => x !== d) : [...value.days, d].sort() });
  const invalid = value.from && value.until && value.from >= value.until;
  return (
    <div className="space-y-3">
      <Label className="flex items-center gap-2"><Clock className="h-4 w-4" /> Dias e horários de envio (opcional)</Label>
      <div className="flex flex-wrap gap-1">
        {DAYS.map((d, i) => (
          <Button key={d} type="button" size="sm" variant={value.days.includes(i) ? "default" : "outline"} className="h-7 px-2" onClick={() => toggle(i)}>
            {d}
          </Button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <Label className="text-xs">Das</Label>
          <Input type="time" value={value.from} onChange={(e) => onChange({ ...value, from: e.target.value })} />
        </div>
        <div>
          <Label className="text-xs">Até</Label>
          <Input type="time" value={value.until} onChange={(e) => onChange({ ...value, until: e.target.value })} />
        </div>
      </div>
      {invalid && <p className="text-xs text-destructive">O horário final precisa ser depois do inicial.</p>}
      <div>
        <Label className="text-xs">Prazo final</Label>
        <Input type="datetime-local" value={value.endsAt} onChange={(e) => onChange({ ...value, endsAt: e.target.value })} />
      </div>
      <p className="text-xs text-muted-foreground">
        Sem dias marcados, envia todos os dias. Fora do horário a campanha espera e continua sozinha. Depois do prazo final,
        quem ainda não recebeu fica sem receber.
      </p>
    </div>
  );
}
