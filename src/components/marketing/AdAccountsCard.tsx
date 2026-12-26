import { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Plus, RefreshCw, Trash2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/db";
import { PLATFORM_LABEL } from "@/lib/origin";

interface Account {
  id: string;
  platform: "meta" | "google";
  name: string;
  external_id: string;
  currency: string | null;
  status: "active" | "error";
  last_error: string | null;
  synced_at: string | null;
}

const EMPTY = { platform: "meta", name: "", external_id: "", access_token: "", developer_token: "", client_id: "", client_secret: "", refresh_token: "", login_customer_id: "" };

/**
 * Contas de anúncio da empresa (Meta Ads e Google Ads). O investimento por anúncio é trazido a cada
 * 3 horas (últimos 30 dias). Os tokens ficam guardados criptografados e não voltam para a tela.
 */
export function AdAccountsCard({ tenantId, onChanged }: { tenantId: string | undefined | null; onChanged?: () => void }) {
  const { toast } = useToast();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY);

  const call = useCallback(
    async (body: Record<string, unknown>, key: string) => {
      if (!tenantId) return false;
      setBusy(key);
      const { data, error } = await db.functions.invoke("ad-accounts", { body: { tenantId, ...body } });
      setBusy(null);
      if (error) {
        toast({ title: "Não foi possível concluir", description: error.message, variant: "destructive" });
        return false;
      }
      const list = (data?.accounts as Account[]) || [];
      setAccounts(list);
      return list;
    },
    [tenantId, toast],
  );
  useEffect(() => {
    call({ action: "list" }, "list");
  }, [call]);

  const save = async () => {
    const list = await call({ action: "save", account: form }, "save");
    if (!list) return;
    const digits = form.external_id.replace(/\D/g, "");
    const saved = list.find((a) => a.platform === form.platform && a.external_id.replace(/\D/g, "") === digits);
    setOpen(false);
    setForm(EMPTY);
    if (saved?.status === "error") toast({ title: "Conta salva, mas a plataforma recusou", description: saved.last_error || "", variant: "destructive" });
    else toast({ title: "Conta conectada", description: "O investimento dos últimos 30 dias já entrou no relatório." });
    onChanged?.();
  };
  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
        <div>
          <CardTitle className="text-base">Contas de anúncio</CardTitle>
          <CardDescription>Conecte o Meta Ads e o Google Ads para ver investimento, custo por conversa, CPL e ROAS. Atualiza a cada 3 horas.</CardDescription>
        </div>
        <Button size="sm" onClick={() => setOpen(true)}><Plus className="mr-1 h-4 w-4" />Conectar conta</Button>
      </CardHeader>
      <CardContent className="space-y-2">
        {busy === "list" && !accounts.length ? (
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        ) : !accounts.length ? (
          <p className="text-sm text-muted-foreground">Nenhuma conta conectada. Sem conta, o relatório mostra as conversas e os cards por anúncio, sem o investimento.</p>
        ) : (
          accounts.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Badge variant="outline">{PLATFORM_LABEL[a.platform]}</Badge>
                  <span className="truncate font-medium">{a.name}</span>
                  <span className="text-xs text-muted-foreground">{a.external_id}</span>
                </div>
                <p className={`mt-1 text-xs ${a.status === "error" ? "text-destructive" : "text-muted-foreground"}`}>
                  {a.status === "error" ? a.last_error || "Erro ao atualizar" : a.synced_at ? `Atualizada em ${new Date(a.synced_at + (a.synced_at.endsWith("Z") ? "" : "Z")).toLocaleString("pt-BR")}` : "Aguardando a primeira atualização"}
                </p>
              </div>
              <div className="flex gap-1">
                <Button size="sm" variant="ghost" disabled={!!busy} onClick={async () => (await call({ action: "sync", id: a.id }, a.id)) && onChanged?.()} aria-label={`Atualizar ${a.name}`}>
                  {busy === a.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                </Button>
                <Button size="sm" variant="ghost" className="text-destructive" disabled={!!busy} aria-label={`Desconectar ${a.name}`}
                  onClick={async () => { if (confirm(`Desconectar ${a.name}? O investimento dela sai do relatório.`) && (await call({ action: "remove", id: a.id }, a.id))) onChanged?.(); }}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))
        )}
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Conectar conta de anúncio</DialogTitle>
            <DialogDescription>Os dados de acesso ficam guardados criptografados. Para trocar um token, conecte a mesma conta de novo.</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Plataforma</Label>
              <Select value={form.platform} onValueChange={(v) => setForm({ ...EMPTY, platform: v })}>
                <SelectTrigger aria-label="Plataforma"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="meta">Meta Ads (Facebook e Instagram)</SelectItem>
                  <SelectItem value="google">Google Ads</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="ad-name">Nome (opcional)</Label>
              <Input id="ad-name" value={form.name} onChange={set("name")} placeholder="Ex.: Loja Centro" />
            </div>
            {form.platform === "meta" ? (
              <>
                <div className="space-y-1">
                  <Label htmlFor="ad-act">ID da conta de anúncios</Label>
                  <Input id="ad-act" value={form.external_id} onChange={set("external_id")} placeholder="act_1234567890" />
                  <p className="text-xs text-muted-foreground">No Gerenciador de Anúncios, ao lado do nome da conta.</p>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="ad-token">Token de acesso</Label>
                  <Input id="ad-token" type="password" autoComplete="off" value={form.access_token} onChange={set("access_token")} />
                  <p className="text-xs text-muted-foreground">Token de um usuário do sistema do Gerenciador de Negócios com a permissão ads_read.</p>
                </div>
              </>
            ) : (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="g-id">ID do cliente</Label>
                    <Input id="g-id" value={form.external_id} onChange={set("external_id")} placeholder="123-456-7890" />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="g-mcc">ID da conta gerente (opcional)</Label>
                    <Input id="g-mcc" value={form.login_customer_id} onChange={set("login_customer_id")} placeholder="Só se acessa por uma MCC" />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="g-dev">Token de desenvolvedor</Label>
                  <Input id="g-dev" type="password" autoComplete="off" value={form.developer_token} onChange={set("developer_token")} />
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="g-cid">Client ID (OAuth)</Label>
                    <Input id="g-cid" value={form.client_id} onChange={set("client_id")} />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="g-sec">Client secret</Label>
                    <Input id="g-sec" type="password" autoComplete="off" value={form.client_secret} onChange={set("client_secret")} />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="g-ref">Refresh token</Label>
                  <Input id="g-ref" type="password" autoComplete="off" value={form.refresh_token} onChange={set("refresh_token")} />
                  <p className="text-xs text-muted-foreground">Gerado uma vez com a conta Google que acessa o Google Ads (escopo adwords).</p>
                </div>
              </>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancelar</Button>
            <Button onClick={save} disabled={busy === "save" || !form.external_id.trim()}>
              {busy === "save" && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Conectar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
