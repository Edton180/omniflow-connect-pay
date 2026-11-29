/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Maquininhas do PDV (TEF): cadastro, teste de comunicação e ajustes.
 * Ver docs/pdv/tef.md.
 */
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { db } from "@/lib/db";
import { useToast } from "@/hooks/use-toast";
import { Loader2, CreditCard, Plus, Trash2, Wifi } from "lucide-react";

export interface TefTerminal {
  id: string;
  name: string;
  store_id: string | null;
  provider: string;
  provider_name: string;
  simulated: boolean;
  external_id: string | null;
  settings: Record<string, any>;
  is_active: boolean;
  available: boolean;
  methods: string[];
  capabilities: string[];
  last_seen_at: string | null;
  last_error: string | null;
}

interface Provider {
  provider: string;
  name: string;
  kind: string;
  note: string;
  available: boolean;
  methods: string[];
  capabilities: string[];
}

const RESULTS = [
  { value: "aprovar", label: "Aprovar" },
  { value: "recusar", label: "Recusar" },
  { value: "cliente_cancelou", label: "Cliente cancelou" },
  { value: "sem_comunicacao", label: "Sem comunicação" },
  { value: "expirar", label: "Não responder (expirar)" },
];

export async function tef<T = any>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.functions.invoke("tef", { body });
  if (error) throw new Error(error.message);
  if (data && data.success === false) throw new Error(data.error || data.message || "Falha no TEF.");
  return data as T;
}

