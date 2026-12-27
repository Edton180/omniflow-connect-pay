/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Inventário de riscos de uma empresa atendida (NR-1): perigo ou agente por setor, GHE ou cargo,
 * avaliação qualitativa ou quantitativa, nível pela matriz e medidas de controle.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { printRiskMap } from "@/lib/sst-reports";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { MatrixGrid, LevelBadge } from "@/components/sst/MatrixGrid";
import { db } from "@/lib/db";
import { SstAiButton } from "@/components/sst/SstAi";
import { toast } from "sonner";
import { Loader2, Map as MapIcon, Pencil, Plus, Trash2 } from "lucide-react";
import { fmtDate, type SstCompany, type StructureItem } from "@/lib/sst";
import { EXPOSURES, HAZARD_TYPES, INSALUBRITY, NR15_ANNEXES, NR16_ANNEXES, evaluate, pickMatrix, toMatrix, type RiskMatrixData, type SstRisk } from "@/lib/sst-risk";

const NONE = "__none";
const ALL = "__all";

type Lists = { sectors: StructureItem[]; ghes: StructureItem[]; roles: StructureItem[]; pros: { id: string; name: string }[] };

export function RiskInventory({ company, tenantId, onCompanyChanged }: { company: SstCompany; tenantId: string; onCompanyChanged?: () => void }) {
  const [risks, setRisks] = useState<SstRisk[]>([]);
  const [lists, setLists] = useState<Lists>({ sectors: [], ghes: [], roles: [], pros: [] });
  const [matrices, setMatrices] = useState<RiskMatrixData[]>([]);
  const [actions, setActions] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [place, setPlace] = useState(ALL);
  const [type, setType] = useState(ALL);
  const [edit, setEdit] = useState<Partial<SstRisk> | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const [r, s, g, ro, p, m, a] = await Promise.all([
      db.from("sst_risks").select("*").eq("company_id", company.id).order("score", { ascending: false, nullsFirst: false }),
      db.from("sst_sectors").select("*").eq("company_id", company.id).order("name"),
      db.from("sst_ghes").select("*").eq("company_id", company.id).order("name"),
      db.from("sst_roles").select("*").eq("company_id", company.id).order("name"),
      db.from("sst_professionals").select("id, name").eq("is_active", true).order("name"),
      db.from("sst_risk_matrices").select("*").order("name"),
      db.from("sst_actions").select("risk_id, status").eq("company_id", company.id),
    ]);
    if (r.error) toast.error(r.error.message);
    setRisks((r.data as SstRisk[]) || []);
    setLists({ sectors: (s.data as StructureItem[]) || [], ghes: (g.data as StructureItem[]) || [], roles: (ro.data as StructureItem[]) || [], pros: (p.data as any[]) || [] });
    setMatrices(((m.data as any[]) || []).map(toMatrix));
    const c: Record<string, number> = {};
    for (const x of (a.data as any[]) || []) if (x.risk_id && x.status !== "done" && x.status !== "canceled") c[x.risk_id] = (c[x.risk_id] || 0) + 1;
    setActions(c);
    setLoading(false);
  }, [company.id]);
  useEffect(() => { load(); }, [load]);

  const name = (arr: StructureItem[], id: string | null) => (id ? arr.find((x) => x.id === id)?.name : undefined);
  const where = (r: Partial<SstRisk>) => [name(lists.sectors, r.sector_id ?? null), name(lists.ghes, r.ghe_id ?? null) && `GHE ${name(lists.ghes, r.ghe_id ?? null)}`, name(lists.roles, r.role_id ?? null)].filter(Boolean).join(" · ") || "Empresa toda";

  const shown = useMemo(() => risks.filter((r) =>
    (type === ALL || r.hazard_type === type) &&
    (place === ALL || r.sector_id === place || r.ghe_id === place)), [risks, type, place]);

  const matrix = edit ? pickMatrix(matrices, company.risk_matrix_id, edit.matrix_id) : null;
  const preview = matrix && edit?.probability && edit?.severity ? evaluate(matrix, edit.probability, edit.severity) : null;

  const save = async () => {
    if (!edit) return;
    if (!edit.hazard?.trim()) { toast.error("Informe o perigo ou agente."); return; }
    setSaving(true);
    const num = (v: unknown) => (v === "" || v === null || v === undefined ? null : Number(v));
    const values = {
      sector_id: edit.sector_id || null, ghe_id: edit.ghe_id || null, role_id: edit.role_id || null,
      hazard_type: edit.hazard_type || "fisico", hazard: edit.hazard.trim(), esocial_code: edit.esocial_code || null,
      source: edit.source || null, damage: edit.damage || null, exposure: edit.exposure || null,
      assessment: edit.assessment || "qualitativa", technique: edit.technique || null, instrument: edit.instrument || null,
      measured_value: edit.assessment === "quantitativa" ? num(edit.measured_value) : null,
      limit_value: edit.assessment === "quantitativa" ? num(edit.limit_value) : null,
      unit: edit.assessment === "quantitativa" ? edit.unit || null : null,
      exposure_time: edit.exposure_time || null, special_activity: !!edit.special_activity,
      insalubrity: edit.insalubrity || null, insalubrity_annex: edit.insalubrity ? edit.insalubrity_annex || null : null, danger_annex: edit.danger_annex || null,
      matrix_id: matrix?.id ?? null, probability: edit.probability || null, severity: edit.severity || null,
      controls: edit.controls || null, epc: edit.epc || null, epi: edit.epi || null,
      assessed_at: edit.assessed_at || null, assessor_id: edit.assessor_id || null, is_active: edit.is_active ?? true,
    };
    const { error } = edit.id
      ? await db.from("sst_risks").update(values).eq("id", edit.id)
      : await db.from("sst_risks").insert({ ...values, tenant_id: tenantId, company_id: company.id });
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Risco salvo.");
    setEdit(null);
    load();
  };

  const remove = async (r: SstRisk) => {
    if (!window.confirm(`Excluir o risco "${r.hazard}"?`)) return;
    const { error } = await db.from("sst_risks").delete().eq("id", r.id);
    if (error) { toast.error(error.code === "in_use" || /em uso/.test(error.message) ? "Este risco tem ações no plano. Inative-o ou exclua as ações antes." : error.message); return; }
    toast.success("Risco excluído.");
    load();
  };

  const setCompanyMatrix = async (v: string) => {
    const { error } = await db.from("sst_companies").update({ risk_matrix_id: v === NONE ? null : v }).eq("id", company.id);
    if (error) { toast.error(error.message); return; }
    toast.success("Matriz da empresa alterada. Vale para os riscos avaliados daqui em diante.");
    onCompanyChanged?.();
  };

  const select = (label: string, value: string | null | undefined, items: { id: string; name: string }[], onChange: (v: string | null) => void, empty = "Não se aplica") => (
    <div className="space-y-1">
      <Label>{label}</Label>
      <Select value={value || NONE} onValueChange={(v) => onChange(v === NONE ? null : v)}>
        <SelectTrigger><SelectValue /></SelectTrigger>
        <SelectContent><SelectItem value={NONE}>{empty}</SelectItem>{items.map((i) => <SelectItem key={i.id} value={i.id}>{i.name}</SelectItem>)}</SelectContent>
      </Select>
    </div>
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <Select value={place} onValueChange={setPlace}>
            <SelectTrigger className="w-52" aria-label="Filtrar por setor ou GHE"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Todos os setores e GHE</SelectItem>
              {lists.sectors.map((s) => <SelectItem key={s.id} value={s.id}>Setor: {s.name}</SelectItem>)}
              {lists.ghes.map((g) => <SelectItem key={g.id} value={g.id}>GHE: {g.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={type} onValueChange={setType}>
            <SelectTrigger className="w-44" aria-label="Filtrar por tipo"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value={ALL}>Todos os tipos</SelectItem>{Object.entries(HAZARD_TYPES).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">Matriz desta empresa</Label>
            <Select value={company.risk_matrix_id || NONE} onValueChange={setCompanyMatrix}>
              <SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value={NONE}>Padrão da clínica</SelectItem>{matrices.map((m) => <SelectItem key={m.id!} value={m.id!}>{m.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <Button size="sm" variant="outline" onClick={() => printRiskMap({ tenant: tenantId, companyId: company.id })}><MapIcon className="h-4 w-4 mr-1" />Mapa de riscos</Button>
          <SstAiButton tenant={tenantId} kind="photo" companyId={company.id} onApplied={load} />
          <Button size="sm" onClick={() => setEdit({ hazard_type: "fisico", assessment: "qualitativa", exposure: "habitual", is_active: true, assessed_at: new Date().toISOString().slice(0, 10) })}><Plus className="h-4 w-4 mr-1" />Novo risco</Button>
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin" /></div>
      ) : shown.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">{risks.length ? "Nenhum risco com esse filtro." : "Nenhum risco no inventário. Comece pelos setores com mais funcionários."}</CardContent></Card>
      ) : (
        <Card><CardContent className="p-0 overflow-x-auto">
          <Table>
            <TableHeader><TableRow>
              <TableHead>Perigo / agente</TableHead><TableHead>Onde</TableHead><TableHead>Avaliação</TableHead><TableHead>Nível</TableHead><TableHead className="text-right">Ações abertas</TableHead><TableHead className="w-24" />
            </TableRow></TableHeader>
            <TableBody>
              {shown.map((r) => (
                <TableRow key={r.id} className={r.is_active ? "" : "opacity-60"}>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: HAZARD_TYPES[r.hazard_type]?.color }} title={HAZARD_TYPES[r.hazard_type]?.label} />
                      <div className="min-w-0">
                        <p className="font-medium">{r.hazard}{r.special_activity && <span className="ml-2 text-[10px] uppercase tracking-wide text-amber-600">aposentadoria especial</span>}{r.insalubrity && <span className="ml-2 text-[10px] uppercase tracking-wide text-amber-600">insalubre</span>}{r.danger_annex && <span className="ml-2 text-[10px] uppercase tracking-wide text-red-600">perigoso</span>}</p>
                        <p className="text-xs text-muted-foreground">{HAZARD_TYPES[r.hazard_type]?.label}{r.source ? ` · ${r.source}` : ""}</p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-sm">{where(r)}</TableCell>
                  <TableCell className="text-sm">
                    {r.assessment === "quantitativa" && r.measured_value != null ? <>{r.measured_value} {r.unit}{r.limit_value != null && <span className={r.measured_value > r.limit_value ? "text-destructive font-medium" : "text-muted-foreground"}> / limite {r.limit_value}</span>}</> : <span className="text-muted-foreground">Qualitativa</span>}
                    {r.assessed_at && <p className="text-xs text-muted-foreground">{fmtDate(r.assessed_at)}</p>}
                  </TableCell>
                  <TableCell><LevelBadge level={r.level} color={r.level_color} score={r.score} /></TableCell>
                  <TableCell className="text-right text-sm">{actions[r.id] || 0}</TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    <Button size="icon" variant="ghost" aria-label="Editar" onClick={() => setEdit(r)}><Pencil className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" aria-label="Excluir" onClick={() => remove(r)}><Trash2 className="h-4 w-4" /></Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent></Card>
      )}

      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{edit?.id ? "Editar risco" : "Novo risco no inventário"}</DialogTitle></DialogHeader>
          {edit && matrix && (
            <div className="grid gap-4">
              <section className="grid gap-3 sm:grid-cols-[200px_1fr]">
                <div className="space-y-1">
                  <Label>Tipo *</Label>
                  <Select value={edit.hazard_type || "fisico"} onValueChange={(v) => setEdit({ ...edit, hazard_type: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{Object.entries(HAZARD_TYPES).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-1"><Label>Perigo ou agente *</Label><Input value={edit.hazard || ""} placeholder="Ex.: Ruído contínuo, poeira de sílica, queda de altura" onChange={(e) => setEdit({ ...edit, hazard: e.target.value })} /></div>
              </section>
              <section className="grid gap-3 sm:grid-cols-3">
                {select("Setor", edit.sector_id, lists.sectors, (v) => setEdit({ ...edit, sector_id: v }), "Empresa toda")}
                {select("GHE", edit.ghe_id, lists.ghes, (v) => setEdit({ ...edit, ghe_id: v }))}
                {select("Cargo", edit.role_id, lists.roles, (v) => setEdit({ ...edit, role_id: v }))}
              </section>
              <section className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1"><Label>Fonte geradora / atividade</Label><Input value={edit.source || ""} onChange={(e) => setEdit({ ...edit, source: e.target.value })} /></div>
                <div className="space-y-1">
                  <Label>Exposição</Label>
                  <Select value={edit.exposure || NONE} onValueChange={(v) => setEdit({ ...edit, exposure: v === NONE ? null : v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value={NONE}>—</SelectItem>{Object.entries(EXPOSURES).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div className="space-y-1 sm:col-span-2"><Label>Possíveis lesões ou agravos à saúde</Label><Textarea rows={2} value={edit.damage || ""} onChange={(e) => setEdit({ ...edit, damage: e.target.value })} /></div>
              </section>

              <section className="space-y-3 rounded-lg border p-3">
                <div className="flex flex-wrap items-center gap-4">
                  <Label>Avaliação</Label>
                  {(["qualitativa", "quantitativa"] as const).map((a) => (
                    <label key={a} className="flex items-center gap-1.5 text-sm"><input type="radio" name="assessment" checked={(edit.assessment || "qualitativa") === a} onChange={() => setEdit({ ...edit, assessment: a })} />{a === "qualitativa" ? "Qualitativa" : "Quantitativa (medição)"}</label>
                  ))}
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1"><Label>Técnica / metodologia</Label><Input value={edit.technique || ""} placeholder="Ex.: NHO 01 da Fundacentro" onChange={(e) => setEdit({ ...edit, technique: e.target.value })} /></div>
                  <div className="space-y-1"><Label>Instrumento de medição</Label><Input value={edit.instrument || ""} placeholder="Ex.: dosímetro, nº de série" onChange={(e) => setEdit({ ...edit, instrument: e.target.value })} /></div>
                </div>
                {edit.assessment === "quantitativa" && (
                  <div className="grid gap-3 grid-cols-3">
                    <div className="space-y-1"><Label>Valor medido</Label><Input type="number" step="any" value={edit.measured_value ?? ""} onChange={(e) => setEdit({ ...edit, measured_value: e.target.value as any })} /></div>
                    <div className="space-y-1"><Label>Limite de tolerância</Label><Input type="number" step="any" value={edit.limit_value ?? ""} onChange={(e) => setEdit({ ...edit, limit_value: e.target.value as any })} /></div>
                    <div className="space-y-1"><Label>Unidade</Label><Input value={edit.unit || ""} placeholder="dB(A), mg/m³..." onChange={(e) => setEdit({ ...edit, unit: e.target.value })} /></div>
                  </div>
                )}
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1"><Label>Tempo de exposição</Label><Input value={edit.exposure_time || ""} placeholder="Ex.: 8 h/dia" onChange={(e) => setEdit({ ...edit, exposure_time: e.target.value })} /></div>
                  <div className="space-y-1"><Label>Código eSocial (tabela 24)</Label><Input value={edit.esocial_code || ""} placeholder="00.00.000" onChange={(e) => setEdit({ ...edit, esocial_code: e.target.value })} /></div>
                  <div className="space-y-1"><Label>Data da avaliação</Label><Input type="date" value={edit.assessed_at?.slice(0, 10) || ""} onChange={(e) => setEdit({ ...edit, assessed_at: e.target.value })} /></div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 items-end">
                  {select("Avaliado por", edit.assessor_id, lists.pros, (v) => setEdit({ ...edit, assessor_id: v }), "—")}
                  <div className="flex items-center gap-2 pb-2"><Switch id="rk-special" checked={!!edit.special_activity} onCheckedChange={(v) => setEdit({ ...edit, special_activity: v })} /><Label htmlFor="rk-special">Atividade especial (aposentadoria especial)</Label></div>
                </div>
                <div className="grid gap-3 sm:grid-cols-3">
                  {select("Insalubridade (NR-15)", edit.insalubrity, Object.entries(INSALUBRITY).map(([id, name]) => ({ id, name })), (v) => setEdit({ ...edit, insalubrity: v as SstRisk["insalubrity"] }), "Não insalubre")}
                  {select("Anexo da NR-15", edit.insalubrity_annex, NR15_ANNEXES.map((a) => ({ id: a, name: a })), (v) => setEdit({ ...edit, insalubrity_annex: v }), "—")}
                  {select("Periculosidade (NR-16)", edit.danger_annex, NR16_ANNEXES.map((a) => ({ id: a, name: a })), (v) => setEdit({ ...edit, danger_annex: v }), "Não perigoso")}
                </div>
              </section>

              <section className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label>Nível do risco: clique na célula ({matrix.name})</Label>
                  {preview ? <LevelBadge level={preview.level} color={preview.color} score={preview.score} /> : <span className="text-xs text-muted-foreground">Sem avaliação na matriz</span>}
                </div>
                <MatrixGrid matrix={matrix} value={{ p: edit.probability ?? null, s: edit.severity ?? null }} onPick={(p, s) => setEdit({ ...edit, probability: p, severity: s })} />
                {edit.probability && <Button type="button" variant="link" size="sm" className="px-0" onClick={() => setEdit({ ...edit, probability: null, severity: null })}>Limpar avaliação</Button>}
              </section>

              <section className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1"><Label>Medidas de controle existentes</Label><Textarea rows={3} value={edit.controls || ""} onChange={(e) => setEdit({ ...edit, controls: e.target.value })} /></div>
                <div className="space-y-1"><Label>EPC</Label><Textarea rows={3} value={edit.epc || ""} onChange={(e) => setEdit({ ...edit, epc: e.target.value })} /></div>
                <div className="space-y-1"><Label>EPI</Label><Textarea rows={3} value={edit.epi || ""} placeholder="Ex.: protetor auricular CA 00000" onChange={(e) => setEdit({ ...edit, epi: e.target.value })} /></div>
              </section>
              <div className="flex items-center gap-2"><Switch id="rk-active" checked={edit.is_active ?? true} onCheckedChange={(v) => setEdit({ ...edit, is_active: v })} /><Label htmlFor="rk-active">Ativo (entra no inventário e no PGR)</Label></div>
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
