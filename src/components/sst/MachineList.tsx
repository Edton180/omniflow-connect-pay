/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Máquinas e equipamentos (NR-12) de uma empresa atendida e as não conformidades de cada uma.
 * A não conformidade pode virar ação do plano de ação: concluir a ação corrige a não conformidade
 * e a situação da máquina é recalculada pelo servidor (interditada só muda por aqui).
 */
import { Fragment, useCallback, useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { db } from "@/lib/db";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { ChevronDown, ChevronRight, Cog, ListChecks, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { fmtDate } from "@/lib/sst";
import { ENERGIES, MACHINE_STATUS, NR12_TOPICS, SEVERITY, type SstMachine, type SstMachineFinding } from "@/lib/sst-machines";

const NONE = "__none";
type FindingForm = Partial<SstMachineFinding> & { machine_id: string; makeAction?: boolean };

export function MachineList({ companyId, tenantId }: { companyId: string; tenantId: string }) {
  const [machines, setMachines] = useState<SstMachine[]>([]);
  const [findings, setFindings] = useState<SstMachineFinding[]>([]);
  const [sectors, setSectors] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<string | null>(null);
  const [edit, setEdit] = useState<Partial<SstMachine> | null>(null);
  const [finding, setFinding] = useState<FindingForm | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const [m, f, s] = await Promise.all([
      db.from("sst_machines").select("*").eq("company_id", companyId).order("name"),
      db.from("sst_machine_findings").select("*").eq("company_id", companyId).order("created_at"),
      db.from("sst_sectors").select("id, name").eq("company_id", companyId).order("name"),
    ]);
    if (m.error) toast.error(m.error.message);
    setMachines((m.data as SstMachine[]) || []);
    setFindings((f.data as SstMachineFinding[]) || []);
    setSectors((s.data as any[]) || []);
    setLoading(false);
  }, [companyId]);
  useEffect(() => { load(); }, [load]);

  const saveMachine = async () => {
    if (!edit) return;
    if (!edit.name?.trim()) { toast.error("Dê um nome à máquina."); return; }
    setSaving(true);
    const year = edit.year ? Number(edit.year) : null;
    const values = {
      name: edit.name.trim(), kind: edit.kind || null, manufacturer: edit.manufacturer || null, model: edit.model || null, serial_number: edit.serial_number || null,
      year: year && year > 1800 && year < 2200 ? year : null, capacity: edit.capacity || null, energy: edit.energy || null, sector_id: edit.sector_id || null,
      location: edit.location || null, inspected_at: edit.inspected_at || null, has_manual: !!edit.has_manual, operators_trained: !!edit.operators_trained,
      notes: edit.notes || null, is_active: edit.is_active ?? true, status: edit.status === "blocked" ? "blocked" : "adequate",
    };
    const { error } = edit.id
      ? await db.from("sst_machines").update(values).eq("id", edit.id)
      : await db.from("sst_machines").insert({ ...values, tenant_id: tenantId, company_id: companyId });
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Máquina salva.");
    setEdit(null);
    load();
  };

  const removeMachine = async (m: SstMachine) => {
    if (!window.confirm(`Excluir a máquina "${m.name}"?`)) return;
    const { error } = await db.from("sst_machines").delete().eq("id", m.id);
    if (error) { toast.error(error.message); return; }
    load();
  };

  /** Ação nova no plano de ação para corrigir a não conformidade. */
  const createAction = async (machine: SstMachine | undefined, f: Pick<SstMachineFinding, "topic" | "description">) => {
    const { data, error } = await db.from("sst_actions").insert({
      tenant_id: tenantId, company_id: companyId, title: `${machine?.name ?? "Máquina"}: ${f.description}`.slice(0, 200), // sst_actions.title é varchar(200)
      description: `NR-12 · ${NR12_TOPICS[f.topic] ?? f.topic}`, control: "engenharia", status: "pending",
    }).select("id").single();
    if (error) { toast.error(error.message); return null; }
    return (data as any).id as string;
  };

  const saveFinding = async () => {
    if (!finding) return;
    if (!finding.topic || !finding.description?.trim()) { toast.error("Escolha o assunto e descreva a não conformidade."); return; }
    setSaving(true);
    const machine = machines.find((m) => m.id === finding.machine_id);
    let actionId = finding.action_id ?? null;
    if (finding.makeAction && !actionId) {
      actionId = await createAction(machine, { topic: finding.topic, description: finding.description.trim() });
      if (!actionId) { setSaving(false); return; } // erro já mostrado; nada gravado sem a ação pedida
    }
    const values = { topic: finding.topic, description: finding.description.trim(), severity: finding.severity || "medium", action_id: actionId };
    const { error } = finding.id
      ? await db.from("sst_machine_findings").update(values).eq("id", finding.id)
      : await db.from("sst_machine_findings").insert({ ...values, tenant_id: tenantId, company_id: companyId, machine_id: finding.machine_id });
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success(finding.makeAction && !finding.action_id ? "Não conformidade salva e ação criada no plano." : "Não conformidade salva.");
    setFinding(null);
    load();
  };

  const toggleFixed = async (f: SstMachineFinding) => {
    const { error } = await db.from("sst_machine_findings").update({ status: f.status === "open" ? "fixed" : "open" }).eq("id", f.id);
    if (error) { toast.error(error.message); return; }
    load();
  };

  const linkAction = async (f: SstMachineFinding) => {
    const id = await createAction(machines.find((m) => m.id === f.machine_id), f);
    if (!id) return;
    const { error } = await db.from("sst_machine_findings").update({ action_id: id }).eq("id", f.id);
    if (error) { toast.error(error.message); return; }
    toast.success("Ação criada no plano de ação.");
    load();
  };

  const removeFinding = async (f: SstMachineFinding) => {
    if (!window.confirm("Excluir esta não conformidade?")) return;
    const { error } = await db.from("sst_machine_findings").delete().eq("id", f.id);
    if (error) { toast.error(error.message); return; }
    load();
  };

  const sectorName = (id: string | null) => sectors.find((s) => s.id === id)?.name;
  const counts = { total: machines.filter((m) => m.is_active).length, pending: machines.filter((m) => m.is_active && m.status === "pending").length, blocked: machines.filter((m) => m.is_active && m.status === "blocked").length };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {counts.total} máquina{counts.total === 1 ? "" : "s"}
          {counts.pending > 0 && <span className="text-amber-600"> · {counts.pending} com pendências</span>}
          {counts.blocked > 0 && <span className="text-destructive"> · {counts.blocked} interditada{counts.blocked > 1 ? "s" : ""}</span>}
        </p>
        <Button size="sm" onClick={() => setEdit({ is_active: true, status: "adequate" })}><Plus className="h-4 w-4 mr-1" />Nova máquina</Button>
      </div>

      {loading ? (
        <div className="flex justify-center py-10"><Loader2 className="h-5 w-5 animate-spin" /></div>
      ) : machines.length === 0 ? (
        <Card><CardContent className="py-10 text-center text-sm text-muted-foreground">Nenhuma máquina cadastrada. Cadastre prensas, tornos, serras e outros equipamentos para registrar as não conformidades da NR-12.</CardContent></Card>
      ) : (
        <Card><CardContent className="divide-y p-0">
          {machines.map((m) => {
            const list = findings.filter((f) => f.machine_id === m.id);
            const openCount = list.filter((f) => f.status === "open").length;
            const expanded = open === m.id;
            return (
              <Fragment key={m.id}>
                <div className={cn("flex flex-wrap items-center gap-3 px-4 py-3", !m.is_active && "opacity-60")}>
                  <Button size="icon" variant="ghost" aria-label={expanded ? "Fechar não conformidades" : "Ver não conformidades"} aria-expanded={expanded} onClick={() => setOpen(expanded ? null : m.id)}>
                    {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                  </Button>
                  <Cog className="h-5 w-5 text-muted-foreground shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{m.name}{!m.is_active && <span className="text-xs text-muted-foreground font-normal"> · inativa</span>}</p>
                    <p className="text-xs text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 mt-0.5">
                      {[m.kind, m.manufacturer, m.model].filter(Boolean).length > 0 && <span>{[m.kind, m.manufacturer, m.model].filter(Boolean).join(" · ")}</span>}
                      {m.serial_number && <span>Série {m.serial_number}</span>}
                      {sectorName(m.sector_id) && <span>Setor: {sectorName(m.sector_id)}</span>}
                      {m.inspected_at && <span>Inspeção {fmtDate(m.inspected_at)}</span>}
                      {!m.has_manual && <span className="text-amber-600">Sem manual</span>}
                      {!m.operators_trained && <span className="text-amber-600">Operadores sem capacitação</span>}
                    </p>
                  </div>
                  <button type="button" className="text-xs underline text-muted-foreground" onClick={() => setOpen(expanded ? null : m.id)}>{openCount} aberta{openCount === 1 ? "" : "s"} de {list.length}</button>
                  <span className={cn("rounded-full px-2 py-0.5 text-xs", MACHINE_STATUS[m.status].tone)}>{MACHINE_STATUS[m.status].label}</span>
                  <Button size="icon" variant="ghost" aria-label="Editar máquina" onClick={() => setEdit(m)}><Pencil className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" aria-label="Excluir máquina" onClick={() => removeMachine(m)}><Trash2 className="h-4 w-4" /></Button>
                </div>
                {expanded && (
                  <div className="bg-muted/30 px-4 py-3 space-y-2">
                    {list.length === 0 && <p className="text-sm text-muted-foreground">Nenhuma não conformidade registrada.</p>}
                    {list.map((f) => (
                      <div key={f.id} className="flex flex-wrap items-center gap-3 rounded-md border bg-background px-3 py-2">
                        <Checkbox checked={f.status === "fixed"} onCheckedChange={() => toggleFixed(f)} aria-label="Corrigida" />
                        <div className="min-w-0 flex-1">
                          <p className={cn("text-sm", f.status === "fixed" && "line-through text-muted-foreground")}>{f.description}</p>
                          <p className="text-xs text-muted-foreground">{NR12_TOPICS[f.topic] ?? f.topic}{f.fixed_at && ` · corrigida em ${fmtDate(f.fixed_at)}`}{f.action_id && " · no plano de ação"}</p>
                        </div>
                        <span className={cn("rounded-full px-2 py-0.5 text-xs", SEVERITY[f.severity].tone)}>{SEVERITY[f.severity].label}</span>
                        {!f.action_id && f.status === "open" && <Button size="sm" variant="outline" onClick={() => linkAction(f)}><ListChecks className="h-4 w-4 mr-1" />Criar ação</Button>}
                        <Button size="icon" variant="ghost" aria-label="Editar não conformidade" onClick={() => setFinding(f)}><Pencil className="h-4 w-4" /></Button>
                        <Button size="icon" variant="ghost" aria-label="Excluir não conformidade" onClick={() => removeFinding(f)}><Trash2 className="h-4 w-4" /></Button>
                      </div>
                    ))}
                    <Button size="sm" variant="outline" onClick={() => setFinding({ machine_id: m.id, severity: "medium", makeAction: true })}><Plus className="h-4 w-4 mr-1" />Não conformidade</Button>
                  </div>
                )}
              </Fragment>
            );
          })}
        </CardContent></Card>
      )}

      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>{edit?.id ? "Editar máquina" : "Nova máquina ou equipamento"}</DialogTitle></DialogHeader>
          {edit && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2"><Label>Nome *</Label><Input value={edit.name || ""} placeholder="Ex.: Prensa excêntrica 40 t" onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></div>
              <div className="space-y-1"><Label>Tipo</Label><Input value={edit.kind || ""} placeholder="Prensa, torno, serra..." onChange={(e) => setEdit({ ...edit, kind: e.target.value })} /></div>
              <div className="space-y-1">
                <Label>Setor</Label>
                <Select value={edit.sector_id || NONE} onValueChange={(v) => setEdit({ ...edit, sector_id: v === NONE ? null : v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value={NONE}>—</SelectItem>{sectors.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1"><Label>Fabricante</Label><Input value={edit.manufacturer || ""} onChange={(e) => setEdit({ ...edit, manufacturer: e.target.value })} /></div>
              <div className="space-y-1"><Label>Modelo</Label><Input value={edit.model || ""} onChange={(e) => setEdit({ ...edit, model: e.target.value })} /></div>
              <div className="space-y-1"><Label>Número de série</Label><Input value={edit.serial_number || ""} onChange={(e) => setEdit({ ...edit, serial_number: e.target.value })} /></div>
              <div className="space-y-1"><Label>Ano de fabricação</Label><Input type="number" value={edit.year ?? ""} onChange={(e) => setEdit({ ...edit, year: e.target.value ? Number(e.target.value) : null })} /></div>
              <div className="space-y-1"><Label>Capacidade</Label><Input value={edit.capacity || ""} placeholder="Ex.: 40 t, 5 cv" onChange={(e) => setEdit({ ...edit, capacity: e.target.value })} /></div>
              <div className="space-y-1">
                <Label>Energia</Label>
                <Select value={edit.energy || NONE} onValueChange={(v) => setEdit({ ...edit, energy: v === NONE ? null : v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value={NONE}>—</SelectItem>{ENERGIES.map((e) => <SelectItem key={e} value={e}>{e}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1"><Label>Localização</Label><Input value={edit.location || ""} onChange={(e) => setEdit({ ...edit, location: e.target.value })} /></div>
              <div className="space-y-1"><Label>Última inspeção</Label><Input type="date" value={edit.inspected_at?.slice(0, 10) || ""} onChange={(e) => setEdit({ ...edit, inspected_at: e.target.value })} /></div>
              <div className="space-y-2 sm:col-span-2">
                <label className="flex items-center gap-2 text-sm"><Checkbox checked={!!edit.has_manual} onCheckedChange={(v) => setEdit({ ...edit, has_manual: !!v })} />Tem manual em português</label>
                <label className="flex items-center gap-2 text-sm"><Checkbox checked={!!edit.operators_trained} onCheckedChange={(v) => setEdit({ ...edit, operators_trained: !!v })} />Operadores capacitados (NR-12)</label>
                <label className="flex items-center gap-2 text-sm"><Checkbox checked={edit.status === "blocked"} onCheckedChange={(v) => setEdit({ ...edit, status: v ? "blocked" : "adequate" })} />Máquina interditada</label>
                <label className="flex items-center gap-2 text-sm"><Checkbox checked={edit.is_active ?? true} onCheckedChange={(v) => setEdit({ ...edit, is_active: !!v })} />Ativa</label>
              </div>
              <div className="space-y-1 sm:col-span-2"><Label>Observações</Label><Textarea rows={2} value={edit.notes || ""} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} /></div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEdit(null)}>Cancelar</Button>
            <Button onClick={saveMachine} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!finding} onOpenChange={(o) => !o && setFinding(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{finding?.id ? "Editar não conformidade" : "Nova não conformidade"}</DialogTitle></DialogHeader>
          {finding && (
            <div className="grid gap-3">
              <div className="space-y-1">
                <Label>Assunto da NR-12 *</Label>
                <Select value={finding.topic || NONE} onValueChange={(v) => setFinding({ ...finding, topic: v === NONE ? undefined : v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value={NONE}>Escolha...</SelectItem>{Object.entries(NR12_TOPICS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1"><Label>O que está errado *</Label><Textarea rows={3} value={finding.description || ""} placeholder="Ex.: Zona de prensagem sem proteção fixa ou cortina de luz" onChange={(e) => setFinding({ ...finding, description: e.target.value })} /></div>
              <div className="space-y-1">
                <Label>Gravidade</Label>
                <Select value={finding.severity || "medium"} onValueChange={(v) => setFinding({ ...finding, severity: v as SstMachineFinding["severity"] })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{Object.entries(SEVERITY).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              {!finding.action_id ? (
                <label className="flex items-center gap-2 text-sm"><Checkbox checked={!!finding.makeAction} onCheckedChange={(v) => setFinding({ ...finding, makeAction: !!v })} />Criar ação no plano de ação para corrigir</label>
              ) : (
                <p className="text-xs text-muted-foreground">Ligada a uma ação do plano: concluir a ação corrige esta não conformidade.</p>
              )}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setFinding(null)}>Cancelar</Button>
            <Button onClick={saveFinding} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
