/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Notas avulsas (NF-e que não nasce de venda) e as naturezas de operação: devolução de compra,
 * remessa para conserto ou demonstração e o retorno, transferência, bonificação e outras.
 */
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { format } from "date-fns";
import { Ban, Download, FilePlus2, Loader2, Pencil, Plus, RefreshCw, Send, Trash2 } from "lucide-react";

const money = (v: number) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const call = async (body: Record<string, unknown>) => {
  const { data, error } = await db.functions.invoke("pdv", { body });
  if (error) throw new Error(error.message);
  return data as any;
};

const STATUS: Record<string, [string, "secondary" | "default" | "destructive"]> = {
  draft: ["Rascunho", "secondary"], issued: ["Autorizada", "default"], cancelled: ["Cancelada", "destructive"],
};
const STOCK: Record<string, string> = { none: "Não mexe", out: "Sai do estoque", in: "Entra no estoque" };
const PURPOSE: Record<string, string> = { "1": "Normal", "2": "Complementar", "3": "Ajuste", "4": "Devolução" };
const RECIPIENT: [string, string, string?][] = [
  ["nome", "Nome ou razão social", "sm:col-span-2"], ["documento", "CPF ou CNPJ"], ["ie", "Inscrição estadual"], ["logradouro", "Endereço", "sm:col-span-2"],
  ["numero", "Número"], ["complemento", "Complemento"], ["bairro", "Bairro"], ["municipio", "Cidade"], ["codigo_municipio", "Código IBGE da cidade"],
  ["uf", "UF"], ["cep", "CEP"], ["email", "E-mail"], ["telefone", "Telefone"],
];

