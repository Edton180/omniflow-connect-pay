/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Pagamento necessário: aparece quando a assinatura da empresa vence sem pagamento.
 * O administrador da empresa paga aqui mesmo (gateway ou comprovante); os funcionários veem
 * um aviso para falar com o administrador. Os canais continuam conectados o tempo todo.
 */
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { AlertCircle, CheckCircle2, Clock, CreditCard, Loader2, LogOut, RefreshCw, Radio, UserRound } from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { InvoiceCheckoutDialog } from "@/components/payments/InvoiceCheckoutDialog";
import { clearSubscriptionCache } from "@/components/AuthGuard";

interface BillingInvoice {
  id: string;
  description: string | null;
  amount: number;
  currency: string;
  status: string;
  due_date: string;
  in_review: boolean;
  rejection_reason: string | null;
}

interface BillingPlan {
  id: string;
  name: string;
  price: number | string;
  currency: string;
  billing_period: string;
}

interface BillingStatus {
  blocked: boolean;
  partner_hold?: boolean;
  is_admin: boolean;
  tenant: { id: string; name: string; subscription_status: string | null; expiry_date: string | null } | null;
  plan: BillingPlan | null;
  plans: BillingPlan[];
  invoices: BillingInvoice[];
  admins: string[];
}

const money = (value: number | string, currency = "BRL") =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: currency || "BRL" }).format(Number(value) || 0);

const period = (p: string) => (["yearly", "annual", "anual"].includes(p) ? "ano" : "mês");

const date = (value: string | null) => (value ? format(new Date(value), "dd/MM/yyyy", { locale: ptBR }) : "-");

