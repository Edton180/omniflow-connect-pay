/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Cadastro e edição de um funcionário de empresa atendida (Segurança do Trabalho).
 */
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { EmployeeHistory } from "@/components/sst/EmployeeHistory";
import { EMPLOYEE_STATUS, formatDoc, onlyDigits, validCpf, type SstEmployee, type StructureItem } from "@/lib/sst";

const NONE = "__none";
type Opts = Record<"sst_units" | "sst_sectors" | "sst_roles" | "sst_ghes", StructureItem[]>;
const EMPTY_OPTS: Opts = { sst_units: [], sst_sectors: [], sst_roles: [], sst_ghes: [] };

export function EmployeeDialog({ open, onOpenChange, employee, companies, defaultCompanyId, onSaved }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  employee: SstEmployee | null;
  companies: { id: string; name: string }[];
  defaultCompanyId?: string | null;
  onSaved: () => void;
}) {
  const { effectiveTenantId } = useAuth();
  const [f, setF] = useState<Partial<SstEmployee>>({});
  const [opts, setOpts] = useState<Opts>(EMPTY_OPTS);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof SstEmployee, v: unknown) => setF((p) => ({ ...p, [k]: v }));

  useEffect(() => {
    if (!open) return;
    setF(employee ? { ...employee, cpf: formatDoc(employee.cpf, "cpf") } : { status: "active", company_id: defaultCompanyId || companies[0]?.id });
  }, [open, employee, defaultCompanyId, companies]);

  // Unidades, setores, cargos e GHE da empresa escolhida
  useEffect(() => {
    if (!open || !f.company_id) { setOpts(EMPTY_OPTS); return; }
    const tables = Object.keys(EMPTY_OPTS) as (keyof Opts)[];
    Promise.all(tables.map((t) => db.from(t).select("*").eq("company_id", f.company_id!).eq("is_active", true).order("name")))
      .then((res) => setOpts(Object.fromEntries(tables.map((t, i) => [t, (res[i].data as StructureItem[]) || []])) as Opts));
  }, [open, f.company_id]);

  const changeCompany = (id: string) => setF((p) => ({ ...p, company_id: id, unit_id: null, sector_id: null, role_id: null, ghe_id: null }));

  const save = async () => {
    if (!effectiveTenantId) return;
    if (!f.company_id) { toast.error("Escolha a empresa."); return; }
    if (!f.name?.trim()) { toast.error("Informe o nome."); return; }
    if (!validCpf(f.cpf || "")) { toast.error("CPF inválido."); return; }
    if (f.status === "dismissed" && !f.dismissal_date) { toast.error("Informe a data de desligamento."); return; }
    setSaving(true);
    const values = {
      company_id: f.company_id, unit_id: f.unit_id || null, sector_id: f.sector_id || null, role_id: f.role_id || null, ghe_id: f.ghe_id || null,
      name: f.name.trim(), cpf: onlyDigits(f.cpf), birth_date: f.birth_date || null, gender: f.gender || null,
      registration: f.registration || null, esocial_category: onlyDigits(f.esocial_category || "").slice(0, 3) || null, admission_date: f.admission_date || null, dismissal_date: f.dismissal_date || null,
      phone: f.phone || null, email: f.email || null, status: f.status || "active", notes: f.notes || null,
    };
    const { error } = employee
      ? await db.from("sst_employees").update(values).eq("id", employee.id)
      : await db.from("sst_employees").insert({ ...values, tenant_id: effectiveTenantId });
    setSaving(false);
    if (error) { toast.error(error.message.includes("Duplicate") || error.message.includes("unique") ? "Este CPF já está cadastrado nesta empresa." : error.message); return; }
    toast.success(employee ? "Funcionário atualizado." : "Funcionário cadastrado.");
    onOpenChange(false);
    onSaved();
  };

  const pick = (key: "unit_id" | "sector_id" | "role_id" | "ghe_id", table: keyof Opts, label: string) => (
    <div className="space-y-1">
      <Label>{label}</Label>
      <Select value={(f[key] as string) || NONE} onValueChange={(v) => set(key, v === NONE ? null : v)} disabled={!f.company_id}>
        <SelectTrigger><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>{opts[table].length ? "Não definido" : "Nada cadastrado na empresa"}</SelectItem>
          {opts[table].map((o) => <SelectItem key={o.id} value={o.id}>{o.code ? `${o.code} · ` : ""}{o.name}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{employee ? "Editar funcionário" : "Novo funcionário"}</DialogTitle></DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1 sm:col-span-2">
            <Label>Empresa *</Label>
            <Select value={f.company_id || ""} onValueChange={changeCompany}>
              <SelectTrigger><SelectValue placeholder="Escolha a empresa" /></SelectTrigger>
              <SelectContent>{companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1 sm:col-span-2"><Label>Nome completo *</Label><Input value={f.name || ""} onChange={(e) => set("name", e.target.value)} /></div>
          <div className="space-y-1"><Label>CPF *</Label><Input value={f.cpf || ""} onChange={(e) => set("cpf", e.target.value)} onBlur={() => set("cpf", formatDoc(f.cpf, "cpf"))} /></div>
          <div className="space-y-1"><Label>Matrícula (eSocial)</Label><Input value={f.registration || ""} onChange={(e) => set("registration", e.target.value)} /></div>
          {!f.registration && <div className="space-y-1"><Label>Categoria do eSocial (sem vínculo de emprego)</Label><Input inputMode="numeric" maxLength={3} placeholder="Ex.: 901 estagiário" value={f.esocial_category || ""} onChange={(e) => set("esocial_category", e.target.value)} /></div>}
          <div className="space-y-1"><Label>Data de nascimento</Label><Input type="date" value={f.birth_date || ""} onChange={(e) => set("birth_date", e.target.value)} /></div>
          <div className="space-y-1">
            <Label>Sexo</Label>
            <Select value={f.gender || NONE} onValueChange={(v) => set("gender", v === NONE ? null : v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value={NONE}>Não informado</SelectItem><SelectItem value="F">Feminino</SelectItem><SelectItem value="M">Masculino</SelectItem></SelectContent>
            </Select>
          </div>
          {pick("unit_id", "sst_units", "Unidade")}
          {pick("sector_id", "sst_sectors", "Setor")}
          {pick("role_id", "sst_roles", "Cargo")}
          {pick("ghe_id", "sst_ghes", "GHE")}
          <div className="space-y-1"><Label>Admissão</Label><Input type="date" value={f.admission_date || ""} onChange={(e) => set("admission_date", e.target.value)} /></div>
          <div className="space-y-1">
            <Label>Situação</Label>
            <Select value={f.status || "active"} onValueChange={(v) => set("status", v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{Object.entries(EMPLOYEE_STATUS).map(([k, s]) => <SelectItem key={k} value={k}>{s.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          {f.status === "dismissed" && <div className="space-y-1"><Label>Desligamento *</Label><Input type="date" value={f.dismissal_date || ""} onChange={(e) => set("dismissal_date", e.target.value)} /></div>}
          <div className="space-y-1"><Label>WhatsApp / telefone</Label><Input value={f.phone || ""} onChange={(e) => set("phone", e.target.value)} /></div>
          <div className="space-y-1"><Label>E-mail</Label><Input type="email" value={f.email || ""} onChange={(e) => set("email", e.target.value)} /></div>
          <div className="space-y-1 sm:col-span-2"><Label>Observações</Label><Textarea rows={2} value={f.notes || ""} onChange={(e) => set("notes", e.target.value)} /></div>
          {employee && <EmployeeHistory employeeId={employee.id} />}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={save} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
