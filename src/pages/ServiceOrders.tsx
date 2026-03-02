import { useState, useEffect, useRef } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { useLanguage } from "@/hooks/useLanguage";
import { Plus, Search, ClipboardList, Loader2, Trash2, DollarSign, Calendar, User, Printer, Receipt, CreditCard, Wrench, ScanBarcode, Settings, Box, Star, AlertCircle, ShoppingCart, CheckSquare } from "lucide-react";
import { format } from "date-fns";
import { ReceiptPrinter } from "@/components/serviceOrders/ReceiptPrinter";
import { PDVPermissionsDialog } from "@/components/serviceOrders/PDVPermissionsDialog";
import { ResizablePanelGroup, ResizablePanel, ResizableHandle } from "@/components/ui/resizable";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";


interface ServiceOrderItem {
  description: string;
  quantity: number;
  unit_price: number;
  product_id?: string;
}

interface PaymentSplit {
  method: string;
  amount: number;
  installments?: number;
}

export default function ServiceOrders() {
  const { toast } = useToast();
  const { t } = useLanguage();
  const { tenantId } = useTenantAccess();
  const queryClient = useQueryClient();
  
  // State
  const [activeTab, setActiveTab] = useState("pdv");
  const [search, setSearch] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const [barcodeInput, setBarcodeInput] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false); // For new OS/Sale
  const [permissionsOpen, setPermissionsOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<any>(null);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [receiptType, setReceiptType] = useState<"receipt" | "cupom">("receipt");
  const [receiptOrder, setReceiptOrder] = useState<any>(null);
  const [receiptItems, setReceiptItems] = useState<any[]>([]);
  
  // PDV/OS Form State
  const [formData, setFormData] = useState({
    title: "",
    description: "",
    status: "open",
    priority: "medium",
    due_date: new Date().toISOString().split('T')[0],
    notes: "",
    equipment: "",
    defect_reported: "",
    checklist: [] as string[],
  });
  const [items, setItems] = useState<ServiceOrderItem[]>([]);
  const [payments, setPayments] = useState<PaymentSplit[]>([]);
  const [selectedContactId, setSelectedContactId] = useState<string | null>(null);
  const [discount, setDiscount] = useState(0);
  
  // Refs for barcode scanning
  const barcodeTimeout = useRef<NodeJS.Timeout>();

  const paymentMethods = [
    { value: "pix", label: "PIX" },
    { value: "credit_card", label: t("serviceOrders.creditCard") || "Cartão de Crédito" },
    { value: "debit_card", label: t("serviceOrders.debitCard") || "Cartão de Débito" },
    { value: "cash", label: t("serviceOrders.cash") || "Dinheiro" },
    { value: "transfer", label: t("serviceOrders.transfer") || "Transferência" },
    { value: "payment_link", label: t("serviceOrders.paymentLink") || "Link de Pagamento" },
    { value: "credit_installments", label: t("serviceOrders.creditInstallments") || "Crédito Parcelado" },
    { value: "internal_credit", label: t("serviceOrders.internalCredit") || "Crédito Interno" },
  ];

  const statusMap: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline"; className?: string }> = {
    open: { label: t("serviceOrders.statusOpen"), variant: "default" },
    in_progress: { label: t("serviceOrders.statusInProgress"), variant: "secondary" },
    awaiting_parts: { label: t("serviceOrders.awaitingParts") || "Aguardando Peça", variant: "outline", className: "text-orange-600 dark:text-orange-400 border-orange-600 dark:border-orange-400" },
    completed: { label: t("serviceOrders.statusCompleted"), variant: "outline", className: "text-green-600 dark:text-green-400 border-green-600 dark:border-green-400 bg-green-50 dark:bg-green-950" },
    delivered: { label: t("serviceOrders.delivered") || "Entregue", variant: "outline", className: "text-green-700 dark:text-green-300 border-green-700 dark:border-green-300 bg-green-100 dark:bg-green-900" },
    cancelled: { label: t("serviceOrders.statusCancelled"), variant: "destructive" },
  };

  // Queries
  const { data: userPermissions } = useQuery({
    queryKey: ["pdv_permissions", tenantId],
    queryFn: async () => {
      if (!tenantId) return null;
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return null;
      
      // Super admin check
      const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", user.id).eq("role", "super_admin");
      if (roles && roles.length > 0) return { can_create_sale: true, can_cancel_sale: true, can_give_discount: true, can_view_reports: true, can_change_payment: true, can_change_price: true, is_admin: true };

      const { data } = await supabase.from("pdv_permissions").select("*").eq("user_id", user.id).eq("tenant_id", tenantId).maybeSingle();
      return data || { can_create_sale: true }; // Default minimal
    },
    enabled: !!tenantId,
  });

  const { data: orders = [], isLoading } = useQuery({
    queryKey: ["service_orders", tenantId],
    queryFn: async () => {
      if (!tenantId) return [];
      const { data, error } = await supabase
        .from("service_orders")
        .select("*, contacts(name, phone)")
        .eq("tenant_id", tenantId)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data || [];
    },
    enabled: !!tenantId,
  });

  const { data: products = [] } = useQuery({
    queryKey: ["products_pdv", tenantId],
    queryFn: async () => {
      if (!tenantId) return [];
      const { data } = await supabase.from("products").select("*").eq("tenant_id", tenantId).eq("is_active", true).order("name");
      return data || [];
    },
    enabled: !!tenantId,
  });

  const { data: contacts = [] } = useQuery({
    queryKey: ["contacts_pdv", tenantId],
    queryFn: async () => {
      if (!tenantId) return [];
      const { data } = await supabase.from("contacts").select("id, name, phone").eq("tenant_id", tenantId).order("name").limit(100);
      return data || [];
    },
    enabled: !!tenantId,
  });

  const { data: fiscalConfig } = useQuery({
    queryKey: ["fiscal_config", tenantId],
    queryFn: async () => {
      if (!tenantId) return null;
      const { data } = await supabase.from("fiscal_config").select("*").eq("tenant_id", tenantId).maybeSingle();
      return data;
    },
    enabled: !!tenantId,
  });

  const { data: tenant } = useQuery({
    queryKey: ["tenant_pdv", tenantId],
    queryFn: async () => {
      if (!tenantId) return null;
      const { data } = await supabase.from("tenants").select("*").eq("id", tenantId).single();
      return data;
    },
    enabled: !!tenantId,
  });

  // Barcode Listener
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!dialogOpen) return;
      // Basic barcode scanner emulation (rapid input)
      if (e.key.length === 1) {
        setBarcodeInput(prev => prev + e.key);
        clearTimeout(barcodeTimeout.current);
        barcodeTimeout.current = setTimeout(() => {
          if (barcodeInput.length > 3) handleBarcodeScan(barcodeInput);
          setBarcodeInput("");
        }, 100); // Scanners usually type very fast
      } else if (e.key === "Enter" && barcodeInput.length > 0) {
        handleBarcodeScan(barcodeInput);
        setBarcodeInput("");
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [barcodeInput, dialogOpen, products]);

  const handleBarcodeScan = (code: string) => {
    const product = products.find(p => p.sku === code || p.barcode === code || p.gtin === code);
    if (product) {
      addItem(product);
      toast({ title: t("common.success"), description: `${product.name} adicionado!` });
    } else {
      toast({ title: t("common.error"), description: t("products.notFound") || "Produto não encontrado", variant: "destructive" });
    }
  };

  // Keyboard Shortcuts (local implementation - hook doesn't accept args)
  useEffect(() => {
    const handleShortcut = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.altKey && e.key.toLowerCase() === "p") { e.preventDefault(); document.getElementById("product-search")?.focus(); }
      if (e.altKey && e.key.toLowerCase() === "n") { e.preventDefault(); handleNewOrder(); }
      if (e.key === "F2") { e.preventDefault(); saveMutation.mutate(); }
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  const handleNewOrder = () => {
    if (userPermissions && !userPermissions.can_create_sale) {
      toast({ title: t("common.unauthorized"), variant: "destructive" });
      return;
    }
    resetForm();
    setDialogOpen(true);
  };

  const resetForm = () => {
    setEditingOrder(null);
    setFormData({
      title: `Venda #${Math.floor(Date.now() / 1000).toString().slice(-6)}`,
      description: "",
      status: "open",
      priority: "medium",
      due_date: new Date().toISOString().split('T')[0],
      notes: "",
      equipment: "",
      defect_reported: "",
      checklist: [],
    });
    setItems([]);
    setPayments([]);
    setDiscount(0);
    setSelectedContactId(null);
  };

  const addItem = (product?: any) => {
    if (product) {
      setItems(prev => {
        const existing = prev.find(i => i.product_id === product.id);
        if (existing) {
          return prev.map(i => i.product_id === product.id ? { ...i, quantity: i.quantity + 1 } : i);
        }
        return [...prev, { description: product.name, quantity: 1, unit_price: Number(product.unit_price) || 0, product_id: product.id }];
      });
    } else {
      setItems([...items, { description: "", quantity: 1, unit_price: 0 }]);
    }
  };

  const updateItem = (index: number, field: keyof ServiceOrderItem, value: any) => {
    if (field === "unit_price" && userPermissions && !userPermissions.can_change_price) return;
    const newItems = [...items];
    (newItems[index] as any)[field] = value;
    setItems(newItems);
  };

  const removeItem = (index: number) => setItems(items.filter((_, i) => i !== index));

  const addPayment = (method: string) => {
    const total = items.reduce((sum, i) => sum + (i.quantity * i.unit_price), 0) - discount;
    const paid = payments.reduce((sum, p) => sum + p.amount, 0);
    const remaining = Math.max(0, total - paid);
    if (remaining <= 0) return;
    setPayments([...payments, { method, amount: remaining, installments: 1 }]);
  };

  const updatePayment = (index: number, field: keyof PaymentSplit, value: any) => {
    const newPayments = [...payments];
    (newPayments[index] as any)[field] = value;
    setPayments(newPayments);
  };

  const removePayment = (index: number) => setPayments(payments.filter((_, i) => i !== index));

  const subtotal = items.reduce((sum, i) => sum + (i.quantity * i.unit_price), 0);
  const total = Math.max(0, subtotal - discount);
  const totalPaid = payments.reduce((sum, p) => sum + p.amount, 0);
  const remaining = Math.max(0, total - totalPaid);
  const paymentStatus = totalPaid >= total ? "paid" : totalPaid > 0 ? "partially_paid" : "pending";

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!tenantId) throw new Error("Missing tenant");
      
      const orderData = {
        tenant_id: tenantId,
        title: formData.title || "Nova Venda",
        description: formData.description,
        status: formData.status,
        priority: formData.priority,
        due_date: formData.due_date,
        notes: formData.notes,
        equipment: formData.equipment,
        defect_reported: formData.defect_reported,
        checklist: JSON.stringify(formData.checklist),
        contact_id: selectedContactId,
        total_value: total,
        discount_value: discount,
        payment_status: paymentStatus,
        payment_details: JSON.stringify(payments),
        payment_method: payments.length === 1 ? payments[0].method : (payments.length > 1 ? "split" : null),
        installments: payments.length === 1 ? payments[0].installments : 1,
      };

      let orderId;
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

      if (items.length > 0) {
        const { error } = await supabase.from("service_order_items").insert(items.map(i => ({
          service_order_id: orderId,
          description: i.description,
          quantity: i.quantity,
          unit_price: i.unit_price,
          product_id: i.product_id,
          total: i.quantity * i.unit_price
        })));
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast({ title: t("common.success"), description: t("serviceOrders.savedSuccess") });
      setDialogOpen(false);
      queryClient.invalidateQueries({ queryKey: ["service_orders"] });
    },
    onError: (err: any) => toast({ title: t("common.error"), description: err.message, variant: "destructive" }),
  });

  const filteredProducts = products.filter((p: any) => 
    !productSearch || 
    p.name.toLowerCase().includes(productSearch.toLowerCase()) || 
    p.sku?.toLowerCase().includes(productSearch.toLowerCase())
  );

  return (
    <AppLayout>
      <div className="h-[calc(100vh-4rem)] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-4 border-b bg-card">
          <div className="flex items-center gap-4">
            <h1 className="text-xl font-bold flex items-center gap-2">
              <ClipboardList className="h-6 w-6 text-primary" /> {t("serviceOrders.title")}
            </h1>
            <div className="flex gap-2">
              <Button size="sm" onClick={handleNewOrder} className="gap-2">
                <Plus className="h-4 w-4" /> {t("serviceOrders.newOrder")}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setPermissionsOpen(true)} className="gap-2">
                <Settings className="h-4 w-4" /> {t("serviceOrders.pdvPermissions")}
              </Button>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Search className="h-4 w-4 text-muted-foreground" />
            <Input 
              placeholder={t("serviceOrders.searchPlaceholder")} 
              value={search} 
              onChange={(e) => setSearch(e.target.value)} 
              className="w-64"
            />
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 p-4 overflow-hidden">
          {isLoading ? (
            <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin" /></div>
          ) : orders.length === 0 ? (
            <Card className="h-full flex items-center justify-center">
              <div className="text-center space-y-4">
                <ClipboardList className="h-16 w-16 text-muted-foreground mx-auto" />
                <h3 className="text-lg font-medium">{t("serviceOrders.noOrders")}</h3>
                <Button onClick={handleNewOrder}>{t("serviceOrders.newOrder")}</Button>
              </div>
            </Card>
          ) : (
            <div className="grid gap-4 grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 auto-rows-max">
              {orders.filter((o: any) => !search || o.title.toLowerCase().includes(search.toLowerCase())).map((order: any) => (
                <Card key={order.id} className="cursor-pointer hover:border-primary transition-colors" onClick={() => {
                  setEditingOrder(order);
                  setFormData({
                    title: order.title,
                    description: order.description || "",
                    status: order.status,
                    priority: order.priority,
                    due_date: order.due_date?.split('T')[0] || "",
                    notes: order.notes || "",
                    equipment: order.equipment || "",
                    defect_reported: order.defect_reported || "",
                    checklist: order.checklist ? JSON.parse(order.checklist) : [],
                  });
                  setSelectedContactId(order.contact_id);
                  setDiscount(Number(order.discount_value) || 0);
                  setPayments(order.payment_details ? JSON.parse(order.payment_details) : []);
                  supabase.from("service_order_items").select("*").eq("service_order_id", order.id).then(({ data }) => {
                    setItems(data?.map((i: any) => ({
                      description: i.description,
                      quantity: i.quantity,
                      unit_price: i.unit_price,
                      product_id: i.product_id
                    })) || []);
                    setDialogOpen(true);
                  });
                }}>
                  <CardHeader className="p-4 pb-2">
                    <div className="flex justify-between items-start">
                      <Badge variant={statusMap[order.status]?.variant || "secondary"} className={statusMap[order.status]?.className}>{statusMap[order.status]?.label}</Badge>
                      <span className="text-xs text-muted-foreground font-mono">#{order.order_number}</span>
                    </div>
                    <CardTitle className="text-base truncate">{order.title}</CardTitle>
                  </CardHeader>
                  <CardContent className="p-4 pt-2 space-y-2">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <User className="h-3 w-3" /> {order.contacts?.name || "Sem cliente"}
                    </div>
                    <div className="flex justify-between items-center pt-2 border-t">
                      <span className="text-xs text-muted-foreground">{format(new Date(order.created_at), "dd/MM/yyyy")}</span>
                      <span className="font-bold">R$ {Number(order.total_value).toFixed(2)}</span>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Main PDV/OS Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-[95vw] w-full h-[95vh] md:h-[90vh] p-0 gap-0 overflow-hidden">
          <div className="flex flex-col md:flex-row h-full">
            {/* Left Panel: Catalog - hidden on mobile */}
            <div className="hidden md:flex w-full md:w-[25%] border-r flex-col bg-muted/10">
              <div className="p-4 border-b space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold flex items-center gap-2"><Box className="h-4 w-4" /> {t("serviceOrders.catalog")}</h3>
                  <Badge variant="outline" className="text-xs">Alt+P</Badge>
                </div>
                <div className="relative">
                  <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input 
                    id="product-search"
                    placeholder={t("serviceOrders.selectProduct")} 
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    className="pl-8"
                  />
                </div>
              </div>
              <ScrollArea className="flex-1 p-4">
                <div className="space-y-2">
                  {filteredProducts.map((product: any) => (
                    <div 
                      key={product.id} 
                      className="p-3 bg-card border rounded-lg hover:border-primary cursor-pointer transition-all flex items-start gap-3"
                      onClick={() => addItem(product)}
                    >
                      {product.image_url ? (
                        <img src={product.image_url} alt="" className="w-10 h-10 rounded object-cover" />
                      ) : (
                        <div className="w-10 h-10 rounded bg-muted flex items-center justify-center">
                          <Box className="h-5 w-5 text-muted-foreground" />
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="font-medium truncate">{product.name}</div>
                        <div className="flex justify-between text-xs text-muted-foreground mt-1">
                          <span>{product.sku}</span>
                          <span className="text-primary font-bold">R$ {Number(product.unit_price).toFixed(2)}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            </div>

            {/* Center Panel: Sale Items & OS Details */}
            <div className="flex-1 flex flex-col border-r">
              <div className="p-4 border-b flex justify-between items-center bg-card">
                <div>
                  <h2 className="font-bold text-lg">{formData.title}</h2>
                  <div className="text-sm text-muted-foreground flex gap-2 items-center">
                    <Badge variant={statusMap[formData.status]?.variant || "secondary"} className={statusMap[formData.status]?.className}>{statusMap[formData.status]?.label}</Badge>
                    <span>{format(new Date(), "dd/MM/yyyy HH:mm")}</span>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Select value={selectedContactId || ""} onValueChange={setSelectedContactId}>
                    <SelectTrigger className="w-[200px]"><SelectValue placeholder={t("serviceOrders.client")} /></SelectTrigger>
                    <SelectContent>
                      {contacts.map((c: any) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <Tabs defaultValue="items" className="flex-1 flex flex-col">
                <div className="px-4 pt-2">
                  <TabsList>
                    <TabsTrigger value="items"><ShoppingCart className="h-4 w-4 mr-2" /> {t("serviceOrders.items")}</TabsTrigger>
                    <TabsTrigger value="details"><ClipboardList className="h-4 w-4 mr-2" /> {t("serviceOrders.orderDetails")}</TabsTrigger>
                  </TabsList>
                </div>

                <TabsContent value="items" className="flex-1 flex flex-col p-0 m-0">
                  <ScrollArea className="flex-1 p-4">
                    <div className="space-y-2">
                      {items.map((item, idx) => (
                        <div key={idx} className="flex items-center gap-2 p-2 border rounded-md bg-card">
                          <Input value={item.description} onChange={(e) => updateItem(idx, "description", e.target.value)} className="flex-1" />
                          <div className="w-20">
                            <Input type="number" value={item.quantity} onChange={(e) => updateItem(idx, "quantity", Number(e.target.value))} min="1" />
                          </div>
                          <div className="w-24">
                            <Input type="number" value={item.unit_price} onChange={(e) => updateItem(idx, "unit_price", Number(e.target.value))} min="0" step="0.01" />
                          </div>
                          <div className="w-24 font-bold text-right">
                            R$ {(item.quantity * item.unit_price).toFixed(2)}
                          </div>
                          <Button size="icon" variant="ghost" className="text-destructive" onClick={() => removeItem(idx)}><Trash2 className="h-4 w-4" /></Button>
                        </div>
                      ))}
                      <Button variant="outline" className="w-full border-dashed" onClick={() => addItem()}><Plus className="h-4 w-4 mr-2" /> {t("serviceOrders.addManualItem")}</Button>
                    </div>
                  </ScrollArea>
                </TabsContent>

                <TabsContent value="details" className="flex-1 p-4 space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>{t("serviceOrders.equipment")}</Label>
                      <Input value={formData.equipment} onChange={(e) => setFormData({ ...formData, equipment: e.target.value })} placeholder="Ex: Notebook Dell G15" />
                    </div>
                    <div className="space-y-2">
                      <Label>{t("serviceOrders.defectReported")}</Label>
                      <Input value={formData.defect_reported} onChange={(e) => setFormData({ ...formData, defect_reported: e.target.value })} placeholder="Ex: Não liga, tela azul" />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label>{t("serviceOrders.technicalNotes")}</Label>
                    <Textarea value={formData.notes} onChange={(e) => setFormData({ ...formData, notes: e.target.value })} rows={5} />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>{t("serviceOrders.status")}</Label>
                      <Select value={formData.status} onValueChange={(v) => setFormData({ ...formData, status: v })}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {Object.entries(statusMap).map(([k, v]) => (
                            <SelectItem key={k} value={k}>{v.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-2">
                      <Label>{t("serviceOrders.priority")}</Label>
                      <Select value={formData.priority} onValueChange={(v) => setFormData({ ...formData, priority: v })}>
                        <SelectTrigger><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="low">{t("serviceOrders.priorityLow")}</SelectItem>
                          <SelectItem value="medium">{t("serviceOrders.priorityMedium")}</SelectItem>
                          <SelectItem value="high">{t("serviceOrders.priorityHigh")}</SelectItem>
                          <SelectItem value="urgent">{t("serviceOrders.priorityUrgent")}</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </TabsContent>
              </Tabs>
            </div>

            {/* Right Panel: Payment & Summary */}
            <div className="w-full md:w-[25%] flex flex-col bg-muted/10">
              <div className="p-4 border-b bg-card">
                <h3 className="font-semibold flex items-center gap-2"><DollarSign className="h-4 w-4" /> {t("serviceOrders.paymentMethod")}</h3>
              </div>
              <div className="flex-1 p-4 space-y-4 overflow-y-auto">
                <div className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <span>{t("serviceOrders.subtotal")}</span>
                    <span>R$ {subtotal.toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-sm">{t("serviceOrders.discount")}</span>
                    <Input 
                      type="number" 
                      className="w-24 h-8 text-right" 
                      value={discount} 
                      onChange={(e) => setDiscount(Number(e.target.value))} 
                      disabled={!userPermissions?.can_give_discount}
                    />
                  </div>
                  <div className="flex justify-between text-lg font-bold pt-2 border-t">
                    <span>{t("serviceOrders.total")}</span>
                    <span className="text-primary">R$ {total.toFixed(2)}</span>
                  </div>
                </div>

                <div className="space-y-3 pt-4 border-t">
                  <Label>{t("serviceOrders.splitPayment")}</Label>
                  {payments.map((p, idx) => (
                    <div key={idx} className="p-2 bg-card border rounded flex justify-between items-center">
                      <div>
                        <div className="text-sm font-medium">{paymentMethods.find(m => m.value === p.method)?.label}</div>
                        {p.installments && p.installments > 1 && <div className="text-xs text-muted-foreground">{p.installments}x</div>}
                      </div>
                      <div className="flex items-center gap-2">
                        <span>R$ {p.amount.toFixed(2)}</span>
                        <Button size="icon" variant="ghost" className="h-6 w-6" onClick={() => removePayment(idx)}><Trash2 className="h-3 w-3" /></Button>
                      </div>
                    </div>
                  ))}
                  
                  {remaining > 0 && (
                    <div className="space-y-2 p-2 border border-dashed rounded bg-background">
                      <div className="text-xs text-muted-foreground mb-1">{t("serviceOrders.remaining")}: R$ {remaining.toFixed(2)}</div>
                      <Select onValueChange={(v) => addPayment(v)}>
                        <SelectTrigger><SelectValue placeholder={t("serviceOrders.addPayment")} /></SelectTrigger>
                        <SelectContent>
                          {paymentMethods.map(m => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>
              </div>

              <div className="p-4 border-t bg-card space-y-2">
                <Button className="w-full h-12 text-lg" onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending || !formData.title}>
                  {saveMutation.isPending && <Loader2 className="mr-2 h-5 w-5 animate-spin" />}
                  {editingOrder ? t("serviceOrders.update") || "Atualizar" : t("serviceOrders.finalize")} (F2)
                </Button>
                {editingOrder && (
                  <div className="grid grid-cols-3 gap-2">
                    <Button variant="outline" size="sm" onClick={() => { setReceiptType("receipt"); setReceiptOpen(true); }}>{t("serviceOrders.printReceipt")}</Button>
                    <Button variant="outline" size="sm" onClick={() => { setReceiptType("cupom"); setReceiptOpen(true); }}>Cupom Fiscal</Button>
                    <Button variant="destructive" size="sm" onClick={async () => {
                      if (!userPermissions?.can_cancel_sale && !(userPermissions as any)?.is_admin) {
                        toast({ title: t("common.unauthorized"), variant: "destructive" });
                        return;
                      }
                      if (!confirm(t("serviceOrders.confirmDelete") || "Deseja realmente excluir esta OS?")) return;
                      try {
                        await supabase.from("service_order_items").delete().eq("service_order_id", editingOrder.id);
                        await supabase.from("service_orders").delete().eq("id", editingOrder.id);
                        toast({ title: t("common.success"), description: t("serviceOrders.deleted") || "OS excluída" });
                        setDialogOpen(false);
                        queryClient.invalidateQueries({ queryKey: ["service_orders"] });
                      } catch (err: any) {
                        toast({ title: t("common.error"), description: err.message, variant: "destructive" });
                      }
                    }}><Trash2 className="h-3 w-3 mr-1" /> {t("common.delete")}</Button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <PDVPermissionsDialog open={permissionsOpen} onOpenChange={setPermissionsOpen} tenantId={tenantId} />
      <ReceiptPrinter open={receiptOpen} onOpenChange={setReceiptOpen} order={receiptOrder || editingOrder} items={receiptItems.length ? receiptItems : items} tenant={tenant} fiscalConfig={fiscalConfig} type={receiptType} />
    </AppLayout>
  );
}