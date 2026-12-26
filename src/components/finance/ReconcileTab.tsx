/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Conciliação bancária: importa o extrato OFX da conta e liga cada linha do banco a um lançamento
 * do Caixa e bancos (um que já existe, o pagamento de uma conta a pagar ou um lançamento novo).
 */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { db } from "@/lib/db";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { toast } from "sonner";
import { Check, EyeOff, FileUp, Link2, Loader2, Plus, Receipt, Undo2 } from "lucide-react";

type Suggestion = { id: string; date: string; description: string; amount: number };
type Payable = { id: string; description: string; supplier_name?: string | null; due_date: string; amount: number };
type Line = { id: string; date: string; amount: number; description: string; status: "pending" | "matched" | "ignored"; created_here: number | boolean;
  transaction_description?: string | null; suggestions?: Suggestion[]; payables?: Payable[] };
type Data = { lines: Line[]; pending: number; matched: number; ignored: number; not_in_bank: { id: string; date: string; direction: "in" | "out"; amount: number; description: string }[] };
type Category = { id: string; name: string; kind: "income" | "expense"; is_active: boolean | number };

const brl = (v: number) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dmy = (d: string) => format(new Date(String(d).slice(0, 10) + "T12:00:00"), "dd/MM/yyyy");

export function ReconcileTab({ accounts, categories }: { accounts: { id: string; name: string; is_active: boolean; is_default: boolean; kind: string }[]; categories: Category[] }) {
  const { tenantId } = useTenantAccess();
  const qc = useQueryClient();
  const active = accounts.filter((a) => a.is_active);
  const [selected, setSelected] = useState("");
  const account = selected || active.find((a) => a.is_default && a.kind === "bank")?.id || active.find((a) => a.kind === "bank")?.id || active[0]?.id || "";
  const [status, setStatus] = useState("pending");
  const [busy, setBusy] = useState<string | null>(null);
  const [newCat, setNewCat] = useState<Record<string, string>>({});

  const call = async (body: Record<string, unknown>) => {
    const { data, error } = await db.functions.invoke("finance", { body: { tenant_id: tenantId, ...body } });
    if (error) throw new Error(error.message);
    return data;
  };
  const { data, isLoading } = useQuery({
    queryKey: ["finance-bank-lines", tenantId, account, status],
    enabled: !!tenantId && !!account,
    queryFn: async () => (await call({ action: "bank_lines", account_id: account, status })) as Data,
  });
  const refresh = () => { qc.invalidateQueries({ queryKey: ["finance-bank-lines"] }); qc.invalidateQueries({ queryKey: ["finance-statement"] }); qc.invalidateQueries({ queryKey: ["finance-accounts"] }); qc.invalidateQueries({ queryKey: ["finance-payables"] }); };
  const act = async (key: string, body: Record<string, unknown>, ok?: string) => {
    setBusy(key);
    try { await call(body); if (ok) toast.success(ok); refresh(); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  };
  const onFile = async (file?: File) => {
    if (!file || !account) return;
    setBusy("import");
    try {
      const r = await call({ action: "bank_import", account_id: account, content: await file.text() });
      toast.success(`${r.added} linha(s) nova(s)${r.duplicates ? `, ${r.duplicates} já importada(s)` : ""}${r.auto_matched ? `, ${r.auto_matched} conciliada(s) sozinha(s)` : ""}.`);
      setStatus("pending");
      refresh();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  };

  if (!active.length) return <Card><CardContent className="p-8 text-center text-muted-foreground">Cadastre a conta do banco na aba Caixa e bancos para conciliar o extrato.</CardContent></Card>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={account} onValueChange={setSelected}>
          <SelectTrigger className="w-56"><SelectValue /></SelectTrigger>
          <SelectContent>{active.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="pending">Pendentes ({data?.pending ?? 0})</SelectItem>
            <SelectItem value="matched">Conciliadas ({data?.matched ?? 0})</SelectItem>
            <SelectItem value="ignored">Ignoradas ({data?.ignored ?? 0})</SelectItem>
          </SelectContent>
        </Select>
        <Button asChild className="ml-auto" disabled={!!busy}>
          <label className="cursor-pointer">{busy === "import" ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <FileUp className="h-4 w-4 mr-1" />}Importar extrato (OFX)
            <input type="file" accept=".ofx,.OFX,application/x-ofx" className="hidden" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">No internet banking, exporte o extrato da conta em <b>OFX</b> e importe aqui. Importar o mesmo período de novo não duplica. Linhas com o mesmo valor e a mesma data de um lançamento já são conciliadas sozinhas.</p>

      {isLoading ? <Loader2 className="h-5 w-5 animate-spin mx-auto my-6" /> : !data?.lines.length ? (
        <Card><CardContent className="p-8 text-center text-muted-foreground">{status === "pending" ? "Nada pendente. Importe o extrato do banco para conciliar." : "Nenhuma linha aqui."}</CardContent></Card>
      ) : (
        <div className="space-y-2">
          {data.lines.map((l) => {
            const out = Number(l.amount) < 0;
            const cats = categories.filter((c) => c.kind === (out ? "expense" : "income") && c.is_active);
            return (
              <Card key={l.id}><CardContent className="p-3 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-muted-foreground w-24">{dmy(l.date)}</span>
                  <span className="flex-1 min-w-[12rem] font-medium">{l.description}</span>
                  <span className={`font-semibold ${out ? "text-destructive" : "text-green-600"}`}>{brl(Number(l.amount))}</span>
                  {l.status !== "pending" && (
                    <Button size="sm" variant="ghost" disabled={busy === l.id} onClick={() => act(l.id, { action: "bank_undo", id: l.id }, "Linha voltou para pendente.")}><Undo2 className="h-4 w-4 mr-1" />Desfazer</Button>
                  )}
                </div>
                {l.status === "matched" && <p className="text-xs text-muted-foreground flex items-center gap-1"><Check className="h-3 w-3 text-green-600" />Ligada a: {l.transaction_description}{l.created_here ? " (criado na conciliação)" : ""}</p>}
                {l.status === "pending" && (
                  <div className="flex flex-wrap items-center gap-2">
                    {l.suggestions?.map((s) => (
                      <Button key={s.id} size="sm" variant="outline" disabled={busy === l.id} onClick={() => act(l.id, { action: "bank_match", id: l.id, transaction_id: s.id }, "Conciliado.")}>
                        <Link2 className="h-4 w-4 mr-1" />{s.description} · {dmy(s.date)}
                      </Button>
                    ))}
                    {l.payables?.map((p) => (
                      <Button key={p.id} size="sm" variant="outline" disabled={busy === l.id} onClick={() => act(l.id, { action: "bank_pay", id: l.id, payable_id: p.id }, "Conta paga e conciliada.")}>
                        <Receipt className="h-4 w-4 mr-1" />Pagar: {p.description}{p.supplier_name ? ` · ${p.supplier_name}` : ""} (vence {dmy(p.due_date)})
                      </Button>
                    ))}
                    <div className="flex items-center gap-1">
                      <Select value={newCat[l.id] || "none"} onValueChange={(v) => setNewCat({ ...newCat, [l.id]: v })}>
                        <SelectTrigger className="h-8 w-44"><SelectValue placeholder="Categoria" /></SelectTrigger>
                        <SelectContent><SelectItem value="none">Sem categoria</SelectItem>{cats.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                      </Select>
                      <Button size="sm" disabled={busy === l.id} onClick={() => act(l.id, { action: "bank_create", id: l.id, category_id: newCat[l.id] && newCat[l.id] !== "none" ? newCat[l.id] : null }, "Lançamento criado e conciliado.")}>
                        <Plus className="h-4 w-4 mr-1" />Lançar
                      </Button>
                    </div>
                    <Button size="sm" variant="ghost" disabled={busy === l.id} onClick={() => act(l.id, { action: "bank_ignore", id: l.id })}><EyeOff className="h-4 w-4 mr-1" />Ignorar</Button>
                  </div>
                )}
              </CardContent></Card>
            );
          })}
        </div>
      )}

      {data && data.not_in_bank.length > 0 && (
        <Card><CardContent className="p-3 space-y-2">
          <p className="text-sm font-medium">Lançados no sistema e não achados no extrato <Badge variant="secondary">{data.not_in_bank.length}</Badge></p>
          <p className="text-xs text-muted-foreground">No período do extrato importado. Pode ser um lançamento errado, em outra conta, ou que o banco ainda não compensou.</p>
          <div className="text-sm divide-y">
            {data.not_in_bank.map((t) => (
              <div key={t.id} className="flex gap-2 py-1"><span className="w-24 text-muted-foreground">{dmy(t.date)}</span><span className="flex-1">{t.description}</span>
                <span className={t.direction === "out" ? "text-destructive" : "text-green-600"}>{brl(t.direction === "out" ? -t.amount : Number(t.amount))}</span></div>
            ))}
          </div>
        </CardContent></Card>
      )}
      {status === "pending" && (data?.pending ?? 0) > 0 && (
        <Button variant="link" size="sm" className="text-muted-foreground" disabled={!!busy} onClick={() => act("clear", { action: "bank_clear", account_id: account }, "Linhas pendentes apagadas.")}>Apagar as linhas pendentes (importei o arquivo errado)</Button>
      )}
    </div>
  );
}
