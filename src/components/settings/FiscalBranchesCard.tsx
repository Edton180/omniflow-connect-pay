/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Filiais com CNPJ próprio: a loja emite com o CNPJ, a IE, o endereço e a numeração dela. Provedor,
 * ambiente, regime e certificado vêm da matriz; o token do provedor pode ser o da filial.
 */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { Building2, Loader2, Pencil } from "lucide-react";

const call = async (body: Record<string, unknown>) => {
  const { data, error } = await db.functions.invoke("pdv", { body });
  if (error) throw new Error(error.message);
  return data as any;
};

const ADDRESS: [string, string][] = [["street", "Endereço"], ["number", "Número"], ["complement", "Complemento"], ["neighborhood", "Bairro"], ["city", "Cidade"], ["state", "UF"], ["zip_code", "CEP"]];
const FIELDS: [string, string][] = [["razao_social", "Razão social"], ["nome_fantasia", "Nome fantasia"], ["inscricao_estadual", "Inscrição estadual"],
  ["inscricao_municipal", "Inscrição municipal"], ["codigo_municipio_ibge", "Código IBGE da cidade"], ["csc_id", "CSC ID (NFC-e)"]];
const NUMBERS: [string, string][] = [["serie_nfce", "Série NFC-e"], ["numero_nfce", "Próximo nº NFC-e"], ["serie_nfe", "Série NF-e"], ["numero_nfe", "Próximo nº NF-e"],
  ["serie_nfse", "Série NFS-e"], ["numero_nfse", "Próximo nº NFS-e"]];

export function FiscalBranchesCard({ tenantId, provider }: { tenantId: string | null; provider: string }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<{ store_id: string; store_name: string; form: Record<string, any> } | null>(null);
  const [busy, setBusy] = useState(false);
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["fiscal_branches", tenantId],
    queryFn: async () => (await call({ action: "fiscal_branches", tenant_id: tenantId })).branches || [],
    enabled: !!tenantId,
  });
  if (!isLoading && rows.length < 2) return null; // uma loja só: não há filial

  const open = (r: any) => setEditing({ store_id: r.store_id, store_name: r.store_name,
    form: r.branch ? { ...r.branch, endereco: { ...r.branch.endereco } } : { is_active: true, endereco: {}, serie_nfce: 1, numero_nfce: 1, serie_nfe: 1, numero_nfe: 1, serie_nfse: 1, numero_nfse: 1 } });
  const set = (k: string, v: unknown) => editing && setEditing({ ...editing, form: { ...editing.form, [k]: v } });
  const save = async () => {
    if (!editing) return;
    setBusy(true);
    try {
      await call({ action: "fiscal_branch_save", tenant_id: tenantId, store_id: editing.store_id, branch: editing.form });
      toast.success("Filial salva.");
      setEditing(null);
      qc.invalidateQueries({ queryKey: ["fiscal_branches"] });
    } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  };
  const tokenFields: [string, string][] = provider === "webmania"
    ? [["webmania_consumer_key", "Consumer key"], ["webmania_consumer_secret", "Consumer secret"], ["webmania_access_token", "Access token"], ["webmania_access_token_secret", "Access token secret"]]
    : provider === "focus_nfe" ? [["nfe_api_key", "Token da Focus NFe"]] : [];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Building2 className="h-5 w-5" /> Filiais com CNPJ próprio</CardTitle>
        <CardDescription>A loja que tem CNPJ próprio emite com os dados e a numeração dela. As demais usam os dados acima (matriz).</CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : (
          <ul className="divide-y text-sm">
            {rows.map((r: any) => (
              <li key={r.store_id} className="py-2 flex items-center justify-between gap-2">
                <div>
                  <div className="font-medium">{r.store_name}</div>
                  <div className="text-xs text-muted-foreground">
                    {r.branch ? <>CNPJ {r.branch.cnpj} {r.branch.is_active ? <Badge variant="secondary">Ativo</Badge> : <Badge variant="outline">Desligado</Badge>}</> : "Usa o CNPJ da matriz"}
                  </div>
                </div>
                <Button size="sm" variant="outline" onClick={() => open(r)}><Pencil className="h-4 w-4 mr-1" />{r.branch ? "Editar" : "CNPJ próprio"}</Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      {editing && (
        <Dialog open onOpenChange={(o) => !o && setEditing(null)}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>CNPJ próprio · {editing.store_name}</DialogTitle>
              <DialogDescription>Provedor, ambiente, regime e certificado digital vêm da matriz. No SEFAZ direto, o certificado da matriz vale para a filial de mesma raiz de CNPJ.</DialogDescription>
            </DialogHeader>
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="space-y-1"><Label>CNPJ da filial</Label><Input value={editing.form.cnpj || ""} onChange={(e) => set("cnpj", e.target.value)} /></div>
              {FIELDS.map(([k, l]) => <div key={k} className="space-y-1"><Label>{l}</Label><Input value={editing.form[k] || ""} onChange={(e) => set(k, e.target.value)} /></div>)}
              {ADDRESS.map(([k, l]) => (
                <div key={k} className={`space-y-1 ${k === "street" ? "sm:col-span-2" : ""}`}><Label>{l}</Label>
                  <Input value={editing.form.endereco?.[k] || ""} onChange={(e) => set("endereco", { ...editing.form.endereco, [k]: e.target.value })} /></div>
              ))}
              {NUMBERS.map(([k, l]) => <div key={k} className="space-y-1"><Label>{l}</Label><Input type="number" min="0" value={editing.form[k] ?? 1} onChange={(e) => set(k, e.target.value)} /></div>)}
              <div className="space-y-1"><Label>CSC token (NFC-e)</Label><Input type="password" autoComplete="off" placeholder={editing.form.id ? "deixe vazio para manter" : ""} value={editing.form.csc_token || ""} onChange={(e) => set("csc_token", e.target.value)} /></div>
              {tokenFields.map(([k, l]) => (
                <div key={k} className="space-y-1"><Label>{l} (opcional)</Label>
                  <Input type="password" autoComplete="off" placeholder={editing.form.has_own_token ? "deixe vazio para manter" : "vazio = usa o da matriz"} value={editing.form[k] || ""} onChange={(e) => set(k, e.target.value)} /></div>
              ))}
              <label className="flex items-center gap-2 text-sm sm:col-span-2"><Switch checked={!!editing.form.is_active} onCheckedChange={(v) => set("is_active", v)} /> Emitir com o CNPJ desta filial</label>
            </div>
            <DialogFooter><Button variant="outline" onClick={() => setEditing(null)}>Fechar</Button><Button onClick={save} disabled={busy}>{busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvar</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </Card>
  );
}
