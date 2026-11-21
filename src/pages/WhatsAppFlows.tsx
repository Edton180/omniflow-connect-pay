/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * WhatsApp Flows: formulários dentro do WhatsApp oficial (API da Meta). Cria, publica,
 * importa e mostra as respostas dos clientes de cada Flow.
 */
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { db } from "@/lib/db";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { TenantSelector } from "@/components/common/TenantSelector";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { Copy, Download, Eye, FileInput, Info, Loader2, Pencil, Plus, RefreshCw, Rocket, Archive, Trash2, Workflow, MessageSquareText, Megaphone } from "lucide-react";
import { CategoryPicker, emptyDefinition, FlowBuilder, type FlowDefinition } from "@/components/flows/FlowBuilder";

export interface WabaFlow {
  id: string;
  channel_id: string;
  meta_flow_id: string | null;
  name: string;
  categories: string[];
  status: string;
  definition: FlowDefinition | null;
  validation_errors: { error?: string; message?: string; line_start?: number }[] | null;
  preview_url: string | null;
  cta: string | null;
  body: string | null;
  responses?: number;
  updated_at?: string;
}

interface FlowResponse {
  id: string;
  created_at: string;
  contact_name: string | null;
  contact_phone: string | null;
  response: Record<string, unknown>;
}

const STATUS: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  DRAFT: { label: "Rascunho", variant: "secondary" },
  PUBLISHED: { label: "Publicado", variant: "default" },
  DEPRECATED: { label: "Desativado", variant: "outline" },
  BLOCKED: { label: "Bloqueado", variant: "destructive" },
  THROTTLED: { label: "Limitado", variant: "destructive" },
};

type Draft = { id?: string; name: string; categories: string[]; cta: string; body: string; definition: FlowDefinition };
const newDraft = (): Draft => ({ name: "", categories: ["OTHER"], cta: "Abrir formulário", body: "Preencha o formulário abaixo.", definition: emptyDefinition() });

async function call<T = Record<string, unknown>>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.functions.invoke("waba-flows", { body });
  if (error) throw error;
  return data as T;
}

function answerText(v: unknown): string {
  if (Array.isArray(v)) return v.join(", ");
  if (typeof v === "boolean") return v ? "Sim" : "Não";
  return v == null ? "" : String(v);
}

