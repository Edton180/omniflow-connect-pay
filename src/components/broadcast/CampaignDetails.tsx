/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Detalhes da campanha: funil (enviadas, entregues, lidas, respondidas), cada envio com a
 * situação e a exportação em planilha.
 */
import { useCallback, useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ChevronLeft, ChevronRight, Download, Loader2, Search } from "lucide-react";
import { db } from "@/lib/db";
import { buildXlsx } from "@/lib/xlsx-lite";
import { format } from "date-fns";
import { useToast } from "@/hooks/use-toast";

interface Funnel {
  total: number; sent: number; delivered: number; read: number; replied: number;
  failed: number; skipped: number; pending: number; cancelled: number;
}

interface Recipient {
  id: string; name: string | null; phone: string | null; status: string; send_mode: string | null;
  sent_at: string | null; delivered_at: string | null; read_at: string | null; replied_at: string | null; error_message: string | null;
}

export const RECIPIENT_STATUS: Record<string, string> = {
  pending: "Na fila", sending: "Enviando", sent: "Enviada", failed: "Falhou", skipped: "Pulada",
  cancelled: "Cancelada", expired: "Fora do prazo",
};

const situation = (r: Recipient) =>
  r.replied_at ? "Respondida" : r.read_at ? "Lida" : r.delivered_at ? "Entregue" : RECIPIENT_STATUS[r.status] ?? r.status;

const when = (v: string | null) => (v ? format(new Date(v), "dd/MM/yyyy HH:mm") : "");

export function CampaignDetails({ campaignId, name, onClose }: { campaignId: string | null; name?: string; onClose: () => void }) {
  const { toast } = useToast();
  const [funnel, setFunnel] = useState<Funnel | null>(null);
  const [rows, setRows] = useState<Recipient[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async () => {
    if (!campaignId) return;
    setLoading(true);
    const { data, error } = await db.functions.invoke("broadcast", {
      body: { action: "report", id: campaignId, page, status: status === "all" ? "" : status, search },
    });
    setLoading(false);
    if (error) { toast({ title: "Não foi possível abrir", description: error.message, variant: "destructive" }); return; }
    setFunnel(data.funnel);
    setRows(data.recipients ?? []);
    setTotal(data.total_rows ?? 0);
  }, [campaignId, page, status, search, toast]);

  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  useEffect(() => { setPage(1); }, [status, search, campaignId]);

  const exportSheet = async () => {
    setExporting(true);
    const { data, error } = await db.functions.invoke("broadcast", { body: { action: "export", id: campaignId } });
    setExporting(false);
    if (error) { toast({ title: "Não foi possível exportar", description: error.message, variant: "destructive" }); return; }
    const list: Recipient[] = data.rows ?? [];
    const blob = buildXlsx([{ name: "Envios", rows: [
      ["Nome", "Telefone", "Situação", "Enviada em", "Entregue em", "Lida em", "Respondida em", "Motivo da falha"],
      ...list.map((r) => [r.name ?? "", r.phone ?? "", situation(r), when(r.sent_at), when(r.delivered_at), when(r.read_at), when(r.replied_at), r.error_message ?? ""]),
    ] }]);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `campanha-${(name || "envios").toLowerCase().replace(/[^a-z0-9]+/gi, "-")}.xlsx`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const pct = (n: number) => (funnel && funnel.total ? Math.round((n / funnel.total) * 100) : 0);
  const steps = funnel ? [
    { label: "Enviadas", n: funnel.sent, color: "bg-primary" },
    { label: "Entregues", n: funnel.delivered, color: "bg-blue-500" },
    { label: "Lidas", n: funnel.read, color: "bg-emerald-500" },
    { label: "Respondidas", n: funnel.replied, color: "bg-amber-500" },
  ] : [];
  const pages = Math.max(1, Math.ceil(total / 50));

  return (
    <Dialog open={!!campaignId} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{name || "Campanha"}</DialogTitle>
          <DialogDescription>Funil de conversão e cada envio da campanha.</DialogDescription>
        </DialogHeader>
        {funnel && (
          <div className="space-y-2">
            {steps.map((s) => (
              <div key={s.label} className="flex items-center gap-3">
                <span className="w-28 text-sm">{s.label}</span>
                <div className="flex-1 h-6 bg-muted rounded overflow-hidden">
                  <div className={`h-full ${s.color}`} style={{ width: `${pct(s.n)}%` }} />
                </div>
                <span className="w-28 text-sm text-right tabular-nums">{s.n.toLocaleString("pt-BR")} ({pct(s.n)}%)</span>
              </div>
            ))}
            <p className="text-xs text-muted-foreground">
              De {funnel.total.toLocaleString("pt-BR")} contatos: {funnel.pending} na fila, {funnel.failed} com falha, {funnel.skipped} pulados
              {funnel.cancelled > 0 && `, ${funnel.cancelled} cancelados ou fora do prazo`}. Entregue e lida dependem do recibo do canal;
              respondida conta quem escreveu até 3 dias depois do envio.
            </p>
          </div>
        )}
        <div className="flex flex-wrap gap-2 items-center">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input className="pl-9" placeholder="Nome ou telefone" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-[170px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as situações</SelectItem>
              <SelectItem value="sent">Enviadas</SelectItem>
              <SelectItem value="delivered">Entregues</SelectItem>
              <SelectItem value="read">Lidas</SelectItem>
              <SelectItem value="replied">Respondidas</SelectItem>
              <SelectItem value="pending">Na fila</SelectItem>
              <SelectItem value="failed">Com falha</SelectItem>
              <SelectItem value="skipped">Puladas</SelectItem>
              <SelectItem value="expired">Fora do prazo</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" size="sm" onClick={exportSheet} disabled={exporting}>
            {exporting ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Download className="h-4 w-4 mr-2" />}
            Exportar
          </Button>
        </div>
        <div className="border rounded-lg">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Contato</TableHead>
                <TableHead>Situação</TableHead>
                <TableHead>Enviada</TableHead>
                <TableHead>Detalhe</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading && rows.length === 0 ? (
                <TableRow><TableCell colSpan={4} className="text-center py-6"><Loader2 className="h-5 w-5 animate-spin inline" /></TableCell></TableRow>
              ) : rows.length === 0 ? (
                <TableRow><TableCell colSpan={4} className="text-center py-6 text-muted-foreground">Nenhum envio nesta situação.</TableCell></TableRow>
              ) : rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>
                    <p className="font-medium">{r.name || "Sem nome"}</p>
                    <p className="text-xs text-muted-foreground">{r.phone}</p>
                  </TableCell>
                  <TableCell><Badge variant={r.status === "failed" ? "destructive" : "secondary"}>{situation(r)}</Badge></TableCell>
                  <TableCell className="text-sm">{when(r.sent_at)}</TableCell>
                  <TableCell className="text-xs text-muted-foreground max-w-[280px]">
                    {r.error_message || (r.send_mode === "template" ? "Modelo aprovado" : r.send_mode === "media" ? "Com arquivo" : "")}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <div className="flex items-center justify-between text-sm">
          <span className="text-muted-foreground">{total.toLocaleString("pt-BR")} envios</span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="icon" className="h-8 w-8" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label="Página anterior"><ChevronLeft className="h-4 w-4" /></Button>
            <span>{page} de {pages}</span>
            <Button variant="outline" size="icon" className="h-8 w-8" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} aria-label="Próxima página"><ChevronRight className="h-4 w-4" /></Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
