/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho › Painel: números das empresas atendidas e pendências de cadastro que
 * travam os próximos passos (PCMSO, laudos e eSocial precisam de setor, cargo e responsáveis),
 * programas e laudos vencidos ou a vencer em 60 dias e os que aguardam revisão.
 */
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { compliance } from "@/lib/sst-trainings";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { AlertTriangle, Building2, CheckCircle2, ChevronRight, FileClock, HardHat, Loader2, ShieldCheck, Stethoscope, Users } from "lucide-react";
import { fmtDate } from "@/lib/sst";
import { todayIso } from "@/lib/sst-leaves";
import { PROGRAM_KINDS, validity, type SstProgram } from "@/lib/sst-programs";

interface Data {
  companies: { id: string; name: string; trade_name: string | null; is_active: boolean; pcmso_doctor_id: string | null; environment_responsible_id: string | null }[];
  employees: { id: string; company_id: string; sector_id: string | null; role_id: string | null; admission_date: string | null; status: string }[];
  roles: { cbo: string | null; is_active: boolean }[];
  pros: number;
  leaves: { employee_id: string; starts_on: string; ends_on: string | null }[];
  ppe: { active: boolean; ca_expires_on: string | null }[];
  changes: number;
  epcLate: number;
  training: { missing: number; expired: number };
  cipa: { noMinutes: number; ending: number };
  occ: { reports: number; uninvestigated: number; psy: number };
  docs: Pick<SstProgram, "id" | "company_id" | "kind" | "title" | "version" | "status" | "valid_until" | "previous_id">[];
}

