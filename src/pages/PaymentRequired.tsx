import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { AlertCircle, CreditCard, Loader2, LogOut } from "lucide-react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { InvoiceCheckoutDialog } from "@/components/payments/InvoiceCheckoutDialog";

export default function PaymentRequired() {
  const navigate = useNavigate();
  const [invoices, setInvoices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [payInvoiceId, setPayInvoiceId] = useState<string | null>(null);

  useEffect(() => {
    loadInvoices();
  }, []);

  const loadInvoices = async () => {
    try {
      const { data: { user } } = await db.auth.getUser();
      if (!user) return;

      const { data: userRole } = await db
        .from("user_roles")
        .select("tenant_id")
        .eq("user_id", user.id)
        .not("tenant_id", "is", null)
        .limit(1)
        .maybeSingle();

      if (!userRole?.tenant_id) return;

      const { data, error } = await db
        .from("invoices")
        .select("*")
        .eq("tenant_id", userRole.tenant_id)
        .in("status", ["pending", "overdue"])
        .order("due_date", { ascending: true });

      if (error) throw error;
      setInvoices(data || []);
    } catch (error) {
      console.error("Error loading invoices:", error);
      toast.error("Erro ao carregar faturas");
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    try {
      await db.auth.signOut();
      navigate("/auth");
    } catch (error) {
      console.error("Error logging out:", error);
      toast.error("Erro ao fazer logout");
    }
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-4">
      <Card className="max-w-2xl w-full border-destructive">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <AlertCircle className="h-8 w-8 text-destructive" />
              <div>
                <CardTitle className="text-2xl">Pagamento Necessário</CardTitle>
                <p className="text-sm text-muted-foreground mt-1">
                  Sua assinatura está vencida. Pague as faturas pendentes para restaurar o acesso.
                </p>
              </div>
            </div>
            <Button variant="ghost" size="icon" onClick={handleLogout} title="Sair">
              <LogOut className="h-5 w-5" />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {loading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : invoices.length === 0 ? (
            <p className="text-center text-muted-foreground py-8">
              Nenhuma fatura pendente encontrada. Aguarde processamento.
            </p>
          ) : (
            invoices.map((invoice) => (
              <Card key={invoice.id}>
                <CardContent className="pt-6">
                  <div className="flex justify-between items-start mb-4">
                    <div>
                      <p className="font-semibold">{invoice.description}</p>
                      <p className="text-sm text-muted-foreground">
                        Vencimento: {format(new Date(invoice.due_date), "dd/MM/yyyy", { locale: ptBR })}
                      </p>
                    </div>
                    <Badge variant="destructive">
                      {invoice.status === "overdue" ? "Vencida" : "Pendente"}
                    </Badge>
                  </div>
                  <div className="flex justify-between items-center">
                    <p className="text-2xl font-bold">
                      {new Intl.NumberFormat("pt-BR", {
                        style: "currency",
                        currency: invoice.currency,
                      }).format(parseFloat(invoice.amount))}
                    </p>
                    <Button
                      onClick={() => setPayInvoiceId(invoice.id)}
                    >
                      <CreditCard className="mr-2 h-4 w-4" />
                      Pagar agora
                    </Button>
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
        onPaid={() => setTimeout(() => navigate("/"), 1500)}
      />
    </div>
  );
}
