/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Dimensionamento do SESMT (NR-4) e da CIPA (NR-5) de uma empresa atendida, pelo grau de risco e
 * pelos funcionários que não estão desligados. Mostra a empresa toda e cada unidade (estabelecimento).
 */
import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/db";
import { cipa, sesmt } from "@/lib/sst-dimensioning";
import type { StructureItem } from "@/lib/sst";

function Result({ title, grade, employees }: { title: string; grade: number; employees: number }) {
  const s = sesmt(grade, employees);
  const c = cipa(grade, employees);
  return (
    <div className="rounded-lg border p-4 space-y-2">
      <p className="font-medium">{title} <span className="text-muted-foreground font-normal">· {employees} funcionário(s)</span></p>
      <div className="grid gap-4 sm:grid-cols-2 text-sm">
        <div>
          <p className="text-xs text-muted-foreground mb-1">SESMT (NR-4)</p>
          {s.length ? (
            <ul className="space-y-0.5">{s.map((l) => <li key={l.role}>{l.count} {l.role}{l.partTime > 0 && <span className="text-muted-foreground"> ({l.partTime === l.count ? "tempo parcial" : `${l.partTime} em tempo parcial`}, mín. 3 h)</span>}</li>)}</ul>
          ) : <p className="text-muted-foreground">Não obrigatório para este grau e número de funcionários.</p>}
        </div>
        <div>
          <p className="text-xs text-muted-foreground mb-1">CIPA (NR-5)</p>
          {c ? (
            <p>{c.effective} efetivo(s) e {c.substitute} suplente(s) eleitos pelos empregados, e o mesmo número indicado pela empresa.</p>
          ) : <p className="text-muted-foreground">Sem CIPA: a empresa nomeia um representante dos trabalhadores para cumprir a NR-5.</p>}
        </div>
      </div>
    </div>
  );
}

export function DimensioningCard({ companyId, grade, units }: { companyId: string; grade: number | null; units: StructureItem[] }) {
  const [byUnit, setByUnit] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    db.from("sst_employees").select("unit_id").eq("company_id", companyId).neq("status", "dismissed").then(({ data }) => {
      const c: Record<string, number> = {};
      for (const e of (data as any[]) || []) c[e.unit_id || ""] = (c[e.unit_id || ""] || 0) + 1;
      setByUnit(c);
    });
  }, [companyId]);

  const total = Object.values(byUnit || {}).reduce((a, b) => a + b, 0);
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Dimensionamento do SESMT e da CIPA</CardTitle>
        <CardDescription>Conta de referência pelos quadros da NR-4 e da NR-5. As normas contam por estabelecimento: se as unidades são estabelecimentos separados, vale a conta de cada uma. Casos especiais (SESMT comum, por exemplo) seguem o texto oficial. Hospitais, clínicas, ambulatórios e similares com mais de 500 trabalhadores precisam também de um enfermeiro do trabalho em tempo integral.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {!grade ? (
          <p className="text-sm text-muted-foreground">Informe o grau de risco em "Editar dados" para ver o dimensionamento.</p>
        ) : byUnit === null ? null : (
          <>
            <Result title="Empresa toda" grade={grade} employees={total} />
            {units.length > 1 && units.filter((u) => byUnit[u.id]).map((u) => <Result key={u.id} title={u.name} grade={grade} employees={byUnit[u.id]} />)}
          </>
        )}
      </CardContent>
    </Card>
  );
}
