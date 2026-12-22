/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Vendas em espera: o operador põe a venda de lado (cliente foi buscar um produto)
 * e atende o próximo. A venda fica neste computador e não baixa estoque até ser finalizada.
 * Pré-vendas: vendas montadas por um vendedor (mesmo sem caixa aberto) e mandadas ao caixa pelo servidor.
 */
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { format } from "date-fns";
import { Play, Send, Trash2 } from "lucide-react";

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

export interface Presale { id: string; status?: string; title: string; seller_name: string | null; contact_name: string | null; total: number; created_at: string }

interface Props {
  open: boolean; onOpenChange: (o: boolean) => void; sales: HeldSale[]; onResume: (s: HeldSale) => void; onDiscard: (id: string) => void;
  presales?: Presale[]; onTakePresale?: (p: Presale) => void; onCancelPresale?: (p: Presale) => void;
}

export function HeldSalesDialog({ open, onOpenChange, sales, onResume, onDiscard, presales = [], onTakePresale, onCancelPresale }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Vendas em espera</DialogTitle>
          <DialogDescription>Retome uma venda que ficou de lado. Se houver uma venda na tela, ela vai para a espera.</DialogDescription>
        </DialogHeader>
        {presales.length > 0 && (
          <div className="space-y-1">
            <p className="flex items-center gap-1 text-xs font-semibold"><Send className="h-3 w-3" /> Pré-vendas dos vendedores</p>
            <div className="divide-y rounded-md border border-primary/40" data-testid="presales">
              {presales.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-2 p-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{p.title}{p.contact_name ? ` · ${p.contact_name}` : ""}</p>
                    <p className="text-xs text-muted-foreground">{p.status === "taken" ? "Recebida por você, ainda não fechada · " : ""}{p.seller_name || "Vendedor"} · {format(new Date(p.created_at.replace(" ", "T")), "HH:mm")} · R$ {Number(p.total).toFixed(2)}</p>
                  </div>
                  <div className="flex shrink-0 gap-1">
                    <Button size="sm" onClick={() => onTakePresale?.(p)}><Play className="mr-1 h-3 w-3" /> Receber</Button>
                    <Button size="icon" variant="ghost" className="h-8 w-8" title="Apagar pré-venda" onClick={() => onCancelPresale?.(p)}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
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
