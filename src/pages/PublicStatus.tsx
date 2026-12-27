import { useEffect, useState } from "react";
import { format } from "date-fns";
import { CheckCircle2, AlertTriangle, XCircle, Wrench, Loader2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { setPageSeo } from "@/lib/seo";
import { PublicShell, siteName } from "@/components/public/PublicShell";

type Status = "ok" | "minor" | "major" | "maintenance";
type Incident = { id: string; module_name: string; severity: Status; title: string; message: string | null; started_at: string; resolved_at: string | null };
type Page = { status: Status; updated_at: string; modules: { key: string; name: string; status: Status; note: string | null }[]; incidents: Incident[]; history: Incident[] };

const LOOK: Record<Status, { label: string; icon: typeof CheckCircle2; cls: string; banner: string }> = {
  ok: { label: "Funcionando", icon: CheckCircle2, cls: "text-emerald-600", banner: "Todos os sistemas funcionando" },
  maintenance: { label: "Manutenção", icon: Wrench, cls: "text-sky-600", banner: "Manutenção programada em andamento" },
  minor: { label: "Lentidão", icon: AlertTriangle, cls: "text-amber-600", banner: "Alguns módulos com lentidão" },
  major: { label: "Fora do ar", icon: XCircle, cls: "text-red-600", banner: "Instabilidade em andamento" },
};

/** Página pública de status: situação de cada módulo e avisos em andamento e dos últimos 30 dias. */
export default function PublicStatus() {
  const [page, setPage] = useState<Page | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    setPageSeo({ title: `Status do sistema | ${siteName()}`, description: "Situação de cada módulo em tempo real.", canonicalPath: "/status" });
    const load = () => fetch("/api/status", { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : Promise.reject())).then((d) => { setPage(d); setError(false); }).catch(() => setError(true));
    load();
    const id = setInterval(load, 60_000);
    return () => clearInterval(id);
  }, []);

  const when = (s: string) => format(new Date(s), "dd/MM/yyyy HH:mm");

  return (
    <PublicShell>
      <h1 className="text-2xl font-bold">Status do sistema</h1>
      {error && !page ? <p className="mt-4 text-sm text-red-600">Não foi possível consultar a situação agora. Tente de novo em instantes.</p>
        : !page ? <Loader2 className="mt-6 h-6 w-6 animate-spin text-muted-foreground" /> : (
        <div className="mt-6 space-y-6">
          {(() => { const L = LOOK[page.status]; return (
            <div className={`flex items-center gap-3 rounded-lg border bg-background p-4 ${L.cls}`}>
              <L.icon className="h-6 w-6" /><span className="text-lg font-semibold">{L.banner}</span>
              <span className="ml-auto text-xs text-muted-foreground">Atualizado {when(page.updated_at)}</span>
            </div>); })()}

          {page.incidents.length > 0 && (
            <Card>
              <CardHeader><CardTitle className="text-base">Em andamento</CardTitle></CardHeader>
              <CardContent className="space-y-3">
                {page.incidents.map((i) => (
                  <div key={i.id} className="border-l-4 pl-3" style={{ borderColor: i.severity === "major" ? "#dc2626" : i.severity === "minor" ? "#d97706" : "#0284c7" }}>
                    <p className="font-medium">{i.title} <span className="text-xs font-normal text-muted-foreground">· {i.module_name}</span></p>
                    {i.message && <p className="whitespace-pre-wrap text-sm">{i.message}</p>}
                    <p className="text-xs text-muted-foreground">Desde {when(i.started_at)}</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardContent className="divide-y p-0">
              {page.modules.map((m) => { const L = LOOK[m.status]; return (
                <div key={m.key} className="flex items-center gap-3 px-4 py-3">
                  <span className="flex-1 font-medium">{m.name}</span>
                  {m.note && <span className="hidden text-xs text-muted-foreground sm:inline">{m.note}</span>}
                  <span className={`flex items-center gap-1 text-sm ${L.cls}`}><L.icon className="h-4 w-4" />{L.label}</span>
                </div>); })}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle className="text-base">Últimos 30 dias</CardTitle></CardHeader>
            <CardContent className="space-y-3">
              {page.history.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma ocorrência nos últimos 30 dias.</p> : page.history.map((i) => (
                <div key={i.id}>
                  <p className="font-medium">{i.title} <span className="text-xs font-normal text-muted-foreground">· {i.module_name}</span></p>
                  {i.message && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{i.message}</p>}
                  <p className="text-xs text-muted-foreground">{when(i.started_at)} até {i.resolved_at ? when(i.resolved_at) : "agora"}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      )}
    </PublicShell>
  );
}
