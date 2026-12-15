/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Revenda › Meus clientes: a empresa parceira cria empresas-clientes com a marca dela, entra em
 * cada uma para configurar, suspende e reativa (partner-clients).
 */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { db } from "@/lib/db";
import { usePartner } from "@/hooks/usePartner";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { Building2, Info, Loader2, LogIn, Palette, Pause, Play, Plus } from "lucide-react";

type Client = {
  id: string; name: string; is_active: boolean; subscription_status: string | null; whatsapp: string | null;
  created_at: string; users: number; channels: number; admin_email: string | null;
};
type ListResponse = { partner: { id: string; name: string; max_clients: number | null }; clients: Client[] };

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.functions.invoke("partner-clients", { body });
  if (error) throw error;
  return data as T;
}

const EMPTY = { name: "", admin_name: "", admin_email: "", admin_password: "", whatsapp: "" };

export default function PartnerClients() {
  const { partner, enterPartnerClient } = usePartner();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<typeof EMPTY | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["partner-clients", partner?.id],
    queryFn: () => call<ListResponse>({ action: "list", tenant_id: partner!.id }),
    enabled: !!partner,
  });
  const reload = () => queryClient.invalidateQueries({ queryKey: ["partner-clients"] });
  const clients = data?.clients ?? [];
  const max = data?.partner.max_clients ?? null;
  const full = max !== null && clients.length >= max;

  const run = async (key: string, body: Record<string, unknown>) => {
    setBusy(key);
    try {
      const res = await call<{ message?: string }>({ tenant_id: partner!.id, ...body });
      if (res.message) toast.success(res.message);
      reload();
      return true;
    } catch (e) {
      toast.error("Não deu certo", { description: (e as Error).message });
      return false;
    } finally {
      setBusy(null);
    }
  };

  const create = async () => {
    if (!form) return;
    if (!form.name.trim() || !form.admin_name.trim() || !form.admin_email.trim() || form.admin_password.length < 8) {
      return toast.error("Preencha o nome da empresa, o administrador, o e-mail e uma senha de 8 caracteres ou mais.");
    }
    if (await run("create", { action: "create", ...form })) setForm(null);
  };

  if (!partner) {
    return (
      <AppLayout>
        <div className="p-6"><Alert><AlertTitle>Sem acesso</AlertTitle><AlertDescription>Esta tela é das empresas parceiras (revenda). Fale com o administrador do sistema.</AlertDescription></Alert></div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="space-y-6 p-4 md:p-6">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2"><Building2 className="h-6 w-6" /> Meus clientes</h1>
            <p className="text-muted-foreground">Empresas que usam o sistema com a marca da {partner.name}.</p>
          </div>
          <div className="flex gap-2 flex-wrap">
            <Button variant="outline" disabled={!clients.length || busy !== null} onClick={() => run("brand", { action: "apply_brand" })}>
              <Palette className="h-4 w-4 mr-2" /> Aplicar minha marca a todos
            </Button>
            <Button onClick={() => setForm({ ...EMPTY })} disabled={full}><Plus className="h-4 w-4 mr-2" /> Novo cliente</Button>
          </div>
        </div>

        <Alert>
          <Info className="h-4 w-4" />
          <AlertTitle>Como funciona</AlertTitle>
          <AlertDescription className="text-sm space-y-1">
            <p>Cada cliente recebe a sua logo e as suas cores (Marca Branca). Use <b>Entrar</b> para configurar a empresa dele como se fosse o administrador. Para voltar, clique em <b>Voltar para minha empresa</b> no topo.</p>
            <p>{max !== null ? `Você usa ${clients.length} de ${max} clientes do seu contrato.` : `Você tem ${clients.length} cliente(s).`} Suspender bloqueia o acesso da empresa do cliente até você reativar.</p>
          </AlertDescription>
        </Alert>

        {isLoading ? <Skeleton className="h-40 w-full" /> : clients.length === 0 ? (
          <Card><CardContent className="py-10 text-center text-muted-foreground">Nenhum cliente ainda. Crie o primeiro em <b>Novo cliente</b>.</CardContent></Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {clients.map((c) => (
              <Card key={c.id} className={c.is_active ? "" : "opacity-70"}>
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle className="text-lg">{c.name}</CardTitle>
                    <Badge variant={c.is_active ? "default" : "destructive"}>{c.is_active ? "Ativo" : "Suspenso"}</Badge>
                  </div>
                  <CardDescription>{c.admin_email ?? "sem administrador"} · desde {new Date(c.created_at).toLocaleDateString("pt-BR")}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="text-sm text-muted-foreground">{c.users} usuário(s) · {c.channels} canal(is)</p>
                  <div className="flex gap-2 flex-wrap">
                    <Button size="sm" onClick={() => enterPartnerClient(c.id)} disabled={!c.is_active}><LogIn className="h-4 w-4 mr-1" /> Entrar</Button>
                    <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => run(c.id, { action: "set_active", client_id: c.id, is_active: !c.is_active })}>
                      {busy === c.id ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : c.is_active ? <Pause className="h-4 w-4 mr-1" /> : <Play className="h-4 w-4 mr-1" />}
                      {c.is_active ? "Suspender" : "Reativar"}
                    </Button>
                    <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => run(c.id + "-brand", { action: "apply_brand", client_id: c.id })} title="Aplicar minha marca"><Palette className="h-4 w-4" /></Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Novo cliente</DialogTitle>
            <DialogDescription>A empresa nasce com a sua marca. Passe o e-mail e a senha para o administrador dela.</DialogDescription>
          </DialogHeader>
          {form && (
            <div className="space-y-3">
              {([
                ["name", "Nome da empresa", "text"], ["admin_name", "Nome do administrador", "text"], ["admin_email", "E-mail do administrador", "email"],
                ["admin_password", "Senha inicial (mínimo 8 caracteres)", "password"], ["whatsapp", "WhatsApp da empresa (opcional)", "text"],
              ] as const).map(([k, label, type]) => (
                <div key={k} className="space-y-1">
                  <Label>{label}</Label>
                  <Input type={type} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} autoComplete={type === "password" ? "new-password" : "off"} />
                </div>
              ))}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setForm(null)}>Cancelar</Button>
            <Button onClick={create} disabled={busy === "create"}>{busy === "create" && <Loader2 className="h-4 w-4 mr-2 animate-spin" />} Criar cliente</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
