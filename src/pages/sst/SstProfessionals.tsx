/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Segurança do Trabalho › Profissionais responsáveis: médicos, engenheiros e técnicos que assinam
 * programas, laudos e ASO. Só o administrador da empresa cadastra; a equipe consulta.
 */
import { useCallback, useEffect, useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StatusBadge } from "@/components/common/StatusBadge";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { Loader2, Pencil, Plus, Stethoscope, Trash2 } from "lucide-react";
import { PROFESSIONAL_KINDS, UFS, formatDoc, onlyDigits, validCpf } from "@/lib/sst";

interface Pro { id: string; name: string; kind: string; cpf: string | null; council: string | null; council_number: string | null; council_state: string | null; email: string | null; phone: string | null; is_active: boolean; user_id: string | null }
const NONE = "__none";

export default function SstProfessionals() {
  const { effectiveTenantId, hasRole, isSuperAdmin } = useAuth();
  const canEdit = isSuperAdmin || hasRole?.("tenant_admin");
  const [items, setItems] = useState<Pro[]>([]);
  const [loading, setLoading] = useState(true);
  const [edit, setEdit] = useState<Partial<Pro> | null>(null);
  const [saving, setSaving] = useState(false);
  const [team, setTeam] = useState<{ id: string; full_name: string | null }[]>([]);

  const load = useCallback(async () => {
    if (!effectiveTenantId) return;
    setLoading(true);
    const { data, error } = await db.from("sst_professionals").select("*").eq("tenant_id", effectiveTenantId).order("name");
    if (error) toast.error(error.message);
    setItems((data as Pro[]) || []);
    setLoading(false);
  }, [effectiveTenantId]);
  useEffect(() => { load(); }, [load]);
  // Pessoas da equipe que podem ser o login do profissional (recebem as tarefas de revisão)
  useEffect(() => {
    if (!effectiveTenantId || !canEdit) return;
    db.from("profiles").select("id, full_name").eq("tenant_id", effectiveTenantId).order("full_name").then(({ data }) => setTeam(data || []));
  }, [effectiveTenantId, canEdit]);

  const save = async () => {
    if (!edit || !effectiveTenantId) return;
    if (!edit.name?.trim()) { toast.error("Informe o nome."); return; }
    if (edit.cpf && !validCpf(edit.cpf)) { toast.error("CPF inválido."); return; }
    setSaving(true);
    const values = { name: edit.name.trim(), kind: edit.kind || "outro", cpf: onlyDigits(edit.cpf) || null, council: edit.council || null, council_number: edit.council_number || null, council_state: edit.council_state || null, email: edit.email || null, phone: edit.phone || null, is_active: edit.is_active ?? true, user_id: edit.user_id || null };
    const { error } = edit.id ? await db.from("sst_professionals").update(values).eq("id", edit.id) : await db.from("sst_professionals").insert({ ...values, tenant_id: effectiveTenantId });
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Profissional salvo.");
    setEdit(null);
    load();
  };

  const remove = async (p: Pro) => {
    if (!window.confirm(`Excluir ${p.name}?`)) return;
    const { error } = await db.from("sst_professionals").delete().eq("id", p.id);
    if (error) { toast.error(error.message); return; }
    load();
  };

  const kindChange = (k: string) => setEdit((e) => ({ ...e, kind: k, council: e?.council || PROFESSIONAL_KINDS[k]?.council || null }));

  return (
    <AppLayout>
      <div className="p-4 md:p-8 space-y-6 max-w-5xl mx-auto">
        <PageHeader icon={Stethoscope} title="Profissionais responsáveis" description="Médicos, engenheiros e técnicos que assinam programas, laudos e ASO."
          actions={canEdit && <Button onClick={() => setEdit({ kind: "medico", council: "CRM", is_active: true })}><Plus className="h-4 w-4 mr-2" />Novo profissional</Button>} />
        {loading ? <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" /></div> : items.length === 0 ? (
          <Card><CardContent className="py-16 text-center text-muted-foreground">{canEdit ? "Nenhum profissional. Cadastre o médico coordenador e o responsável técnico." : "Nenhum profissional cadastrado pelo administrador."}</CardContent></Card>
        ) : (
          <Card><CardContent className="divide-y p-0">
            {items.map((p) => (
              <div key={p.id} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{p.name}</p>
                  <p className="text-xs text-muted-foreground">{PROFESSIONAL_KINDS[p.kind]?.label || p.kind}{p.council_number ? ` · ${p.council || ""} ${p.council_number}${p.council_state ? "/" + p.council_state : ""}` : ""}{p.cpf ? ` · CPF ${formatDoc(p.cpf, "cpf")}` : ""}{p.user_id ? ` · login: ${team.find((t) => t.id === p.user_id)?.full_name || "equipe"}` : ""}</p>
                </div>
                {!p.is_active && <StatusBadge status="inactive" />}
                {canEdit && <>
                  <Button size="icon" variant="ghost" aria-label="Editar" onClick={() => setEdit({ ...p, cpf: formatDoc(p.cpf, "cpf") })}><Pencil className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" aria-label="Excluir" onClick={() => remove(p)}><Trash2 className="h-4 w-4" /></Button>
                </>}
              </div>
            ))}
          </CardContent></Card>
        )}
      </div>
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>{edit?.id ? "Editar profissional" : "Novo profissional"}</DialogTitle></DialogHeader>
          {edit && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2"><Label>Nome *</Label><Input value={edit.name || ""} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></div>
              <div className="space-y-1">
                <Label>Função</Label>
                <Select value={edit.kind || "outro"} onValueChange={kindChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{Object.entries(PROFESSIONAL_KINDS).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1"><Label>CPF</Label><Input value={edit.cpf || ""} onChange={(e) => setEdit({ ...edit, cpf: e.target.value })} /></div>
              <div className="space-y-1"><Label>Conselho</Label><Input placeholder="CRM, CREA, MTE..." value={edit.council || ""} onChange={(e) => setEdit({ ...edit, council: e.target.value })} /></div>
              <div className="grid grid-cols-[1fr_90px] gap-2">
                <div className="space-y-1"><Label>Número do registro</Label><Input value={edit.council_number || ""} onChange={(e) => setEdit({ ...edit, council_number: e.target.value })} /></div>
                <div className="space-y-1">
                  <Label>UF</Label>
                  <Select value={edit.council_state || NONE} onValueChange={(v) => setEdit({ ...edit, council_state: v === NONE ? null : v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value={NONE}>—</SelectItem>{UFS.map((u) => <SelectItem key={u} value={u}>{u}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1"><Label>E-mail</Label><Input type="email" value={edit.email || ""} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></div>
              <div className="space-y-1"><Label>WhatsApp / telefone</Label><Input value={edit.phone || ""} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></div>
              <div className="space-y-1 sm:col-span-2">
                <Label>Acesso ao sistema</Label>
                <Select value={edit.user_id || NONE} onValueChange={(v) => setEdit({ ...edit, user_id: v === NONE ? null : v })}>
                  <SelectTrigger aria-label="Acesso ao sistema"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value={NONE}>Sem login</SelectItem>{team.map((t) => <SelectItem key={t.id} value={t.id}>{t.full_name || "Sem nome"}</SelectItem>)}</SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">Quem da equipe é este profissional: as revisões de programas viram tarefa para ele.</p>
              </div>
              <div className="flex items-center gap-2"><Switch id="pro-active" checked={edit.is_active ?? true} onCheckedChange={(v) => setEdit({ ...edit, is_active: v })} /><Label htmlFor="pro-active">Ativo</Label></div>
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
