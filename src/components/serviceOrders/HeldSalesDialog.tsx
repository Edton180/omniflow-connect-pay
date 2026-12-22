/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Vendas em espera: o operador põe a venda de lado (cliente foi buscar um produto)
 * e atende o próximo. A venda fica neste computador e não baixa estoque até ser finalizada.
 */
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { format } from "date-fns";
import { Play, Trash2 } from "lucide-react";

export interface HeldSale {
  id: string;
  at: string;
  title: string;
  contactName?: string;
  total: number;
  state: Record<string, any>;
}

const key = (registerId: string) => `omniflow_pdv_held_${registerId}`;

export const heldSales = {
  list(registerId: string): HeldSale[] {
    try { return JSON.parse(localStorage.getItem(key(registerId)) || "[]"); } catch { return []; }
  },
  save(registerId: string, list: HeldSale[]) {
    try { localStorage.setItem(key(registerId), JSON.stringify(list)); } catch { /* sem armazenamento */ }
  },
};

interface Props { open: boolean; onOpenChange: (o: boolean) => void; sales: HeldSale[]; onResume: (s: HeldSale) => void; onDiscard: (id: string) => void }

export function HeldSalesDialog({ open, onOpenChange, sales, onResume, onDiscard }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Vendas em espera</DialogTitle>
          <DialogDescription>Retome uma venda que ficou de lado. Se houver uma venda na tela, ela vai para a espera.</DialogDescription>
        </DialogHeader>
        {sales.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Nenhuma venda em espera. Use a tecla de espera (padrão F6) na venda para pôr de lado.</p>
        ) : (
          <div className="divide-y rounded-md border">
            {sales.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-2 p-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{s.title}{s.contactName ? ` · ${s.contactName}` : ""}</p>
                  <p className="text-xs text-muted-foreground">{format(new Date(s.at), "HH:mm")} · R$ {s.total.toFixed(2)}</p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button size="sm" onClick={() => onResume(s)}><Play className="mr-1 h-3 w-3" /> Retomar</Button>
                  <Button size="icon" variant="ghost" className="h-8 w-8" title="Descartar" onClick={() => onDiscard(s.id)}><Trash2 className="h-4 w-4" /></Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
