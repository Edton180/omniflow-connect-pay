/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho › Matriz de risco: tamanho (2 a 10 níveis), nomes, fórmula e faixas com
 * cor. A matriz padrão vale para todas as empresas; cada empresa pode usar outra.
 * Só o administrador altera; a equipe consulta.
 */
import { useCallback, useEffect, useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { MatrixGrid } from "@/components/sst/MatrixGrid";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { Grid3x3, Loader2, Minus, Pencil, Plus, Trash2 } from "lucide-react";
import { BUILTIN_MATRIX, matrixProblem, maxScore, toMatrix, type RiskMatrixData } from "@/lib/sst-risk";

const COLORS = ["#16a34a", "#84cc16", "#eab308", "#f97316", "#dc2626", "#7f1d1d"];

/** Distribui faixas iguais até a nota máxima, para começar uma matriz de outro tamanho. */
function defaultBands(m: RiskMatrixData) {
  const top = maxScore(m);
  const names = ["Baixo", "Moderado", "Alto", "Crítico"];
  return names.map((label, i) => ({ label, color: [COLORS[0], COLORS[2], COLORS[3], COLORS[4]][i], max: i === names.length - 1 ? top : Math.max(i + 1, Math.round((top * (i + 1)) / names.length)) }));
}

export default function SstRiskMatrix() {
  const { effectiveTenantId, hasRole, isSuperAdmin } = useAuth();
  const canEdit = isSuperAdmin || hasRole?.("tenant_admin");
  const [items, setItems] = useState<RiskMatrixData[]>([]);
  const [loading, setLoading] = useState(true);
  const [edit, setEdit] = useState<RiskMatrixData | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!effectiveTenantId) return;
    setLoading(true);
    const { data, error } = await db.from("sst_risk_matrices").select("*").eq("tenant_id", effectiveTenantId).order("name");
    if (error) toast.error(error.message);
    setItems(((data as any[]) || []).map(toMatrix));
    setLoading(false);
  }, [effectiveTenantId]);
  useEffect(() => { load(); }, [load]);

  const resize = (key: "probability_labels" | "severity_labels", delta: number) => {
    if (!edit) return;
    const labels = [...edit[key]];
    if (delta > 0 && labels.length < 10) labels.push(`Nível ${labels.length + 1}`);
    if (delta < 0 && labels.length > 2) labels.pop();
    const next = { ...edit, [key]: labels };
    setEdit({ ...next, bands: defaultBands(next) });
  };

  const save = async () => {
    if (!edit || !effectiveTenantId) return;
    if (!edit.name?.trim()) { toast.error("Dê um nome à matriz."); return; }
    const problem = matrixProblem(edit);
    if (problem) { toast.error(problem); return; }
    setSaving(true);
    const values = { name: edit.name.trim(), probability_labels: edit.probability_labels.map((l) => l.trim()), severity_labels: edit.severity_labels.map((l) => l.trim()), formula: edit.formula, bands: edit.bands, is_default: !!edit.is_default };
    const { error } = edit.id ? await db.from("sst_risk_matrices").update(values).eq("id", edit.id) : await db.from("sst_risk_matrices").insert({ ...values, tenant_id: effectiveTenantId });
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Matriz salva. Os riscos avaliados nela foram recalculados.");
    setEdit(null);
    load();
  };

  const remove = async (m: RiskMatrixData) => {
    if (!window.confirm(`Excluir a matriz "${m.name}"?`)) return;
    const { error } = await db.from("sst_risk_matrices").delete().eq("id", m.id!);
    if (error) { toast.error(error.message); return; }
    toast.success("Matriz excluída.");
    load();
  };

  const hasDefault = items.some((m) => m.is_default);
  const all = hasDefault ? items : [{ ...BUILTIN_MATRIX, is_default: true }, ...items];

  return (
    <AppLayout>
      <div className="p-4 md:p-8 space-y-6 max-w-6xl mx-auto">
        <PageHeader icon={Grid3x3} title="Matriz de risco" description="Como a probabilidade e a severidade viram o nível do risco no inventário e no PGR."
          actions={canEdit ? <Button onClick={() => setEdit({ ...BUILTIN_MATRIX, name: "", is_default: !hasDefault })}><Plus className="h-4 w-4 mr-2" />Nova matriz</Button> : undefined} />
        {loading ? (
          <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" /></div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {all.map((m) => (
              <Card key={m.id ?? "builtin"}>
                <CardHeader className="flex flex-row items-start justify-between gap-2 space-y-0">
                  <div>
                    <CardTitle className="text-base flex items-center gap-2">{m.name}{m.is_default && <Badge variant="secondary">Padrão</Badge>}</CardTitle>
                    <p className="text-xs text-muted-foreground mt-1">
                      {m.probability_labels.length} × {m.severity_labels.length} · nota = {m.formula === "sum" ? "probabilidade + severidade" : "probabilidade × severidade"}
                      {!m.id && " · usada enquanto a clínica não cadastra a sua"}
                    </p>
                  </div>
                  {canEdit && m.id && (
                    <div className="flex">
                      <Button size="icon" variant="ghost" aria-label="Editar" onClick={() => setEdit(m)}><Pencil className="h-4 w-4" /></Button>
                      <Button size="icon" variant="ghost" aria-label="Excluir" onClick={() => remove(m)}><Trash2 className="h-4 w-4" /></Button>
                    </div>
                  )}
                </CardHeader>
                <CardContent className="space-y-3">
                  <MatrixGrid matrix={m} compact />
                  <div className="flex flex-wrap gap-2">
                    {m.bands.map((b, i) => (
                      <span key={i} className="inline-flex items-center gap-1.5 text-xs"><span className="h-3 w-3 rounded-sm" style={{ background: b.color }} />{b.label} (até {b.max})</span>
                    ))}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{edit?.id ? "Editar matriz" : "Nova matriz de risco"}</DialogTitle></DialogHeader>
          {edit && (
            <div className="grid gap-4">
              <div className="grid gap-3 sm:grid-cols-[1fr_220px]">
                <div className="space-y-1"><Label>Nome *</Label><Input value={edit.name || ""} placeholder="Ex.: Matriz 4 × 4 da clínica" onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></div>
                <div className="space-y-1">
                  <Label>Fórmula da nota</Label>
                  <Select value={edit.formula} onValueChange={(v) => { const next = { ...edit, formula: v as "multiply" | "sum" }; setEdit({ ...next, bands: defaultBands(next) }); }}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="multiply">Probabilidade × severidade</SelectItem><SelectItem value="sum">Probabilidade + severidade</SelectItem></SelectContent>
                  </Select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                {(["probability_labels", "severity_labels"] as const).map((key) => (
                  <div key={key} className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label>{key === "probability_labels" ? "Níveis de probabilidade" : "Níveis de severidade"} ({edit[key].length})</Label>
                      <div className="flex gap-1">
                        <Button type="button" size="icon" variant="outline" className="h-7 w-7" aria-label="Tirar nível" onClick={() => resize(key, -1)} disabled={edit[key].length <= 2}><Minus className="h-3 w-3" /></Button>
                        <Button type="button" size="icon" variant="outline" className="h-7 w-7" aria-label="Pôr nível" onClick={() => resize(key, 1)} disabled={edit[key].length >= 10}><Plus className="h-3 w-3" /></Button>
                      </div>
                    </div>
                    {edit[key].map((l, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <span className="w-5 text-right text-xs text-muted-foreground">{i + 1}</span>
                        <Input value={l} aria-label={`Nível ${i + 1}`} onChange={(e) => { const labels = [...edit[key]]; labels[i] = e.target.value; setEdit({ ...edit, [key]: labels }); }} />
                      </div>
                    ))}
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label>Faixas de nível (nota máxima de cada uma; a última vai até {maxScore(edit)})</Label>
                  <div className="flex gap-1">
                    <Button type="button" size="sm" variant="outline" disabled={edit.bands.length <= 1} onClick={() => setEdit({ ...edit, bands: edit.bands.slice(0, -1).map((b, i, a) => (i === a.length - 1 ? { ...b, max: maxScore(edit) } : b)) })}>Tirar faixa</Button>
                    <Button type="button" size="sm" variant="outline" disabled={edit.bands.length >= 6} onClick={() => setEdit({ ...edit, bands: [...edit.bands, { max: maxScore(edit) + 1, label: "Nova faixa", color: COLORS[edit.bands.length % COLORS.length] }] })}>Pôr faixa</Button>
                  </div>
                </div>
                {edit.bands.map((b, i) => (
                  <div key={i} className="grid grid-cols-[48px_1fr_110px] items-center gap-2">
                    <input type="color" aria-label="Cor da faixa" className="h-9 w-12 cursor-pointer rounded border bg-transparent" value={b.color} onChange={(e) => { const bands = [...edit.bands]; bands[i] = { ...b, color: e.target.value }; setEdit({ ...edit, bands }); }} />
                    <Input value={b.label} aria-label="Nome da faixa" onChange={(e) => { const bands = [...edit.bands]; bands[i] = { ...b, label: e.target.value }; setEdit({ ...edit, bands }); }} />
                    <Input type="number" min={1} aria-label="Nota máxima" value={b.max} onChange={(e) => { const bands = [...edit.bands]; bands[i] = { ...b, max: Number(e.target.value) }; setEdit({ ...edit, bands }); }} />
                  </div>
                ))}
                {matrixProblem(edit) && <p className="text-xs text-destructive">{matrixProblem(edit)}</p>}
              </div>

              {!matrixProblem(edit) && <MatrixGrid matrix={edit} />}
              <div className="flex items-center gap-2"><Switch id="mx-default" checked={!!edit.is_default} onCheckedChange={(v) => setEdit({ ...edit, is_default: v })} /><Label htmlFor="mx-default">Matriz padrão para as empresas</Label></div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEdit(null)}>Cancelar</Button>
            <Button onClick={save} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
