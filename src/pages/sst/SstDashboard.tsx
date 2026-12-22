/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho › Painel: números das empresas atendidas e pendências de cadastro que
 * travam os próximos passos (PCMSO, laudos e eSocial precisam de setor, cargo e responsáveis).
 */
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { AlertTriangle, Building2, CheckCircle2, ChevronRight, HardHat, Loader2, ShieldCheck, Stethoscope, Users } from "lucide-react";

interface Data {
  companies: { id: string; name: string; trade_name: string | null; is_active: boolean; pcmso_doctor_id: string | null; environment_responsible_id: string | null }[];
  employees: { company_id: string; sector_id: string | null; role_id: string | null; admission_date: string | null; status: string }[];
  roles: { cbo: string | null; is_active: boolean }[];
  pros: number;
}

export default function SstDashboard() {
  const { effectiveTenantId } = useAuth();
  const [d, setD] = useState<Data | null>(null);

  useEffect(() => {
    if (!effectiveTenantId) return;
    Promise.all([
      db.from("sst_companies").select("id, name, trade_name, is_active, pcmso_doctor_id, environment_responsible_id").eq("tenant_id", effectiveTenantId),
      db.from("sst_employees").select("company_id, sector_id, role_id, admission_date, status").eq("tenant_id", effectiveTenantId).neq("status", "dismissed").limit(20000),
      db.from("sst_roles").select("cbo, is_active").eq("tenant_id", effectiveTenantId),
      db.from("sst_professionals").select("id").eq("tenant_id", effectiveTenantId).eq("is_active", true),
    ]).then(([c, e, r, p]) => setD({ companies: (c.data as any[]) || [], employees: (e.data as any[]) || [], roles: (r.data as any[]) || [], pros: ((p.data as any[]) || []).length }));
  }, [effectiveTenantId]);

  const view = useMemo(() => {
    if (!d) return null;
    const active = d.companies.filter((c) => c.is_active);
    const perCompany: Record<string, number> = {};
    for (const e of d.employees) perCompany[e.company_id] = (perCompany[e.company_id] || 0) + 1;
    const alerts: { text: string; count: number; to: string }[] = [
      { text: "empresa(s) sem funcionários cadastrados", count: active.filter((c) => !perCompany[c.id]).length, to: "/sst/empresas" },
      { text: "empresa(s) sem médico coordenador do PCMSO", count: active.filter((c) => !c.pcmso_doctor_id).length, to: "/sst/empresas" },
      { text: "empresa(s) sem responsável pelos registros ambientais", count: active.filter((c) => !c.environment_responsible_id).length, to: "/sst/empresas" },
      { text: "funcionário(s) sem setor ou cargo", count: d.employees.filter((e) => !e.sector_id || !e.role_id).length, to: "/sst/funcionarios" },
      { text: "funcionário(s) sem data de admissão", count: d.employees.filter((e) => !e.admission_date).length, to: "/sst/funcionarios" },
      { text: "cargo(s) sem código CBO", count: d.roles.filter((r) => r.is_active && !r.cbo).length, to: "/sst/empresas" },
    ].filter((a) => a.count > 0);
    const top = active.map((c) => ({ name: c.trade_name || c.name, id: c.id, n: perCompany[c.id] || 0 })).sort((a, b) => b.n - a.n).slice(0, 8);
    return {
      kpis: [
        { label: "Empresas ativas", value: active.length, icon: Building2, to: "/sst/empresas" },
        { label: "Funcionários ativos", value: d.employees.filter((e) => e.status === "active").length, icon: HardHat, to: "/sst/funcionarios" },
        { label: "Afastados", value: d.employees.filter((e) => e.status === "away").length, icon: Users, to: "/sst/funcionarios" },
        { label: "Profissionais", value: d.pros, icon: Stethoscope, to: "/sst/profissionais" },
      ],
      alerts, top, max: Math.max(1, ...top.map((t) => t.n)),
    };
  }, [d]);

  return (
    <AppLayout>
      <div className="p-4 md:p-8 space-y-6 max-w-6xl mx-auto">
        <PageHeader icon={ShieldCheck} title="Segurança do Trabalho" description="Visão geral das empresas atendidas e do que falta cadastrar."
          actions={<><Button variant="outline" asChild><Link to="/sst/funcionarios">Funcionários</Link></Button><Button asChild><Link to="/sst/empresas">Empresas atendidas</Link></Button></>} />
        {!view ? <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" /></div> : (
          <>
            <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
              {view.kpis.map((k) => (
                <Link key={k.label} to={k.to}>
                  <Card className="hover:border-primary/50 transition-colors">
                    <CardContent className="p-4 flex items-center gap-3">
                      <div className="rounded-lg bg-primary/10 p-2"><k.icon className="h-5 w-5 text-primary" /></div>
                      <div><p className="text-2xl font-bold leading-none">{k.value}</p><p className="text-xs text-muted-foreground mt-1">{k.label}</p></div>
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-base">Pendências de cadastro</CardTitle></CardHeader>
                <CardContent className="space-y-1">
                  {view.alerts.length === 0 ? (
                    <p className="flex items-center gap-2 text-sm text-emerald-600 py-4"><CheckCircle2 className="h-4 w-4" />Tudo em dia nos cadastros.</p>
                  ) : view.alerts.map((a) => (
                    <Link key={a.text} to={a.to} className="flex items-center gap-3 rounded-md px-2 py-2 hover:bg-muted">
                      <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0" />
                      <span className="flex-1 text-sm"><b>{a.count}</b> {a.text}</span>
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    </Link>
                  ))}
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-base">Funcionários por empresa</CardTitle></CardHeader>
                <CardContent className="space-y-2">
                  {view.top.length === 0 ? <p className="text-sm text-muted-foreground py-4">Cadastre a primeira empresa em <Link className="underline" to="/sst/empresas">Empresas atendidas</Link>.</p> : view.top.map((t) => (
                    <Link key={t.id} to={`/sst/empresas/${t.id}`} className="block group">
                      <div className="flex justify-between text-sm"><span className="truncate group-hover:underline">{t.name}</span><span className="text-muted-foreground">{t.n}</span></div>
                      <div className="h-2 rounded bg-muted"><div className="h-2 rounded bg-primary" style={{ width: `${(t.n / view.max) * 100}%` }} /></div>
                    </Link>
                  ))}
                </CardContent>
              </Card>
            </div>
          </>
        )}
      </div>
    </AppLayout>
  );
}
