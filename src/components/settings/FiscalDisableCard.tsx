/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Inutilização de numeração de NF-e/NFC-e (pdv › fiscal_disable): avisa à SEFAZ
 * que uma faixa de números não vai virar nota (pulo na sequência, nota rejeitada
 * que não será reemitida). Fica a lista do que já foi inutilizado.
 */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { Ban, Loader2 } from "lucide-react";
import { format } from "date-fns";

export function FiscalDisableCard({ tenantId }: { tenantId: string | null }) {
  const queryClient = useQueryClient();
  const [f, setF] = useState({ model: "nfce", serie: "1", from: "", to: "", reason: "", store: "matriz" });
  const [busy, setBusy] = useState(false);

  // Filiais com CNPJ próprio inutilizam a numeração delas.
  const { data: branches = [] } = useQuery({
    queryKey: ["fiscal_branches", tenantId],
    queryFn: async () => ((await db.functions.invoke("pdv", { body: { action: "fiscal_branches", tenant_id: tenantId } })).data?.branches || []).filter((b: any) => b.branch?.is_active),
    enabled: !!tenantId,
  });
  const { data: rows = [] } = useQuery({
    queryKey: ["fiscal_disablements", tenantId],
    queryFn: async () => {
      const { data, error } = await db.functions.invoke("pdv", { body: { action: "fiscal_disablements", tenant_id: tenantId } });
      if (error) throw new Error(error.message);
      return (data?.disablements || []) as any[];
    },
    enabled: !!tenantId,
  });

  const send = async () => {
    const from = Number(f.from);
    const to = Number(f.to || f.from);
    if (!from) return toast.error("Informe o número inicial.");
    if (f.reason.trim().length < 15) return toast.error("A justificativa precisa ter pelo menos 15 caracteres.");
    if (!confirm(`Inutilizar ${from === to ? `o número ${from}` : `os números ${from} a ${to}`} da série ${f.serie} (${f.model === "nfe" ? "NF-e" : "NFC-e"})? Isso não pode ser desfeito.`)) return;
    setBusy(true);
    const { data, error } = await db.functions.invoke("pdv", { body: { action: "fiscal_disable", tenant_id: tenantId, model: f.model, serie: f.serie, from, to, reason: f.reason, store_id: f.store === "matriz" ? null : f.store } });
    setBusy(false);
    if (error) return toast.error(error.message);
    queryClient.invalidateQueries({ queryKey: ["fiscal_disablements"] });
    if (data?.disablement?.status === "autorizado") {
      toast.success("Numeração inutilizada na SEFAZ.");
      setF({ ...f, from: "", to: "", reason: "" });
    } else toast.error(data?.disablement?.mensagem || "A SEFAZ não aceitou a inutilização.");
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Ban className="h-5 w-5" /> Inutilizar numeração</CardTitle>
        <CardDescription>
          Use quando a sequência de notas pulou números que nunca viraram nota (falha do sistema, nota rejeitada que não vai ser reemitida).
          A SEFAZ pede isso para fechar o buraco na sequência. Nota que foi autorizada não se inutiliza: cancela.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {branches.length > 0 && (
          <div className="space-y-1 max-w-sm">
            <Label>CNPJ</Label>
            <Select value={f.store} onValueChange={(v) => setF({ ...f, store: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="matriz">Matriz</SelectItem>
                {branches.map((b: any) => <SelectItem key={b.store_id} value={b.store_id}>{b.store_name} · {b.branch.cnpj}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        )}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="space-y-1">
            <Label>Modelo</Label>
            <Select value={f.model} onValueChange={(v) => setF({ ...f, model: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="nfce">NFC-e</SelectItem><SelectItem value="nfe">NF-e</SelectItem></SelectContent>
            </Select>
          </div>
          <div className="space-y-1"><Label>Série</Label><Input value={f.serie} maxLength={3} onChange={(e) => setF({ ...f, serie: e.target.value.replace(/\D/g, "") })} /></div>
          <div className="space-y-1"><Label>Do número</Label><Input inputMode="numeric" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value.replace(/\D/g, "") })} /></div>
          <div className="space-y-1"><Label>Até o número</Label><Input inputMode="numeric" placeholder="igual ao inicial" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value.replace(/\D/g, "") })} /></div>
        </div>
        <div className="space-y-1"><Label>Justificativa (15 a 255 caracteres)</Label><Input value={f.reason} maxLength={255} onChange={(e) => setF({ ...f, reason: e.target.value })} placeholder="Ex.: falha no sistema pulou a numeração" /></div>
        <Button variant="outline" onClick={send} disabled={busy || !tenantId}>{busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Inutilizar</Button>

        {rows.length > 0 && (
          <table className="w-full text-sm mt-2">
            <thead className="text-left text-muted-foreground"><tr><th className="p-1">Data</th><th className="p-1">Modelo</th><th className="p-1">Série</th><th className="p-1">Números</th><th className="p-1">Situação</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t" title={r.mensagem || r.justificativa}>
                  <td className="p-1">{format(new Date(r.created_at), "dd/MM/yyyy HH:mm")}</td>
                  <td className="p-1">{r.modelo === "nfe" ? "NF-e" : "NFC-e"}</td>
                  <td className="p-1">{r.serie}</td>
                  <td className="p-1">{r.numero_inicial === r.numero_final ? r.numero_inicial : `${r.numero_inicial} a ${r.numero_final}`}</td>
                  <td className="p-1">
                    <Badge variant={r.status === "autorizado" ? "default" : "destructive"}>{r.status === "autorizado" ? "Inutilizada" : "Recusada"}</Badge>
                    {r.xml_url && <a className="ml-2 underline text-xs" href={r.xml_url} target="_blank" rel="noreferrer">XML</a>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </CardContent>
    </Card>
  );
}
