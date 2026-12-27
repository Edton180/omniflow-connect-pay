/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Integrações › API: tokens da API externa da empresa, exemplos de uso e teste das chamadas.
 */
import { useCallback, useEffect, useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { AppLayout } from "@/components/layout/AppLayout";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { Copy, KeyRound, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { format } from "date-fns";
import { ApiTester } from "@/components/api/ApiTester";
import { CustomActionsCard } from "@/components/integrations/CustomActionsCard";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Token = { id: string; name: string; last_four: string; last_used_at: string | null; created_at: string; allowed_ips: string[]; allow_login: boolean };

const ENDPOINTS: [string, string, string][] = [
  ["GET", "/canais", "Lista os canais da empresa (id, nome, tipo, status)."],
  ["POST", "/mensagens", "Envia uma mensagem: to (telefone com DDI ou e-mail), message, media_url, media_type (image, video, audio, document), channel_id e name opcionais. Cria o contato e a conversa se não existirem."],
  ["GET", "/mensagens/{id}", "Status do envio: sending, sent ou failed (com o motivo)."],
  ["GET", "/contatos?busca=&pagina=", "Lista e busca contatos (50 por página)."],
  ["POST", "/contatos", "Cria ou atualiza um contato: name, phone ou email, tags."],
  ["GET", "/tickets?status=open", "Lista os tickets (open, pending, in_progress, closed)."],
  ["PATCH", "/tickets/{id}", "Muda o status de um ticket, ex.: {\"status\": \"closed\"}."],
  ["GET", "/sequencias", "Lista as sequências (Disparos › Sequências)."],
  ["POST", "/sequencias/{id}/inscrever", "Inscreve um contato: {\"contact_id\": \"...\"} ou {\"to\": \"5511999999999\", \"name\": \"Maria\"}."],
  ["POST", "/login-link", "Login integrado (token com a opção ligada): {\"email\": \"...\", \"redirect\": \"/tickets\"} devolve um link de uso único, válido por 2 minutos, para a pessoa entrar sem senha."],
  ["POST", "/empresas", "Só para revenda: cria um cliente com name, admin_name, admin_email, admin_password, whatsapp, plan_id e trial_days."],
];

export default function ApiTokens() {
  const { effectiveTenantId } = useAuth();
  const [tokens, setTokens] = useState<Token[] | null>(null);
  const [baseUrl, setBaseUrl] = useState(`${window.location.origin}/api/v1`);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<string | null>(null);
  const [revoke, setRevoke] = useState<Token | null>(null);
  const [ips, setIps] = useState("");
  const [allowLogin, setAllowLogin] = useState(false);
  const [editing, setEditing] = useState<Token | null>(null);

  const call = useCallback(async (body: Record<string, unknown>) => {
    const { data, error } = await db.functions.invoke("api-tokens", { body: { tenant_id: effectiveTenantId, ...body } });
    if (error) {
      toast.error(error.message);
      return null;
    }
    return data;
  }, [effectiveTenantId]);

  useEffect(() => {
    if (!effectiveTenantId) return;
    call({ action: "list" }).then((data) => {
      if (!data) return;
      setTokens(data.tokens);
      if (data.base_url && !data.base_url.includes("localhost")) setBaseUrl(data.base_url);
    });
  }, [effectiveTenantId, call]);

  const create = async () => {
    setBusy(true);
    const data = await call({ action: "create", name, allowed_ips: ips, allow_login: allowLogin });
    setBusy(false);
    if (data) {
      setTokens(data.tokens);
      setCreated(data.token);
      setName("");
      setIps("");
      setAllowLogin(false);
    }
  };

  const saveEdit = async () => {
    if (!editing) return;
    const data = await call({ action: "update", id: editing.id, allowed_ips: editing.allowed_ips.join("\n"), allow_login: editing.allow_login });
    if (data) {
      setTokens(data.tokens);
      setEditing(null);
      toast.success("Token atualizado");
    }
  };

  const doRevoke = async () => {
    if (!revoke) return;
    const data = await call({ action: "revoke", id: revoke.id });
    setRevoke(null);
    if (data) {
      setTokens(data.tokens);
      toast.success("Token revogado");
    }
  };

  const copy = (text: string) => {
    navigator.clipboard.writeText(text).then(() => toast.success("Copiado"), () => toast.error("Não foi possível copiar"));
  };

  const example = `curl -X POST ${baseUrl}/mensagens \\
  -H "Authorization: Bearer SEU_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{"to": "5511999998888", "message": "Olá! Seu pedido saiu para entrega."}'`;

  return (
    <AppLayout>
      <div className="p-4 md:p-8 space-y-6 max-w-5xl">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><KeyRound className="h-6 w-6" /> API e tokens</h1>
          <p className="text-muted-foreground">Integre o OmniFlow com seu site, ERP, N8N ou Make: envie mensagens, cadastre contatos e consulte tickets.</p>
        </div>

        {created && (
          <Card className="border-green-500">
            <CardHeader>
              <CardTitle className="text-base">Token criado</CardTitle>
              <CardDescription>Copie agora: por segurança ele não aparece de novo.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2 items-center">
              <code className="bg-muted px-3 py-2 rounded text-sm break-all flex-1">{created}</code>
              <Button variant="outline" onClick={() => copy(created)}><Copy className="h-4 w-4 mr-2" /> Copiar</Button>
              <Button variant="ghost" onClick={() => setCreated(null)}>Já copiei</Button>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Tokens ativos</CardTitle>
            <CardDescription>Cada token acessa só os dados desta empresa. Revogue o que não usar mais.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2 items-end">
              <div className="flex-1 min-w-[200px]">
                <Label htmlFor="token-name">Nome do token</Label>
                <Input id="token-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex.: N8N, site, ERP" maxLength={100} />
              </div>
              <Button onClick={create} disabled={busy || !name.trim()}>
                {busy ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Plus className="h-4 w-4 mr-2" />} Criar token
              </Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="token-ips">IPs autorizados (opcional)</Label>
                <Textarea id="token-ips" rows={2} value={ips} onChange={(e) => setIps(e.target.value)} placeholder={"200.150.10.5\n200.150.20.0/24"} className="font-mono text-xs" />
                <p className="text-xs text-muted-foreground mt-1">Um por linha. Vazio aceita qualquer IP.</p>
              </div>
              <label className="flex items-start gap-2 text-sm pt-6">
                <Switch checked={allowLogin} onCheckedChange={setAllowLogin} aria-label="Login integrado" />
                <span><b>Login integrado</b><br /><span className="text-xs text-muted-foreground">Permite que seu sistema gere um link para a pessoa entrar no Omniflow sem senha (POST /login-link).</span></span>
              </label>
            </div>
            {!tokens ? (
              <div className="flex justify-center py-6"><Loader2 className="h-6 w-6 animate-spin" /></div>
            ) : tokens.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum token ainda.</p>
            ) : (
              <div className="divide-y">
                {tokens.map((t) => (
                  <div key={t.id} className="flex flex-wrap items-center gap-3 py-3">
                    <div className="flex-1 min-w-0">
                      <div className="font-medium">{t.name}</div>
                      <div className="text-xs text-muted-foreground">
                        of_…{t.last_four} · criado em {format(new Date(t.created_at), "dd/MM/yyyy")} · {t.last_used_at ? `último uso ${format(new Date(t.last_used_at), "dd/MM/yyyy HH:mm")}` : "nunca usado"}
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        <Badge variant="outline" className="text-[10px]">{t.allowed_ips.length ? `IPs: ${t.allowed_ips.join(", ")}` : "Qualquer IP"}</Badge>
                        {t.allow_login && <Badge variant="secondary" className="text-[10px]">Login integrado</Badge>}
                      </div>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => setEditing({ ...t })}><Pencil className="h-4 w-4 mr-1" /> Ajustar</Button>
                    <Button size="sm" variant="ghost" onClick={() => setRevoke(t)}><Trash2 className="h-4 w-4 mr-1" /> Revogar</Button>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Como usar</CardTitle>
            <CardDescription>Endereço base: <code>{baseUrl}</code>. Envie o token no cabeçalho <code>Authorization: Bearer</code>. Limite de 120 chamadas por minuto por token.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="divide-y text-sm">
              {ENDPOINTS.map(([method, path, desc]) => (
                <div key={method + path} className="py-2 flex flex-wrap gap-2">
                  <span className="font-mono font-semibold w-14">{method}</span>
                  <span className="font-mono w-56">{path}</span>
                  <span className="text-muted-foreground flex-1 min-w-[200px]">{desc}</span>
                </div>
              ))}
            </div>
            <div className="relative">
              <pre className="bg-muted p-3 rounded text-xs overflow-x-auto">{example}</pre>
              <Button size="sm" variant="ghost" className="absolute top-1 right-1" onClick={() => copy(example)}><Copy className="h-3 w-3" /></Button>
            </div>
            <p className="text-xs text-muted-foreground">As respostas são JSON com <code>data</code> (e <code>meta</code> nas listas). Erros voltam com <code>error</code> e o código HTTP 401, 404 ou 422.</p>
          </CardContent>
        </Card>

        <ApiTester key={created || "tester"} baseUrl={baseUrl} initialToken={created} />

        <CustomActionsCard tenantId={effectiveTenantId} />
      </div>

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Ajustar o token {editing?.name}</DialogTitle></DialogHeader>
          {editing && (
            <div className="space-y-3">
              <div>
                <Label htmlFor="edit-ips">IPs autorizados</Label>
                <Textarea id="edit-ips" rows={3} className="font-mono text-xs" value={editing.allowed_ips.join("\n")}
                  onChange={(e) => setEditing({ ...editing, allowed_ips: e.target.value.split(/\n/) })} placeholder="Vazio aceita qualquer IP" />
              </div>
              <label className="flex items-center gap-2 text-sm">
                <Switch checked={editing.allow_login} onCheckedChange={(v) => setEditing({ ...editing, allow_login: v })} /> Login integrado
              </label>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancelar</Button>
            <Button onClick={saveEdit}>Salvar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!revoke} onOpenChange={(o) => !o && setRevoke(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revogar o token {revoke?.name}?</AlertDialogTitle>
            <AlertDialogDescription>As integrações que usam este token param de funcionar na hora.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={doRevoke}>Revogar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
}
