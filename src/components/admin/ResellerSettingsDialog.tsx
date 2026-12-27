/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Super admin › Revenda: regras de um revendedor (limite de clientes, taxa, modo de recebimento,
 * prazo com a carteira zerada, aviso de saldo baixo e módulos opcionais que ele pode vender).
 * Com "isNew", a empresa escolhida vira parceira antes de salvar as regras.
 */
import { useEffect, useState } from "react";
import { db } from "@/lib/db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";

export type ResellerRules = {
  id: string; name?: string; max_clients: number | null; fee_percent: number | null; payout_mode?: string | null;
  grace_days?: number | null; low_balance?: number | null; allowed_modules?: string[];
};

/** Módulos vendidos à parte (iguais aos de PartnerClientsFunction::OPTIONAL_MODULES). */
export const OPTIONAL_MODULES = [{ key: "sst", label: "Segurança do Trabalho" }];

export async function resellerCall<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.functions.invoke("reseller-admin", { body });
  if (error) throw error;
  return data as T;
}

const str = (v: number | null | undefined) => (v == null ? "" : String(v));

export function ResellerSettingsDialog({ open, onOpenChange, rules, candidates, onSaved, onCreateCompany }: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** Revendedor que está sendo editado; vazio = nova empresa parceira */
  rules: ResellerRules | null;
  candidates?: { id: string; name: string }[];
  onSaved: () => void;
  onCreateCompany?: () => void;
}) {
  const isNew = !rules;
  const [id, setId] = useState("");
  const [f, setF] = useState({ max: "", fee: "", mode: "own_gateway", grace: "", low: "", modules: [] as string[] });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setId(rules?.id ?? "");
    setF({
      max: str(rules?.max_clients), fee: str(rules?.fee_percent), mode: rules?.payout_mode || "own_gateway",
      grace: str(rules?.grace_days), low: str(rules?.low_balance), modules: rules?.allowed_modules ?? [],
    });
  }, [open, rules]);

  const submit = async () => {
    if (!id) return toast.error("Escolha a empresa.");
    setSaving(true);
    try {
      if (isNew) {
        const { error } = await db.from("tenants").update({ is_partner: true }).eq("id", id);
        if (error) throw error;
      }
      await resellerCall({
        action: "save", partner_id: id, max_clients: f.max, fee_percent: f.fee, grace_days: f.grace, low_balance: f.low,
        allowed_modules: f.modules, ...(isNew ? {} : { payout_mode: f.mode }),
      });
      toast.success(isNew ? "Empresa agora é parceira. O administrador dela vê Revenda › Meus clientes no menu." : "Revendedor atualizado.");
      onSaved();
      onOpenChange(false);
    } catch (e) {
      toast.error("Não deu certo", { description: (e as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const field = (key: keyof typeof f, label: string, props: Record<string, unknown>) => (
    <div className="space-y-1">
      <Label htmlFor={`reseller-${key}`}>{label}</Label>
      <Input id={`reseller-${key}`} type="number" value={f[key] as string} onChange={(e) => setF({ ...f, [key]: e.target.value })} {...props} />
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{isNew ? "Nova empresa parceira" : `Regras de ${rules?.name ?? "revendedor"}`}</DialogTitle>
          <DialogDescription>O administrador da empresa parceira vê Revenda › Meus clientes no menu e vende o sistema com a marca dele.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {isNew && (
            <div className="space-y-1">
              <Label>Empresa</Label>
              <Select value={id} onValueChange={setId}>
                <SelectTrigger><SelectValue placeholder="Escolha a empresa" /></SelectTrigger>
                <SelectContent>{(candidates ?? []).map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}</SelectContent>
              </Select>
              {onCreateCompany && (
                <p className="text-xs text-muted-foreground">
                  A empresa ainda não existe? <button type="button" className="underline" onClick={onCreateCompany}>Cadastrar empresa nova já como parceira</button>
                </p>
              )}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            {field("max", "Limite de clientes", { min: 0, placeholder: "Sem limite" })}
            {field("fee", "Taxa da plataforma (%)", { min: 0, max: 100, step: "0.1", placeholder: "0" })}
            {field("grace", "Dias com saldo zerado até suspender", { min: 0, max: 90, placeholder: "Padrão: 7" })}
            {field("low", "Avisar quando o saldo ficar abaixo de (R$)", { min: 0, step: "0.01", placeholder: "Padrão: 50" })}
          </div>
          {!isNew && (
            <div className="space-y-1">
              <Label>Como o revendedor recebe dos clientes</Label>
              <Select value={f.mode} onValueChange={(v) => setF({ ...f, mode: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="own_gateway">Gateway do revendedor (a taxa sai da carteira pré-paga)</SelectItem>
                  <SelectItem value="split">Divisão automática (a taxa já sai no gateway da plataforma)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
          <div className="space-y-2">
            <Label>Módulos opcionais que ele pode vender</Label>
            {OPTIONAL_MODULES.map((m) => (
              <div key={m.key} className="flex items-center justify-between rounded-md border p-2">
                <span className="text-sm">{m.label}</span>
                <Switch aria-label={`Liberar ${m.label}`} checked={f.modules.includes(m.key)}
                  onCheckedChange={(on) => setF({ ...f, modules: on ? [...f.modules, m.key] : f.modules.filter((k) => k !== m.key) })} />
              </div>
            ))}
            <p className="text-xs text-muted-foreground">Ao retirar um módulo, ele sai também dos planos do revendedor e os clientes dele perdem o acesso.</p>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={submit} disabled={saving}>{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Salvar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
