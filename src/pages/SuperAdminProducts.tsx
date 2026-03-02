import { useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { TenantSelector } from "@/components/common/TenantSelector";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { Package, Loader2, Search } from "lucide-react";

export default function SuperAdminProducts() {
  const { tenantId, setSelectedTenantId, tenants } = useTenantAccess();
  const [search, setSearch] = useState("");

  const { data: products = [], isLoading } = useQuery({
    queryKey: ["admin_products", tenantId],
    queryFn: async () => {
      let q = supabase.from("products").select("*, tenants(name)").order("name").limit(200);
      if (tenantId) q = q.eq("tenant_id", tenantId);
      const { data, error } = await q;
      if (error) throw error;
      return data || [];
    },
  });

  const filtered = products.filter((p: any) => !search || p.name?.toLowerCase().includes(search.toLowerCase()) || p.sku?.toLowerCase().includes(search.toLowerCase()));

  return (
    <AppLayout>
      <div className="p-4 md:p-6 space-y-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <h1 className="text-2xl font-bold flex items-center gap-2"><Package className="h-6 w-6 text-primary" /> Todos os Produtos</h1>
          <TenantSelector tenants={tenants || []} selectedTenantId={tenantId} onSelect={setSelectedTenantId} />
        </div>
        <div className="relative max-w-md"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" /><Input placeholder="Buscar produto..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" /></div>
        {isLoading ? <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin" /></div> : (
          <Card>
            <CardHeader><CardTitle>{filtered.length} produtos</CardTitle></CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="border-b text-left"><th className="p-2">Nome</th><th className="p-2">SKU</th><th className="p-2">Empresa</th><th className="p-2 text-right">Preço</th><th className="p-2 text-right">Estoque</th><th className="p-2">Status</th></tr></thead>
                  <tbody>
                    {filtered.map((p: any) => (
                      <tr key={p.id} className="border-b hover:bg-muted/50">
                        <td className="p-2 font-medium">{p.name}</td>
                        <td className="p-2 font-mono text-xs">{p.sku || "-"}</td>
                        <td className="p-2"><Badge variant="outline" className="text-xs">{p.tenants?.name || "-"}</Badge></td>
                        <td className="p-2 text-right">R$ {Number(p.unit_price).toFixed(2)}</td>
                        <td className="p-2 text-right">{p.stock_quantity || 0}</td>
                        <td className="p-2"><Badge variant={p.is_active ? "default" : "secondary"}>{p.is_active ? "Ativo" : "Inativo"}</Badge></td>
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
