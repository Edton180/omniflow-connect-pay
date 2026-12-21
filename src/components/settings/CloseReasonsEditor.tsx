import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/db";
import { Plus, X } from "lucide-react";

/** Motivos de encerramento da empresa: aparecem como atalhos no Resolver dos Atendimentos. */
export function CloseReasonsEditor({ tenantId }: { tenantId: string | null | undefined }) {
  const { toast } = useToast();
  const [reasons, setReasons] = useState<{ id: string; name: string }[]>([]);
  const [name, setName] = useState("");

  useEffect(() => {
    if (!tenantId) return;
    db.from("close_reasons").select("id, name").eq("tenant_id", tenantId).order("position")
      .then(({ data }) => setReasons(data || []));
  }, [tenantId]);

  const add = async () => {
    const value = name.trim().slice(0, 120);
    if (!value || !tenantId) return;
    const { data, error } = await db.from("close_reasons").insert({ tenant_id: tenantId, name: value, position: reasons.length }).select("id, name").single();
    if (error) {
      toast({ title: "Não foi possível adicionar", description: error.message, variant: "destructive" });
      return;
    }
    setReasons((prev) => [...prev, data]);
    setName("");
  };

  const remove = async (id: string) => {
    const { error } = await db.from("close_reasons").delete().eq("id", id);
    if (error) {
      toast({ title: "Não foi possível remover", description: error.message, variant: "destructive" });
      return;
    }
    setReasons((prev) => prev.filter((r) => r.id !== id));
  };

  return (
    <div className="space-y-2">
      <Label className="text-base">Motivos de encerramento</Label>
      <p className="text-sm text-muted-foreground">
        Aparecem como atalhos ao resolver um atendimento. Sem nenhum cadastrado, o sistema sugere os motivos padrão.
      </p>
      <div className="flex flex-wrap gap-2">
        {reasons.map((r) => (
          <span key={r.id} className="inline-flex items-center gap-1 rounded-full border bg-muted/40 py-1 pl-3 pr-1 text-sm">
            {r.name}
            <button type="button" className="rounded-full p-0.5 hover:bg-muted" onClick={() => remove(r.id)} aria-label={`Remover ${r.name}`}>
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        ))}
      </div>
      <div className="flex max-w-md gap-2">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Novo motivo (ex.: Venda feita)"
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
        <Button type="button" variant="outline" onClick={add} disabled={!name.trim()}><Plus className="mr-1 h-4 w-4" />Adicionar</Button>
      </div>
    </div>
  );
}