export function TefTerminalsDialog({
  open, onOpenChange, tenantId, stores, onChanged,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  tenantId?: string | null;
  stores?: { id: string; name: string }[];
  onChanged?: () => void;
}) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [terminals, setTerminals] = useState<TefTerminal[] | null>(null);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [form, setForm] = useState<any>(null);

  const load = async () => {
    if (!tenantId) return;
    setLoading(true);
    try {
      const [{ terminals }, { providers }] = await Promise.all([
        tef({ action: "terminals", tenant_id: tenantId }),
        tef({ action: "providers", tenant_id: tenantId }),
      ]);
      setTerminals(terminals || []);
      setProviders(providers || []);
    } catch (e: any) {
      toast({ title: "Erro", description: e.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) load();
  }, [open, tenantId]);

  const save = async () => {
    if (!tenantId || !form) return;
    setLoading(true);
    try {
      await tef({
        action: "save_terminal", tenant_id: tenantId, id: form.id || undefined,
        name: form.name, provider: form.provider, store_id: form.store_id || null,
        external_id: form.external_id || null, is_active: form.is_active,
        settings: form.settings || {},
        credentials: form.credentials?.access_token ? { access_token: form.credentials.access_token } : {},
      });
      toast({ title: "Maquininha salva" });
      setForm(null);
      await load();
      onChanged?.();
    } catch (e: any) {
      toast({ title: "Não foi possível salvar", description: e.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const remove = async (t: TefTerminal) => {
    if (!tenantId) return;
    setLoading(true);
    try {
      await tef({ action: "delete_terminal", tenant_id: tenantId, id: t.id });
      toast({ title: "Maquininha removida", description: "Se ela já tinha vendas, foi apenas desativada: o histórico é prova fiscal." });
      await load();
      onChanged?.();
    } catch (e: any) {
      toast({ title: "Erro", description: e.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const test = async (t: TefTerminal) => {
    if (!tenantId) return;
    try {
      const { result } = await tef({ action: "test_terminal", tenant_id: tenantId, id: t.id });
      toast({ title: "Comunicação em ordem", description: result?.message || "A maquininha respondeu." });
      await load();
    } catch (e: any) {
      toast({ title: "A maquininha não respondeu", description: e.message, variant: "destructive" });
      await load();
    }
  };

  const blank = () => setForm({
    name: "", provider: "simulado", store_id: stores?.[0]?.id || "", external_id: "",
    is_active: true, settings: { resultado: "aprovar", demora_segundos: 0, tempo_limite_segundos: 180 }, credentials: {},
  });

  const selected = providers.find((p) => p.provider === form?.provider);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><CreditCard className="h-5 w-5 text-primary" />Maquininhas do PDV</DialogTitle>
          <DialogDescription>
            Cadastre a maquininha de cada caixa. Com uma maquininha ativa, o cartão só é aceito na venda depois de aprovado nela.
          </DialogDescription>
        </DialogHeader>

        {terminals === null ? (
          <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin" /></div>
        ) : (
          <div className="space-y-3">
            {terminals.length === 0 && !form && (
              <p className="text-sm text-muted-foreground">
                Nenhuma maquininha cadastrada. Comece pela <strong>maquininha simulada</strong>: ela faz o PDV funcionar inteiro sem hardware, para treinar e testar.
              </p>
            )}

            {terminals.map((t) => (
              <div key={t.id} className="border rounded-lg p-3 space-y-2 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold flex items-center gap-2">
                    {t.name}
                    {t.simulated && <Badge variant="outline" className="text-[10px] border-amber-500 text-amber-600">Simulado — não movimenta dinheiro</Badge>}
                    {t.is_active ? <Badge className="bg-green-600 text-white text-[10px]">Ativa</Badge> : <Badge variant="secondary" className="text-[10px]">Desativada</Badge>}
                  </span>
                  <div className="flex gap-1">
                    <Button size="sm" variant="outline" onClick={() => test(t)}><Wifi className="h-3.5 w-3.5 mr-1" />Testar</Button>
                    <Button size="sm" variant="outline" onClick={() => setForm({ ...t, credentials: {} })}>Editar</Button>
                    <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive" onClick={() => remove(t)}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  {t.provider_name}
                  {t.store_id && stores?.length ? ` · ${stores.find((s) => s.id === t.store_id)?.name || "loja"}` : " · todas as lojas"}
                  {t.last_seen_at && ` · respondeu em ${new Date(t.last_seen_at).toLocaleString("pt-BR")}`}
                </p>
                {t.last_error && <p className="text-xs text-destructive">Último erro: {t.last_error}</p>}
              </div>
            ))}

            {!form && <Button onClick={blank}><Plus className="h-4 w-4 mr-1" />Nova maquininha</Button>}

            {form && (
              <div className="border rounded-lg p-3 space-y-3">
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Nome</Label>
                    <Input value={form.name} placeholder="Caixa 1" onChange={(e) => setForm({ ...form, name: e.target.value })} />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Provedor</Label>
                    <Select value={form.provider} onValueChange={(v) => setForm({ ...form, provider: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {providers.map((p) => (
                          <SelectItem key={p.provider} value={p.provider} disabled={!p.available}>
                            {p.name}{p.available ? "" : " (em breve)"}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {!!stores?.length && (
                    <div className="space-y-1">
                      <Label className="text-xs">Loja</Label>
                      <Select value={form.store_id || "all"} onValueChange={(v) => setForm({ ...form, store_id: v === "all" ? "" : v })}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">Todas as lojas</SelectItem>
                          {stores.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                  <div className="space-y-1">
                    <Label className="text-xs">CNPJ da credenciadora (vai na NFC-e)</Label>
                    <Input
                      value={form.settings?.cnpj_credenciadora || ""}
                      placeholder="Só números"
                      onChange={(e) => setForm({ ...form, settings: { ...form.settings, cnpj_credenciadora: e.target.value } })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Tempo limite da cobrança (segundos)</Label>
                    <Input
                      type="number" min={30} max={600}
                      value={form.settings?.tempo_limite_segundos ?? 180}
                      onChange={(e) => setForm({ ...form, settings: { ...form.settings, tempo_limite_segundos: Number(e.target.value) } })}
                    />
                  </div>
                </div>

                {selected?.note && <p className="text-xs text-muted-foreground">{selected.note}</p>}

                {form.provider === "simulado" && (
                  <div className="grid gap-3 md:grid-cols-3 border-t pt-3">
                    <div className="space-y-1">
                      <Label className="text-xs">O que a maquininha simulada responde</Label>
                      <Select
                        value={form.settings?.resultado || "aprovar"}
                        onValueChange={(v) => setForm({ ...form, settings: { ...form.settings, resultado: v } })}
                      >
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>{RESULTS.map((r) => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Demora até responder (segundos)</Label>
                      <Input
                        type="number" min={0} max={300}
                        value={form.settings?.demora_segundos ?? 0}
                        onChange={(e) => setForm({ ...form, settings: { ...form.settings, demora_segundos: Number(e.target.value) } })}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Bandeira no comprovante</Label>
                      <Input
                        value={form.settings?.bandeira || ""}
                        placeholder="SIMULADA"
                        onChange={(e) => setForm({ ...form, settings: { ...form.settings, bandeira: e.target.value } })}
                      />
                    </div>
                  </div>
                )}

                {form.provider !== "simulado" && (
                  <div className="grid gap-3 md:grid-cols-2 border-t pt-3">
                    <div className="space-y-1">
                      <Label className="text-xs">Identificação do aparelho na adquirente</Label>
                      <Input value={form.external_id || ""} onChange={(e) => setForm({ ...form, external_id: e.target.value })} />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Token de acesso</Label>
                      <Input
                        type="password" placeholder={form.id ? "Deixe vazio para manter o atual" : ""}
                        onChange={(e) => setForm({ ...form, credentials: { access_token: e.target.value } })}
                      />
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between border-t pt-3">
                  <Label className="flex items-center gap-2 text-sm">
                    <Switch checked={!!form.is_active} onCheckedChange={(v) => setForm({ ...form, is_active: v })} />
                    Maquininha ativa
                  </Label>
                  <div className="flex gap-2">
                    <Button variant="outline" onClick={() => setForm(null)}>Cancelar</Button>
                    <Button onClick={save} disabled={loading || !selected?.available}>
                      {loading && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}Salvar
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
