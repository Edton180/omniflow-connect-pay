/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Configurações do caixa: cashback, taxa de serviço, Pix do caixa, teclas de atalho e avisos por situação (no servidor, só o
 * administrador muda) e etiqueta de balança (neste computador). Ver docs/pdv/promocoes-e-fidelidade.md
 * e docs/pdv/caixa-rapido.md.
 */
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/db";
import { BellRing, Gift, Keyboard, Loader2, QrCode, Scale, Tags } from "lucide-react";
import { PixQrDialog, pixReady } from "./PixQrDialog";
import { PriceTablesDialog } from "./PriceTablesDialog";
import { SHORTCUT_ACTIONS, shortcutKeys, type ShortcutMap } from "./PdvShortcutsDialog";

export interface ScalePrefs { codeLength: number; mode: "price" | "weight" }

const KEY = "omniflow_pdv_scale";

export function getScalePrefs(): ScalePrefs {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "{}");
    return { codeLength: [4, 5, 6].includes(v.codeLength) ? v.codeLength : 5, mode: v.mode === "weight" ? "weight" : "price" };
  } catch { return { codeLength: 5, mode: "price" }; }
}

type StatusActions = Record<string, { auto: boolean; message: string }>;
const STATUS_STEPS: [string, string][] = [["open", "Aberta"], ["in_progress", "Em andamento"], ["awaiting_parts", "Aguardando peças"], ["completed", "Pronta"], ["delivered", "Entregue"]];

interface Props { open: boolean; onOpenChange: (o: boolean) => void; tenantId: string | null; isAdmin: boolean }

