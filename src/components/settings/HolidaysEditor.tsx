import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/db";
import { Plus, X } from "lucide-react";

type Holiday = { id: string; date: string; name: string; every_year: boolean };

const show = (h: Holiday) => {
  const [y, m, d] = h.date.slice(0, 10).split("-");
  return h.every_year ? `${d}/${m} (todo ano)` : `${d}/${m}/${y}`;
};

/** Feriados da empresa: no dia, o atendimento automático responde a mensagem de fora do horário. */
export function HolidaysEditor({ tenantId }: { tenantId: string | null | undefined }) {
  const { toast } = useToast();
  const [items, setItems] = useState<Holiday[]>([]);
  const [date, setDate] = useState("");
  const [name, setName] = useState("");
  const [everyYear, setEveryYear] = useState(true);

  useEffect(() => {
    if (!tenantId) return;
    db.from("holidays").select("id, date, name, every_year").eq("tenant_id", tenantId).order("date")
      .then(({ data }) => setItems(data || []));
  }, [tenantId]);

  const add = async () => {
    if (!date || !name.trim() || !tenantId) return;
    const { data, error } = await db.from("holidays")
      .insert({ tenant_id: tenantId, date, name: name.trim().slice(0, 120), every_year: everyYear })
      .select("id, date, name, every_year").single();
    if (error) {
      toast({ title: "Não foi possível adicionar", description: error.message, variant: "destructive" });
      return;
    }
    setItems((prev) => [...prev, data].sort((a, b) => a.date.localeCompare(b.date)));
    setDate("");
    setName("");
  };

  const remove = async (id: string) => {
    const { error } = await db.from("holidays").delete().eq("id", id);
    if (error) {
      toast({ title: "Não foi possível remover", description: error.message, variant: "destructive" });
      return;
    }
    setItems((prev) => prev.filter((h) => h.id !== id));
  };

  return (
    <div className="space-y-2">
      <Label className="text-base">Feriados</Label>
      <p className="text-sm text-muted-foreground">
        Nesses dias, quem escrever recebe a mensagem de fora do horário de cada canal. A conversa fica na fila normalmente.
      </p>
      <div className="flex flex-wrap gap-2">
        {items.map((h) => (
          <span key={h.id} className="inline-flex items-center gap-1 rounded-full border bg-muted/40 py-1 pl-3 pr-1 text-sm">
            <span className="font-medium">{show(h)}</span> {h.name}
            <button type="button" className="rounded-full p-0.5 hover:bg-muted" onClick={() => remove(h.id)} aria-label={`Remover ${h.name}`}>
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        ))}
        {items.length === 0 && <span className="text-sm text-muted-foreground">Nenhum feriado cadastrado.</span>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Input type="date" className="w-44" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Data do feriado" />
        <Input className="max-w-xs" value={name} onChange={(e) => setName(e.target.value)} placeholder="Nome (ex.: Natal)" aria-label="Nome do feriado" />
        <label className="flex items-center gap-2 text-sm">
          <Checkbox checked={everyYear} onCheckedChange={(v) => setEveryYear(!!v)} />
          Repete todo ano
        </label>
        <Button type="button" variant="outline" onClick={add} disabled={!date || !name.trim()}><Plus className="mr-1 h-4 w-4" />Adicionar</Button>
      </div>
    </div>
  );
}
