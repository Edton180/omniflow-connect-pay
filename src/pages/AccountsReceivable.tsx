import { useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { Search, Loader2, DollarSign, CheckCircle, Clock, AlertTriangle, Calendar } from "lucide-react";
import { format } from "date-fns";

export default function AccountsReceivable() {
  const { toast } = useToast();
  const { tenantId } = useTenantAccess();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [payDialog, setPayDialog] = useState<any>(null);
  const [paymentMethod, setPaymentMethod] = useState("cash");

  const { data: receivables = [], isLoading } = useQuery({
    queryKey: ["accounts_receivable", tenantId, statusFilter],
    queryFn: async () => {
      if (!tenantId) return [];
      let q = supabase.from("accounts_receivable").select("*, contacts(name, phone)").eq("tenant_id", tenantId).order("due_date", { ascending: true });
      if (statusFilter !== "all") q = q.eq("status", statusFilter);
      const { data, error } = await q;
      if (error) throw error;
      return data || [];
    },
    enabled: !!tenantId,
  });

  const markPaidMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("accounts_receivable").update({
        status: "paid", paid_at: new Date().toISOString(), payment_method: paymentMethod,
      }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Parcela marcada como paga!" });
      queryClient.invalidateQueries({ queryKey: ["accounts_receivable"] });
      setPayDialog(null);
    },
    onError: (err: any) => toast({ title: "Erro", description: err.message, variant: "destructive" }),
  });

  const filtered = receivables.filter((r: any) =>
    !search || r.contacts?.name?.toLowerCase().includes(search.toLowerCase()) || r.notes?.toLowerCase().includes(search.toLowerCase())
  );

  const totalPending = filtered.filter((r: any) => r.status === "pending").reduce((s: number, r: any) => s + Number(r.amount), 0);
  const totalOverdue = filtered.filter((r: any) => r.status === "overdue" || (r.status === "pending" && new Date(r.due_date) < new Date())).reduce((s: number, r: any) => s + Number(r.amount), 0);
  const totalPaid = filtered.filter((r: any) => r.status === "paid").reduce((s: number, r: any) => s + Number(r.amount), 0);

  return (
    <AppLayout>
      <div className="p-4 md:p-6 space-y-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2"><DollarSign className="h-6 w-6 text-primary" /> Contas a Receber</h1>
            <p className="text-muted-foreground text-sm">Carnê e crediário — parcelas dos clientes</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card><CardContent className="p-4 text-center"><Clock className="h-5 w-5 text-orange-500 mx-auto mb-1" /><div className="text-2xl font-bold">R$ {totalPending.toFixed(2)}</div><div className="text-xs text-muted-foreground">Pendentes</div></CardContent></Card>
          <Card><CardContent className="p-4 text-center"><AlertTriangle className="h-5 w-5 text-destructive mx-auto mb-1" /><div className="text-2xl font-bold text-destructive">R$ {totalOverdue.toFixed(2)}</div><div className="text-xs text-muted-foreground">Vencidas</div></CardContent></Card>
          <Card><CardContent className="p-4 text-center"><CheckCircle className="h-5 w-5 text-green-600 mx-auto mb-1" /><div className="text-2xl font-bold text-green-600">R$ {totalPaid.toFixed(2)}</div><div className="text-xs text-muted-foreground">Pagas</div></CardContent></Card>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input placeholder="Buscar por cliente..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-[180px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos</SelectItem>
              <SelectItem value="pending">Pendentes</SelectItem>
              <SelectItem value="paid">Pagas</SelectItem>
              <SelectItem value="overdue">Vencidas</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin" /></div>
        ) : filtered.length === 0 ? (
          <Card><CardContent className="p-12 text-center text-muted-foreground">Nenhuma conta a receber encontrada.</CardContent></Card>
        ) : (
          <div className="space-y-2">
            {filtered.map((r: any) => {
              const isOverdue = r.status === "pending" && new Date(r.due_date) < new Date();
              return (
                <Card key={r.id} className={`${isOverdue ? "border-destructive/50" : ""}`}>
                  <CardContent className="p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                    <div className="flex-1">
                      <div className="font-semibold">{r.contacts?.name || "Cliente não identificado"}</div>
                      <div className="text-sm text-muted-foreground flex items-center gap-2 flex-wrap">
                        <span>Parcela {r.installment_number}/{r.total_installments}</span>
                        <span>•</span>
                        <span className="flex items-center gap-1"><Calendar className="h-3 w-3" /> Venc: {format(new Date(r.due_date), "dd/MM/yyyy")}</span>
                        {r.notes && <><span>•</span><span>{r.notes}</span></>}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-lg font-bold">R$ {Number(r.amount).toFixed(2)}</span>
                      {r.status === "paid" ? (
                        <Badge className="bg-green-600 text-white">Paga</Badge>
                      ) : isOverdue ? (
                        <Badge variant="destructive">Vencida</Badge>
                      ) : (
                        <Badge variant="outline" className="text-orange-600 border-orange-500">Pendente</Badge>
                      )}
                      {r.status !== "paid" && (
                        <Button size="sm" onClick={() => setPayDialog(r)}>
                          <CheckCircle className="h-4 w-4 mr-1" /> Baixar
                        </Button>
                      )}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      <Dialog open={!!payDialog} onOpenChange={() => setPayDialog(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Confirmar Pagamento</DialogTitle>
            <DialogDescription>
              {payDialog?.contacts?.name} — Parcela {payDialog?.installment_number}/{payDialog?.total_installments} — R$ {Number(payDialog?.amount || 0).toFixed(2)}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Select value={paymentMethod} onValueChange={setPaymentMethod}>
              <SelectTrigger><SelectValue placeholder="Forma de pagamento" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="cash">Dinheiro</SelectItem>
                <SelectItem value="pix">PIX</SelectItem>
                <SelectItem value="credit_card">Cartão Crédito</SelectItem>
                <SelectItem value="debit_card">Cartão Débito</SelectItem>
                <SelectItem value="transfer">Transferência</SelectItem>
              </SelectContent>
            </Select>
            <Button className="w-full" onClick={() => markPaidMutation.mutate(payDialog.id)} disabled={markPaidMutation.isPending}>
              {markPaidMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Confirmar Pagamento
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
