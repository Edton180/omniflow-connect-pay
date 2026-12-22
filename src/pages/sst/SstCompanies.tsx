/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho › Empresas atendidas: lista, busca e cadastro.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusBadge } from "@/components/common/StatusBadge";
import { CompanyDialog } from "@/components/sst/CompanyDialog";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { Building2, Loader2, Plus } from "lucide-react";
import { formatDoc, type SstCompany } from "@/lib/sst";

export default function SstCompanies() {
  const { effectiveTenantId } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState<SstCompany[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [view, setView] = useState<"active" | "inactive">("active");
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    if (!effectiveTenantId) return;
    setLoading(true);
    const [{ data, error }, { data: emp }] = await Promise.all([
      db.from("sst_companies").select("*").eq("tenant_id", effectiveTenantId).order("name"),
      db.from("sst_employees").select("company_id").eq("tenant_id", effectiveTenantId).neq("status", "dismissed"),
    ]);
    if (error) toast.error(error.message);
    setItems((data as SstCompany[]) || []);
    const c: Record<string, number> = {};
    for (const e of (emp as any[]) || []) c[e.company_id] = (c[e.company_id] || 0) + 1;
    setCounts(c);
    setLoading(false);
  }, [effectiveTenantId]);

  useEffect(() => { load(); }, [load]);

  const visible = useMemo(() => {
    const term = q.trim().toLowerCase();
    const digits = term.replace(/\D/g, "");
    return items.filter((c) => (view === "active" ? c.is_active : !c.is_active)
      && (!term || [c.name, c.trade_name, c.city].some((v) => v?.toLowerCase().includes(term)) || (digits && c.document.includes(digits))));
  }, [items, q, view]);

  return (
    <AppLayout>
      <div className="p-4 md:p-8 space-y-6 max-w-6xl mx-auto">
        <PageHeader icon={Building2} title="Empresas atendidas" description="Empresas cuja Segurança e Saúde do Trabalho você gerencia."
          actions={<Button onClick={() => setCreating(true)}><Plus className="h-4 w-4 mr-2" />Nova empresa</Button>} />
        <div className="flex flex-wrap items-center gap-3">
          <Tabs value={view} onValueChange={(v) => setView(v as any)}>
            <TabsList><TabsTrigger value="active">Ativas</TabsTrigger><TabsTrigger value="inactive">Inativas</TabsTrigger></TabsList>
          </Tabs>
          <Input className="max-w-xs" placeholder="Buscar por nome, CNPJ ou cidade" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {loading ? (
          <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" /></div>
        ) : visible.length === 0 ? (
          <Card><CardContent className="py-16 text-center text-muted-foreground">
            {items.length === 0 ? "Nenhuma empresa cadastrada. Comece em \"Nova empresa\"." : "Nenhuma empresa encontrada."}
          </CardContent></Card>
        ) : (
          <Card><CardContent className="p-0">
            <Table>
              <TableHeader><TableRow><TableHead>Empresa</TableHead><TableHead>Documento</TableHead><TableHead className="hidden md:table-cell">Cidade</TableHead><TableHead className="hidden sm:table-cell">Grau de risco</TableHead><TableHead className="text-right">Funcionários</TableHead><TableHead /></TableRow></TableHeader>
              <TableBody>
                {visible.map((c) => (
                  <TableRow key={c.id} className="cursor-pointer" onClick={() => navigate(`/sst/empresas/${c.id}`)}>
                    <TableCell><Link to={`/sst/empresas/${c.id}`} className="font-medium hover:underline" onClick={(e) => e.stopPropagation()}>{c.trade_name || c.name}</Link>{c.trade_name && <p className="text-xs text-muted-foreground">{c.name}</p>}</TableCell>
                    <TableCell className="whitespace-nowrap">{formatDoc(c.document, c.doc_type)}</TableCell>
                    <TableCell className="hidden md:table-cell">{c.city ? `${c.city}${c.state ? "/" + c.state : ""}` : "—"}</TableCell>
                    <TableCell className="hidden sm:table-cell">{c.risk_grade ? `Grau ${c.risk_grade}` : "—"}</TableCell>
                    <TableCell className="text-right">{counts[c.id] || 0}</TableCell>
                    <TableCell>{!c.is_active && <StatusBadge status="inactive" label="Inativa" />}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent></Card>
        )}
      </div>
      <CompanyDialog open={creating} onOpenChange={setCreating} company={null} onSaved={(id) => id ? navigate(`/sst/empresas/${id}`) : load()} />
    </AppLayout>
  );
}
