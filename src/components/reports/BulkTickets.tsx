import { useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { Archive, CheckCheck, Loader2 } from "lucide-react";

type Filters = { status: string; queueId: string; channelId: string; from: string; to: string };

const call = async (body: Record<string, unknown>) => {
  const { data, error } = await db.functions.invoke("tickets-bulk", { body });
  if (error || data?.success === false) { toast.error(error?.message || data?.error || "Não foi possível concluir."); return null; }
  return data;
};

/**
 * Ações em massa nos atendimentos filtrados (só administradores): exportar as mensagens em .zip
 * e encerrar todos de uma vez, com código de confirmação enviado por e-mail.
 */
export function BulkTickets({ tenantId }: { tenantId: string }) {
  const [f, setF] = useState<Filters>({ status: "not_closed", queueId: "", channelId: "", from: "", to: "" });
  const [queues, setQueues] = useState<{ id: string; name: string }[]>([]);
  const [channels, setChannels] = useState<{ id: string; name: string }[]>([]);
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [closing, setClosing] = useState<{ step: "confirm" | "code"; sentTo?: string } | null>(null);
  const [code, setCode] = useState("");

  useEffect(() => {
    db.from("queues").select("id, name").eq("tenant_id", tenantId).order("name").then(({ data }) => setQueues(data || []));
    db.from("channels").select("id, name").eq("tenant_id", tenantId).order("name").then(({ data }) => setChannels(data || []));
  }, [tenantId]);

  const filters = { status: f.status, queueId: f.queueId || undefined, channelId: f.channelId || undefined, from: f.from || undefined, to: f.to || undefined };
  useEffect(() => { setCount(null); }, [f]);

  const run = async (name: string, body: Record<string, unknown>) => {
    setBusy(name);
    const data = await call({ tenantId, filters, ...body });
    setBusy(null);
    return data;
  };

  const countNow = async () => { const d = await run("count", { action: "count" }); if (d) setCount(d.count); };

  const exportZip = async () => {
    const d = await run("export", { action: "export" });
    if (!d) return;
    const bytes = Uint8Array.from(atob(d.zip), (c) => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type: "application/zip" }));
    const a = document.createElement("a");
    a.href = url; a.download = d.filename; a.click();
    URL.revokeObjectURL(url);
    toast.success(`${d.count} atendimento(s) exportado(s)${d.more ? " (limite de 500 por vez: ajuste as datas para o resto)" : ""}`);
  };

  const requestCode = async () => {
    const d = await run("code", { action: "request_code" });
    if (d) { setCode(""); setClosing({ step: "code", sentTo: d.sent_to }); }
  };

  const closeAll = async () => {
    const d = await run("close", { action: "close", code });
    if (!d) return;
    setClosing(null);
    setCount(null);
    toast.success(`${d.closed} atendimento(s) encerrado(s)${d.more ? ". Ainda há mais: repita a ação." : ""}`);
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Ações em massa nos atendimentos</CardTitle>
        <CardDescription>Filtre os atendimentos para exportar as mensagens ou encerrar todos de uma vez. Só administradores.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-1">
            <Label>Situação</Label>
            <Select value={f.status} onValueChange={(v) => setF({ ...f, status: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="not_closed">Não encerrados</SelectItem>
                <SelectItem value="open">Abertos</SelectItem>
                <SelectItem value="pending">Pendentes</SelectItem>
                <SelectItem value="in_progress">Em andamento</SelectItem>
                <SelectItem value="closed">Encerrados</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Fila</Label>
            <Select value={f.queueId || "all"} onValueChange={(v) => setF({ ...f, queueId: v === "all" ? "" : v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas</SelectItem>
                {queues.map((q) => <SelectItem key={q.id} value={q.id}>{q.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Conexão</Label>
            <Select value={f.channelId || "all"} onValueChange={(v) => setF({ ...f, channelId: v === "all" ? "" : v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas</SelectItem>
                {channels.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="bulk-from">Aberto de</Label>
            <Input id="bulk-from" type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="bulk-to">Até</Label>
            <Input id="bulk-to" type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={countNow} disabled={!!busy}>
            {busy === "count" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Contar atendimentos
          </Button>
          {count !== null && <span className="text-sm text-muted-foreground">{count} atendimento(s) com esses filtros</span>}
          <div className="ml-auto flex flex-wrap gap-2">
            <Button variant="outline" onClick={exportZip} disabled={!!busy}>
              {busy === "export" ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Archive className="mr-2 h-4 w-4" />}Exportar mensagens (.zip)
            </Button>
            <Button variant="destructive" onClick={() => setClosing({ step: "confirm" })} disabled={!!busy || f.status === "closed"}>
              <CheckCheck className="mr-2 h-4 w-4" />Encerrar atendimentos
            </Button>
          </div>
        </div>
      </CardContent>

      <Dialog open={!!closing} onOpenChange={(o) => !o && setClosing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Encerrar atendimentos em massa</DialogTitle>
            <DialogDescription>
              {closing?.step === "code"
                ? `Digite o código de 6 dígitos que enviamos para ${closing.sentTo}. Ele vale por 10 minutos.`
                : "Todos os atendimentos não encerrados que entram nos filtros serão encerrados, sem mensagem de despedida e sem pesquisa. Isso não pode ser desfeito em massa. Para confirmar, enviamos um código para o seu e-mail."}
            </DialogDescription>
          </DialogHeader>
          {closing?.step === "code" && (
            <Input inputMode="numeric" maxLength={6} placeholder="000000" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} aria-label="Código de confirmação" />
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setClosing(null)}>Cancelar</Button>
            {closing?.step === "code" ? (
              <Button variant="destructive" onClick={closeAll} disabled={code.length !== 6 || !!busy}>
                {busy === "close" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Encerrar
              </Button>
            ) : (
              <Button onClick={requestCode} disabled={!!busy}>
                {busy === "code" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Enviar código
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
