/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Tabelas de preço do PDV: ajuste em % sobre o preço do produto, preço próprio por produto
 * e os clientes que compram pela tabela. Ver docs/pdv/tabelas-de-preco.md.
 */
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/db";
import { ArrowLeft, Loader2, Plus, Trash2, X } from "lucide-react";

interface TableRow { id: string; name: string; adjust_percent: number; is_active: boolean; products: number; contacts: number }
interface Item { product_id: string; name: string; unit_price: number; price: string }
interface Form { id?: string; name: string; adjust_percent: string; is_active: boolean; items: Item[]; contacts: { id: string; name: string }[] }

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.functions.invoke("pdv", { body });
  if (error) throw new Error(error.message);
  return data as T;
}

const brl = (v: number) => `R$ ${Number(v).toFixed(2).replace(".", ",")}`;
const empty: Form = { name: "", adjust_percent: "0", is_active: true, items: [], contacts: [] };

interface Props { open: boolean; onOpenChange: (o: boolean) => void; tenantId: string | null; isAdmin: boolean }

export function PriceTablesDialog({ open, onOpenChange, tenantId, isAdmin }: Props) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);
  const [productTerm, setProductTerm] = useState("");
  const [contactTerm, setContactTerm] = useState("");
  useEffect(() => { if (!open) setForm(null); }, [open]);

  const { data: tables = [], isLoading } = useQuery({
    queryKey: ["pdv_price_tables", tenantId],
    queryFn: async () => (await call<{ tables: TableRow[] }>({ action: "price_tables", tenant_id: tenantId })).tables,
    enabled: open && !!tenantId,
  });
  const { data: products = [] } = useQuery({
    queryKey: ["pdv_price_table_products", tenantId, productTerm],
    queryFn: async () => (await db.from("products").select("id, name, unit_price").eq("tenant_id", tenantId).eq("is_active", true).ilike("name", `%${productTerm.trim()}%`).order("name").limit(8)).data || [],
    enabled: !!form && productTerm.trim().length > 1,
  });
  const { data: contacts = [] } = useQuery({
    queryKey: ["pdv_price_table_contacts", tenantId, contactTerm],
    queryFn: async () => (await db.from("contacts").select("id, name").eq("tenant_id", tenantId).ilike("name", `%${contactTerm.trim()}%`).order("name").limit(8)).data || [],
    enabled: !!form && contactTerm.trim().length > 1,
  });

  const edit = async (id?: string) => {
    if (!id) { setForm({ ...empty }); return; }
    try {
      const t = (await call<{ table: any }>({ action: "price_table_get", tenant_id: tenantId, id })).table;
      setForm({ id: t.id, name: t.name, adjust_percent: String(t.adjust_percent), is_active: t.is_active, contacts: t.contacts,
        items: t.items.map((i: any) => ({ ...i, price: String(i.price) })) });
    } catch (e: any) { toast({ title: "Erro", description: e.message, variant: "destructive" }); }
  };
  const save = async () => {
    if (!form) return;
    setSaving(true);
    try {
      await call({ action: "price_table_save", tenant_id: tenantId, id: form.id, name: form.name, adjust_percent: Number(form.adjust_percent) || 0, is_active: form.is_active,
        items: form.items.filter((i) => i.price.trim() !== "").map((i) => ({ product_id: i.product_id, price: Number(i.price) })), contact_ids: form.contacts.map((c) => c.id) });
      toast({ title: "Tabela de preço salva" });
      setForm(null);
      queryClient.invalidateQueries({ queryKey: ["pdv_price_tables"] });
      queryClient.invalidateQueries({ queryKey: ["pdv_price_table_for"] });
    } catch (e: any) { toast({ title: "Erro", description: e.message, variant: "destructive" }); }
    setSaving(false);
  };
  const remove = async (t: TableRow) => {
    if (!window.confirm(`Apagar a tabela "${t.name}"? Os clientes dela voltam ao preço normal.`)) return;
    try { await call({ action: "price_table_delete", tenant_id: tenantId, id: t.id }); } catch (e: any) { toast({ title: "Erro", description: e.message, variant: "destructive" }); }
    queryClient.invalidateQueries({ queryKey: ["pdv_price_tables"] });
    queryClient.invalidateQueries({ queryKey: ["pdv_price_table_for"] });
  };
  const adjusted = (unit: number) => Math.round(unit * (1 + (Number(form?.adjust_percent) || 0) / 100) * 100) / 100;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Tabelas de preço</DialogTitle>
          <DialogDescription>Preço diferente para um grupo de clientes (revenda, atacado, funcionários). Ao escolher o cliente na venda, os preços da tabela entram sozinhos. Se a promoção do produto for mais barata, vale a promoção.</DialogDescription>
        </DialogHeader>

        {!form ? (
          <div className="space-y-2">
            {isLoading ? <Loader2 className="h-5 w-5 animate-spin mx-auto my-6" /> : tables.length === 0 && <p className="text-sm text-muted-foreground text-center py-6">Nenhuma tabela ainda.</p>}
            {tables.map((t) => (
              <div key={t.id} className="flex items-center gap-2 rounded-lg border p-3">
                <div className="flex-1 cursor-pointer" onClick={() => edit(t.id)}>
                  <p className="font-medium">{t.name} {!t.is_active && <Badge variant="outline">Desligada</Badge>}</p>
                  <p className="text-xs text-muted-foreground">{t.adjust_percent > 0 ? "+" : ""}{t.adjust_percent}% no preço · {t.products} produto(s) com preço próprio · {t.contacts} cliente(s)</p>
                </div>
                <Button size="sm" variant="outline" onClick={() => edit(t.id)}>{isAdmin ? "Editar" : "Ver"}</Button>
                {isAdmin && <Button size="icon" variant="ghost" onClick={() => remove(t)} aria-label="Apagar tabela"><Trash2 className="h-4 w-4" /></Button>}
              </div>
            ))}
            {isAdmin ? <Button onClick={() => edit()}><Plus className="h-4 w-4 mr-1" />Nova tabela</Button>
              : <p className="text-xs text-muted-foreground">Só o administrador da empresa cria e altera tabelas.</p>}
          </div>
        ) : (
          <div className="space-y-4">
            <Button variant="ghost" size="sm" onClick={() => setForm(null)}><ArrowLeft className="h-4 w-4 mr-1" />Voltar</Button>
            <div className="grid grid-cols-3 gap-3 items-end">
              <div className="col-span-2 space-y-1"><Label htmlFor="pt-name">Nome</Label><Input id="pt-name" disabled={!isAdmin} placeholder="Ex.: Revenda" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
              <div className="space-y-1"><Label htmlFor="pt-adj">Ajuste no preço (%)</Label><Input id="pt-adj" type="number" step="0.5" disabled={!isAdmin} value={form.adjust_percent} onChange={(e) => setForm({ ...form, adjust_percent: e.target.value })} /></div>
            </div>
            <p className="text-xs text-muted-foreground">Ex.: -10 deixa todos os produtos 10% mais baratos para os clientes desta tabela. Use 0 para mudar só os produtos da lista abaixo.</p>
            <div className="flex items-center gap-2"><Switch id="pt-on" disabled={!isAdmin} checked={form.is_active} onCheckedChange={(v) => setForm({ ...form, is_active: v })} /><Label htmlFor="pt-on">Tabela ligada</Label></div>

            <div className="space-y-2 rounded-lg border p-3">
              <p className="text-sm font-semibold">Preço próprio por produto</p>
              {form.items.map((i, n) => (
                <div key={i.product_id} className="flex items-center gap-2 text-sm">
                  <span className="flex-1">{i.name} <span className="text-xs text-muted-foreground">(normal {brl(i.unit_price)})</span></span>
                  <Input className="w-28" type="number" step="0.01" min="0" disabled={!isAdmin} aria-label={`Preço de ${i.name}`} value={i.price}
                    onChange={(e) => setForm({ ...form, items: form.items.map((x, k) => (k === n ? { ...x, price: e.target.value } : x)) })} />
                  {isAdmin && <Button size="icon" variant="ghost" onClick={() => setForm({ ...form, items: form.items.filter((_, k) => k !== n) })} aria-label="Tirar produto"><X className="h-4 w-4" /></Button>}
                </div>
              ))}
              {isAdmin && <>
                <Input placeholder="Buscar produto para dar preço próprio" value={productTerm} onChange={(e) => setProductTerm(e.target.value)} />
                {products.filter((p: any) => !form.items.some((i) => i.product_id === p.id)).map((p: any) => (
                  <button key={p.id} type="button" className="block w-full text-left text-sm rounded px-2 py-1 hover:bg-muted"
                    onClick={() => { setForm({ ...form, items: [...form.items, { product_id: p.id, name: p.name, unit_price: Number(p.unit_price), price: String(adjusted(Number(p.unit_price))) }] }); setProductTerm(""); }}>
                    + {p.name} · {brl(Number(p.unit_price))}
                  </button>
                ))}
              </>}
            </div>

            <div className="space-y-2 rounded-lg border p-3">
              <p className="text-sm font-semibold">Clientes desta tabela</p>
              <div className="flex flex-wrap gap-1">
                {form.contacts.map((c) => (
                  <Badge key={c.id} variant="secondary" className="gap-1">{c.name}
                    {isAdmin && <button type="button" aria-label={`Tirar ${c.name}`} onClick={() => setForm({ ...form, contacts: form.contacts.filter((x) => x.id !== c.id) })}><X className="h-3 w-3" /></button>}
                  </Badge>
                ))}
                {form.contacts.length === 0 && <span className="text-xs text-muted-foreground">Nenhum cliente ainda.</span>}
              </div>
              {isAdmin && <>
                <Input placeholder="Buscar cliente para pôr na tabela" value={contactTerm} onChange={(e) => setContactTerm(e.target.value)} />
                {contacts.filter((c: any) => !form.contacts.some((x) => x.id === c.id)).map((c: any) => (
                  <button key={c.id} type="button" className="block w-full text-left text-sm rounded px-2 py-1 hover:bg-muted"
                    onClick={() => { setForm({ ...form, contacts: [...form.contacts, { id: c.id, name: c.name }] }); setContactTerm(""); }}>+ {c.name}</button>
                ))}
                <p className="text-xs text-muted-foreground">Cada cliente fica em uma tabela só: pôr aqui tira da outra.</p>
              </>}
            </div>

            {isAdmin && <Button className="w-full" onClick={save} disabled={saving || !form.name.trim()}>{saving && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}Salvar tabela</Button>}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
