/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Lista de funcionários das empresas atendidas, com busca, filtros, cadastro e importação.
 * Usada na tela Funcionários (todas as empresas) e na aba Funcionários de uma empresa.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmployeeDialog } from "@/components/sst/EmployeeDialog";
import { ImportEmployeesDialog } from "@/components/sst/ImportEmployeesDialog";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { BookHeart, FileBadge, FileUp, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { EmployeeRecord } from "@/components/sst/EmployeeRecord";
import { printPpp } from "@/lib/sst-leaves";
import { EMPLOYEE_STATUS, fmtDate, formatDoc, type EmployeeStatus, type SstEmployee } from "@/lib/sst";

type Row = SstEmployee & { sector?: { name: string } | null; role?: { name: string } | null; company?: { name: string; trade_name: string | null } | null };
const ALL = "__all";

export function EmployeeTable({ companyId }: { companyId?: string }) {
  const { effectiveTenantId } = useAuth();
  const [rows, setRows] = useState<Row[]>([]);
  const [record, setRecord] = useState<string | null>(null);
  const [companies, setCompanies] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<EmployeeStatus | "all">("active");
  const [company, setCompany] = useState<string>(companyId || ALL);
  const [editing, setEditing] = useState<SstEmployee | null>(null);
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);

  const load = useCallback(async () => {
    if (!effectiveTenantId) return;
    setLoading(true);
    let query = db.from("sst_employees").select("*, sector:sst_sectors(name), role:sst_roles(name), company:sst_companies(name, trade_name)")
      .eq("tenant_id", effectiveTenantId).order("name").limit(2000);
    if (company !== ALL) query = query.eq("company_id", company);
    if (status !== "all") query = query.eq("status", status);
    const { data, error } = await query;
    if (error) toast.error(error.message);
    setRows((data as Row[]) || []);
    setLoading(false);
  }, [effectiveTenantId, company, status]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!effectiveTenantId) return;
    db.from("sst_companies").select("id, name, trade_name").eq("tenant_id", effectiveTenantId).eq("is_active", true).order("name")
      .then(({ data }) => setCompanies(((data as any[]) || []).map((c) => ({ id: c.id, name: c.trade_name || c.name }))));
  }, [effectiveTenantId]);

  const ppp = async (r: Row) => {
    // A janela abre já no clique: depois de esperar os dados o navegador bloquearia o pop-up
    const w = window.open("", "_blank", "width=1000,height=1000");
    if (!w) { toast.error("Libere as janelas pop-up para imprimir."); return; }
    const { data } = await db.from("tenants").select("name, logo_url").eq("id", effectiveTenantId).maybeSingle();
    w.document.open();
    await printPpp(w, r.id, { name: (data as any)?.name ?? "", logo_url: (data as any)?.logo_url ?? null });
  };

  const visible = useMemo(() => {
    const term = q.trim().toLowerCase();
    const digits = term.replace(/\D/g, "");
    if (!term) return rows;
    return rows.filter((r) => r.name.toLowerCase().includes(term) || (digits.length >= 3 && r.cpf.includes(digits)) || r.registration?.toLowerCase() === term);
  }, [rows, q]);

  const remove = async (r: Row) => {
    if (!window.confirm(`Excluir ${r.name}? Para manter o histórico, prefira marcar como Desligado.`)) return;
    const { error } = await db.from("sst_employees").delete().eq("id", r.id);
    if (error) { toast.error(error.message); return; }
    toast.success("Funcionário excluído.");
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Tabs value={status} onValueChange={(v) => setStatus(v as any)}>
          <TabsList>
            {Object.entries(EMPLOYEE_STATUS).map(([k, s]) => <TabsTrigger key={k} value={k}>{s.label}s</TabsTrigger>)}
            <TabsTrigger value="all">Todos</TabsTrigger>
          </TabsList>
        </Tabs>
        {!companyId && (
          <Select value={company} onValueChange={setCompany}>
            <SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value={ALL}>Todas as empresas</SelectItem>{companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
          </Select>
        )}
        <Input className="max-w-xs" placeholder="Buscar por nome, CPF ou matrícula" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="ml-auto flex gap-2">
          <Button variant="outline" onClick={() => setImporting(true)} disabled={!companies.length}><FileUp className="h-4 w-4 mr-2" />Importar</Button>
          <Button onClick={() => setCreating(true)} disabled={!companies.length}><Plus className="h-4 w-4 mr-2" />Novo funcionário</Button>
        </div>
      </div>
      {loading ? (
        <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" /></div>
      ) : visible.length === 0 ? (
        <Card><CardContent className="py-16 text-center text-muted-foreground">
          {!companies.length ? "Cadastre primeiro uma empresa atendida." : "Nenhum funcionário encontrado. Cadastre um ou importe a planilha."}
        </CardContent></Card>
      ) : (
        <Card><CardContent className="p-0">
          <Table>
            <TableHeader><TableRow>
              <TableHead>Nome</TableHead><TableHead>CPF</TableHead>
              {!companyId && <TableHead className="hidden lg:table-cell">Empresa</TableHead>}
              <TableHead className="hidden md:table-cell">Setor / Cargo</TableHead><TableHead className="hidden sm:table-cell">Admissão</TableHead><TableHead>Situação</TableHead><TableHead />
            </TableRow></TableHeader>
            <TableBody>
              {visible.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-medium">{r.name}{r.registration && <p className="text-xs text-muted-foreground">Matrícula {r.registration}</p>}</TableCell>
                  <TableCell className="whitespace-nowrap">{formatDoc(r.cpf, "cpf")}</TableCell>
                  {!companyId && <TableCell className="hidden lg:table-cell">{r.company?.trade_name || r.company?.name || "—"}</TableCell>}
                  <TableCell className="hidden md:table-cell text-sm">{[r.sector?.name, r.role?.name].filter(Boolean).join(" / ") || <span className="text-amber-600">Sem setor/cargo</span>}</TableCell>
                  <TableCell className="hidden sm:table-cell">{fmtDate(r.admission_date) || "—"}</TableCell>
                  <TableCell><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${EMPLOYEE_STATUS[r.status]?.tone}`}>{EMPLOYEE_STATUS[r.status]?.label || r.status}</span></TableCell>
                  <TableCell className="whitespace-nowrap text-right">
                    <Button size="icon" variant="ghost" aria-label="Prontuário" title="Prontuário eletrônico" onClick={() => setRecord(r.id)}><BookHeart className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" aria-label="PPP" title="PPP (Perfil Profissiográfico Previdenciário)" onClick={() => ppp(r)}><FileBadge className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" aria-label="Editar" onClick={() => setEditing(r)}><Pencil className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" aria-label="Excluir" onClick={() => remove(r)}><Trash2 className="h-4 w-4" /></Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent></Card>
      )}
      <EmployeeDialog open={creating || !!editing} onOpenChange={(o) => { if (!o) { setCreating(false); setEditing(null); } }}
        employee={editing} companies={companies} defaultCompanyId={companyId || (company !== ALL ? company : null)} onSaved={load} />
      <ImportEmployeesDialog open={importing} onOpenChange={setImporting} companies={companies} defaultCompanyId={companyId || (company !== ALL ? company : null)} onDone={load} />
      {record && <EmployeeRecord tenant={effectiveTenantId ?? ""} employeeId={record} onClose={() => setRecord(null)} />}
    </div>
  );
}
