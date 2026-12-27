/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho › Empresa atendida: dados, unidades, setores, cargos, GHE e funcionários.
 */
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatusBadge } from "@/components/common/StatusBadge";
import { CompanyDialog } from "@/components/sst/CompanyDialog";
import { StructureList } from "@/components/sst/StructureList";
import { EmployeeTable } from "@/components/sst/EmployeeTable";
import { DimensioningCard } from "@/components/sst/DimensioningCard";
import { RiskInventory } from "@/components/sst/RiskInventory";
import { ActionPlan } from "@/components/sst/ActionPlan";
import { ProgramList } from "@/components/sst/ProgramList";
import { MachineList } from "@/components/sst/MachineList";
import { PcmsoRules } from "@/components/sst/PcmsoRules";
import { AsoList } from "@/components/sst/AsoList";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { ArrowLeft, Building2, Loader2, Pencil } from "lucide-react";
import { formatCnae, formatDoc, DOC_TYPES, type SstCompany, type StructureItem } from "@/lib/sst";

export default function SstCompanyDetail() {
  const { id } = useParams();
  const { effectiveTenantId } = useAuth();
  const [company, setCompany] = useState<SstCompany | null>(null);
  const [pros, setPros] = useState<Record<string, string>>({});
  const [units, setUnits] = useState<StructureItem[]>([]);
  const [related, setRelated] = useState<{ id: string; name: string; contractor_company_id: string | null }[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    const [{ data }, { data: p }, { data: r }] = await Promise.all([
      db.from("sst_companies").select("*").eq("id", id).maybeSingle(),
      db.from("sst_professionals").select("id, name"),
      db.from("sst_companies").select("id, name, contractor_company_id"),
    ]);
    setCompany(data as SstCompany | null);
    setRelated((r as any[]) || []);
    setPros(Object.fromEntries(((p as any[]) || []).map((x) => [x.id, x.name])));
    setLoading(false);
  }, [id]);
  const loadUnits = useCallback(async () => {
    if (!id) return;
    const { data } = await db.from("sst_units").select("*").eq("company_id", id).order("name");
    setUnits((data as StructureItem[]) || []);
  }, [id]);

  useEffect(() => { load(); loadUnits(); }, [load, loadUnits]);

  if (loading) return <AppLayout><div className="flex justify-center py-24"><Loader2 className="h-6 w-6 animate-spin" /></div></AppLayout>;
  if (!company || !effectiveTenantId) return <AppLayout><div className="p-8 text-center text-muted-foreground">Empresa não encontrada. <Link className="underline" to="/sst/empresas">Voltar</Link></div></AppLayout>;

  const info: [string, string | null][] = [
    [DOC_TYPES[company.doc_type]?.split(" ")[0] || "Documento", formatDoc(company.document, company.doc_type)],
    ["CNAE", formatCnae(company.cnae)],
    ["Grau de risco", company.risk_grade ? `Grau ${company.risk_grade}` : null],
    ["Grupo econômico", company.group_name],
    ["Terceirizada, presta serviço para", company.contractor_company_id ? related.find((c) => c.id === company.contractor_company_id)?.name ?? null : null],
    ["Terceirizadas que atendem esta empresa", related.filter((c) => c.contractor_company_id === company.id).map((c) => c.name).join(", ") || null],
    ["Endereço", [company.address, company.number, company.complement, company.district].filter(Boolean).join(", ") || null],
    ["Cidade", company.city ? `${company.city}${company.state ? "/" + company.state : ""}` : null],
    ["Responsável", company.contact_name],
    ["WhatsApp / telefone", company.phone],
    ["E-mail", company.email],
    ["Médico coordenador do PCMSO", company.pcmso_doctor_id ? pros[company.pcmso_doctor_id] ?? null : null],
    ["Responsável pelos registros ambientais", company.environment_responsible_id ? pros[company.environment_responsible_id] ?? null : null],
  ];

  return (
    <AppLayout>
      <div className="p-4 md:p-8 space-y-6 max-w-6xl mx-auto">
        <Button variant="ghost" size="sm" asChild className="-ml-2"><Link to="/sst/empresas"><ArrowLeft className="h-4 w-4 mr-1" />Empresas atendidas</Link></Button>
        <PageHeader icon={Building2} title={company.trade_name || company.name} description={company.trade_name ? company.name : undefined}
          actions={<>{!company.is_active && <StatusBadge status="inactive" label="Inativa" />}<Button variant="outline" onClick={() => setEditing(true)}><Pencil className="h-4 w-4 mr-2" />Editar dados</Button></>} />
        <Tabs defaultValue={new URLSearchParams(window.location.search).get("aba") || "dados"}>
          <TabsList className="flex-wrap h-auto">
            <TabsTrigger value="dados">Dados</TabsTrigger>
            <TabsTrigger value="funcionarios">Funcionários</TabsTrigger>
            <TabsTrigger value="setores">Setores</TabsTrigger>
            <TabsTrigger value="cargos">Cargos</TabsTrigger>
            <TabsTrigger value="ghe">GHE</TabsTrigger>
            <TabsTrigger value="unidades">Unidades</TabsTrigger>
            <TabsTrigger value="riscos">Riscos</TabsTrigger>
            <TabsTrigger value="acoes">Plano de ação</TabsTrigger>
            <TabsTrigger value="programas">Programas e laudos</TabsTrigger>
            <TabsTrigger value="maquinas">Máquinas</TabsTrigger>
            <TabsTrigger value="pcmso">PCMSO</TabsTrigger>
            <TabsTrigger value="aso">ASO</TabsTrigger>
            <TabsTrigger value="dimensionamento">SESMT e CIPA</TabsTrigger>
          </TabsList>
          <TabsContent value="dados">
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-base">Dados da empresa</CardTitle></CardHeader>
              <CardContent className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
                {info.map(([k, v]) => (
                  <div key={k}><p className="text-xs text-muted-foreground">{k}</p><p className={v ? "" : "text-muted-foreground"}>{v || "Não informado"}</p></div>
                ))}
                {company.notes && <div className="sm:col-span-2"><p className="text-xs text-muted-foreground">Observações</p><p className="whitespace-pre-wrap">{company.notes}</p></div>}
              </CardContent>
            </Card>
          </TabsContent>
          <TabsContent value="funcionarios"><EmployeeTable companyId={company.id} /></TabsContent>
          <TabsContent value="setores"><StructureList table="sst_sectors" companyId={company.id} tenantId={effectiveTenantId} units={units} /></TabsContent>
          <TabsContent value="cargos"><StructureList table="sst_roles" companyId={company.id} tenantId={effectiveTenantId} /></TabsContent>
          <TabsContent value="ghe"><StructureList table="sst_ghes" companyId={company.id} tenantId={effectiveTenantId} /></TabsContent>
          <TabsContent value="riscos"><RiskInventory company={company} tenantId={effectiveTenantId} onCompanyChanged={load} /></TabsContent>
          <TabsContent value="acoes"><ActionPlan companyId={company.id} companyName={company.trade_name || company.name} tenantId={effectiveTenantId} /></TabsContent>
          <TabsContent value="programas"><ProgramList companyId={company.id} tenantId={effectiveTenantId} defaultResponsible={company.environment_responsible_id} /></TabsContent>
          <TabsContent value="maquinas"><MachineList companyId={company.id} tenantId={effectiveTenantId} /></TabsContent>
          <TabsContent value="pcmso"><PcmsoRules companyId={company.id} tenantId={effectiveTenantId} /></TabsContent>
          <TabsContent value="aso"><AsoList companyId={company.id} tenantId={effectiveTenantId} defaultDoctor={company.pcmso_doctor_id} /></TabsContent>
          <TabsContent value="dimensionamento"><DimensioningCard companyId={company.id} grade={company.risk_grade} units={units} /></TabsContent>
          <TabsContent value="unidades"><StructureList table="sst_units" companyId={company.id} tenantId={effectiveTenantId} onChanged={loadUnits} /></TabsContent>
        </Tabs>
      </div>
      <CompanyDialog open={editing} onOpenChange={setEditing} company={company} onSaved={load} />
    </AppLayout>
  );
}
