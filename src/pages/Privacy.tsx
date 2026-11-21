/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Central de privacidade (LGPD, no Brasil, e GDPR e leis equivalentes fora dele):
 * configuração da empresa (encarregado, política, descadastro, prazos), pedidos dos
 * titulares com prazo, histórico de consentimento e os dados de cada titular
 * (baixar tudo ou apagar).
 */
import { useCallback, useEffect, useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAuth } from "@/hooks/useAuth";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { Download, Loader2, RefreshCw, Save, ShieldCheck, Trash2, UserX } from "lucide-react";

type Settings = {
  dpo_name: string | null; dpo_email: string | null; dpo_phone: string | null;
  privacy_policy_url: string | null; terms_url: string | null; policy_version: string | null;
  cookie_banner_enabled: boolean; cookie_banner_text: string | null;
  chat_notice_enabled: boolean; chat_notice_text: string | null;
  optout_keywords: string[]; optout_reply: string | null; optout_auto: boolean;
  request_deadline_days: number; anonymize_inactive_days: number;
  international_transfer: boolean; international_transfer_note: string | null;
  configured: boolean;
};
type PrivacyRequest = {
  id: string; type: string; status: string; created_at: string; due_at: string | null; completed_at: string | null;
  requester_name: string | null; requester_contact: string | null; notes: string | null; response_notes: string | null;
  contact_id: string | null; contact_name: string | null; contact_phone: string | null; overdue: boolean; source: string | null;
};
type Consent = {
  id: string; purpose: string; action: string; legal_basis: string; source: string | null;
  evidence: string | null; created_at: string; contact_id: string | null; policy_version: string | null;
};
type Summary = { requests_open: number; requests_overdue: number; opt_outs: number; anonymized: number; consents: number; contacts: number };
type Contact = { id: string; name: string; phone: string | null; email: string | null; marketing_opt_out: boolean | null; anonymized_at: string | null };

const TYPE_LABEL: Record<string, string> = {
  acesso: "Acesso aos dados", portabilidade: "Portabilidade", correcao: "Correção",
  exclusao: "Exclusão", descadastro: "Descadastro de divulgação", oposicao: "Oposição ao uso",
  revisao_ia: "Revisão de decisão automatizada",
};
const STATUS_LABEL: Record<string, string> = {
  aberto: "Aberto", em_andamento: "Em andamento", concluido: "Concluído", recusado: "Recusado",
};
const PURPOSE_LABEL: Record<string, string> = {
  marketing: "Divulgação", atendimento: "Atendimento", cookies: "Cookies",
  termos: "Termos e política", ia: "Uso de IA", gravacao: "Gravação",
};
const dateTime = (v: string | null) => (v ? new Date(v).toLocaleString("pt-BR") : "—");