export default function SstDashboard() {
  const { effectiveTenantId } = useAuth();
  const [d, setD] = useState<Data | null>(null);

  useEffect(() => {
    if (!effectiveTenantId) return;
    Promise.all([
      db.from("sst_companies").select("id, name, trade_name, is_active, pcmso_doctor_id, environment_responsible_id").eq("tenant_id", effectiveTenantId),
      db.from("sst_employees").select("id, company_id, sector_id, role_id, admission_date, status").eq("tenant_id", effectiveTenantId).neq("status", "dismissed").limit(20000),
      db.from("sst_roles").select("cbo, is_active").eq("tenant_id", effectiveTenantId),
      db.from("sst_professionals").select("id").eq("tenant_id", effectiveTenantId).eq("is_active", true),
      db.from("sst_programs").select("id, company_id, kind, title, version, status, valid_until, previous_id").eq("tenant_id", effectiveTenantId).in("status", ["issued", "review"]),
      db.from("sst_leaves").select("employee_id, starts_on, ends_on").eq("tenant_id", effectiveTenantId).lte("starts_on", todayIso()),
      db.from("sst_ppe").select("active, ca_expires_on").eq("tenant_id", effectiveTenantId),
      db.from("sst_ppe_deliveries").select("id").eq("tenant_id", effectiveTenantId).is("returned_at", null).lt("next_change_on", todayIso()),
      db.from("sst_epcs").select("id").eq("tenant_id", effectiveTenantId).eq("active", true).lte("next_due_on", todayIso()),
      db.from("sst_course_requirements").select("id, course_id, company_id, role_id").eq("tenant_id", effectiveTenantId),
      db.from("sst_trainings").select("id, course_id").eq("tenant_id", effectiveTenantId).eq("status", "done"),
      db.from("sst_training_participants").select("training_id, employee_id, cert_code, valid_until").eq("tenant_id", effectiveTenantId).not("cert_code", "is", null),
      db.from("sst_cipa_meetings").select("id").eq("tenant_id", effectiveTenantId).eq("status", "planned").lt("scheduled_at", new Date().toISOString()),
      db.from("sst_cipa_terms").select("id").eq("tenant_id", effectiveTenantId).eq("status", "active").lte("ends_on", new Date(Date.now() + 60 * 864e5).toISOString().slice(0, 10)),
      db.from("sst_reports").select("id").eq("tenant_id", effectiveTenantId).in("status", ["received", "investigating"]),
      db.from("sst_accidents").select("id").eq("tenant_id", effectiveTenantId).neq("kind", "trajeto").or("investigation_status.is.null,investigation_status.eq.open"),
      db.from("sst_psy_surveys").select("id").eq("tenant_id", effectiveTenantId).eq("status", "closed").is("pgr_at", null).gt("response_count", 0),
    ]).then(([c, e, r, p, g, l, pp, ch, ep, rq, tr, tp, cm, ct, rp, ac, ps]) => {
      const st = compliance((e.data as any[]) || [], (rq.data as any[]) || [], (tr.data as any[]) || [], (tp.data as any[]) || []);
      setD({
      companies: (c.data as any[]) || [], employees: (e.data as any[]) || [], roles: (r.data as any[]) || [], pros: ((p.data as any[]) || []).length, docs: (g.data as any[]) || [], leaves: (l.data as any[]) || [],
      ppe: (pp.data as any[]) || [], changes: ((ch.data as any[]) || []).length, epcLate: ((ep.data as any[]) || []).length,
      training: { missing: st.filter((x) => x.state === "missing").length, expired: st.filter((x) => x.state === "expired").length },
      cipa: { noMinutes: ((cm.data as any[]) || []).length, ending: ((ct.data as any[]) || []).length },
      occ: { reports: ((rp.data as any[]) || []).length, uninvestigated: ((ac.data as any[]) || []).length, psy: ((ps.data as any[]) || []).length },
    });
    });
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
      { text: "EPI(s) com CA vencido", count: d.ppe.filter((x) => x.active && x.ca_expires_on && x.ca_expires_on.slice(0, 10) < todayIso()).length, to: "/sst/epi" },
      { text: "troca(s) de EPI atrasada(s)", count: d.changes, to: "/sst/epi" },
      { text: "EPC com manutenção vencida", count: d.epcLate, to: "/sst/epi" },
      { text: "treinamento(s) exigido(s) não feito(s)", count: d.training.missing, to: "/sst/treinamentos" },
      { text: "certificado(s) de treinamento vencido(s)", count: d.training.expired, to: "/sst/treinamentos" },
      { text: "reunião(ões) da CIPA sem ata", count: d.cipa.noMinutes, to: "/sst/cipa" },
      { text: "mandato(s) da CIPA terminando em 60 dias: hora da nova eleição", count: d.cipa.ending, to: "/sst/cipa" },
      { text: "denúncia(s) aguardando apuração", count: d.occ.reports, to: "/sst/inspecoes" },
      { text: "acidente(s) sem investigação concluída", count: d.occ.uninvestigated, to: "/sst/inspecoes" },
      { text: "avaliação(ões) psicossocial(is) encerrada(s) sem plano de ação no PGR", count: d.occ.psy, to: "/sst/psicossocial" },
    ].filter((a) => a.count > 0);
    // Documento já substituído por uma versão emitida não conta como vencendo
    const replaced = new Set(d.docs.filter((x) => x.status === "issued" && x.previous_id).map((x) => x.previous_id));
    const expiring = d.docs.filter((x) => !replaced.has(x.id) && validity(x) && validity(x) !== "ok").sort((a, b) => (a.valid_until || "").localeCompare(b.valid_until || ""));
    const inReview = d.docs.filter((x) => x.status === "review");
    const companyName = (id: string) => { const c = d.companies.find((x) => x.id === id); return c?.trade_name || c?.name || ""; };
    const top = active.map((c) => ({ name: c.trade_name || c.name, id: c.id, n: perCompany[c.id] || 0 })).sort((a, b) => b.n - a.n).slice(0, 8);
    return {
      kpis: [
        { label: "Empresas ativas", value: active.length, icon: Building2, to: "/sst/empresas" },
        { label: "Funcionários ativos", value: d.employees.filter((e) => e.status === "active").length, icon: HardHat, to: "/sst/funcionarios" },
        // Afastado hoje: afastamento em aberto ou que termina hoje ou depois
        { label: "Afastados hoje", value: new Set(d.leaves.filter((l) => !l.ends_on || l.ends_on >= todayIso()).map((l) => l.employee_id)).size, icon: Users, to: "/sst/afastamentos" },
        { label: "Profissionais", value: d.pros, icon: Stethoscope, to: "/sst/profissionais" },
      ],
      expiring, inReview, companyName, alerts, top, max: Math.max(1, ...top.map((t) => t.n)),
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
              <Card className="lg:col-span-2">
                <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><FileClock className="h-4 w-4" />Programas e laudos a vencer ou em revisão</CardTitle></CardHeader>
                <CardContent className="space-y-1">
                  {view.expiring.length + view.inReview.length === 0 ? (
                    <p className="flex items-center gap-2 text-sm text-emerald-600 py-4"><CheckCircle2 className="h-4 w-4" />Nenhum documento vencido, a vencer em 60 dias ou aguardando revisão.</p>
                  ) : [...view.expiring, ...view.inReview].map((x) => {
                    const v = x.status === "review" ? null : validity(x);
                    return (
                      <Link key={x.id} to={`/sst/empresas/${x.company_id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-2 py-2 hover:bg-muted text-sm">
                        <span className="font-medium">{x.title} <span className="text-xs text-muted-foreground font-normal">v{x.version} · {PROGRAM_KINDS[x.kind]?.label}</span></span>
                        <span className="text-muted-foreground">{view.companyName(x.company_id)}</span>
                        <span className={`ml-auto text-xs font-medium ${v === "expired" ? "text-destructive" : v === "soon" ? "text-amber-600" : "text-blue-600"}`}>
                          {x.status === "review" ? "Aguardando revisão" : v === "expired" ? `Venceu em ${fmtDate(x.valid_until)}` : `Vence em ${fmtDate(x.valid_until)}`}
                        </span>
                      </Link>
                    );
                  })}
                </CardContent>
              </Card>
            </div>
          </>
        )}
      </div>
    </AppLayout>
  );
}
