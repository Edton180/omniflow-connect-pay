/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

// Revenda, etapa 3: carteira pré-paga do parceiro (modo "meu gateway").
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { InvoiceCheckoutDialog } from "@/components/payments/InvoiceCheckoutDialog";
import { toast } from "sonner";
import { AlertTriangle, Loader2, Wallet } from "lucide-react";
import { money, partnerCall } from "./PartnerBilling";

type Entry = { id: string; kind: "topup" | "fee" | "adjustment"; amount: number; balance_after: number; description: string | null; created_at: string };
type WalletData = {
  applies: boolean; balance: number; fee_percent: number; low: boolean; empty: boolean; grace_ends_at: string | null;
  suspended_clients: number; min_topup: number; pending_topup: { id: string; amount: number } | null; entries: Entry[];
};

const KIND: Record<Entry["kind"], string> = { topup: "Recarga", fee: "Taxa", adjustment: "Ajuste" };

export function PartnerWalletTab({ partnerId }: { partnerId: string }) {
  const queryClient = useQueryClient();
  const { isSuperAdmin } = useAuth();
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [checkout, setCheckout] = useState<string | null>(null);
  const [adjust, setAdjust] = useState({ amount: "", reason: "" });
  const { data, isLoading } = useQuery({
    queryKey: ["partner-wallet", partnerId],
    queryFn: () => partnerCall<WalletData>({ action: "wallet", tenant_id: partnerId }),
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["partner-wallet"] });

  const topup = async () => {
    setBusy(true);
    try {
      const res = await partnerCall<{ invoice_id: string }>({ action: "wallet_topup", tenant_id: partnerId, amount: Number(amount) });
      setCheckout(res.invoice_id);
      refresh();
    } catch (e) {
      toast.error("Não deu certo", { description: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const saveAdjust = async () => {
    setBusy(true);
    try {
      await partnerCall({ action: "wallet_adjust", tenant_id: partnerId, amount: Number(adjust.amount), reason: adjust.reason });
      toast.success("Saldo ajustado.");
      setAdjust({ amount: "", reason: "" });
      refresh();
    } catch (e) {
      toast.error("Não deu certo", { description: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  if (isLoading || !data) return <Skeleton className="h-40 w-full" />;

  return (
    <div className="space-y-4">
      {!data.applies && (
        <Alert>
          <Wallet className="h-4 w-4" />
          <AlertTitle>Carteira não usada agora</AlertTitle>
          <AlertDescription>
            A carteira só é usada quando os clientes pagam no seu gateway e a plataforma cobra uma taxa. Na divisão automática a taxa já sai na hora de cada pagamento.
          </AlertDescription>
        </Alert>
      )}
      {data.empty && (
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>Carteira sem saldo</AlertTitle>
          <AlertDescription>
            Você não pode criar clientes novos até recarregar.
            {data.suspended_clients > 0
              ? ` ${data.suspended_clients} cliente(s) estão suspensos e voltam sozinhos com a recarga.`
              : data.grace_ends_at && ` Se não recarregar até ${new Date(data.grace_ends_at).toLocaleDateString("pt-BR")}, os seus clientes serão suspensos.`}
          </AlertDescription>
        </Alert>
      )}
      {data.low && !data.empty && (
        <Alert>
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>Saldo baixo</AlertTitle>
          <AlertDescription>Recarregue para não ficar sem saldo.</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Saldo da carteira</CardDescription>
            <CardTitle className={`text-3xl ${data.balance <= 0 ? "text-destructive" : ""}`}>{money(data.balance)}</CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            A cada fatura paga pelos seus clientes, sai {data.fee_percent.toLocaleString("pt-BR")}% deste saldo (taxa da plataforma).
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-lg">Recarregar</CardTitle>
            <CardDescription>Pague com Pix, boleto ou cartão. O saldo entra assim que o pagamento é confirmado.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex gap-2">
              <Input type="number" min={data.min_topup} step="0.01" placeholder={`Mínimo ${money(data.min_topup)}`} value={amount} onChange={(e) => setAmount(e.target.value)} />
              <Button onClick={topup} disabled={busy || !amount}>{busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />} Recarregar</Button>
            </div>
            {data.pending_topup && (
              <Button variant="link" className="px-0" onClick={() => setCheckout(data.pending_topup!.id)}>
                Pagar a recarga em aberto de {money(data.pending_topup.amount)}
              </Button>
            )}
          </CardContent>
        </Card>
      </div>

      {isSuperAdmin && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-lg">Ajuste manual (administrador do sistema)</CardTitle>
            <CardDescription>Valor positivo credita, negativo debita. O motivo aparece no extrato do parceiro.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-[160px_1fr_auto] items-end">
            <div className="space-y-1"><Label>Valor (R$)</Label><Input type="number" step="0.01" value={adjust.amount} onChange={(e) => setAdjust({ ...adjust, amount: e.target.value })} /></div>
            <div className="space-y-1"><Label>Motivo</Label><Input value={adjust.reason} onChange={(e) => setAdjust({ ...adjust, reason: e.target.value })} /></div>
            <Button onClick={saveAdjust} disabled={busy || !adjust.amount || !adjust.reason.trim()}>Lançar</Button>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-lg">Extrato</CardTitle></CardHeader>
        <CardContent>
          {data.entries.length === 0 ? (
            <p className="text-sm text-muted-foreground py-6 text-center">Nenhum lançamento ainda.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow><TableHead>Data</TableHead><TableHead>Tipo</TableHead><TableHead>Descrição</TableHead><TableHead className="text-right">Valor</TableHead><TableHead className="text-right">Saldo</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {data.entries.map((e) => (
                  <TableRow key={e.id}>
                    <TableCell>{new Date(e.created_at).toLocaleString("pt-BR")}</TableCell>
                    <TableCell><Badge variant={e.amount < 0 ? "secondary" : "default"}>{KIND[e.kind]}</Badge></TableCell>
                    <TableCell>{e.description}</TableCell>
                    <TableCell className={`text-right ${e.amount < 0 ? "text-destructive" : ""}`}>{money(e.amount)}</TableCell>
                    <TableCell className="text-right">{money(e.balance_after)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <InvoiceCheckoutDialog invoiceId={checkout} open={!!checkout} onOpenChange={(o) => !o && setCheckout(null)} onPaid={refresh} />
    </div>
  );
}