export default function Privacy() {
  const { effectiveTenantId, roles, isSuperAdmin } = useAuth();
  const tenantId = effectiveTenantId || roles.find((r) => r.tenant_id)?.tenant_id || null;
  const canEdit = isSuperAdmin || roles.some((r) => r.role === "tenant_admin" && r.tenant_id === tenantId);

  const [settings, setSettings] = useState<Settings | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [requests, setRequests] = useState<PrivacyRequest[]>([]);
  const [consents, setConsents] = useState<Consent[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [toErase, setToErase] = useState<Contact | null>(null);

  const call = useCallback(async (body: Record<string, unknown>) => {
    const { data, error } = await db.functions.invoke("privacy", { body: { tenant_id: tenantId, ...body } });
    if (error || !data?.success) throw new Error(error?.message || data?.error || "Não foi possível concluir");
    return data;
  }, [tenantId]);

  const load = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    try {
      const [resumo, pedidos, provas] = await Promise.all([
        call({ action: "summary" }),
        call({ action: "requests" }),
        call({ action: "consents" }),
      ]);
      setSettings(resumo.settings);
      setSummary(resumo.summary);
      setRequests(pedidos.requests || []);
      setConsents(provas.consents || []);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [call, tenantId]);

  useEffect(() => { void load(); }, [load]);

  const loadContacts = useCallback(async () => {
    if (!tenantId) return;
    let query = db.from("contacts").select("id,name,phone,email,marketing_opt_out,anonymized_at").eq("tenant_id", tenantId);
    if (search.trim()) query = query.or(`name.ilike.%${search.trim()}%,phone.ilike.%${search.trim()}%,email.ilike.%${search.trim()}%`);
    const { data, error } = await query.order("name", { ascending: true }).limit(50);
    if (error) { toast.error(error.message); return; }
    setContacts((data as Contact[]) || []);
  }, [search, tenantId]);

  const save = async () => {
    if (!settings) return;
    setSaving(true);
    try {
      const data = await call({ action: "save-settings", settings });
      setSettings(data.settings);
      toast.success("Configuração de privacidade salva");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const download = (filename: string, payload: unknown) => {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  };

  const exportContact = async (contact: Contact) => {
    setBusy(contact.id);
    try {
      const data = await call({ action: "export-contact", contact_id: contact.id });
      download(data.filename, data.data);
      toast.success("Arquivo gerado. Entregue ao titular dentro do prazo.");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const erase = async () => {
    if (!toErase) return;
    setBusy(toErase.id);
    try {
      const data = await call({ action: "erase-contact", contact_id: toErase.id });
      toast.success(data.message);
      setToErase(null);
      await Promise.all([load(), loadContacts()]);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const toggleOptOut = async (contact: Contact) => {
    setBusy(contact.id);
    try {
      await call({ action: contact.marketing_opt_out ? "opt-in" : "opt-out", contact_id: contact.id });
      toast.success(contact.marketing_opt_out ? "Contato volta a receber divulgação" : "Contato não recebe mais divulgação");
      await Promise.all([load(), loadContacts()]);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const updateRequest = async (request: PrivacyRequest, status: string) => {
    setBusy(request.id);
    try {
      await call({ action: "update-request", id: request.id, status, response_notes: request.response_notes });
      toast.success("Pedido atualizado");
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const set = <K extends keyof Settings>(key: K, value: Settings[K]) =>
    setSettings((prev) => (prev ? { ...prev, [key]: value } : prev));

  if (!tenantId) {
    return (
      <AppLayout>
        <Card><CardContent className="py-10 text-center text-muted-foreground">Escolha uma empresa para ver a privacidade.</CardContent></Card>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2"><ShieldCheck className="h-6 w-6" /> Privacidade (LGPD e GDPR)</h1>
            <p className="text-sm text-muted-foreground">Encarregado, pedidos dos titulares, consentimento e dados de cada pessoa.</p>
          </div>
          <Button variant="outline" onClick={() => void load()} disabled={loading}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            <span className="ml-2">Atualizar</span>
          </Button>
        </div>

        {settings && !settings.configured && (
          <Card className="border-amber-500">
            <CardContent className="py-4 text-sm">
              Falta preencher o encarregado de dados e o endereço da política de privacidade. Sem isso, a empresa fica exposta a multa
              da ANPD (LGPD art. 41) e das autoridades europeias (GDPR art. 37).
            </CardContent>
          </Card>
        )}

        {summary && (
          <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {[
              ["Pedidos abertos", summary.requests_open],
              ["Fora do prazo", summary.requests_overdue],
              ["Descadastrados", summary.opt_outs],
              ["Anonimizados", summary.anonymized],
              ["Consentimentos", summary.consents],
              ["Contatos", summary.contacts],
            ].map(([label, value]) => (
              <Card key={String(label)}>
                <CardContent className="py-4">
                  <div className="text-2xl font-bold">{String(value)}</div>
                  <div className="text-xs text-muted-foreground">{label}</div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        <Tabs defaultValue="requests">
          <TabsList>
            <TabsTrigger value="requests">Pedidos dos titulares</TabsTrigger>
            <TabsTrigger value="people">Dados de uma pessoa</TabsTrigger>
            <TabsTrigger value="consents">Consentimento</TabsTrigger>
            <TabsTrigger value="settings">Configuração</TabsTrigger>
          </TabsList>

          <TabsContent value="requests" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle>Pedidos dos titulares</CardTitle>
                <CardDescription>
                  Acesso, portabilidade, correção, exclusão e descadastro. A lei dá {settings?.request_deadline_days ?? 15} dias para responder.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {requests.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nenhum pedido registrado.</p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Pedido</TableHead><TableHead>Titular</TableHead><TableHead>Aberto em</TableHead>
                        <TableHead>Prazo</TableHead><TableHead>Situação</TableHead><TableHead className="text-right">Ação</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {requests.map((r) => (
                        <TableRow key={r.id}>
                          <TableCell>{TYPE_LABEL[r.type] || r.type}</TableCell>
                          <TableCell>
                            {r.contact_name || r.requester_name || "—"}
                            {r.requester_contact && <div className="text-xs text-muted-foreground">{r.requester_contact}</div>}
                          </TableCell>
                          <TableCell>{dateTime(r.created_at)}</TableCell>
                          <TableCell>
                            {dateTime(r.due_at)}
                            {r.overdue && <Badge className="ml-2 bg-red-600">Fora do prazo</Badge>}
                          </TableCell>
                          <TableCell><Badge variant="secondary">{STATUS_LABEL[r.status] || r.status}</Badge></TableCell>
                          <TableCell className="text-right">
                            {canEdit && r.status !== "concluido" && r.status !== "recusado" && (
                              <div className="flex justify-end gap-2">
                                <Button size="sm" variant="outline" disabled={busy === r.id} onClick={() => void updateRequest(r, "em_andamento")}>
                                  Em andamento
                                </Button>
                                <Button size="sm" disabled={busy === r.id} onClick={() => void updateRequest(r, "concluido")}>
                                  Concluir
                                </Button>
                              </div>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="people" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle>Dados de uma pessoa</CardTitle>
                <CardDescription>
                  Baixe tudo o que a empresa guarda sobre o titular (acesso e portabilidade) ou apague os dados dele. Os atendimentos
                  continuam nos relatórios, só sem identificar ninguém.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex gap-2">
                  <Input placeholder="Nome, telefone ou e-mail" value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && void loadContacts()} />
                  <Button onClick={() => void loadContacts()}>Procurar</Button>
                </div>
                {contacts.length > 0 && (
                  <Table>
                    <TableHeader>
                      <TableRow><TableHead>Titular</TableHead><TableHead>Contato</TableHead><TableHead>Situação</TableHead><TableHead className="text-right">Ações</TableHead></TableRow>
                    </TableHeader>
                    <TableBody>
                      {contacts.map((c) => (
                        <TableRow key={c.id}>
                          <TableCell>{c.name}</TableCell>
                          <TableCell className="text-sm text-muted-foreground">{c.phone || c.email || "—"}</TableCell>
                          <TableCell>
                            {c.anonymized_at ? <Badge variant="secondary">Anonimizado</Badge>
                              : c.marketing_opt_out ? <Badge className="bg-amber-600">Sem divulgação</Badge>
                              : <Badge variant="outline">Ativo</Badge>}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-2">
                              <Button size="sm" variant="outline" disabled={busy === c.id} onClick={() => void exportContact(c)}>
                                <Download className="h-4 w-4 mr-1" /> Baixar dados
                              </Button>
                              {canEdit && !c.anonymized_at && (
                                <>
                                  <Button size="sm" variant="outline" disabled={busy === c.id} onClick={() => void toggleOptOut(c)}>
                                    <UserX className="h-4 w-4 mr-1" />{c.marketing_opt_out ? "Voltar a enviar" : "Não enviar"}
                                  </Button>
                                  <Button size="sm" variant="destructive" disabled={busy === c.id} onClick={() => setToErase(c)}>
                                    <Trash2 className="h-4 w-4 mr-1" /> Apagar dados
                                  </Button>
                                </>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="consents" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle>Histórico de consentimento</CardTitle>
                <CardDescription>A prova de quem aceitou e de quem recusou, com a origem e a data. Não pode ser alterada nem apagada pela tela.</CardDescription>
              </CardHeader>
              <CardContent>
                {consents.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nada registrado ainda.</p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow><TableHead>Quando</TableHead><TableHead>Finalidade</TableHead><TableHead>Resposta</TableHead><TableHead>Base legal</TableHead><TableHead>Origem</TableHead><TableHead>Prova</TableHead></TableRow>
                    </TableHeader>
                    <TableBody>
                      {consents.slice(0, 200).map((c) => (
                        <TableRow key={c.id}>
                          <TableCell className="whitespace-nowrap">{dateTime(c.created_at)}</TableCell>
                          <TableCell>{PURPOSE_LABEL[c.purpose] || c.purpose}</TableCell>
                          <TableCell>
                            <Badge className={c.action === "granted" ? "bg-green-600" : "bg-amber-600"}>
                              {c.action === "granted" ? "Aceitou" : "Recusou"}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-sm">{c.legal_basis}</TableCell>
                          <TableCell className="text-sm">{c.source || "—"}</TableCell>
                          <TableCell className="text-sm text-muted-foreground max-w-[22rem] truncate" title={c.evidence || ""}>{c.evidence || "—"}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="settings" className="mt-4">
            {settings && (
              <div className="space-y-4">
                <Card>
                  <CardHeader>
                    <CardTitle>Encarregado de dados e documentos</CardTitle>
                    <CardDescription>A LGPD (art. 41) e o GDPR (art. 37) exigem um responsável com contato público.</CardDescription>
                  </CardHeader>
                  <CardContent className="grid gap-4 sm:grid-cols-2">
                    <div><Label>Nome do encarregado</Label><Input value={settings.dpo_name || ""} disabled={!canEdit} onChange={(e) => set("dpo_name", e.target.value)} /></div>
                    <div><Label>E-mail do encarregado</Label><Input type="email" value={settings.dpo_email || ""} disabled={!canEdit} onChange={(e) => set("dpo_email", e.target.value)} /></div>
                    <div><Label>Telefone (opcional)</Label><Input value={settings.dpo_phone || ""} disabled={!canEdit} onChange={(e) => set("dpo_phone", e.target.value)} /></div>
                    <div><Label>Versão da política</Label><Input placeholder="2026-11" value={settings.policy_version || ""} disabled={!canEdit} onChange={(e) => set("policy_version", e.target.value)} /></div>
                    <div><Label>Política de privacidade (endereço)</Label><Input placeholder="https://..." value={settings.privacy_policy_url || ""} disabled={!canEdit} onChange={(e) => set("privacy_policy_url", e.target.value)} /></div>
                    <div><Label>Termos de uso (endereço)</Label><Input placeholder="https://..." value={settings.terms_url || ""} disabled={!canEdit} onChange={(e) => set("terms_url", e.target.value)} /></div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Avisos para o titular</CardTitle>
                    <CardDescription>Aviso de cookies no site e aviso de privacidade no chat.</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex items-center justify-between gap-4">
                      <Label htmlFor="cookie">Mostrar aviso de cookies no site</Label>
                      <Switch id="cookie" checked={settings.cookie_banner_enabled} disabled={!canEdit} onCheckedChange={(v) => set("cookie_banner_enabled", v)} />
                    </div>
                    <div><Label>Texto do aviso de cookies</Label><Textarea rows={2} value={settings.cookie_banner_text || ""} disabled={!canEdit} onChange={(e) => set("cookie_banner_text", e.target.value)} /></div>
                    <div className="flex items-center justify-between gap-4">
                      <Label htmlFor="chat">Mostrar aviso de privacidade no chat do site</Label>
                      <Switch id="chat" checked={settings.chat_notice_enabled} disabled={!canEdit} onCheckedChange={(v) => set("chat_notice_enabled", v)} />
                    </div>
                    <div><Label>Texto do aviso no chat</Label><Textarea rows={2} value={settings.chat_notice_text || ""} disabled={!canEdit} onChange={(e) => set("chat_notice_text", e.target.value)} /></div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Descadastro da divulgação</CardTitle>
                    <CardDescription>Quem responde uma destas palavras sai dos disparos na hora, e a recusa fica registrada.</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex items-center justify-between gap-4">
                      <Label htmlFor="auto">Descadastrar automaticamente</Label>
                      <Switch id="auto" checked={settings.optout_auto} disabled={!canEdit} onCheckedChange={(v) => set("optout_auto", v)} />
                    </div>
                    <div>
                      <Label>Palavras aceitas (separadas por vírgula)</Label>
                      <Input value={(settings.optout_keywords || []).join(", ")} disabled={!canEdit}
                        onChange={(e) => set("optout_keywords", e.target.value.split(",").map((w) => w.trim()).filter(Boolean))} />
                    </div>
                    <div><Label>Resposta automática</Label><Textarea rows={2} value={settings.optout_reply || ""} disabled={!canEdit} onChange={(e) => set("optout_reply", e.target.value)} /></div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Prazos e transferência internacional</CardTitle>
                  </CardHeader>
                  <CardContent className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <Label>Prazo para responder um pedido (dias)</Label>
                      <Select value={String(settings.request_deadline_days)} disabled={!canEdit} onValueChange={(v) => set("request_deadline_days", Number(v))}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="15">15 dias (LGPD)</SelectItem>
                          <SelectItem value="30">30 dias (GDPR)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <Label>Anonimizar contatos parados há (dias, 0 = nunca)</Label>
                      <Input type="number" min={0} value={settings.anonymize_inactive_days} disabled={!canEdit}
                        onChange={(e) => set("anonymize_inactive_days", Number(e.target.value))} />
                    </div>
                    <div className="flex items-center justify-between gap-4 sm:col-span-2">
                      <Label htmlFor="intl">Os dados saem do país (nuvem ou IA no exterior)</Label>
                      <Switch id="intl" checked={settings.international_transfer} disabled={!canEdit} onCheckedChange={(v) => set("international_transfer", v)} />
                    </div>
                    {settings.international_transfer && (
                      <div className="sm:col-span-2">
                        <Label>Para onde e com qual garantia</Label>
                        <Textarea rows={2} value={settings.international_transfer_note || ""} disabled={!canEdit}
                          onChange={(e) => set("international_transfer_note", e.target.value)} />
                      </div>
                    )}
                  </CardContent>
                </Card>

                {canEdit && (
                  <div className="flex justify-end">
                    <Button onClick={() => void save()} disabled={saving}>
                      {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Save className="h-4 w-4 mr-2" />}
                      Salvar configuração
                    </Button>
                  </div>
                )}
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>

      <AlertDialog open={!!toErase} onOpenChange={(open) => !open && setToErase(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Apagar os dados de {toErase?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              O nome, telefone, e-mail, anotações, arquivos e o texto das mensagens desta pessoa são apagados, e os atendimentos
              continuam nos relatórios sem identificar ninguém. Isso não pode ser desfeito.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => void erase()}>Apagar dados</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </AppLayout>
  );
}
