/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Aprovação de desconto pelo gerente: o operador pede (desconto acima do limite dele),
 * o gerente aprova no PDV ou pelo link que chega no WhatsApp, e a venda fecha sozinha.
 */
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/db";
import { format } from "date-fns";
import { Check, Loader2, ShieldCheck, X } from "lucide-react";

export interface DiscountApprovalRow {
  id: string; requester_name: string; gross: number; amount: number; percent: number; note: string | null;
  status: "pending" | "approved" | "rejected" | "used" | "replaced"; decided_name: string | null; created_at: string; notified?: number;
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.functions.invoke("pdv", { body });
  if (error) throw new Error(error.message);
  return data as T;
}

const brl = (v: number) => `R$ ${Number(v).toFixed(2).replace(".", ",")}`;

interface RequestProps {
  open: boolean; onOpenChange: (o: boolean) => void; tenantId: string | null;
  items: { product_id?: string | null; quantity: number; unit_price: number; discount?: number }[]; discount: number;
  /** Cliente da venda: a tabela de preço dele vale na conta do desconto. */
  contactId?: string | null;
  /** Chamado quando o gerente aprova: a venda é gravada de novo com a aprovação. */
  onApproved: (approvalId: string) => void;
}

/** Operador: pede a aprovação e espera a resposta do gerente. */
export function DiscountRequestDialog({ open, onOpenChange, tenantId, items, discount, contactId, onApproved }: RequestProps) {
  const { toast } = useToast();
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [request, setRequest] = useState<DiscountApprovalRow | null>(null);
  const done = useRef({ onApproved, onOpenChange });
  done.current = { onApproved, onOpenChange };

  useEffect(() => { if (open) { setRequest(null); setNote(""); } }, [open]);

  // Confere a resposta a cada 4 segundos enquanto a janela está aberta
  useEffect(() => {
    if (!open || !request || request.status !== "pending") return;
    const timer = setInterval(async () => {
      try {
        const r = await call<{ approval: DiscountApprovalRow }>({ action: "discount_approval", tenant_id: tenantId, id: request.id });
        if (r.approval.status === "pending") return;
        setRequest(r.approval);
        if (r.approval.status === "approved") { done.current.onOpenChange(false); done.current.onApproved(r.approval.id); }
      } catch { /* tenta de novo */ }
    }, 4000);
    return () => clearInterval(timer);
  }, [open, request, tenantId]);

  const ask = async () => {
    setSending(true);
    try {
      const r = await call<{ approval: DiscountApprovalRow }>({
        action: "discount_request", tenant_id: tenantId, discount, note, contact_id: contactId || null,
        items: items.map((i) => ({ product_id: i.product_id, quantity: i.quantity, unit_price: i.unit_price, discount: i.discount || 0 })),
      });
      setRequest(r.approval);
    } catch (e: any) {
      toast({ title: "Erro", description: e.message, variant: "destructive" });
    } finally { setSending(false); }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><ShieldCheck className="h-5 w-5" /> Aprovação do gerente</DialogTitle>
          <DialogDescription>O desconto passou do seu limite. Peça a aprovação: o gerente responde no PDV ou pelo link no WhatsApp, e a venda fecha sozinha.</DialogDescription>
        </DialogHeader>
        {!request ? (
          <div className="space-y-3">
            <div className="space-y-1"><Label className="text-xs">Motivo (opcional)</Label>
              <Input maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: cliente antigo, peça com defeito" autoFocus /></div>
            <Button className="w-full" onClick={ask} disabled={sending}>{sending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Pedir aprovação</Button>
          </div>
        ) : request.status === "pending" ? (
          <div className="space-y-2 py-2 text-center" data-testid="discount-waiting">
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" />
            <p className="text-sm font-medium">Esperando o gerente: desconto de {brl(request.amount)} ({request.percent.toFixed(1).replace(".", ",")}%)</p>
            <p className="text-xs text-muted-foreground">
              {request.notified ? `Aviso enviado pelo WhatsApp a ${request.notified} gerente(s).` : "O gerente vê o pedido no PDV, em \"Descontos para aprovar\"."} Vale por 30 minutos depois de aprovado.
            </p>
          </div>
        ) : (
          <div className="space-y-3 py-2 text-center">
            <p className="text-sm font-medium text-destructive">{request.decided_name || "O gerente"} recusou o desconto.</p>
            <Button variant="outline" onClick={() => setRequest(null)}>Pedir de novo</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Gerente: pedidos de desconto esperando resposta (o PDV confere a cada 20 segundos). */
export function useDiscountApprovals(tenantId: string | null) {
  return useQuery({
    queryKey: ["pdv_discount_pending", tenantId],
    queryFn: () => call<{ approvals: DiscountApprovalRow[]; can_approve: boolean }>({ action: "discount_pending", tenant_id: tenantId }),
    enabled: !!tenantId,
    refetchInterval: (q) => (q.state.data?.can_approve ? 20000 : false),
  });
}

export function DiscountApprovalsDialog({ open, onOpenChange, tenantId, approvals }: { open: boolean; onOpenChange: (o: boolean) => void; tenantId: string | null; approvals: DiscountApprovalRow[] }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);

  const decide = async (id: string, approve: boolean) => {
    setBusy(id);
    try {
      await call({ action: "discount_decide", tenant_id: tenantId, id, approve });
      toast({ title: approve ? "Desconto aprovado" : "Desconto recusado" });
    } catch (e: any) {
      toast({ title: "Erro", description: e.message, variant: "destructive" });
    } finally {
      setBusy(null);
      queryClient.invalidateQueries({ queryKey: ["pdv_discount_pending"] });
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><ShieldCheck className="h-5 w-5" /> Descontos para aprovar</DialogTitle>
          <DialogDescription>Pedidos dos operadores que passaram do limite de desconto. A aprovação vale uma vez, por 30 minutos.</DialogDescription>
        </DialogHeader>
        {approvals.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Nenhum pedido esperando.</p>
        ) : (
          <div className="divide-y rounded-md border">
            {approvals.map((a) => (
              <div key={a.id} className="flex items-center justify-between gap-2 p-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{a.requester_name}: {brl(a.amount)} ({a.percent.toFixed(1).replace(".", ",")}%)</p>
                  <p className="truncate text-xs text-muted-foreground">Venda de {brl(a.gross)} · {format(new Date(a.created_at.replace(" ", "T")), "HH:mm")}{a.note ? ` · ${a.note}` : ""}</p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button size="sm" disabled={busy === a.id} onClick={() => decide(a.id, true)}><Check className="mr-1 h-3 w-3" /> Aprovar</Button>
                  <Button size="icon" variant="ghost" className="h-8 w-8" title="Recusar" disabled={busy === a.id} onClick={() => decide(a.id, false)}><X className="h-4 w-4" /></Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
