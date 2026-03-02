import { useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { TenantSelector } from "@/components/common/TenantSelector";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { ClipboardList, Loader2, Search } from "lucide-react";
import { format } from "date-fns";

export default function SuperAdminServiceOrders() {
  const { tenantId, setSelectedTenantId, tenants } = useTenantAccess();
  const [search, setSearch] = useState("");

  const { data: orders = [], isLoading } = useQuery({
    queryKey: ["admin_service_orders", tenantId],
    queryFn: async () => {
      let q = supabase.from("service_orders").select("*, contacts(name), tenants(name)").order("created_at", { ascending: false }).limit(100);
      if (tenantId) q = q.eq("tenant_id", tenantId);
      const { data, error } = await q;
      if (error) throw error;
      return data || [];
    },
  });

  const filtered = orders.filter((o: any) => !search || o.title?.toLowerCase().includes(search.toLowerCase()) || o.contacts?.name?.toLowerCase().includes(search.toLowerCase()));

  return (
    <AppLayout>
      <div className="p-4 md:p-6 space-y-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <h1 className="text-2xl font-bold flex items-center gap-2"><ClipboardList className="h-6 w-6 text-primary" /> Todas as Ordens de Serviço</h1>
          <TenantSelector tenants={tenants || []} selectedTenantId={tenantId} onSelect={setSelectedTenantId} />
        </div>
        <div className="relative max-w-md"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" /><Input placeholder="Buscar OS..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" /></div>
        {isLoading ? <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin" /></div> : (
          <Card>
            <CardHeader><CardTitle>{filtered.length} ordens encontradas</CardTitle></CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="border-b text-left"><th className="p-2">Nº</th><th className="p-2">Título</th><th className="p-2">Empresa</th><th className="p-2">Cliente</th><th className="p-2 text-right">Valor</th><th className="p-2">Status</th><th className="p-2">Data</th></tr></thead>
                  <tbody>
                    {filtered.map((o: any) => (
                      <tr key={o.id} className="border-b hover:bg-muted/50">
                        <td className="p-2 font-mono">#{o.order_number}</td>
                        <td className="p-2">{o.title}</td>
                        <td className="p-2"><Badge variant="outline" className="text-xs">{o.tenants?.name || "-"}</Badge></td>
                        <td className="p-2">{o.contacts?.name || "-"}</td>
                        <td className="p-2 text-right font-medium">R$ {Number(o.total_value).toFixed(2)}</td>
                        <td className="p-2"><Badge variant="secondary">{o.status}</Badge></td>
                        <td className="p-2 text-xs">{format(new Date(o.created_at), "dd/MM/yyyy")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </AppLayout>
  );
}
