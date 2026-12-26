/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Painel de leitura do contador (/contador/esocial/:key): eventos de SST que a empresa enviou ao eSocial,
 * com situação e recibo, e o XML de cada um. Sem senha: o link é criado e desativado pelo SST.
 */
import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EVENTS, STATUS, type EsocialEventCode, type EsocialStatus } from "@/lib/sst-esocial";
import { fmtWhen } from "@/lib/sst-leaves";
import { Download, FileCheck2, Loader2, XCircle } from "lucide-react";

type Panel = {
  company: { name: string; document: string | null };
  events: { id: string; event: EsocialEventCode; employee: string | null; status: EsocialStatus; receipt: string | null; retification: boolean; environment: number; sent_at: string | null; processed_at: string | null }[];
};

export default function PublicEsocialAccountant() {
  const { key } = useParams();
  const [panel, setPanel] = useState<Panel | null>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");

  useEffect(() => {
    fetch(`/api/esocial-contador/${encodeURIComponent(key ?? "")}`, { headers: { Accept: "application/json" } })
      .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.message || "Link inválido."); setPanel(j); })
      .catch((e) => setError(e.message || "Link inválido."));
  }, [key]);

  const list = useMemo(() => (panel?.events ?? []).filter((e) => !q || `${e.event} ${e.employee ?? ""} ${e.receipt ?? ""}`.toLowerCase().includes(q.toLowerCase())), [panel, q]);

  if (error) return <div className="min-h-screen flex items-center justify-center p-6 text-center"><div><XCircle className="h-10 w-10 mx-auto text-destructive mb-3" /><p>{error}</p></div></div>;
  if (!panel) return <div className="min-h-screen flex items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  return (
    <div className="min-h-screen bg-muted/30 p-4 md:p-8">
      <div className="max-w-6xl mx-auto space-y-4">
        <div className="flex items-center gap-3"><FileCheck2 className="h-7 w-7 text-primary" /><div><h1 className="text-xl font-semibold">eSocial: eventos de SST</h1><p className="text-sm text-muted-foreground">{panel.company.name}{panel.company.document ? ` · ${panel.company.document.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5")}` : ""}</p></div></div>
        <div className="max-w-sm space-y-1"><Label htmlFor="q">Buscar</Label><Input id="q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Evento, funcionário ou recibo" /></div>
        <div className="rounded-md border bg-background overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Evento</TableHead><TableHead>Funcionário</TableHead><TableHead>Situação</TableHead><TableHead>Recibo</TableHead><TableHead>Enviado</TableHead><TableHead className="text-right">XML</TableHead></TableRow></TableHeader>
            <TableBody>
              {!list.length && <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground py-10">Nenhum evento enviado ainda.</TableCell></TableRow>}
              {list.map((e) => (
                <TableRow key={e.id}>
                  <TableCell><div className="font-medium">{e.event}{e.retification ? " (retificação)" : ""}</div><div className="text-xs text-muted-foreground">{EVENTS[e.event]}{e.environment === 2 ? " · testes" : ""}</div></TableCell>
                  <TableCell>{e.employee}</TableCell>
                  <TableCell><Badge variant={STATUS[e.status].variant} className="whitespace-nowrap">{STATUS[e.status].label}</Badge></TableCell>
                  <TableCell className="font-mono text-xs">{e.receipt}</TableCell>
                  <TableCell className="text-xs">{e.sent_at ? fmtWhen(e.sent_at) : ""}</TableCell>
                  <TableCell className="text-right">{e.status !== "rejected" && <a className="inline-flex items-center gap-1 text-sm underline" href={`/api/esocial-contador/${encodeURIComponent(key ?? "")}/xml/${e.id}`}><Download className="h-4 w-4" />Baixar</a>}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </div>
    </div>
  );
}
