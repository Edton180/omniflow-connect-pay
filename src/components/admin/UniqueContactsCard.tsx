import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Loader2, Users } from "lucide-react";
import { db } from "@/lib/db";

interface Data {
  months: string[];
  totals: Record<string, number>;
  tenants: { id: string; name: string; months: Record<string, number> }[];
}

const label = (m: string) => new Date(`${m}-15T12:00:00`).toLocaleDateString("pt-BR", { month: "short", year: "2-digit" });

/** Super admin: contatos únicos atendidos por mês em cada empresa (últimos 6 meses). */
export function UniqueContactsCard() {
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    db.functions
      .invoke("unique-contacts", { body: { months: 6, tz } })
      .then(({ data: r, error }) => setData(error || !r?.success ? null : (r as Data)))
      .finally(() => setLoading(false));
  }, []);

  return (
    <Card data-testid="unique-contacts">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-1.5 text-base">
          <Users className="h-4 w-4 text-primary" /> Contatos únicos por mês
        </CardTitle>
        <CardDescription>Contatos diferentes atendidos em cada empresa no mês (o mesmo contato em vários atendimentos conta uma vez).</CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? (
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        ) : !data ? (
          <p className="text-sm text-muted-foreground">Não foi possível carregar.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Empresa</TableHead>
                  {data.months.map((m) => (
                    <TableHead key={m} className="text-right">{label(m)}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.tenants.map((t) => (
                  <TableRow key={t.id}>
                    <TableCell className="font-medium">{t.name}</TableCell>
                    {data.months.map((m) => (
                      <TableCell key={m} className="text-right">{t.months[m] || "—"}</TableCell>
                    ))}
                  </TableRow>
                ))}
                <TableRow>
                  <TableCell className="font-semibold">Total</TableCell>
                  {data.months.map((m) => (
                    <TableCell key={m} className="text-right font-semibold">{data.totals[m]}</TableCell>
                  ))}
                </TableRow>
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