export function FiscalNotesPanel({ tenantId, openId, onOpened }: { tenantId: string | null; openId?: string | null; onOpened?: () => void }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<any | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const { data: notes = [], isLoading } = useQuery({
    queryKey: ["fiscal_notes", tenantId],
    queryFn: async () => (await call({ action: "fiscal_notes", tenant_id: tenantId })).notes || [],
    enabled: !!tenantId,
  });
  const { data: operations = [] } = useQuery({
    queryKey: ["fiscal_operations", tenantId],
    queryFn: async () => (await call({ action: "fiscal_operations", tenant_id: tenantId })).operations || [],
    enabled: !!tenantId,
  });
  useEffect(() => {
    if (!openId || !notes.length) return;
    const n = notes.find((x: any) => x.id === openId);
    if (n) { setEditing(n); onOpened?.(); }
  }, [openId, notes, onOpened]);

  const refresh = () => qc.invalidateQueries({ queryKey: ["fiscal_notes"] });
  const run = async (id: string, action: string, extra: Record<string, unknown> = {}, ok?: string) => {
    setBusy(id + action);
    try {
      const r = await call({ action, tenant_id: tenantId, id, ...extra });
      const st = r.note?.fiscal_data?.status;
      if (r.note && st && st !== "autorizado" && st !== "cancelado") toast.warning(r.note.fiscal_data?.mensagem || "A nota ainda não foi autorizada. Clique em Atualizar daqui a pouco.");
      else if (ok) toast.success(ok);
      refresh();
      qc.invalidateQueries({ queryKey: ["products"] });
    } catch (e: any) { toast.error(e.message); } finally { setBusy(null); }
  };
  const cancel = (n: any) => {
    const reason = window.prompt("Motivo do cancelamento (de 15 a 255 letras):");
    if (reason) run(n.id, "fiscal_note_cancel", { reason }, "Nota cancelada.");
  };

  return (
    <div className="space-y-3">
      <div className="flex justify-between items-center gap-2 flex-wrap">
        <p className="text-sm text-muted-foreground">NF-e que não vem de uma venda: devolução ao fornecedor, remessa para conserto ou demonstração, transferência, bonificação.</p>
        <Button onClick={() => setEditing({})} disabled={!operations.length}><FilePlus2 className="h-4 w-4 mr-2" /> Nova nota avulsa</Button>
      </div>
      {isLoading ? <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div> : !notes.length ? (
        <Card><CardContent className="p-10 text-center text-muted-foreground">Nenhuma nota avulsa ainda.</CardContent></Card>
      ) : (
        <Card><CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted text-left"><tr><th className="p-2">Nº</th><th className="p-2">Data</th><th className="p-2">Natureza</th><th className="p-2">Destinatário</th><th className="p-2 text-right">Total</th><th className="p-2">Situação</th><th /></tr></thead>
            <tbody>
              {notes.map((n: any) => {
                const f = n.fiscal_data || {};
                return (
                  <tr key={n.id} className="border-t align-top">
                    <td className="p-2 font-semibold">{n.number}{f.numero ? <div className="text-xs text-muted-foreground">NF-e {f.numero}</div> : null}</td>
                    <td className="p-2">{format(new Date(n.created_at), "dd/MM/yyyy")}</td>
                    <td className="p-2">{n.operation_name}</td>
                    <td className="p-2">{n.recipient?.nome || "—"}</td>
                    <td className="p-2 text-right">{money(n.total)}</td>
                    <td className="p-2">
                      <Badge variant={STATUS[n.status]?.[1] || "secondary"}>{STATUS[n.status]?.[0] || n.status}</Badge>
                      {n.status === "draft" && f.mensagem && <div className="text-xs text-destructive mt-1 max-w-[260px]">{f.mensagem}</div>}
                    </td>
                    <td className="p-2 text-right whitespace-nowrap">
                      {n.status === "draft" && <>
                        <Button size="sm" variant="ghost" onClick={() => setEditing(n)}><Pencil className="h-4 w-4" /></Button>
                        <Button size="sm" onClick={() => run(n.id, "fiscal_note_issue", {}, "Nota autorizada.")} disabled={!!busy}>
                          {busy === n.id + "fiscal_note_issue" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4 mr-1" />} Emitir
                        </Button>
                        {f.status && <Button size="sm" variant="ghost" title="Atualizar situação" onClick={() => run(n.id, "fiscal_note_refresh")}><RefreshCw className="h-4 w-4" /></Button>}
                        {!f.status && <Button size="sm" variant="ghost" title="Apagar rascunho" onClick={() => window.confirm("Apagar este rascunho?") && run(n.id, "fiscal_note_delete", {}, "Rascunho apagado.")}><Trash2 className="h-4 w-4" /></Button>}
                      </>}
                      {f.danfe_url && <Button size="sm" variant="ghost" asChild><a href={f.danfe_url} target="_blank" rel="noreferrer"><Download className="h-4 w-4 mr-1" />DANFE</a></Button>}
                      {f.xml_url && <Button size="sm" variant="ghost" asChild><a href={f.xml_url} target="_blank" rel="noreferrer">XML</a></Button>}
                      {n.status === "issued" && <Button size="sm" variant="ghost" className="text-destructive" onClick={() => cancel(n)}><Ban className="h-4 w-4 mr-1" />Cancelar</Button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent></Card>
      )}
      {editing && <NoteDialog tenantId={tenantId} note={editing} operations={operations.filter((o: any) => o.is_active || o.id === editing.operation_id)}
        onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh(); }} />}
    </div>
  );
}

function NoteDialog({ tenantId, note, operations, onClose, onSaved }: { tenantId: string | null; note: any; operations: any[]; onClose: () => void; onSaved: () => void }) {
  const [opId, setOpId] = useState<string>(note.operation_id || "");
  const [recipient, setRecipient] = useState<Record<string, string>>(note.recipient || {});
  const [items, setItems] = useState<any[]>(note.items || []);
  const [refs, setRefs] = useState<string>((note.refs || []).join("\n"));
  const [info, setInfo] = useState<string>(note.info || "");
  const [busy, setBusy] = useState(false);
  const { data: products = [] } = useQuery({
    queryKey: ["fiscal_note_products", tenantId],
    queryFn: async () => (await db.from("products").select("id, name, cost_price, unit_price").eq("tenant_id", tenantId).eq("is_active", true).order("name")).data || [],
    enabled: !!tenantId,
  });
  const op = operations.find((o) => o.id === opId);
  const total = items.reduce((s, i) => s + Number(i.quantity || 0) * Number(i.unit_price || 0), 0);

  const save = async () => {
    setBusy(true);
    try {
      await call({ action: "fiscal_note_save", tenant_id: tenantId, note: { id: note.id, operation_id: opId, store_id: note.store_id, contact_id: note.contact_id,
        supplier_return_id: note.supplier_return_id, recipient, items, refs: refs.split(/\s+/).filter(Boolean), info } });
      toast.success("Rascunho salvo. Confira e clique em Emitir.");
      onSaved();
    } catch (e: any) { toast.error(e.message); } finally { setBusy(false); }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{note.id ? `Nota avulsa nº ${note.number}` : "Nova nota avulsa"}</DialogTitle>
          <DialogDescription>Fica como rascunho até você clicar em Emitir. O estoque só mexe quando a nota é autorizada.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-1">
            <Label>Natureza da operação</Label>
            <Select value={opId} onValueChange={setOpId}>
              <SelectTrigger><SelectValue placeholder="Escolha" /></SelectTrigger>
              <SelectContent>{operations.map((o) => <SelectItem key={o.id} value={o.id}>{o.name} · CFOP {o.cfop_internal}{o.cfop_interstate ? `/${o.cfop_interstate}` : ""}</SelectItem>)}</SelectContent>
            </Select>
            {op && <p className="text-xs text-muted-foreground">{op.direction === "0" ? "Entrada" : "Saída"} · finalidade {PURPOSE[op.purpose]} · {STOCK[op.stock]}{note.supplier_return_id ? " (a devolução já baixou o estoque)" : ""}</p>}
          </div>
          <div>
            <Label>Destinatário</Label>
            <div className="grid sm:grid-cols-3 gap-2 mt-1">
              {RECIPIENT.map(([k, label, cls]) => (
                <Input key={k} className={cls} placeholder={label} aria-label={label} value={recipient[k] || ""} onChange={(e) => setRecipient({ ...recipient, [k]: e.target.value })} />
              ))}
            </div>
          </div>
          <div>
            <Label>Itens</Label>
            <table className="w-full text-sm mt-1">
              <thead className="text-left text-muted-foreground"><tr><th className="p-1">Produto</th><th className="p-1 w-24">Qtd.</th><th className="p-1 w-32">Valor unit.</th><th className="p-1 w-28 text-right">Total</th><th /></tr></thead>
              <tbody>
                {items.map((i, idx) => (
                  <tr key={i.product_id + idx} className="border-t">
                    <td className="p-1">{i.name}</td>
                    <td className="p-1"><Input type="number" min="0" step="any" aria-label="Quantidade" value={i.quantity} onChange={(e) => setItems(items.map((x, k) => k === idx ? { ...x, quantity: e.target.value } : x))} /></td>
                    <td className="p-1"><Input type="number" min="0" step="0.01" aria-label="Valor unitário" value={i.unit_price} onChange={(e) => setItems(items.map((x, k) => k === idx ? { ...x, unit_price: e.target.value } : x))} /></td>
                    <td className="p-1 text-right">{money(Number(i.quantity) * Number(i.unit_price))}</td>
                    <td className="p-1"><Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Tirar item" onClick={() => setItems(items.filter((_, k) => k !== idx))}><Trash2 className="h-4 w-4" /></Button></td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr className="border-t font-semibold"><td className="p-1" colSpan={3}>Total</td><td className="p-1 text-right">{money(total)}</td><td /></tr></tfoot>
            </table>
            <Select value="" onValueChange={(id) => { const p = products.find((x: any) => x.id === id); if (p) setItems([...items, { product_id: p.id, name: p.name, quantity: 1, unit_price: Number(p.cost_price || p.unit_price || 0) }]); }}>
              <SelectTrigger className="mt-2"><SelectValue placeholder="Adicionar produto" /></SelectTrigger>
              <SelectContent>{products.map((p: any) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label>Chave da nota referenciada {op?.needs_reference ? "(obrigatória)" : "(se houver)"}</Label>
            <Textarea rows={2} placeholder="44 números; uma chave por linha" value={refs} onChange={(e) => setRefs(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label>Informações complementares</Label>
            <Textarea rows={2} value={info} onChange={(e) => setInfo(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Fechar</Button>
          <Button onClick={save} disabled={busy || !opId || !items.length}>{busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Salvar rascunho</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function FiscalOperationsPanel({ tenantId }: { tenantId: string | null }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<any | null>(null);
  const { data: operations = [], isLoading } = useQuery({
    queryKey: ["fiscal_operations", tenantId],
    queryFn: async () => (await call({ action: "fiscal_operations", tenant_id: tenantId })).operations || [],
    enabled: !!tenantId,
  });
  const save = async () => {
    try {
      await call({ action: "fiscal_operation_save", tenant_id: tenantId, operation: editing });
      toast.success("Natureza salva.");
      setEditing(null);
      qc.invalidateQueries({ queryKey: ["fiscal_operations"] });
    } catch (e: any) { toast.error(e.message); }
  };
  const set = (k: string, v: unknown) => setEditing({ ...editing, [k]: v });

  return (
    <div className="space-y-3">
      <div className="flex justify-between items-center gap-2 flex-wrap">
        <p className="text-sm text-muted-foreground">O CFOP de dentro do estado vale quando o destinatário é da mesma UF da empresa; o de fora, quando é de outra.</p>
        <Button onClick={() => setEditing({ direction: "1", purpose: "1", stock: "none", is_active: true })}><Plus className="h-4 w-4 mr-2" /> Nova natureza</Button>
      </div>
      {isLoading ? <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div> : (
        <Card><CardContent className="p-0 overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-muted text-left"><tr><th className="p-2">Natureza</th><th className="p-2">Tipo</th><th className="p-2">CFOP</th><th className="p-2">Finalidade</th><th className="p-2">Estoque</th><th /></tr></thead>
            <tbody>
              {operations.map((o: any) => (
                <tr key={o.id} className={`border-t ${o.is_active ? "" : "opacity-50"}`}>
                  <td className="p-2 font-medium">{o.name}{o.needs_reference && <span className="text-xs text-muted-foreground"> · pede nota referenciada</span>}</td>
                  <td className="p-2">{o.direction === "0" ? "Entrada" : "Saída"}</td>
                  <td className="p-2">{o.cfop_internal}{o.cfop_interstate ? ` / ${o.cfop_interstate}` : ""}</td>
                  <td className="p-2">{PURPOSE[o.purpose]}</td>
                  <td className="p-2">{STOCK[o.stock]}</td>
                  <td className="p-2 text-right"><Button size="sm" variant="ghost" onClick={() => setEditing(o)}><Pencil className="h-4 w-4" /></Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent></Card>
      )}
      {editing && (
        <Dialog open onOpenChange={(o) => !o && setEditing(null)}>
          <DialogContent>
            <DialogHeader><DialogTitle>{editing.id ? "Editar natureza" : "Nova natureza"}</DialogTitle><DialogDescription>Saída usa CFOP começando com 5 e 6; entrada, com 1 e 2.</DialogDescription></DialogHeader>
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="space-y-1 sm:col-span-2"><Label>Nome</Label><Input value={editing.name || ""} onChange={(e) => set("name", e.target.value)} /></div>
              <div className="space-y-1"><Label>Tipo</Label>
                <Select value={editing.direction} onValueChange={(v) => set("direction", v)}><SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="1">Saída</SelectItem><SelectItem value="0">Entrada</SelectItem></SelectContent></Select></div>
              <div className="space-y-1"><Label>Finalidade</Label>
                <Select value={editing.purpose} onValueChange={(v) => set("purpose", v)}><SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{Object.entries(PURPOSE).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select></div>
              <div className="space-y-1"><Label>CFOP dentro do estado</Label><Input inputMode="numeric" maxLength={4} value={editing.cfop_internal || ""} onChange={(e) => set("cfop_internal", e.target.value)} /></div>
              <div className="space-y-1"><Label>CFOP fora do estado</Label><Input inputMode="numeric" maxLength={4} value={editing.cfop_interstate || ""} onChange={(e) => set("cfop_interstate", e.target.value)} /></div>
              <div className="space-y-1"><Label>CST/CSOSN (opcional)</Label><Input inputMode="numeric" maxLength={4} placeholder="usa o do produto" value={editing.cst || ""} onChange={(e) => set("cst", e.target.value)} /></div>
              <div className="space-y-1"><Label>Estoque</Label>
                <Select value={editing.stock} onValueChange={(v) => set("stock", v)}><SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{Object.entries(STOCK).map(([k, l]) => <SelectItem key={k} value={k}>{l}</SelectItem>)}</SelectContent></Select></div>
              <div className="space-y-1 sm:col-span-2"><Label>Texto padrão das informações complementares</Label><Textarea rows={2} value={editing.notes || ""} onChange={(e) => set("notes", e.target.value)} /></div>
              <label className="flex items-center gap-2 text-sm"><Switch checked={!!editing.needs_reference} onCheckedChange={(v) => set("needs_reference", v)} /> Pede nota referenciada</label>
              <label className="flex items-center gap-2 text-sm"><Switch checked={!!editing.is_active} onCheckedChange={(v) => set("is_active", v)} /> Ativa</label>
            </div>
            <DialogFooter><Button variant="outline" onClick={() => setEditing(null)}>Fechar</Button><Button onClick={save}>Salvar</Button></DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
