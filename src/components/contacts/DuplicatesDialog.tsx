/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Contatos › Duplicados: acha contatos com o mesmo telefone (com ou sem o nono dígito) ou e-mail
 * e junta cada grupo num contato só (função contacts-merge).
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Merge } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/db";
import { useToast } from "@/hooks/use-toast";

type Dup = { id: string; name: string | null; phone: string | null; email: string | null; created_at: string };

export function DuplicatesDialog({ open, onOpenChange, tenantId, onMerged }: {
  open: boolean; onOpenChange: (v: boolean) => void; tenantId: string | null; onMerged: () => void;
}) {
  const { toast } = useToast();
  const [keep, setKeep] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<number | null>(null);
  const { data: groups, isLoading, refetch } = useQuery({
    queryKey: ["contact-duplicates", tenantId],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await db.functions.invoke("contacts-merge", { body: { find: true, tenant_id: tenantId } });
      if (error || data?.success === false) throw new Error(error?.message || data?.error);
      return (data.groups || []) as Dup[][];
    },
  });

  const merge = async (i: number, group: Dup[]) => {
    const keepId = keep[i] ?? group[0].id;
    setBusy(i);
    let ok = true;
    for (const c of group.filter((x) => x.id !== keepId)) {
      const { data, error } = await db.functions.invoke("contacts-merge", { body: { keep_id: keepId, merge_id: c.id } });
      if (error || data?.success === false) {
        toast({ title: "Juntar contatos", description: error?.message || data?.error || "Não foi possível juntar.", variant: "destructive" });
        ok = false;
        break;
      }
    }
    setBusy(null);
    setKeep({});
    if (ok) toast({ title: "Contatos juntados", description: "Conversas, negócios, tarefas e etiquetas agora estão num contato só." });
    await refetch();
    onMerged();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Contatos duplicados</DialogTitle>
          <DialogDescription>
            Mesmo telefone (com ou sem o nono dígito) ou mesmo e-mail. Escolha qual fica: conversas, negócios, tarefas,
            agendamentos, vendas e etiquetas do outro passam para ele, e o duplicado é apagado.
          </DialogDescription>
        </DialogHeader>
        {isLoading ? (
          <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
        ) : !groups?.length ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Nenhum contato duplicado.</p>
        ) : (
          <div className="space-y-3">
            {groups.map((group, i) => (
              <div key={group.map((c) => c.id).join()} className="space-y-2 rounded-lg border p-3" data-testid="duplicate-group">
                {group.map((c) => (
                  <label key={c.id} className="flex cursor-pointer items-center gap-3 text-sm">
                    <input type="radio" name={`keep-${i}`} checked={(keep[i] ?? group[0].id) === c.id} onChange={() => setKeep({ ...keep, [i]: c.id })} />
                    <span className="font-medium">{c.name || "Sem nome"}</span>
                    <span className="text-muted-foreground">{[c.phone, c.email].filter(Boolean).join(" · ")}</span>
                    {(keep[i] ?? group[0].id) === c.id && <span className="ml-auto text-xs text-primary">fica</span>}
                  </label>
                ))}
                <div className="flex justify-end">
                  <Button size="sm" onClick={() => merge(i, group)} disabled={busy !== null}>
                    {busy === i ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Merge className="mr-2 h-4 w-4" />}
                    Juntar
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
