/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Histórico de unidade, setor, cargo e GHE do funcionário. O servidor grava um período novo a cada
 * mudança (app/Services/Sst/SstRules.php); a tela só mostra.
 */
import { useEffect, useState } from "react";
import { db } from "@/lib/db";
import { History } from "lucide-react";

interface Period { id: string; unit_id: string | null; sector_id: string | null; role_id: string | null; ghe_id: string | null; started_at: string; ended_at: string | null }
const TABLES = { unit_id: "sst_units", sector_id: "sst_sectors", role_id: "sst_roles", ghe_id: "sst_ghes" } as const;
const date = (d: string | null) => (d ? new Date(d.slice(0, 10) + "T12:00:00").toLocaleDateString("pt-BR") : "");

export function EmployeeHistory({ employeeId }: { employeeId: string }) {
  const [rows, setRows] = useState<Period[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});

  useEffect(() => {
    (async () => {
      const { data } = await db.from("sst_employee_history").select("*").eq("employee_id", employeeId).order("started_at", { ascending: false });
      const list = (data as Period[]) || [];
      setRows(list);
      const res = await Promise.all(Object.entries(TABLES).map(([col, table]) => {
        const ids = [...new Set(list.map((p) => p[col as keyof typeof TABLES]).filter(Boolean))] as string[];
        return ids.length ? db.from(table).select("id, name").in("id", ids) : Promise.resolve({ data: [] });
      }));
      setNames(Object.fromEntries(res.flatMap((r) => ((r.data as any[]) || []).map((x) => [x.id, x.name]))));
    })();
  }, [employeeId]);

  if (!rows.length) return null;
  return (
    <div className="space-y-2 sm:col-span-2">
      <p className="text-sm font-medium flex items-center gap-1"><History className="h-4 w-4" />Histórico de lotação</p>
      <div className="rounded border text-sm divide-y">
        {rows.map((p) => (
          <div key={p.id} className="p-2 flex flex-wrap justify-between gap-2">
            <span>{[p.unit_id, p.sector_id, p.role_id, p.ghe_id].map((id) => (id ? names[id] : null)).filter(Boolean).join(" · ") || "Sem setor ou cargo definido"}</span>
            <span className="text-muted-foreground">{date(p.started_at)} a {p.ended_at ? date(p.ended_at) : "hoje"}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
