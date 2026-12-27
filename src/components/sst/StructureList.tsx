/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Lista editável de unidades, setores, cargos ou GHE de uma empresa atendida.
 */
import { useCallback, useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StatusBadge } from "@/components/common/StatusBadge";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { UFS, docChars, formatCbo, onlyDigits, type StructureItem, type StructureTable } from "@/lib/sst";

const NONE = "__none";

export const STRUCTURE: Record<StructureTable, { singular: string; plural: string; hint: string; feminine?: boolean }> = {
  sst_units: { singular: "unidade", feminine: true, plural: "Unidades", hint: "Filiais, obras ou estabelecimentos da empresa." },
  sst_sectors: { singular: "setor", plural: "Setores", hint: "Ambientes de trabalho: produção, escritório, almoxarifado..." },
  sst_roles: { singular: "cargo", plural: "Cargos", hint: "Funções com o código CBO e a descrição das atividades (vão para ASO e PPP)." },
  sst_ghes: { singular: "GHE", plural: "GHE", hint: "Grupos Homogêneos de Exposição: quem fica exposto aos mesmos riscos." },
};

export function StructureList({ table, companyId, tenantId, units = [], onChanged }: {
  table: StructureTable;
  companyId: string;
  tenantId: string;
  units?: StructureItem[];
  onChanged?: () => void;
}) {
  const meta = STRUCTURE[table];
  const [items, setItems] = useState<StructureItem[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [edit, setEdit] = useState<Partial<StructureItem> | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await db.from(table).select("*").eq("company_id", companyId).order("name");
    if (error) toast.error(error.message);
    setItems((data as StructureItem[]) || []);
    // Quantos funcionários usam cada item (unidades também contam setores)
    const col = { sst_units: "unit_id", sst_sectors: "sector_id", sst_roles: "role_id", sst_ghes: "ghe_id" }[table];
    const { data: emp } = await db.from("sst_employees").select(col).eq("company_id", companyId).neq("status", "dismissed");
    const c: Record<string, number> = {};
    for (const e of (emp as any[]) || []) if (e[col]) c[e[col]] = (c[e[col]] || 0) + 1;
    setCounts(c);
    setLoading(false);
  }, [table, companyId]);

  useEffect(() => { load(); }, [load]);

  const save = async () => {
    if (!edit?.name?.trim()) { toast.error("Informe o nome."); return; }
    if (table === "sst_roles" && edit.cbo && onlyDigits(edit.cbo).length !== 6) { toast.error("O CBO tem 6 números (ex.: 7243-15)."); return; }
    setSaving(true);
    const values: Record<string, unknown> = { name: edit.name.trim(), description: edit.description || null, is_active: edit.is_active ?? true };
    if (table === "sst_units") Object.assign(values, { document: docChars(edit.document) || null, city: edit.city || null, state: edit.state || null, address: edit.address || null });
    if (table === "sst_sectors") values.unit_id = edit.unit_id || null;
    if (table === "sst_roles") values.cbo = onlyDigits(edit.cbo) || null;
    if (table === "sst_ghes") values.code = edit.code || null;
    const { error } = edit.id
      ? await db.from(table).update(values).eq("id", edit.id)
      : await db.from(table).insert({ ...values, tenant_id: tenantId, company_id: companyId });
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Salvo.");
    setEdit(null);
    load();
    onChanged?.();
  };

  const remove = async (it: StructureItem) => {
    if (!window.confirm(`Excluir "${it.name}"?`)) return;
    const { error } = await db.from(table).delete().eq("id", it.id);
    if (error) { toast.error(error.message); return; }
    toast.success("Excluído.");
    load();
    onChanged?.();
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{meta.hint}</p>
        <Button size="sm" onClick={() => setEdit({ is_active: true })}><Plus className="h-4 w-4 mr-1" />{meta.feminine ? "Nova" : "Novo"} {meta.singular}</Button>
      </div>
      {loading ? (
        <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin" /></div>
      ) : items.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">{meta.feminine ? `Nenhuma ${meta.singular} cadastrada.` : `Nenhum ${meta.singular} cadastrado.`}</CardContent></Card>
      ) : (
        <Card><CardContent className="divide-y p-0">
          {items.map((it) => (
            <div key={it.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {it.code ? <span className="text-muted-foreground mr-1">{it.code}</span> : null}{it.name}
                  {it.cbo ? <span className="ml-2 text-xs text-muted-foreground">CBO {formatCbo(it.cbo)}</span> : null}
                </p>
                <p className="text-xs text-muted-foreground line-clamp-1">
                  {[it.unit_id && units.find((u) => u.id === it.unit_id)?.name, it.city && `${it.city}${it.state ? "/" + it.state : ""}`, it.description].filter(Boolean).join(" · ") || "—"}
                </p>
              </div>
              <span className="text-xs text-muted-foreground whitespace-nowrap">{counts[it.id] || 0} func.</span>
              {!it.is_active && <StatusBadge status="inactive" />}
              <Button size="icon" variant="ghost" aria-label="Editar" onClick={() => setEdit(it)}><Pencil className="h-4 w-4" /></Button>
              <Button size="icon" variant="ghost" aria-label="Excluir" onClick={() => remove(it)}><Trash2 className="h-4 w-4" /></Button>
            </div>
          ))}
        </CardContent></Card>
      )}

      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{edit?.id ? `Editar ${meta.singular}` : `${meta.feminine ? "Nova" : "Novo"} ${meta.singular}`}</DialogTitle></DialogHeader>
          {edit && (
            <div className="grid gap-3">
              {table === "sst_ghes" && <div className="space-y-1"><Label>Código</Label><Input placeholder="GHE-01" value={edit.code || ""} onChange={(e) => setEdit({ ...edit, code: e.target.value })} /></div>}
              <div className="space-y-1"><Label>Nome *</Label><Input value={edit.name || ""} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></div>
              {table === "sst_roles" && <div className="space-y-1"><Label>CBO</Label><Input placeholder="0000-00" value={edit.cbo || ""} onChange={(e) => setEdit({ ...edit, cbo: e.target.value })} /></div>}
              {table === "sst_sectors" && units.length > 0 && (
                <div className="space-y-1">
                  <Label>Unidade</Label>
                  <Select value={edit.unit_id || NONE} onValueChange={(v) => setEdit({ ...edit, unit_id: v === NONE ? null : v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value={NONE}>Todas / não se aplica</SelectItem>{units.map((u) => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              )}
              {table === "sst_units" && (
                <>
                  <div className="space-y-1"><Label>CNPJ / CNO da unidade</Label><Input value={edit.document || ""} onChange={(e) => setEdit({ ...edit, document: e.target.value })} /></div>
                  <div className="space-y-1"><Label>Endereço</Label><Input value={edit.address || ""} onChange={(e) => setEdit({ ...edit, address: e.target.value })} /></div>
                  <div className="grid grid-cols-[1fr_90px] gap-2">
                    <div className="space-y-1"><Label>Cidade</Label><Input value={edit.city || ""} onChange={(e) => setEdit({ ...edit, city: e.target.value })} /></div>
                    <div className="space-y-1">
                      <Label>UF</Label>
                      <Select value={edit.state || NONE} onValueChange={(v) => setEdit({ ...edit, state: v === NONE ? null : v })}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent><SelectItem value={NONE}>—</SelectItem>{UFS.map((u) => <SelectItem key={u} value={u}>{u}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                  </div>
                </>
              )}
              <div className="space-y-1">
                <Label>{table === "sst_roles" ? "Descrição das atividades" : "Descrição"}</Label>
                <Textarea rows={3} value={edit.description || ""} onChange={(e) => setEdit({ ...edit, description: e.target.value })} />
              </div>
              <div className="flex items-center gap-2"><Switch id="st-active" checked={edit.is_active ?? true} onCheckedChange={(v) => setEdit({ ...edit, is_active: v })} /><Label htmlFor="st-active">Ativo</Label></div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEdit(null)}>Cancelar</Button>
            <Button onClick={save} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
