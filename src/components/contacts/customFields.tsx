/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Campos personalizados de contato: definição (Contatos › Campos) e preenchimento.
 */
import { useCallback, useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";

export type ContactField = {
  id: string; key: string; label: string; type: "text" | "number" | "date" | "select" | "boolean" | "email" | "phone";
  options: string[] | null; required: boolean; position: number;
};

export const FIELD_TYPES: Record<ContactField["type"], string> = {
  text: "Texto", number: "Número", date: "Data", select: "Lista de opções", boolean: "Sim/Não", email: "E-mail", phone: "Telefone",
};

export function useContactFields(tenantId?: string | null) {
  const [fields, setFields] = useState<ContactField[]>([]);
  const reload = useCallback(async () => {
    if (!tenantId) return setFields([]);
    const { data } = await db.from("contact_fields").select("*").eq("tenant_id", tenantId).order("position");
    setFields((data as ContactField[]) || []);
  }, [tenantId]);
  useEffect(() => { reload(); }, [reload]);
  return { fields, reload };
}

export const slugKey = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 60);

export function missingRequired(fields: ContactField[], values: Record<string, unknown>) {
  return fields.filter((f) => f.required && (values[f.key] === undefined || values[f.key] === null || values[f.key] === "")).map((f) => f.label);
}

export function formatFieldValue(f: ContactField, v: unknown) {
  if (v === undefined || v === null || v === "") return "";
  if (f.type === "boolean") return v ? "Sim" : "Não";
  if (f.type === "date" && typeof v === "string") return v.split("-").reverse().join("/");
  return String(v);
}

export function CustomFieldInputs({ fields, values, onChange }: {
  fields: ContactField[]; values: Record<string, unknown>; onChange: (v: Record<string, unknown>) => void;
}) {
  if (!fields.length) return null;
  const set = (k: string, v: unknown) => onChange({ ...values, [k]: v });
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {fields.map((f) => (
        <div key={f.id} className="space-y-1">
          <Label>{f.label}{f.required && <span className="text-destructive"> *</span>}</Label>
          {f.type === "boolean" ? (
            <div className="h-10 flex items-center"><Switch checked={!!values[f.key]} onCheckedChange={(v) => set(f.key, v)} /></div>
          ) : f.type === "select" ? (
            <Select value={(values[f.key] as string) || ""} onValueChange={(v) => set(f.key, v)}>
              <SelectTrigger><SelectValue placeholder="Escolha" /></SelectTrigger>
              <SelectContent>{(f.options || []).map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
            </Select>
          ) : (
            <Input
              type={f.type === "number" ? "number" : f.type === "date" ? "date" : f.type === "email" ? "email" : "text"}
              value={(values[f.key] as string | number | undefined) ?? ""}
              onChange={(e) => set(f.key, f.type === "number" ? (e.target.value === "" ? "" : Number(e.target.value)) : e.target.value)}
            />
          )}
        </div>
      ))}
    </div>
  );
}

export function ContactFieldsManager({ open, onOpenChange, tenantId, onChanged }: {
  open: boolean; onOpenChange: (o: boolean) => void; tenantId: string | null; onChanged?: () => void;
}) {
  const { fields, reload } = useContactFields(open ? tenantId : null);
  const [label, setLabel] = useState("");
  const [type, setType] = useState<ContactField["type"]>("text");
  const [options, setOptions] = useState("");
  const [required, setRequired] = useState(false);

  const add = async () => {
    const key = slugKey(label);
    if (!tenantId || !key) return toast.error("Informe o nome do campo.");
    if (fields.some((f) => f.key === key)) return toast.error("Já existe um campo com esse nome.");
    const opts = type === "select" ? options.split(",").map((o) => o.trim()).filter(Boolean) : null;
    if (type === "select" && !opts?.length) return toast.error("Informe as opções separadas por vírgula.");
    const { error } = await db.from("contact_fields").insert({ tenant_id: tenantId, key, label: label.trim(), type, options: opts, required, position: fields.length });
    if (error) return toast.error(error.message);
    setLabel(""); setOptions(""); setRequired(false); setType("text");
    reload(); onChanged?.();
  };

  const patch = async (f: ContactField, values: Partial<ContactField>) => {
    const { error } = await db.from("contact_fields").update(values).eq("id", f.id);
    if (error) toast.error(error.message);
    reload(); onChanged?.();
  };

  const move = async (i: number, dir: -1 | 1) => {
    const a = fields[i], b = fields[i + dir];
    if (!a || !b) return;
    await db.from("contact_fields").update({ position: b.position }).eq("id", a.id);
    await db.from("contact_fields").update({ position: a.position }).eq("id", b.id);
    reload(); onChanged?.();
  };

  const remove = async (f: ContactField) => {
    if (!confirm(`Excluir o campo "${f.label}"? Os valores já preenchidos deixam de aparecer.`)) return;
    await db.from("contact_fields").delete().eq("id", f.id);
    reload(); onChanged?.();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Campos personalizados</DialogTitle>
          <DialogDescription>Informações extras do contato (CPF, data de nascimento, plano...). Também podem ser preenchidas pelo menu automático do canal e pela API.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          {fields.map((f, i) => (
            <div key={f.id} className="flex items-center gap-2 border rounded p-2">
              <div className="flex flex-col">
                <Button size="icon" variant="ghost" className="h-5 w-5" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="h-3 w-3" /></Button>
                <Button size="icon" variant="ghost" className="h-5 w-5" disabled={i === fields.length - 1} onClick={() => move(i, 1)}><ArrowDown className="h-3 w-3" /></Button>
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-medium truncate">{f.label}</p>
                <p className="text-xs text-muted-foreground">{FIELD_TYPES[f.type]} · chave <code>{f.key}</code>{f.options?.length ? ` · ${f.options.join(", ")}` : ""}</p>
              </div>
              <label className="flex items-center gap-1 text-xs"><Switch checked={f.required} onCheckedChange={(v) => patch(f, { required: v })} />Obrigatório</label>
              <Button size="icon" variant="ghost" className="text-destructive" onClick={() => remove(f)}><Trash2 className="h-4 w-4" /></Button>
            </div>
          ))}
          {!fields.length && <p className="text-sm text-muted-foreground">Nenhum campo ainda.</p>}
        </div>
        <div className="border-t pt-3 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div><Label>Nome do campo</Label><Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Ex.: CPF" /></div>
            <div>
              <Label>Tipo</Label>
              <Select value={type} onValueChange={(v) => setType(v as ContactField["type"])}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{Object.entries(FIELD_TYPES).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          {type === "select" && <div><Label>Opções (separadas por vírgula)</Label><Input value={options} onChange={(e) => setOptions(e.target.value)} placeholder="Bronze, Prata, Ouro" /></div>}
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 text-sm"><Switch checked={required} onCheckedChange={setRequired} />Obrigatório</label>
            <Button onClick={add}><Plus className="h-4 w-4 mr-2" />Adicionar campo</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
