/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Cadastro e edição de uma empresa atendida (Segurança do Trabalho).
 */
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { DOC_TYPES, RISK_GRADES, UFS, docChars, formatDoc, onlyDigits, validCompanyDoc, type DocType, type SstCompany } from "@/lib/sst";

const EMPTY: Partial<SstCompany> = { doc_type: "cnpj", is_active: true };
const NONE = "__none";

export function CompanyDialog({ open, onOpenChange, company, onSaved }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  company: SstCompany | null;
  onSaved: (id: string) => void;
}) {
  const { effectiveTenantId } = useAuth();
  const [f, setF] = useState<Partial<SstCompany>>(EMPTY);
  const [pros, setPros] = useState<{ id: string; name: string; kind: string }[]>([]);
  const [others, setOthers] = useState<{ id: string; name: string; group_name: string | null }[]>([]);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof SstCompany, v: unknown) => setF((p) => ({ ...p, [k]: v }));

  useEffect(() => {
    if (!open) return;
    setF(company ? { ...company, document: formatDoc(company.document, company.doc_type) } : EMPTY);
    if (effectiveTenantId) {
      db.from("sst_professionals").select("id, name, kind").eq("tenant_id", effectiveTenantId).eq("is_active", true).order("name")
        .then(({ data }) => setPros((data as any[]) || []));
      db.from("sst_companies").select("id, name, group_name").eq("tenant_id", effectiveTenantId).order("name")
        .then(({ data }) => setOthers(((data as any[]) || []).filter((c) => c.id !== company?.id)));
    }
  }, [open, company, effectiveTenantId]);

  // Busca o endereço pelo CEP (serviço público ViaCEP); se falhar, o usuário digita
  const lookupZip = async () => {
    const cep = onlyDigits(f.zip);
    if (cep.length !== 8) return;
    try {
      const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      const j = await r.json();
      if (j.erro) return;
      setF((p) => ({ ...p, address: p.address || j.logradouro, district: p.district || j.bairro, city: j.localidade, state: j.uf }));
    } catch { /* sem internet ou serviço fora: segue manual */ }
  };

  const save = async () => {
    if (!effectiveTenantId) return;
    if (!f.name?.trim()) { toast.error("Informe a razão social."); return; }
    const type = (f.doc_type || "cnpj") as DocType;
    if (!validCompanyDoc(type, f.document || "")) { toast.error(`${DOC_TYPES[type].split(" ")[0]} inválido.`); return; }
    setSaving(true);
    const values = {
      name: f.name.trim(), trade_name: f.trade_name?.trim() || null, group_name: f.group_name?.trim() || null,
      contractor_company_id: f.contractor_company_id || null, doc_type: type, document: type === "cnpj" ? docChars(f.document) : onlyDigits(f.document),
      cnae: onlyDigits(f.cnae) || null, risk_grade: f.risk_grade || null,
      zip: onlyDigits(f.zip) || null, address: f.address || null, number: f.number || null, complement: f.complement || null,
      district: f.district || null, city: f.city || null, state: f.state || null,
      contact_name: f.contact_name || null, phone: f.phone || null, email: f.email || null,
      pcmso_doctor_id: f.pcmso_doctor_id || null, environment_responsible_id: f.environment_responsible_id || null,
      notes: f.notes || null, is_active: f.is_active ?? true,
    };
    const { data, error } = company
      ? await db.from("sst_companies").update(values).eq("id", company.id).select("id")
      : await db.from("sst_companies").insert({ ...values, tenant_id: effectiveTenantId }).select("id");
    setSaving(false);
    if (error) { toast.error(error.message.includes("Duplicate") || error.message.includes("unique") ? "Já existe uma empresa com este documento." : error.message); return; }
    toast.success(company ? "Empresa atualizada." : "Empresa cadastrada.");
    onOpenChange(false);
    onSaved((data as any)?.[0]?.id ?? company?.id);
  };

  const proSelect = (key: "pcmso_doctor_id" | "environment_responsible_id", label: string, kinds: string[]) => (
    <div className="space-y-1">
      <Label>{label}</Label>
      <Select value={(f[key] as string) || NONE} onValueChange={(v) => set(key, v === NONE ? null : v)}>
        <SelectTrigger><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>Não definido</SelectItem>
          {pros.filter((p) => kinds.includes(p.kind)).map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{company ? "Editar empresa" : "Nova empresa atendida"}</DialogTitle></DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1 sm:col-span-2"><Label>Razão social *</Label><Input value={f.name || ""} onChange={(e) => set("name", e.target.value)} /></div>
          <div className="space-y-1 sm:col-span-2"><Label>Nome fantasia</Label><Input value={f.trade_name || ""} onChange={(e) => set("trade_name", e.target.value)} /></div>
          <div className="space-y-1">
            <Label>Grupo econômico</Label>
            <Input list="sst-groups" placeholder="Ex.: Grupo Norte" value={f.group_name || ""} onChange={(e) => set("group_name", e.target.value)} />
            <datalist id="sst-groups">{[...new Set(others.map((c) => c.group_name).filter(Boolean))].map((g) => <option key={g} value={g!} />)}</datalist>
          </div>
          <div className="space-y-1">
            <Label>Terceirizada, presta serviço para</Label>
            <Select value={f.contractor_company_id || NONE} onValueChange={(v) => set("contractor_company_id", v === NONE ? null : v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Não é terceirizada</SelectItem>
                {others.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Tipo de documento</Label>
            <Select value={f.doc_type || "cnpj"} onValueChange={(v) => set("doc_type", v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{Object.entries(DOC_TYPES).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1"><Label>Número *</Label><Input value={f.document || ""} onChange={(e) => set("document", e.target.value)} onBlur={() => set("document", formatDoc(f.document, (f.doc_type || "cnpj") as DocType))} /></div>
          <div className="space-y-1"><Label>CNAE principal</Label><Input placeholder="0000-0/00" value={f.cnae || ""} onChange={(e) => set("cnae", e.target.value)} /></div>
          <div className="space-y-1">
            <Label>Grau de risco (NR-4)</Label>
            <Select value={f.risk_grade ? String(f.risk_grade) : NONE} onValueChange={(v) => set("risk_grade", v === NONE ? null : Number(v))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>Não informado</SelectItem>
                {RISK_GRADES.map((g) => <SelectItem key={g} value={String(g)}>Grau {g}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1"><Label>CEP</Label><Input value={f.zip || ""} onChange={(e) => set("zip", e.target.value)} onBlur={lookupZip} /></div>
          <div className="space-y-1"><Label>Endereço</Label><Input value={f.address || ""} onChange={(e) => set("address", e.target.value)} /></div>
          <div className="space-y-1"><Label>Número</Label><Input value={f.number || ""} onChange={(e) => set("number", e.target.value)} /></div>
          <div className="space-y-1"><Label>Complemento</Label><Input value={f.complement || ""} onChange={(e) => set("complement", e.target.value)} /></div>
          <div className="space-y-1"><Label>Bairro</Label><Input value={f.district || ""} onChange={(e) => set("district", e.target.value)} /></div>
          <div className="grid grid-cols-[1fr_90px] gap-2">
            <div className="space-y-1"><Label>Cidade</Label><Input value={f.city || ""} onChange={(e) => set("city", e.target.value)} /></div>
            <div className="space-y-1">
              <Label>UF</Label>
              <Select value={f.state || NONE} onValueChange={(v) => set("state", v === NONE ? null : v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value={NONE}>—</SelectItem>{UFS.map((u) => <SelectItem key={u} value={u}>{u}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1"><Label>Responsável na empresa</Label><Input value={f.contact_name || ""} onChange={(e) => set("contact_name", e.target.value)} /></div>
          <div className="space-y-1"><Label>WhatsApp / telefone</Label><Input value={f.phone || ""} onChange={(e) => set("phone", e.target.value)} /></div>
          <div className="space-y-1 sm:col-span-2"><Label>E-mail</Label><Input type="email" value={f.email || ""} onChange={(e) => set("email", e.target.value)} /></div>
          {proSelect("pcmso_doctor_id", "Médico coordenador do PCMSO", ["medico"])}
          {proSelect("environment_responsible_id", "Responsável pelos registros ambientais", ["engenheiro", "medico", "tecnico"])}
          <div className="space-y-1 sm:col-span-2"><Label>Observações</Label><Textarea rows={2} value={f.notes || ""} onChange={(e) => set("notes", e.target.value)} /></div>
          <div className="flex items-center gap-2"><Switch checked={f.is_active ?? true} onCheckedChange={(v) => set("is_active", v)} id="company-active" /><Label htmlFor="company-active">Empresa ativa</Label></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={save} disabled={saving}>{saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
