/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Espaço do contador: /contador/{código}. Sem login e só leitura: o contador escolhe o mês e baixa
 * o pacote com os XMLs das notas, a lista das notas e o resumo do resultado.
 */
import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { AuthorCredit } from "@/components/common/AuthorCredit";
import { Download, FileArchive, Loader2, XCircle } from "lucide-react";

interface Summary { company: string; accountant: string; expires_at: string | null; months: { month: string; notes: number }[] }

const label = (m: string) => new Date(`${m}-01T12:00:00`).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });

export default function PublicAccountant() {
  const { token = "" } = useParams();
  const [data, setData] = useState<Summary | null>(null);
  const [failed, setFailed] = useState(false);
  const api = `/api/contador/${encodeURIComponent(token)}`;

  useEffect(() => {
    fetch(api, { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: Summary) => { setData(d); document.title = `Contador · ${d.company}`; })
      .catch(() => setFailed(true));
  }, [api]);

  if (failed) return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-3 p-6 text-center">
      <XCircle className="h-10 w-10 text-destructive" />
      <p className="font-medium">Este link não vale mais.</p>
      <p className="text-sm text-muted-foreground">Peça um novo link à empresa.</p>
    </div>
  );
  if (!data) return <div className="min-h-screen flex items-center justify-center"><Loader2 className="h-8 w-8 animate-spin" /></div>;

  return (
    <main className="min-h-screen bg-muted/30 p-4 md:p-10">
      <div className="max-w-2xl mx-auto space-y-6">
        <header>
          <h1 className="text-2xl font-bold flex items-center gap-2"><FileArchive className="h-6 w-6 text-primary" /> {data.company}</h1>
          <p className="text-sm text-muted-foreground">Espaço do contador · {data.accountant}{data.expires_at ? ` · link válido até ${new Date(data.expires_at).toLocaleDateString("pt-BR")}` : ""}</p>
        </header>
        <p className="text-sm">Cada pacote traz os XMLs das notas autorizadas e canceladas do mês, a lista das notas (notas.csv), as inutilizações e o resumo do resultado (resumo.csv).</p>
        <ul className="divide-y rounded-lg border bg-background">
          {data.months.map((m) => (
            <li key={m.month} className="flex items-center justify-between p-3">
              <div><div className="font-medium first-letter:uppercase">{label(m.month)}</div><div className="text-xs text-muted-foreground">{m.notes} {m.notes === 1 ? "nota" : "notas"}</div></div>
              <Button size="sm" variant="outline" asChild><a href={`${api}/pacote/${m.month}`}><Download className="h-4 w-4 mr-1" /> Baixar pacote</a></Button>
            </li>
          ))}
        </ul>
        <AuthorCredit className="text-center" />
      </div>
    </main>
  );
}
