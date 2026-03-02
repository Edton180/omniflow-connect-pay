import { useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { useLanguage } from "@/hooks/useLanguage";
import { Plus, Search, ClipboardList, Loader2, Trash2, DollarSign, Calendar, User, Printer, Receipt } from "lucide-react";
import { format } from "date-fns";
import { ReceiptPrinter } from "@/components/serviceOrders/ReceiptPrinter";

interface ServiceOrderItem {
  description: string;
  quantity: number;
  unit_price: number;
  product_id?: string;
}

export default function ServiceOrders() {
  const { toast } = useToast();
  const { t } = useLanguage();
  const { tenantId } = useTenantAccess();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<any>(null);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [receiptType, setReceiptType] = useState<"receipt" | "cupom">("receipt");
  const [receiptOrder, setReceiptOrder] = useState<any>(null);
  const [receiptItems, setReceiptItems] = useState<any[]>([]);
  const [formData, setFormData] = useState({ title: "", description: "", status: "open", priority: "medium", due_date: "", notes: "" });
  const [items, setItems] = useState<ServiceOrderItem[]>([{ description: "", quantity: 1, unit_price: 0 }]);
  const [selectedContactId, setSelectedContactId] = useState("");
  const [productSearch, setProductSearch] = useState("");

  const statusMap: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
    open: { label: t("serviceOrders.statusOpen"), variant: "default" },
    in_progress: { label: t("serviceOrders.statusInProgress"), variant: "secondary" },
    completed: { label: t("serviceOrders.statusCompleted"), variant: "outline" },
    cancelled: { label: t("serviceOrders.statusCancelled"), variant: "destructive" },
  };

  const priorityMap: Record<string, { label: string; color: string }> = {
    low: { label: t("serviceOrders.priorityLow"), color: "text-green-500" },
    medium: { label: t("serviceOrders.priorityMedium"), color: "text-yellow-500" },
    high: { label: t("serviceOrders.priorityHigh"), color: "text-orange-500" },
    urgent: { label: t("serviceOrders.priorityUrgent"), color: "text-red-500" },
  };

  const { data: orders = [], isLoading } = useQuery({
    queryKey: ["service_orders", tenantId, statusFilter],
    queryFn: async () => {
      if (!tenantId) return [];
      let q = supabase.from("service_orders").select("*, contacts(name, phone, email)").eq("tenant_id", tenantId).order("created_at", { ascending: false });
      if (statusFilter !== "all") q = q.eq("status", statusFilter);
      const { data, error } = await q;
      if (error) throw error;
      return data || [];
    },
    enabled: !!tenantId,
  });

  const { data: contacts = [] } = useQuery({
    queryKey: ["contacts_for_os", tenantId],
    queryFn: async () => {
      if (!tenantId) return [];
      const { data } = await supabase.from("contacts").select("id, name").eq("tenant_id", tenantId).order("name").limit(200);
      return data || [];
    },
    enabled: !!tenantId,
  });

  const { data: products = [] } = useQuery({
    queryKey: ["products_for_os", tenantId],
    queryFn: async () => {
      if (!tenantId) return [];
      const { data } = await supabase.from("products").select("id, name, unit_price, sku").eq("tenant_id", tenantId).eq("is_active", true).order("name").limit(500);
      return data || [];
    },
    enabled: !!tenantId,
  });

  const { data: fiscalConfig } = useQuery({
    queryKey: ["fiscal_config_os", tenantId],
    queryFn: async () => {
      if (!tenantId) return null;
      const { data } = await supabase.from("fiscal_config").select("*").eq("tenant_id", tenantId).maybeSingle();
      return data;
    },
    enabled: !!tenantId,
  });

  const { data: tenant } = useQuery({
    queryKey: ["tenant_os", tenantId],
    queryFn: async () => {
      if (!tenantId) return null;
      const { data } = await supabase.from("tenants").select("name, cnpj_cpf").eq("id", tenantId).single();
      return data;
    },
    enabled: !!tenantId,
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!tenantId) throw new Error("Missing tenant");
      const totalValue = items.reduce((sum, i) => sum + i.quantity * i.unit_price, 0);
      const orderData = { tenant_id: tenantId, title: formData.title, description: formData.description, status: formData.status, priority: formData.priority, due_date: formData.due_date || null, notes: formData.notes, total_value: totalValue, contact_id: selectedContactId || null };
      let orderId: string;
      if (editingOrder) {
        const { error } = await supabase.from("service_orders").update(orderData).eq("id", editingOrder.id);
        if (error) throw error;
        orderId = editingOrder.id;
        await supabase.from("service_order_items").delete().eq("service_order_id", orderId);
      } else {
        const { data, error } = await supabase.from("service_orders").insert(orderData).select("id").single();
        if (error) throw error;
        orderId = data.id;
      }
      const validItems = items.filter((i) => i.description.trim());
      if (validItems.length > 0) {
        const { error } = await supabase.from("service_order_items").insert(validItems.map((i) => ({ service_order_id: orderId, description: i.description, quantity: i.quantity, unit_price: i.unit_price, product_id: i.product_id || null })));
        if (error) throw error;
      }
    },
    onSuccess: () => { toast({ title: editingOrder ? t("serviceOrders.updated") : t("serviceOrders.created"), description: t("serviceOrders.savedSuccess") }); queryClient.invalidateQueries({ queryKey: ["service_orders"] }); resetForm(); },
    onError: (err: any) => toast({ title: t("common.error"), description: err.message, variant: "destructive" }),
  });

  const resetForm = () => { setDialogOpen(false); setEditingOrder(null); setFormData({ title: "", description: "", status: "open", priority: "medium", due_date: "", notes: "" }); setItems([{ description: "", quantity: 1, unit_price: 0 }]); setSelectedContactId(""); };

  const openEdit = async (order: any) => {
    setEditingOrder(order);
    setFormData({ title: order.title, description: order.description || "", status: order.status, priority: order.priority, due_date: order.due_date ? order.due_date.split("T")[0] : "", notes: order.notes || "" });
    setSelectedContactId(order.contact_id || "");
    const { data } = await supabase.from("service_order_items").select("*").eq("service_order_id", order.id);
    setItems(data?.length ? data.map((d: any) => ({ description: d.description, quantity: d.quantity, unit_price: d.unit_price, product_id: d.product_id })) : [{ description: "", quantity: 1, unit_price: 0 }]);
    setDialogOpen(true);
  };

  const addItem = () => setItems([...items, { description: "", quantity: 1, unit_price: 0 }]);
  const removeItem = (idx: number) => setItems(items.filter((_, i) => i !== idx));
  const updateItem = (idx: number, field: keyof ServiceOrderItem, value: any) => { const updated = [...items]; (updated[idx] as any)[field] = value; setItems(updated); };

  const addProductToItems = (product: any) => {
    setItems([...items, { description: product.name, quantity: 1, unit_price: Number(product.unit_price) || 0, product_id: product.id }]);
    setProductSearch("");
  };

  const openReceipt = async (order: any, type: "receipt" | "cupom") => {
    const { data } = await supabase.from("service_order_items").select("*").eq("service_order_id", order.id);
    setReceiptOrder(order); setReceiptItems(data || []); setReceiptType(type); setReceiptOpen(true);
  };

  const filtered = orders.filter((o: any) => !search || o.title?.toLowerCase().includes(search.toLowerCase()));
  const totalValue = filtered.reduce((s: number, o: any) => s + (Number(o.total_value) || 0), 0);
  const filteredProducts = products.filter((p: any) => productSearch && (p.name?.toLowerCase().includes(productSearch.toLowerCase()) || p.sku?.toLowerCase().includes(productSearch.toLowerCase())));

  return (
    <AppLayout>
      <div className="p-4 md:p-6 space-y-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2"><ClipboardList className="h-6 w-6 text-primary" /> {t("serviceOrders.title")}</h1>
            <p className="text-muted-foreground text-sm">{t("serviceOrders.subtitle")}</p>
          </div>
          <Button onClick={() => { resetForm(); setDialogOpen(true); }}><Plus className="h-4 w-4 mr-2" /> {t("serviceOrders.newOrder")}</Button>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Card><CardContent className="p-4 text-center"><div className="text-2xl font-bold">{orders.length}</div><div className="text-xs text-muted-foreground">{t("serviceOrders.total") || "Total"}</div></CardContent></Card>
          <Card><CardContent className="p-4 text-center"><div className="text-2xl font-bold">{orders.filter((o: any) => o.status === "open").length}</div><div className="text-xs text-muted-foreground">{t("serviceOrders.open")}</div></CardContent></Card>
          <Card><CardContent className="p-4 text-center"><div className="text-2xl font-bold">{orders.filter((o: any) => o.status === "in_progress").length}</div><div className="text-xs text-muted-foreground">{t("serviceOrders.inProgress")}</div></CardContent></Card>
          <Card><CardContent className="p-4 text-center"><div className="text-2xl font-bold text-green-600">R$ {totalValue.toFixed(2)}</div><div className="text-xs text-muted-foreground">{t("serviceOrders.totalValue")}</div></CardContent></Card>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" /><Input placeholder={t("serviceOrders.searchPlaceholder")} value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" /></div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-[180px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("serviceOrders.all")}</SelectItem>
              <SelectItem value="open">{t("serviceOrders.statusOpen")}</SelectItem>
              <SelectItem value="in_progress">{t("serviceOrders.statusInProgress")}</SelectItem>
              <SelectItem value="completed">{t("serviceOrders.statusCompleted")}</SelectItem>
              <SelectItem value="cancelled">{t("serviceOrders.statusCancelled")}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {isLoading ? (
          <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>
        ) : filtered.length === 0 ? (
          <Card><CardContent className="p-12 text-center text-muted-foreground">{t("serviceOrders.noOrders")}</CardContent></Card>
        ) : (
          <div className="grid gap-3">
            {filtered.map((order: any) => (
              <Card key={order.id} className="hover:shadow-md transition-shadow">
                <CardContent className="p-4">
                  <div className="flex items-center justify-between">
                    <div className="flex-1 min-w-0 cursor-pointer" onClick={() => openEdit(order)}>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-xs text-muted-foreground font-mono">#{order.order_number || "---"}</span>
                        <h3 className="font-semibold truncate">{order.title}</h3>
                        <Badge variant={statusMap[order.status]?.variant || "default"}>{statusMap[order.status]?.label || order.status}</Badge>
                        <span className={`text-xs font-medium ${priorityMap[order.priority]?.color || ""}`}>{priorityMap[order.priority]?.label || order.priority}</span>
                      </div>
                      <div className="flex items-center gap-4 text-xs text-muted-foreground">
                        {order.contacts && <span className="flex items-center gap-1"><User className="h-3 w-3" />{order.contacts.name}</span>}
                        {order.due_date && <span className="flex items-center gap-1"><Calendar className="h-3 w-3" />{format(new Date(order.due_date), "dd/MM/yyyy")}</span>}
                        <span className="flex items-center gap-1"><DollarSign className="h-3 w-3" />R$ {Number(order.total_value || 0).toFixed(2)}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <Button variant="ghost" size="icon" title={t("serviceOrders.printReceipt")} onClick={() => openReceipt(order, "receipt")}><Printer className="h-4 w-4" /></Button>
                      <Button variant="ghost" size="icon" title={t("serviceOrders.printCupom")} onClick={() => openReceipt(order, "cupom")}><Receipt className="h-4 w-4" /></Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{editingOrder ? t("serviceOrders.editOrder") : t("serviceOrders.newOrder")}</DialogTitle>
              <DialogDescription>{t("serviceOrders.orderDetails")}</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2"><Label>{t("serviceOrders.titleField")} *</Label><Input value={formData.title} onChange={(e) => setFormData({ ...formData, title: e.target.value })} /></div>
                <div className="space-y-2"><Label>{t("serviceOrders.client")}</Label>
                  <Select value={selectedContactId} onValueChange={setSelectedContactId}><SelectTrigger><SelectValue placeholder={t("calendar.selectContact")} /></SelectTrigger><SelectContent>{contacts.map((c: any) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent></Select>
                </div>
              </div>
              <div className="space-y-2"><Label>{t("serviceOrders.description")}</Label><Textarea value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} rows={3} /></div>
              <div className="grid grid-cols-3 gap-4">
                <div className="space-y-2"><Label>{t("serviceOrders.status")}</Label>
                  <Select value={formData.status} onValueChange={(v) => setFormData({ ...formData, status: v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Object.entries(statusMap).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}</SelectContent></Select>
                </div>
                <div className="space-y-2"><Label>{t("serviceOrders.priority")}</Label>
                  <Select value={formData.priority} onValueChange={(v) => setFormData({ ...formData, priority: v })}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{Object.entries(priorityMap).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}</SelectContent></Select>
                </div>
                <div className="space-y-2"><Label>{t("serviceOrders.dueDate")}</Label><Input type="date" value={formData.due_date} onChange={(e) => setFormData({ ...formData, due_date: e.target.value })} /></div>
              </div>

              {/* Product quick search */}
              {products.length > 0 && (
                <div className="space-y-2">
                  <Label>{t("serviceOrders.selectProduct")}</Label>
                  <Input value={productSearch} onChange={(e) => setProductSearch(e.target.value)} placeholder={t("serviceOrders.selectProduct")} />
                  {filteredProducts.length > 0 && (
                    <div className="border rounded-lg max-h-32 overflow-y-auto">
                      {filteredProducts.slice(0, 5).map((p: any) => (
                        <div key={p.id} className="flex items-center justify-between p-2 hover:bg-muted cursor-pointer text-sm" onClick={() => addProductToItems(p)}>
                          <span>{p.name} {p.sku && <span className="text-muted-foreground">({p.sku})</span>}</span>
                          <span className="text-primary font-medium">R$ {Number(p.unit_price).toFixed(2)}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label className="text-base font-semibold">{t("serviceOrders.items")}</Label>
                  <Button type="button" variant="outline" size="sm" onClick={addItem}><Plus className="h-3 w-3 mr-1" /> {t("serviceOrders.addItem")}</Button>
                </div>
                {items.map((item, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-end">
                    <div className="col-span-6 space-y-1">{idx === 0 && <Label className="text-xs">{t("serviceOrders.itemDescription")}</Label>}<Input value={item.description} onChange={(e) => updateItem(idx, "description", e.target.value)} /></div>
                    <div className="col-span-2 space-y-1">{idx === 0 && <Label className="text-xs">{t("serviceOrders.quantity")}</Label>}<Input type="number" min="1" value={item.quantity} onChange={(e) => updateItem(idx, "quantity", Number(e.target.value))} /></div>
                    <div className="col-span-3 space-y-1">{idx === 0 && <Label className="text-xs">{t("serviceOrders.unitPrice")}</Label>}<Input type="number" step="0.01" min="0" value={item.unit_price} onChange={(e) => updateItem(idx, "unit_price", Number(e.target.value))} /></div>
                    <div className="col-span-1">{items.length > 1 && <Button type="button" variant="ghost" size="icon" onClick={() => removeItem(idx)}><Trash2 className="h-4 w-4 text-destructive" /></Button>}</div>
                  </div>
                ))}
                <div className="text-right font-semibold text-lg">{t("serviceOrders.total")}: R$ {items.reduce((s, i) => s + i.quantity * i.unit_price, 0).toFixed(2)}</div>
              </div>

              <div className="space-y-2"><Label>{t("serviceOrders.notes")}</Label><Textarea value={formData.notes} onChange={(e) => setFormData({ ...formData, notes: e.target.value })} rows={2} /></div>

              <div className="flex justify-end gap-2 pt-4">
                <Button variant="outline" onClick={resetForm}>{t("serviceOrders.cancel")}</Button>
                <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending || !formData.title.trim()}>
                  {saveMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  {editingOrder ? t("serviceOrders.update") : t("serviceOrders.create")}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>

        <ReceiptPrinter open={receiptOpen} onOpenChange={setReceiptOpen} order={receiptOrder} items={receiptItems} tenant={tenant} fiscalConfig={fiscalConfig} type={receiptType} />
      </div>
    </AppLayout>
  );
}
