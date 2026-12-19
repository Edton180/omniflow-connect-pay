/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Configurações do caixa: cashback da empresa (no servidor, só o administrador muda)
 * e etiqueta de balança (neste computador). Ver docs/pdv/promocoes-e-fidelidade.md.
 */
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/db";
import { Gift, Loader2, Scale } from "lucide-react";

export interface ScalePrefs { codeLength: number; mode: "price" | "weight" }

const KEY = "omniflow_pdv_scale";

export function getScalePrefs(): ScalePrefs {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "{}");
    return { codeLength: [4, 5, 6].includes(v.codeLength) ? v.codeLength : 5, mode: v.mode === "weight" ? "weight" : "price" };
  } catch { return { codeLength: 5, mode: "price" }; }
}

interface Props { open: boolean; onOpenChange: (o: boolean) => void; tenantId: string | null; isAdmin: boolean }

export function PdvExtrasDialog({ open, onOpenChange, tenantId, isAdmin }: Props) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [cashback, setCashback] = useState({ cashback_percent: 0, cashback_min_purchase: 0, cashback_notify: false, service_fee_percent: 0 });
  const [scale, setScale] = useState<ScalePrefs>(getScalePrefs);

  useEffect(() => {
    if (!open || !tenantId) return;
    setScale(getScalePrefs());
    db.functions.invoke("pdv", { body: { action: "settings", tenant_id: tenantId } }).then(({ data }) => {
      if (data?.settings) setCashback(data.settings);
    });
  }, [open, tenantId]);

  const save = async () => {
    try { localStorage.setItem(KEY, JSON.stringify(scale)); } catch { /* sem armazenamento */ }
    if (isAdmin && tenantId) {
      setLoading(true);
      const { data, error } = await db.functions.invoke("pdv", { body: { action: "settings_save", tenant_id: tenantId, ...cashback } });
      setLoading(false);
      if (error) { toast({ title: "Erro", description: error.message, variant: "destructive" }); return; }
      if (data?.settings) setCashback(data.settings);
    }
    toast({ title: "Configurações salvas" });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Cashback, taxa de serviço e balança</DialogTitle>
          <DialogDescription>Fidelidade dos clientes e leitura da etiqueta da balança no caixa.</DialogDescription>
        </DialogHeader>

        <div className="space-y-3 rounded-lg border p-3">
          <p className="flex items-center gap-2 text-sm font-semibold"><Gift className="h-4 w-4" /> Cashback</p>
          <p className="text-xs text-muted-foreground">
            Uma parte de cada compra volta para o cliente como crédito na loja, usado na próxima compra (forma "Crédito de devolução").
            Só vale para venda com cliente escolhido. A parte paga com crédito não gera cashback. Na devolução, o cashback da parte devolvida sai.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1"><Label className="text-xs">Cashback (% da compra)</Label>
              <Input type="number" min="0" max="50" step="0.5" disabled={!isAdmin} value={cashback.cashback_percent}
                onChange={(e) => setCashback({ ...cashback, cashback_percent: Number(e.target.value) })} /></div>
            <div className="space-y-1"><Label className="text-xs">Compra mínima (R$)</Label>
              <Input type="number" min="0" step="0.01" disabled={!isAdmin} value={cashback.cashback_min_purchase}
                onChange={(e) => setCashback({ ...cashback, cashback_min_purchase: Number(e.target.value) })} /></div>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={cashback.cashback_notify} disabled={!isAdmin} onCheckedChange={(v) => setCashback({ ...cashback, cashback_notify: v })} />
            Avisar o cliente pelo WhatsApp quanto ganhou e o saldo
          </label>
          {!isAdmin && <p className="text-xs text-muted-foreground">Só o administrador da empresa muda o cashback.</p>}
        </div>

        <div className="space-y-2 rounded-lg border p-3">
          <p className="text-sm font-semibold">Taxa de serviço das mesas</p>
          <p className="text-xs text-muted-foreground">Sugerida ao fechar a conta em Mesas e comandas (o caixa pode tirar). 0 = sem taxa.</p>
          <div className="flex items-center gap-2"><Input type="number" min="0" max="30" step="0.5" className="w-28" disabled={!isAdmin} value={cashback.service_fee_percent}
            onChange={(e) => setCashback({ ...cashback, service_fee_percent: Number(e.target.value) })} /><span className="text-sm">%</span></div>
        </div>

        <div className="space-y-3 rounded-lg border p-3">
          <p className="flex items-center gap-2 text-sm font-semibold"><Scale className="h-4 w-4" /> Etiqueta da balança (neste computador)</p>
          <p className="text-xs text-muted-foreground">
            Código de 13 números começando com 2, impresso pela balança. O código do produto na balança deve ser igual ao
            "Código interno" (ou SKU) do produto no Omniflow. Confira na configuração da balança quantos números tem o código.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1"><Label className="text-xs">Números do código do produto</Label>
              <Select value={String(scale.codeLength)} onValueChange={(v) => setScale({ ...scale, codeLength: Number(v) })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{[4, 5, 6].map((n) => <SelectItem key={n} value={String(n)}>{n} números</SelectItem>)}</SelectContent>
              </Select></div>
            <div className="space-y-1"><Label className="text-xs">A etiqueta traz</Label>
              <Select value={scale.mode} onValueChange={(v) => setScale({ ...scale, mode: v as ScalePrefs["mode"] })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="price">O preço total (R$)</SelectItem>
                  <SelectItem value="weight">O peso (kg)</SelectItem>
                </SelectContent>
              </Select></div>
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={save} disabled={loading}>{loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Salvar</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