export default function PaymentRequired() {
  const navigate = useNavigate();
  const [status, setStatus] = useState<BillingStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [choosing, setChoosing] = useState(false);
  const [planId, setPlanId] = useState("");
  const [payInvoiceId, setPayInvoiceId] = useState<string | null>(null);

  const load = useCallback(async (body: Record<string, unknown> = {}) => {
    setLoading(true);
    try {
      const { data, error } = await db.functions.invoke("billing-status", { body });
      if (error) throw error;
      if (data?.success === false) throw new Error(data.error);
      if (!data?.blocked) {
        // Pago (ou nunca esteve vencida): volta ao sistema
        clearSubscriptionCache();
        navigate("/dashboard", { replace: true });
        return;
      }
      setStatus(data as BillingStatus);
    } catch (e: any) {
      toast.error(e?.message || "Erro ao carregar a situação da assinatura");
    } finally {
      setLoading(false);
    }
  }, [navigate]);

  useEffect(() => {
    load();
  }, [load]);

  const choosePlan = async () => {
    if (!planId) return;
    setChoosing(true);
    await load({ action: "choose-plan", plan_id: planId });
    setChoosing(false);
  };

  const handleLogout = async () => {
    await db.auth.signOut();
    navigate("/auth", { replace: true });
  };

  const onPaid = () => {
    clearSubscriptionCache();
    toast.success("Pagamento confirmado! Liberando o acesso...");
    setTimeout(() => load(), 1200);
  };

  const invoices = status?.invoices ?? [];
  const isAdmin = !!status?.is_admin;

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <Card className="max-w-2xl w-full border-destructive">
        <CardHeader>
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <AlertCircle className="h-8 w-8 shrink-0 text-destructive" />
              <div>
                <CardTitle className="text-2xl">Assinatura vencida</CardTitle>
                <p className="text-sm text-muted-foreground mt-1">
                  {status?.tenant?.name ? <strong>{status.tenant.name}</strong> : "A empresa"}
                  {status?.tenant?.expiry_date ? ` venceu em ${date(status.tenant.expiry_date)}.` : " está com a assinatura vencida."}{" "}
                  {isAdmin
                    ? "Pague a fatura abaixo para liberar o acesso de toda a equipe."
                    : "O acesso fica liberado assim que o pagamento for confirmado."}
                </p>
              </div>
            </div>
            <div className="flex gap-1">
              <Button variant="ghost" size="icon" onClick={() => load()} title="Atualizar" disabled={loading}>
                <RefreshCw className={`h-5 w-5 ${loading ? "animate-spin" : ""}`} />
              </Button>
              <Button variant="ghost" size="icon" onClick={handleLogout} title="Sair">
                <LogOut className="h-5 w-5" />
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <Alert>
            <Radio className="h-4 w-4" />
            <AlertTitle>Seus canais continuam conectados</AlertTitle>
            <AlertDescription>
              WhatsApp, Instagram, Telegram e os demais canais não foram desconectados e as mensagens dos clientes
              continuam chegando. Depois do pagamento, tudo volta exatamente como estava.
            </AlertDescription>
          </Alert>

          {loading && !status ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : status?.partner_hold ? (
            <Alert variant="destructive">
              <UserRound className="h-4 w-4" />
              <AlertTitle>Acesso suspenso pelo seu fornecedor</AlertTitle>
              <AlertDescription>
                A empresa que fornece o sistema para você precisa regularizar a conta dela com a plataforma. Fale com ela.
                Assim que ela regularizar, o acesso volta sozinho. É só atualizar esta página.
              </AlertDescription>
            </Alert>
          ) : !isAdmin ? (
            <Alert variant="destructive">
              <UserRound className="h-4 w-4" />
              <AlertTitle>Fale com o administrador da empresa</AlertTitle>
              <AlertDescription>
                Somente o administrador pode regularizar o pagamento
                {status?.admins?.length ? ` (${status.admins.join(", ")})` : ""}. Assim que ele pagar, é só atualizar esta página.
                {invoices.some((i) => i.in_review) && (
                  <span className="block mt-2">O comprovante de pagamento já foi enviado e está em análise.</span>
                )}
              </AlertDescription>
            </Alert>
          ) : invoices.length === 0 ? (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Não há fatura em aberto. Escolha o plano para gerar a fatura de renovação.
              </p>
              {status?.plans?.length ? (
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Select value={planId} onValueChange={setPlanId}>
                    <SelectTrigger className="sm:flex-1">
                      <SelectValue placeholder="Escolha o plano" />
                    </SelectTrigger>
                    <SelectContent>
                      {status.plans.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name} - {money(p.price, p.currency)}/{period(p.billing_period)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button onClick={choosePlan} disabled={!planId || choosing}>
                    {choosing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Gerar fatura
                  </Button>
                </div>
              ) : (
                <p className="text-sm">Nenhum plano disponível no momento. Entre em contato com o suporte.</p>
              )}
            </div>
          ) : (
            invoices.map((invoice) => (
              <Card key={invoice.id}>
                <CardContent className="pt-6 space-y-4">
                  <div className="flex justify-between items-start gap-3">
                    <div>
                      <p className="font-semibold">{invoice.description || "Fatura"}</p>
                      <p className="text-sm text-muted-foreground">Vencimento: {date(invoice.due_date)}</p>
                    </div>
                    {invoice.in_review ? (
                      <Badge variant="secondary"><Clock className="mr-1 h-3 w-3" />Em análise</Badge>
                    ) : (
                      <Badge variant="destructive">{invoice.status === "overdue" ? "Vencida" : "Pendente"}</Badge>
                    )}
                  </div>
                  {invoice.rejection_reason && (
                    <p className="text-sm text-destructive">Comprovante recusado: {invoice.rejection_reason}</p>
                  )}
                  <div className="flex flex-wrap justify-between items-center gap-3">
                    <p className="text-2xl font-bold">{money(invoice.amount, invoice.currency)}</p>
                    {invoice.in_review ? (
                      <p className="flex items-center text-sm text-muted-foreground">
                        <CheckCircle2 className="mr-1 h-4 w-4 text-primary" />
                        Comprovante enviado. O acesso é liberado assim que for aprovado.
                      </p>
                    ) : (
                      <Button onClick={() => setPayInvoiceId(invoice.id)}>
                        <CreditCard className="mr-2 h-4 w-4" />
                        Pagar agora
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </CardContent>
      </Card>

      <InvoiceCheckoutDialog
        invoiceId={payInvoiceId}
        open={!!payInvoiceId}
        onOpenChange={(o) => !o && setPayInvoiceId(null)}
        onPaid={onPaid}
      />
    </div>
  );
}
