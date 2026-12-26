/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Espaço do contador: pacote do mês (XMLs + planilhas) e links só de leitura para o contador baixar
 * sem entrar no sistema.
 */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { format, subMonths } from "date-fns";
import { Ban, Copy, Download, Link2, Loader2 } from "lucide-react";

const call = async (body: Record<string, unknown>) => {
  const { data, error } = await db.functions.invoke("finance", { body });
  if (error) throw new Error(error.message);
  return data as any;
};

export function AccountantPanel({ tenantId }: { tenantId: string | null }) {
  const qc = useQueryClient();
  const [month, setMonth] = useState(format(subMonths(new Date(), 1), "yyyy-MM"));
  const [form, setForm] = useState({ name: "", email: "", days: "90" });
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<string | null>(null);
  const { data: links = [], isLoading } = useQuery({
    queryKey: ["accountant_links", tenantId],
    queryFn: async () => (await call({ action: "accountant_links", tenant_id: tenantId })).links || [],
    enabled: !!tenantId,
  });
  const create = async () => {
    setBusy(true);
    try {
      const { link } = await call({ action: "accountant_link_create", tenant_id: tenantId, ...form });
      setCreated(link.url);
      setForm({ name: "", email: "", days: "90" });
      qc.invalidateQueries({ queryKey: ["accountant_links"] });
    } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  };
  const revoke = async (id: string) => {
    if (!window.confirm("Desativar este link? O contador deixa de conseguir baixar.")) return;
    try {
      await call({ action: "accountant_link_revoke", tenant_id: tenantId, id });
      qc.invalidateQueries({ queryKey: ["accountant_links"] });
    } catch (e: any) { toast.error(e.message); }
  };
  const copy = (text: string) => navigator.clipboard.writeText(text).then(() => toast.success("Link copiado."));

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader><CardTitle className="text-base">Pacote do mês</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">ZIP com os XMLs das notas autorizadas e canceladas, a lista das notas, as inutilizações e o resumo do resultado do mês.</p>
          <div className="flex gap-2 items-end">
            <div className="space-y-1"><Label htmlFor="acc-month">Mês</Label><Input id="acc-month" type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="w-auto" /></div>
            <Button asChild disabled={!tenantId || !month}><a href={`/api/contador/pacote/${tenantId}/${month}`}><Download className="h-4 w-4 mr-2" /> Baixar pacote</a></Button>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-base">Link para o contador</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-muted-foreground">O contador abre o link e baixa os pacotes dos últimos 12 meses, sem login e sem ver mais nada do sistema.</p>
          <div className="grid sm:grid-cols-3 gap-2">
            <Input className="sm:col-span-3" placeholder="Nome do contador ou escritório" aria-label="Nome do contador" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Input className="sm:col-span-2" type="email" placeholder="E-mail (opcional)" aria-label="E-mail" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <Input type="number" min="1" max="365" aria-label="Dias de validade" title="Dias de validade" value={form.days} onChange={(e) => setForm({ ...form, days: e.target.value })} />
          </div>
          <Button onClick={create} disabled={busy || !form.name.trim()}>{busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Link2 className="h-4 w-4 mr-2" />}Criar link</Button>
          {created && (
            <div className="rounded-md border p-2 text-sm space-y-1 bg-muted/40">
              <div className="font-medium">Copie agora: o link completo só aparece esta vez.</div>
              <div className="flex gap-2"><Input readOnly value={created} aria-label="Link criado" /><Button size="icon" variant="outline" aria-label="Copiar link" onClick={() => copy(created)}><Copy className="h-4 w-4" /></Button></div>
            </div>
          )}
          {isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : links.length > 0 && (
            <ul className="divide-y text-sm">
              {links.map((l: any) => (
                <li key={l.id} className="py-2 flex items-center justify-between gap-2">
                  <div>
                    <div className="font-medium">{l.name} {l.active ? <Badge variant="secondary">Ativo</Badge> : <Badge variant="outline">Desativado</Badge>}</div>
                    <div className="text-xs text-muted-foreground">
                      {l.expires_at && `Vale até ${format(new Date(l.expires_at), "dd/MM/yyyy")}`} · {l.downloads} {l.downloads === 1 ? "download" : "downloads"}
                      {l.last_used_at && ` · último acesso ${format(new Date(l.last_used_at), "dd/MM/yyyy HH:mm")}`}
                    </div>
                  </div>
                  {l.active && <Button size="sm" variant="ghost" className="text-destructive" onClick={() => revoke(l.id)}><Ban className="h-4 w-4 mr-1" />Desativar</Button>}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