export default function WhatsAppFlows() {
  const { tenantId, tenants, isSuperAdmin, setSelectedTenantId, loading: tenantLoading } = useTenantAccess();
  const queryClient = useQueryClient();
  const [channelId, setChannelId] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [readOnly, setReadOnly] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [viewing, setViewing] = useState<WabaFlow | null>(null);
  const [tplFor, setTplFor] = useState<WabaFlow | null>(null);
  const [tpl, setTpl] = useState({ template_name: "", category: "MARKETING", body: "", button: "" });
  const [tplSaving, setTplSaving] = useState(false);

  const { data: channels = [], isLoading: loadingChannels } = useQuery({
    queryKey: ["waba-flow-channels", tenantId],
    queryFn: async () => (await call<{ channels: { id: string; name: string }[] }>({ action: "channels", tenant_id: tenantId })).channels ?? [],
    enabled: !!tenantId,
  });

  useEffect(() => {
    if (channels.length && !channels.some((c) => c.id === channelId)) setChannelId(channels[0].id);
    if (!channels.length) setChannelId("");
  }, [channels, channelId]);

  const listKey = ["waba-flows", tenantId, channelId];
  const { data: flows = [], isLoading } = useQuery({
    queryKey: listKey,
    queryFn: async () => (await call<{ flows: WabaFlow[] }>({ action: "list", tenant_id: tenantId, channel_id: channelId })).flows ?? [],
    enabled: !!tenantId && !!channelId,
  });

  const { data: responses = [], isLoading: loadingResponses } = useQuery({
    queryKey: ["waba-flow-responses", viewing?.id],
    queryFn: async () => (await call<{ responses: FlowResponse[] }>({ action: "responses", id: viewing!.id })).responses ?? [],
    enabled: !!viewing,
  });

  const reload = () => queryClient.invalidateQueries({ queryKey: ["waba-flows"] });

  const run = async (flow: WabaFlow | null, action: string, ok: string) => {
    setBusy(`${flow?.id ?? ""}:${action}`);
    try {
      const data = await call<{ imported?: number }>({ action, id: flow?.id, channel_id: channelId });
      toast.success(action === "import" ? `${data.imported ?? 0} Flow(s) importado(s) da Meta` : ok);
      reload();
    } catch (e) {
      toast.error("Não foi possível concluir", { description: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };

  const open = async (flow: WabaFlow) => {
    try {
      const { flow: f } = await call<{ flow: WabaFlow }>({ action: "get", id: flow.id });
      setReadOnly(f.status !== "DRAFT");
      setDraft({
        id: f.id,
        name: f.name,
        categories: f.categories?.length ? f.categories : ["OTHER"],
        cta: f.cta ?? "Abrir",
        body: f.body ?? "",
        definition: f.definition?.screens?.length ? f.definition : emptyDefinition(),
      });
    } catch (e) {
      toast.error("Não foi possível abrir o Flow", { description: (e as Error).message });
    }
  };

  const save = async () => {
    if (!draft) return;
    if (!draft.name.trim()) return toast.error("Dê um nome ao Flow");
    setSaving(true);
    try {
      const { flow } = await call<{ flow: WabaFlow }>({ action: "save", channel_id: channelId, ...draft });
      const errors = flow.validation_errors ?? [];
      if (errors.length) toast.warning("Flow salvo na Meta com avisos", { description: errors.map((e) => e.message ?? e.error).join(" · ") });
      else toast.success("Flow salvo na Meta. Agora é só publicar.");
      setDraft(null);
      reload();
    } catch (e) {
      toast.error("Não foi possível salvar", { description: (e as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const exportCsv = async (flow: WabaFlow) => {
    try {
      const { csv, filename } = await call<{ csv: string; filename: string }>({ action: "export", id: flow.id });
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast.error("Não foi possível exportar", { description: (e as Error).message });
    }
  };

  const openTemplate = (flow: WabaFlow) => {
    setTpl({
      template_name: flow.name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, ""),
      category: "MARKETING",
      body: flow.body ?? "Toque no botão abaixo para preencher.",
      button: flow.cta ?? "Abrir",
    });
    setTplFor(flow);
  };

  const createTemplate = async () => {
    if (!tplFor) return;
    setTplSaving(true);
    try {
      const { template } = await call<{ template: { name: string; status: string } }>({ action: "template", id: tplFor.id, ...tpl });
      toast.success(`Modelo ${template.name} enviado para aprovação da Meta`, { description: "Depois de aprovado, use-o em Disparos para alcançar quem está fora da janela de 24 h." });
      setTplFor(null);
    } catch (e) {
      toast.error("Não foi possível criar o modelo", { description: (e as Error).message });
    } finally {
      setTplSaving(false);
    }
  };

  const remove = (flow: WabaFlow) => {
    if (window.confirm(`Apagar o Flow "${flow.name}"? As respostas guardadas também serão apagadas.`)) run(flow, "delete", "Flow apagado");
  };
  const deprecate = (flow: WabaFlow) => {
    if (window.confirm(`Desativar o Flow "${flow.name}"? Ele deixa de poder ser enviado e isso não pode ser desfeito na Meta.`)) run(flow, "deprecate", "Flow desativado");
  };
  const publish = (flow: WabaFlow) => {
    if (window.confirm(`Publicar o Flow "${flow.name}"? Depois de publicado ele não pode mais ser editado (use Duplicar para mudar).`)) run(flow, "publish", "Flow publicado");
  };

  const isBusy = (flow: WabaFlow, action: string) => busy === `${flow.id}:${action}`;
  const loading = tenantLoading || loadingChannels;
  const fieldsOf = (flow: WabaFlow | null) => Object.keys(responses[0]?.response ?? {}).length ? Object.keys(responses[0].response) : (flow?.definition?.screens ?? []).flatMap((s) => s.fields.filter((f) => f.name).map((f) => f.name as string));

  return (
    <AppLayout>
      <div className="space-y-6 p-4 md:p-6">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <Workflow className="h-6 w-6" /> WhatsApp Flows
            </h1>
            <p className="text-muted-foreground">Formulários que o cliente preenche dentro do WhatsApp: agendamento, cadastro, pesquisa, orçamento e mais.</p>
          </div>
          {isSuperAdmin && tenants.length > 0 && <TenantSelector tenants={tenants} value={tenantId} onChange={setSelectedTenantId} />}
        </div>

        <Alert>
          <Info className="h-4 w-4" />
          <AlertTitle>Como funciona</AlertTitle>
          <AlertDescription className="space-y-1 text-sm">
            <p>Monte as telas e os campos aqui. O sistema gera o Flow, envia para a Meta e mostra os avisos de validação.</p>
            <p>Um Flow em rascunho já pode ser enviado para teste. Para os clientes, publique. Um Flow publicado não pode ser editado: use Duplicar.</p>
            <p>O envio acontece no atendimento (botão Flow) ou no chatbot (ação "Enviar WhatsApp Flow"), dentro da janela de 24 horas. As respostas chegam na conversa e ficam guardadas aqui.</p>
            <p>Para disparos e para quem está fora da janela, crie um modelo com o botão do Flow (ícone de megafone num Flow publicado). Depois que a Meta aprovar, escolha esse modelo em Disparos ou no botão Template do atendimento.</p>
          </AlertDescription>
        </Alert>

        {loading ? (
          <Skeleton className="h-40 w-full" />
        ) : channels.length === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-muted-foreground">
              Nenhum número do WhatsApp oficial (API da Meta) cadastrado. WhatsApp Flows só existe no WhatsApp oficial.
            </CardContent>
          </Card>
        ) : (
          <Card>
            <CardHeader className="flex flex-row items-start justify-between gap-4 flex-wrap">
              <div>
                <CardTitle>Flows do número</CardTitle>
                <CardDescription>Cada Flow pertence a um número do WhatsApp oficial.</CardDescription>
              </div>
              <div className="flex gap-2 flex-wrap">
                <Select value={channelId} onValueChange={setChannelId}>
                  <SelectTrigger className="w-[220px]"><SelectValue placeholder="Número" /></SelectTrigger>
                  <SelectContent>
                    {channels.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Button variant="outline" onClick={() => run(null, "import", "")} disabled={busy === ":import"}>
                  {busy === ":import" ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <FileInput className="h-4 w-4 mr-2" />}
                  Importar da Meta
                </Button>
                <Button onClick={() => { setReadOnly(false); setDraft(newDraft()); }}>
                  <Plus className="h-4 w-4 mr-2" /> Novo Flow
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <Skeleton className="h-24 w-full" />
              ) : flows.length === 0 ? (
                <p className="py-8 text-center text-muted-foreground">Nenhum Flow ainda. Crie um novo ou importe os que já existem no Gerenciador do WhatsApp.</p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Nome</TableHead>
                        <TableHead>Situação</TableHead>
                        <TableHead className="text-right">Respostas</TableHead>
                        <TableHead className="text-right">Ações</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {flows.map((f) => {
                        const st = STATUS[f.status] ?? { label: f.status, variant: "outline" as const };
                        const errors = f.validation_errors ?? [];
                        return (
                          <TableRow key={f.id}>
                            <TableCell>
                              <div className="font-medium">{f.name}</div>
                              {errors.length > 0 && <div className="text-xs text-destructive">{errors.length} aviso(s) da Meta: {errors.map((e) => e.message ?? e.error).join(" · ")}</div>}
                            </TableCell>
                            <TableCell><Badge variant={st.variant}>{st.label}</Badge></TableCell>
                            <TableCell className="text-right">
                              <Button variant="link" size="sm" onClick={() => setViewing(f)}>{f.responses ?? 0}</Button>
                            </TableCell>
                            <TableCell>
                              <div className="flex justify-end gap-1 flex-wrap">
                                <Button size="icon" variant="ghost" title={f.status === "DRAFT" ? "Editar" : "Ver"} onClick={() => open(f)}>
                                  {f.status === "DRAFT" ? <Pencil className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                </Button>
                                {f.preview_url && (
                                  <Button size="icon" variant="ghost" title="Prévia da Meta" asChild>
                                    <a href={f.preview_url} target="_blank" rel="noreferrer"><MessageSquareText className="h-4 w-4" /></a>
                                  </Button>
                                )}
                                <Button size="icon" variant="ghost" title="Atualizar com a Meta" onClick={() => run(f, "sync", "Situação atualizada")} disabled={isBusy(f, "sync")}>
                                  <RefreshCw className={`h-4 w-4 ${isBusy(f, "sync") ? "animate-spin" : ""}`} />
                                </Button>
                                {f.status === "DRAFT" && (
                                  <Button size="icon" variant="ghost" title="Publicar" onClick={() => publish(f)} disabled={isBusy(f, "publish") || errors.length > 0}>
                                    <Rocket className="h-4 w-4" />
                                  </Button>
                                )}
                                <Button size="icon" variant="ghost" title="Duplicar" onClick={() => run(f, "duplicate", "Flow duplicado como rascunho")} disabled={isBusy(f, "duplicate")}>
                                  <Copy className="h-4 w-4" />
                                </Button>
                                <Button size="icon" variant="ghost" title="Baixar respostas (CSV)" onClick={() => exportCsv(f)}>
                                  <Download className="h-4 w-4" />
                                </Button>
                                {f.status === "PUBLISHED" && f.meta_flow_id && (
                                  <Button size="icon" variant="ghost" title="Criar modelo para disparos (fora da janela de 24 h)" onClick={() => openTemplate(f)}>
                                    <Megaphone className="h-4 w-4" />
                                  </Button>
                                )}
                                {f.status === "PUBLISHED" && (
                                  <Button size="icon" variant="ghost" title="Desativar" onClick={() => deprecate(f)} disabled={isBusy(f, "deprecate")}>
                                    <Archive className="h-4 w-4" />
                                  </Button>
                                )}
                                {f.status === "DRAFT" && (
                                  <Button size="icon" variant="ghost" title="Apagar" onClick={() => remove(f)} disabled={isBusy(f, "delete")}>
                                    <Trash2 className="h-4 w-4 text-destructive" />
                                  </Button>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      <Dialog open={!!draft} onOpenChange={(o) => !o && setDraft(null)}>
        <DialogContent className="max-w-5xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{draft?.id ? (readOnly ? "Ver Flow" : "Editar Flow") : "Novo Flow"}</DialogTitle>
            <DialogDescription>
              {readOnly ? "Este Flow já foi publicado na Meta e não pode mudar. Use Duplicar para criar uma versão nova." : "Monte as telas e os campos. Ao salvar, o Flow é enviado para a Meta como rascunho."}
            </DialogDescription>
          </DialogHeader>
          {draft && (
            <div className="space-y-4">
              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-1">
                  <Label>Nome do Flow</Label>
                  <Input value={draft.name} disabled={readOnly} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Agendamento de horário" />
                </div>
                <div className="space-y-1">
                  <Label>Texto do botão na conversa</Label>
                  <Input value={draft.cta} maxLength={30} disabled={readOnly} onChange={(e) => setDraft({ ...draft, cta: e.target.value })} placeholder="Agendar" />
                </div>
                <div className="space-y-1 md:col-span-2">
                  <Label>Mensagem que acompanha o botão</Label>
                  <Textarea rows={2} value={draft.body} disabled={readOnly} onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
                </div>
                <div className="space-y-1 md:col-span-2">
                  <Label>Categorias</Label>
                  {readOnly ? <p className="text-sm text-muted-foreground">{draft.categories.join(", ")}</p> : <CategoryPicker value={draft.categories} onChange={(categories) => setDraft({ ...draft, categories })} />}
                </div>
              </div>
              <FlowBuilder value={draft.definition} readOnly={readOnly} onChange={(definition) => setDraft({ ...draft, definition })} />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDraft(null)}>Fechar</Button>
            {!readOnly && (
              <Button onClick={save} disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />} Salvar na Meta
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!viewing} onOpenChange={(o) => !o && setViewing(null)}>
        <DialogContent className="max-w-4xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Respostas: {viewing?.name}</DialogTitle>
            <DialogDescription>O que os clientes preencheram. Cada resposta também aparece na conversa do atendimento.</DialogDescription>
          </DialogHeader>
          {loadingResponses ? (
            <Skeleton className="h-24 w-full" />
          ) : responses.length === 0 ? (
            <p className="py-6 text-center text-muted-foreground">Nenhuma resposta ainda.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Data</TableHead>
                    <TableHead>Contato</TableHead>
                    {fieldsOf(viewing).map((k) => <TableHead key={k}>{k}</TableHead>)}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {responses.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="whitespace-nowrap">{new Date(r.created_at).toLocaleString("pt-BR")}</TableCell>
                      <TableCell>{r.contact_name ?? r.contact_phone ?? "-"}</TableCell>
                      {fieldsOf(viewing).map((k) => <TableCell key={k}>{answerText(r.response[k])}</TableCell>)}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <DialogFooter>
            {viewing && <Button variant="outline" onClick={() => exportCsv(viewing)}><Download className="h-4 w-4 mr-2" /> Baixar CSV</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={!!tplFor} onOpenChange={(o) => !o && setTplFor(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Modelo com botão do Flow</DialogTitle>
            <DialogDescription>
              Um modelo aprovado pela Meta pode ser enviado a qualquer momento, inclusive fora da janela de 24 h e em disparos. O botão abre o Flow "{tplFor?.name}". A Meta cobra o modelo pela categoria.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Nome do modelo</Label>
              <Input value={tpl.template_name} onChange={(e) => setTpl({ ...tpl, template_name: e.target.value })} />
              <p className="text-xs text-muted-foreground">Só letras minúsculas, números e _. Ajustado sozinho se precisar.</p>
            </div>
            <div className="space-y-1">
              <Label>Categoria</Label>
              <Select value={tpl.category} onValueChange={(category) => setTpl({ ...tpl, category })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="MARKETING">Marketing (promoção, pesquisa, captação)</SelectItem>
                  <SelectItem value="UTILITY">Utilidade (agendamento, cadastro de um pedido)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Texto da mensagem</Label>
              <Textarea rows={3} value={tpl.body} onChange={(e) => setTpl({ ...tpl, body: e.target.value })} />
            </div>
            <div className="space-y-1">
              <Label>Texto do botão</Label>
              <Input value={tpl.button} maxLength={25} onChange={(e) => setTpl({ ...tpl, button: e.target.value })} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTplFor(null)}>Cancelar</Button>
            <Button onClick={createTemplate} disabled={tplSaving}>{tplSaving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Enviar para aprovação</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
}