export function PdvExtrasDialog({ open, onOpenChange, tenantId, isAdmin }: Props) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [loading, setLoading] = useState(false);
  const [cashback, setCashback] = useState({ cashback_percent: 0, cashback_min_purchase: 0, cashback_notify: false, service_fee_percent: 0, pix_key: "", pix_name: "", pix_city: "", shortcuts: {} as ShortcutMap, status_actions: {} as StatusActions });
  const [fixedQr, setFixedQr] = useState(false);
  const [tablesOpen, setTablesOpen] = useState(false);
  const keys = shortcutKeys(cashback.shortcuts);
  const setAction = (st: string, a: Partial<{ auto: boolean; message: string }>) =>
    setCashback({ ...cashback, status_actions: { ...cashback.status_actions, [st]: { auto: false, message: "", ...cashback.status_actions[st], ...a } } });
  const [scale, setScale] = useState<ScalePrefs>(getScalePrefs);

  useEffect(() => {
    if (!open || !tenantId) return;
    setScale(getScalePrefs());
    db.functions.invoke("pdv", { body: { action: "settings", tenant_id: tenantId } }).then(({ data }) => {
      if (data?.settings) setCashback({ ...data.settings, shortcuts: data.settings.shortcuts || {}, status_actions: data.settings.status_actions || {} });
    });
  }, [open, tenantId]);

  const save = async () => {
    try { localStorage.setItem(KEY, JSON.stringify(scale)); } catch { /* sem armazenamento */ }
    if (isAdmin && tenantId) {
      setLoading(true);
      const { data, error } = await db.functions.invoke("pdv", { body: { action: "settings_save", tenant_id: tenantId, ...cashback } });
      setLoading(false);
      if (error) { toast({ title: "Erro", description: error.message, variant: "destructive" }); return; }
      if (data?.settings) setCashback({ ...data.settings, shortcuts: data.settings.shortcuts || {}, status_actions: data.settings.status_actions || {} });
      // O caixa passa a usar o Pix e as teclas novas na hora
      queryClient.invalidateQueries({ queryKey: ["pdv_config"] });
    }
    toast({ title: "Configurações salvas" });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Configurações do caixa</DialogTitle>
          <DialogDescription>Cashback, taxa de serviço, Pix do caixa, teclas de atalho, avisos das situações do pedido e etiqueta da balança.</DialogDescription>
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
          <p className="flex items-center gap-2 text-sm font-semibold"><QrCode className="h-4 w-4" /> Pix do caixa</p>
          <p className="text-xs text-muted-foreground">
            Na forma "PIX (Manual)", o caixa mostra o QR Code com o valor da venda, sem taxa e sem internet.
            O dinheiro cai direto na conta da chave; confira no celular da loja antes de finalizar.
          </p>
          <div className="space-y-1"><Label className="text-xs">Chave Pix (CPF, CNPJ, e-mail, telefone com +55 ou aleatória)</Label>
            <Input maxLength={77} disabled={!isAdmin} value={cashback.pix_key} onChange={(e) => setCashback({ ...cashback, pix_key: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1"><Label className="text-xs">Nome do recebedor</Label>
              <Input maxLength={25} disabled={!isAdmin} value={cashback.pix_name} onChange={(e) => setCashback({ ...cashback, pix_name: e.target.value })} /></div>
            <div className="space-y-1"><Label className="text-xs">Cidade</Label>
              <Input maxLength={15} disabled={!isAdmin} value={cashback.pix_city} onChange={(e) => setCashback({ ...cashback, pix_city: e.target.value })} /></div>
          </div>
          <Button variant="outline" size="sm" disabled={!pixReady(cashback)} onClick={() => setFixedQr(true)}>
            <QrCode className="mr-2 h-4 w-4" /> QR Code fixo para imprimir no balcão
          </Button>
        </div>

        <div className="space-y-2 rounded-lg border p-3">
          <p className="flex items-center gap-2 text-sm font-semibold"><Keyboard className="h-4 w-4" /> Teclas de atalho</p>
          <p className="text-xs text-muted-foreground">Escolha a tecla de cada ação (F1 a F12). Vale para todos os caixas da empresa.</p>
          <div className="grid grid-cols-1 gap-1.5">
            {SHORTCUT_ACTIONS.map((a) => (
              <div key={a.id} className="flex items-center justify-between gap-2 text-sm">
                <span className="truncate">{a.label}</span>
                <Select value={keys[a.id]} disabled={!isAdmin} onValueChange={(v) => {
                  // A tecla que já era de outra ação troca de lugar com esta
                  const next: ShortcutMap = { ...keys, [a.id]: v };
                  const other = SHORTCUT_ACTIONS.find((o) => o.id !== a.id && keys[o.id] === v);
                  if (other) next[other.id] = keys[a.id];
                  setCashback({ ...cashback, shortcuts: next });
                }}>
                  <SelectTrigger className="h-8 w-20" aria-label={`Tecla: ${a.label}`}><SelectValue /></SelectTrigger>
                  <SelectContent>{Array.from({ length: 12 }, (_, i) => `F${i + 1}`).map((k) => <SelectItem key={k} value={k}>{k}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            ))}
          </div>
          {isAdmin && <Button variant="ghost" size="sm" onClick={() => setCashback({ ...cashback, shortcuts: {} })}>Voltar ao padrão</Button>}
        </div>

        <div className="space-y-2 rounded-lg border p-3">
          <p className="flex items-center gap-2 text-sm font-semibold"><BellRing className="h-4 w-4" /> Avisos de cada situação do pedido</p>
          <p className="text-xs text-muted-foreground">
            Quando a ordem de serviço ou o pedido muda de situação, o cliente recebe a mensagem pelo WhatsApp sozinho (sem marcar "avisar o cliente").
            Deixe o texto vazio para usar a mensagem padrão. Pode usar {"{nome}"}, {"{numero}"}, {"{equipamento}"}, {"{valor}"} e {"{situacao}"}.
          </p>
          {STATUS_STEPS.map(([st, label]) => {
            const a = cashback.status_actions[st] || { auto: false, message: "" };
            return (
              <div key={st} className="space-y-1">
                <label className="flex items-center gap-2 text-sm">
                  <Switch checked={a.auto} disabled={!isAdmin} onCheckedChange={(v) => setAction(st, { auto: v })} aria-label={`Avisar sozinho: ${label}`} />
                  {label}
                </label>
                {a.auto && <Textarea rows={2} maxLength={1000} disabled={!isAdmin} value={a.message} placeholder="Mensagem padrão"
                  onChange={(e) => setAction(st, { message: e.target.value })} />}
              </div>
            );
          })}
        </div>

        <div className="space-y-2 rounded-lg border p-3">
          <p className="flex items-center gap-2 text-sm font-semibold"><Tags className="h-4 w-4" /> Tabelas de preço</p>
          <p className="text-xs text-muted-foreground">Preço diferente para revenda, atacado ou funcionários. O cliente da tabela paga o preço dela no caixa.</p>
          <Button variant="outline" size="sm" onClick={() => setTablesOpen(true)}>Abrir tabelas de preço</Button>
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
      <PixQrDialog open={fixedQr} onOpenChange={setFixedQr} settings={cashback} />
      <PriceTablesDialog open={tablesOpen} onOpenChange={setTablesOpen} tenantId={tenantId} isAdmin={isAdmin} />
    </Dialog>
  );
}
