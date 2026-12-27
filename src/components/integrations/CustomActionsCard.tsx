import { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Copy, Eye, Loader2, Pencil, Plus, RefreshCw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { db } from "@/lib/db";

export interface CustomAction {
  id: string;
  name: string;
  url: string;
  placement: "conversation" | "menu";
  open_mode: "panel" | "tab";
  roles: string[] | null;
  is_active: boolean;
  position: number;
}

const ROLES: [string, string][] = [["tenant_admin", "Administrador"], ["supervisor", "Supervisor"], ["agent", "Atendente"]];
type Form = Omit<CustomAction, "roles"> & { roles: string[] };
const EMPTY: Form = { id: "", name: "", url: "https://", placement: "conversation", open_mode: "panel", roles: [], is_active: true, position: 0 };

/**
 * Ações e menus personalizados: botões na conversa ou itens no menu que abrem uma tela do sistema
 * da empresa com um token assinado (omniflow_token, JWT HS256 com o segredo abaixo, vale 5 minutos).
 */
export function CustomActionsCard({ tenantId }: { tenantId: string | null | undefined }) {
  const [rows, setRows] = useState<CustomAction[] | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [secret, setSecret] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!tenantId) return;
    const { data } = await db.from("custom_actions").select("*").eq("tenant_id", tenantId).order("position").order("name");
    setRows((data as CustomAction[]) || []);
  }, [tenantId]);
  useEffect(() => { load(); }, [load]);

  const save = async () => {
    if (!form || !tenantId) return;
    const row = { name: form.name.trim(), url: form.url.trim(), placement: form.placement, open_mode: form.open_mode, roles: form.roles.length ? form.roles : null, is_active: form.is_active };
    const { error } = form.id ? await db.from("custom_actions").update(row).eq("id", form.id) : await db.from("custom_actions").insert({ ...row, tenant_id: tenantId });
    if (error) return toast.error(error.message);
    toast.success("Ação salva");
    setForm(null);
    load();
  };
  const remove = async (a: CustomAction) => {
    if (!confirm(`Excluir a ação ${a.name}?`)) return;
    const { error } = await db.from("custom_actions").delete().eq("id", a.id);
    if (error) return toast.error(error.message);
    load();
  };
  const showSecret = async (rotate = false) => {
    if (rotate && !confirm("Gerar um segredo novo? O sistema que confere a assinatura precisa receber o segredo novo.")) return;
    const { data, error } = await db.functions.invoke("custom-actions", { body: { action: rotate ? "rotate" : "secret", tenantId } });
    if (error) return toast.error(error.message);
    setSecret(data.secret);
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
        <div>
          <CardTitle className="text-base">Ações e menus personalizados</CardTitle>
          <CardDescription>
            Botões na conversa (menu <b>Ações</b>) ou itens no menu lateral que abrem uma tela do seu sistema. O endereço recebe
            <code className="mx-1">omniflow_token</code>, um JWT (HS256) assinado com o segredo da empresa, válido por 5 minutos, com a pessoa, o atendimento e o contato.
          </CardDescription>
        </div>
        <Button size="sm" onClick={() => setForm({ ...EMPTY })}><Plus className="mr-1 h-4 w-4" />Nova ação</Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {!rows ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /> : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma ação ainda. Ex.: "Pedidos do cliente" abrindo o seu ERP já no cliente da conversa.</p>
        ) : rows.map((a) => (
          <div key={a.id} className="flex flex-wrap items-center gap-3 rounded-md border p-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{a.name}</span>
                <Badge variant="outline" className="text-[10px]">{a.placement === "menu" ? "Menu lateral" : "Conversa"}</Badge>
                <Badge variant="outline" className="text-[10px]">{a.open_mode === "tab" ? "Nova aba" : "Painel"}</Badge>
                {!a.is_active && <Badge variant="secondary" className="text-[10px]">Desligada</Badge>}
              </div>
              <p className="truncate text-xs text-muted-foreground">{a.url}</p>
            </div>
            <Button size="sm" variant="ghost" aria-label={`Editar ${a.name}`} onClick={() => setForm({ ...EMPTY, ...a, roles: a.roles || [] })}><Pencil className="h-4 w-4" /></Button>
            <Button size="sm" variant="ghost" className="text-destructive" aria-label={`Excluir ${a.name}`} onClick={() => remove(a)}><Trash2 className="h-4 w-4" /></Button>
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-2 border-t pt-3">
          <span className="text-sm text-muted-foreground">Segredo da assinatura:</span>
          {secret ? (
            <>
              <code className="rounded bg-muted px-2 py-1 text-xs">{secret}</code>
              <Button size="sm" variant="ghost" aria-label="Copiar segredo" onClick={() => navigator.clipboard.writeText(secret).then(() => toast.success("Copiado"))}><Copy className="h-3 w-3" /></Button>
            </>
          ) : (
            <Button size="sm" variant="outline" onClick={() => showSecret()}><Eye className="mr-1 h-4 w-4" />Mostrar</Button>
          )}
          <Button size="sm" variant="ghost" onClick={() => showSecret(true)}><RefreshCw className="mr-1 h-4 w-4" />Gerar outro</Button>
        </div>
      </CardContent>

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{form?.id ? "Editar ação" : "Nova ação"}</DialogTitle>
            <DialogDescription>O endereço abre com <code>?omniflow_token=...</code> no fim.</DialogDescription>
          </DialogHeader>
          {form && (
            <div className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="act-name">Nome do botão</Label>
                <Input id="act-name" maxLength={60} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ex.: Pedidos do cliente" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="act-url">Endereço</Label>
                <Input id="act-url" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} placeholder="https://erp.suaempresa.com/omniflow" />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label>Onde aparece</Label>
                  <Select value={form.placement} onValueChange={(v) => setForm({ ...form, placement: v as typeof form.placement })}>
                    <SelectTrigger aria-label="Onde aparece"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="conversation">Na conversa (menu Ações)</SelectItem>
                      <SelectItem value="menu">No menu lateral</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Como abre</Label>
                  <Select value={form.open_mode} onValueChange={(v) => setForm({ ...form, open_mode: v as typeof form.open_mode })}>
                    <SelectTrigger aria-label="Como abre"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="panel">Dentro do Omniflow</SelectItem>
                      <SelectItem value="tab">Em nova aba</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-1">
                <Label>Quem vê (vazio = todos)</Label>
                <div className="flex flex-wrap gap-3">
                  {ROLES.map(([k, label]) => (
                    <label key={k} className="flex items-center gap-1.5 text-sm">
                      <Checkbox checked={form.roles.includes(k)} onCheckedChange={(v) => setForm({ ...form, roles: v ? [...form.roles, k] : form.roles.filter((r) => r !== k) })} />
                      {label}
                    </label>
                  ))}
                </div>
              </div>
              <label className="flex items-center gap-2 text-sm"><Switch checked={form.is_active} onCheckedChange={(v) => setForm({ ...form, is_active: v })} />Ligada</label>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)}>Cancelar</Button>
            <Button onClick={save} disabled={!form?.name.trim()}>Salvar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
