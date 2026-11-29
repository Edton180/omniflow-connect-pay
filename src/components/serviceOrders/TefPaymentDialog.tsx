/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Cobrança na maquininha: inicia a transação, acompanha até o fim e devolve
 * a transação aprovada para a forma de pagamento da venda. Ver docs/pdv/tef.md.
 */
import { useEffect, useRef, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, CreditCard, CheckCircle2, XCircle } from "lucide-react";
import { tef, runTefAcao, type TefAcao, type TefTerminal } from "./TefTerminalsDialog";

export interface TefTransaction {
  id: string;
  status: string;
  method: string;
  amount: number;
  installments: number;
  nsu: string | null;
  authorization_code: string | null;
  brand: string | null;
  card_last4: string | null;
  simulated: boolean;
  message: string | null;
  receipt_customer: string | null;
  receipt_merchant: string | null;
  /** Quando o resultado não vem pela nuvem: deeplink da maquininha ou chamada ao agente do caixa. */
  acao?: TefAcao | null;
}

const brl = (n: number) => Number(n || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const FINAL: Record<string, string> = {
  approved: "Aprovado",
  declined: "Recusado",
  cancelled: "Cancelado",
  undone: "Desfeito",
  error: "Erro",
  expired: "Sem resposta",
};

export function TefPaymentDialog({
  open, onOpenChange, tenantId, terminals, amount, method, installments, registerId, serviceOrderId, onApproved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  tenantId?: string | null;
  terminals: TefTerminal[];
  amount: number;
  /** Forma da maquininha: credit ou debit. */
  method: string;
  installments: number;
  registerId?: string | null;
  serviceOrderId?: string | null;
  onApproved: (tx: TefTransaction) => void;
}) {
  const usable = terminals.filter((t) => t.is_active && t.available && t.methods.includes(method));
  const [terminalId, setTerminalId] = useState<string>("");
  const [tx, setTx] = useState<TefTransaction | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const keyRef = useRef<string>("");
  const acaoRef = useRef<string>("");
  const pollRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) {
      if (pollRef.current) window.clearTimeout(pollRef.current);
      setTx(null);
      setError(null);
      setBusy(false);
      keyRef.current = "";
      acaoRef.current = "";
      return;
    }
    setTerminalId((id) => id || usable[0]?.id || "");
  }, [open]);

  // Enquanto a transação está pendente, consulta a cada 2 segundos.
  useEffect(() => {
    if (!open || !tx || tx.status !== "pending" || !tenantId) return;
    pollRef.current = window.setTimeout(async () => {
      try {
        const { transaction } = await tef({ action: "status", tenant_id: tenantId, id: tx.id });
        setTx(transaction);
        if (transaction.status === "approved") onApproved(transaction);
      } catch (e: any) {
        setError(e.message);
      }
    }, 2000);
    return () => {
      if (pollRef.current) window.clearTimeout(pollRef.current);
    };
  }, [open, tx, tenantId]);

  const start = async () => {
    if (!tenantId || !terminalId) return;
    setBusy(true);
    setError(null);
    // A chave de idempotência é a mesma em toda tentativa desta cobrança:
    // se a rede cair e o PDV repetir o pedido, a adquirente não cobra duas vezes.
    keyRef.current = keyRef.current || `${terminalId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    try {
      const { transaction } = await tef({
        action: "start", tenant_id: tenantId, terminal_id: terminalId,
        amount, method, installments, idempotency_key: keyRef.current,
        cash_register_id: registerId || undefined, service_order_id: serviceOrderId || undefined,
      });
      setTx(transaction);
      if (transaction.status === "approved") onApproved(transaction);
      else await handleAcao(transaction);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  // Deeplink da maquininha ou agente do caixa: a ação sai daqui, do navegador.
  const handleAcao = async (transaction: TefTransaction) => {
    if (!transaction.acao || acaoRef.current === transaction.id) return;
    acaoRef.current = transaction.id;
    try {
      const done = await runTefAcao(transaction.acao);
      if (done === "agente") {
        const { transaction: fresh } = await tef({ action: "status", tenant_id: tenantId, id: transaction.id });
        setTx(fresh);
        if (fresh.status === "approved") onApproved(fresh);
      }
    } catch (e: any) {
      setError(e.message);
    }
  };

  const cancelOnTerminal = async () => {
    if (!tenantId || !tx) return;
    setBusy(true);
    try {
      const { transaction } = await tef({ action: "undo", tenant_id: tenantId, id: tx.id, reason: "Cancelado pelo operador no PDV" });
      setTx(transaction);
      if (transaction.acao) {
        acaoRef.current = "";
        await handleAcao(transaction);
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const retry = () => {
    keyRef.current = "";
    acaoRef.current = "";
    setTx(null);
    setError(null);
  };

  const terminal = usable.find((t) => t.id === terminalId);

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o && tx?.status === "pending") return; onOpenChange(o); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><CreditCard className="h-5 w-5 text-primary" />Cobrar na maquininha</DialogTitle>
          <DialogDescription>
            {method === "debit" ? "Débito" : "Crédito"}{installments > 1 ? ` em ${installments}x` : ""} de <strong>{brl(amount)}</strong>
          </DialogDescription>
        </DialogHeader>

        {usable.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nenhuma maquininha ativa aceita {method === "debit" ? "débito" : "crédito"} nesta loja. Cadastre uma em <strong>Maquininhas do PDV</strong>.
          </p>
        ) : !tx ? (
          <div className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Maquininha</Label>
              <Select value={terminalId} onValueChange={setTerminalId}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {usable.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}{t.simulated ? " (simulada)" : ""}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            {terminal?.simulated && (
              <Badge variant="outline" className="border-amber-500 text-amber-600">Simulado — não movimenta dinheiro</Badge>
            )}
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button className="w-full" onClick={start} disabled={busy || !terminalId}>
              {busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Enviar para a maquininha
            </Button>
          </div>
        ) : tx.status === "pending" ? (
          <div className="space-y-3 text-center">
            <Loader2 className="h-10 w-10 animate-spin mx-auto text-primary" />
            <p className="font-semibold">Siga na maquininha</p>
            <p className="text-sm text-muted-foreground">{tx.message || "Peça ao cliente para passar o cartão."}</p>
            {tx.acao?.deeplink && (
              <Button variant="secondary" className="w-full" onClick={() => { acaoRef.current = ""; handleAcao(tx); }}>
                Abrir o aplicativo da maquininha
              </Button>
            )}
            {error && <p className="text-sm text-destructive">{error}</p>}
            <Button variant="outline" className="w-full" onClick={cancelOnTerminal} disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Cancelar na maquininha
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              {tx.status === "approved"
                ? <CheckCircle2 className="h-6 w-6 text-green-600" />
                : <XCircle className="h-6 w-6 text-destructive" />}
              <span className="font-semibold">{FINAL[tx.status] || tx.status}</span>
              {tx.simulated && <Badge variant="outline" className="border-amber-500 text-amber-600 text-[10px]">Simulado</Badge>}
            </div>
            {tx.message && <p className="text-sm text-muted-foreground">{tx.message}</p>}
            {tx.status === "approved" && (
              <div className="text-xs space-y-0.5 bg-muted/50 rounded p-2">
                <div>NSU: <strong>{tx.nsu}</strong></div>
                <div>Autorização: <strong>{tx.authorization_code}</strong></div>
                <div>Bandeira: {tx.brand}{tx.card_last4 ? ` ••••${tx.card_last4}` : ""}</div>
                <div>{tx.installments > 1 ? `${tx.installments}x de ${brl(tx.amount / tx.installments)}` : brl(tx.amount)}</div>
              </div>
            )}
            <div className="flex gap-2">
              {tx.status !== "approved" && <Button variant="outline" className="flex-1" onClick={retry}>Tentar de novo</Button>}
              <Button className="flex-1" onClick={() => onOpenChange(false)}>
                {tx.status === "approved" ? "Usar na venda" : "Fechar"}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
