import { useState } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CreditCard, Package, History, Receipt, Send } from "lucide-react";
import { PaymentGatewayList } from "@/components/payments/PaymentGatewayList";
import { PlansList } from "@/components/plans/PlansList";
import { AppLayout } from "@/components/layout/AppLayout";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/hooks/useLanguage";
import { InvoiceBilling } from "@/components/payments/InvoiceBilling";

export default function Payments() {
  const navigate = useNavigate();
  const { t } = useLanguage();

  return (
    <AppLayout>
      <div className="p-4 md:p-8">
        <div className="mb-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl md:text-3xl font-bold mb-1">Pagamentos</h1>
            <p className="text-muted-foreground text-sm">Gerencie gateways, planos e cobranças via WhatsApp</p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => navigate("/invoices")}>
              <Receipt className="h-4 w-4 mr-2" />
              Faturas
            </Button>
            <Button size="sm" onClick={() => navigate("/transactions")}>
              <History className="h-4 w-4 mr-2" />
              Histórico
            </Button>
          </div>
        </div>

        <Tabs defaultValue="gateways" className="space-y-6">
          <TabsList className="grid grid-cols-3 w-full max-w-lg">
            <TabsTrigger value="gateways" className="gap-2">
              <CreditCard className="h-4 w-4" />
              <span className="hidden sm:inline">Gateways</span>
            </TabsTrigger>
            <TabsTrigger value="plans" className="gap-2">
              <Package className="h-4 w-4" />
              <span className="hidden sm:inline">Planos</span>
            </TabsTrigger>
            <TabsTrigger value="billing" className="gap-2">
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">Cobranças</span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="gateways" className="space-y-4">
            <PaymentGatewayList />
          </TabsContent>

          <TabsContent value="plans" className="space-y-4">
            <PlansList />
          </TabsContent>

          <TabsContent value="billing" className="space-y-4">
            <InvoiceBilling />
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}
