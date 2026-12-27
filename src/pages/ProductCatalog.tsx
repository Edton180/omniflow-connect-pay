import { semAcento } from "@/lib/utils";
import { usePrompt } from "@/components/common/usePrompt";
import { useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { brl } from "@/lib/rtc";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/db";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { useLanguage } from "@/hooks/useLanguage";
import { Plus, Search, Loader2, Package, Trash2, Upload, Download, Store, ArrowRightLeft, AlertTriangle, ClipboardCheck, ShoppingCart, Truck, Tag, Boxes, Layers, Bookmark, Undo2, MoreVertical, Factory, Percent, FileSpreadsheet } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { RtcCodePicker } from "@/components/fiscal/RtcCodePicker";
import { NFImportDialog } from "@/components/products/NFImportDialog";
import { StockDialog } from "@/components/products/StockDialog";
import { InventoryCountDialog } from "@/components/products/InventoryCountDialog";
import { RestockPanel } from "@/components/products/RestockPanel";
import { PurchaseOrdersPanel } from "@/components/products/PurchaseOrdersPanel";
import { LabelPrintDialog } from "@/components/products/LabelPrintDialog";
import { KitDialog } from "@/components/products/KitDialog";
import { VariationsDialog } from "@/components/products/VariationsDialog";
import { ReservationsPanel } from "@/components/products/ReservationsPanel";
import { SupplierReturnsPanel } from "@/components/products/SupplierReturnsPanel";
import { SheetImportDialog, type ImportKind } from "@/components/products/SheetImportDialog";
import { ProductionPanel } from "@/components/products/ProductionPanel";
import { RepricePanel, loadPricing, suggestedPrice } from "@/components/products/RepricePanel";
import { useAuth } from "@/hooks/useAuth";
export default function ProductCatalog() {
  const [perguntar, janela] = usePrompt();
  const { toast } = useToast();
  const { t } = useLanguage();
  const { tenantId } = useTenantAccess();
  const { hasRole } = useAuth();
  const isAdmin = hasRole("tenant_admin") || hasRole("super_admin");
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [stockProduct, setStockProduct] = useState<any>(null);
  const [nfImportOpen, setNfImportOpen] = useState(false);
  const [inventoryOpen, setInventoryOpen] = useState(false);
  const [labelsOpen, setLabelsOpen] = useState(false);
  const [labelProduct, setLabelProduct] = useState<any>(null);
  const [kitProduct, setKitProduct] = useState<any>(null);
  const [variationsProduct, setVariationsProduct] = useState<any>(null);
  const [editingProduct, setEditingProduct] = useState<any>(null);
  const [formData, setFormData] = useState({
    name: "", description: "", sku: "", category: "", unit_price: "0", cost_price: "0", stock_quantity: "0", image_url: "", is_active: true,
    barcode: "", gtin: "", internal_code: "", product_type: "product", is_favorite: false, kitchen: false, show_in_menu: false,
    stock_min: "0", stock_location: "", batch: "", ncm: "", cfop: "", cst: "", cest: "", origin: "0", margin: "0", cclass_trib: "", nbs: "", promo_price: "", promo_start: "", promo_end: "", wholesale_price: "", wholesale_min_qty: "", take_qty: "", pay_qty: "", commission_percent: "",
  });

  const { data: products = [], isLoading } = useQuery({
    queryKey: ["products", tenantId, categoryFilter],
    queryFn: async () => {
      if (!tenantId) return [];
      let q = db.from("products").select("*").eq("tenant_id", tenantId).order("name");
      if (categoryFilter !== "all") q = q.eq("category", categoryFilter);
      const { data, error } = await q;
      if (error) throw error;
      return data || [];
    },
    enabled: !!tenantId,
  });

  // Reservado, kits que dá para montar e lotes com saldo, por produto
  const { data: overview } = useQuery({
    queryKey: ["stock_overview", tenantId],
    queryFn: async () => {
      const { data, error } = await db.functions.invoke("pdv", { body: { action: "stock_overview", tenant_id: tenantId } });
      if (error) throw error;
      return data as { reserved: Record<string, number>; kits: Record<string, number | null>; batches: Record<string, number> };
    },
    enabled: !!tenantId,
  });
  const reserved = overview?.reserved || {};
  const variationCount = products.reduce((m: Record<string, number>, p: any) => { if (p.parent_id) m[p.parent_id] = (m[p.parent_id] || 0) + 1; return m; }, {});
  const refreshStock = () => { queryClient.invalidateQueries({ queryKey: ["products"] }); queryClient.invalidateQueries({ queryKey: ["stock_overview"] }); queryClient.invalidateQueries({ queryKey: ["store_inventory"] }); };

  const categories = [...new Set(products.map((p: any) => p.category).filter(Boolean))];
  const [activeTab, setActiveTab] = useState("products");
  const [sheetKind, setSheetKind] = useState<ImportKind | null>(null);
  const { data: pricing } = useQuery({ queryKey: ["pdv_pricing", tenantId], enabled: !!tenantId && dialogOpen, queryFn: () => loadPricing(tenantId!), staleTime: 60_000 });
  const [transferDialog, setTransferDialog] = useState(false);
  const [transferData, setTransferData] = useState({ product_id: "", from_store_id: "", to_store_id: "", quantity: "1" });

  const { data: stores = [] } = useQuery({
    queryKey: ["stores_inv", tenantId],
    queryFn: async () => {
      if (!tenantId) return [];
      const { data } = await db.from("stores").select("id, name").eq("tenant_id", tenantId).eq("is_active", true);
      return data || [];
    },
    enabled: !!tenantId,
  });

  const { data: storeInventory = [] } = useQuery({
    queryKey: ["store_inventory", tenantId],
    queryFn: async () => {
      if (!tenantId) return [];
      const ids = stores.map((s: any) => s.id);
      if (!ids.length) return [];
      const { data } = await db.from("store_inventory").select("*").in("store_id", ids);
      return data || [];
    },
    enabled: !!tenantId && stores.length > 0 && (activeTab === "inventory" || inventoryOpen),
  });

  const storeAction = async (body: Record<string, unknown>, ok: string) => {
    const { error } = await db.functions.invoke("pdv", { body: { tenant_id: tenantId, ...body } });
    if (error) return toast({ title: t("common.error"), description: error.message, variant: "destructive" });
    toast({ title: ok });
    queryClient.invalidateQueries({ queryKey: ["stores_inv"] });
    queryClient.invalidateQueries({ queryKey: ["stores"] });
  };

  const transferMutation = useMutation({
    mutationFn: async () => {
      const { error } = await db.functions.invoke("pdv", { body: { action: "transfer_stock", ...transferData, quantity: Number(transferData.quantity) } });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["store_inventory"] });
      setTransferData({ product_id: "", from_store_id: "", to_store_id: "", quantity: "1" });
      toast({ title: "Transferência realizada!" });
      setTransferDialog(false);
    },
    onError: (err: any) => toast({ title: t("common.error"), description: err.message, variant: "destructive" }),
  });

  // Campo vazio de promoção = sem promoção
  const num = (v: string) => (v.trim() === "" || !(Number(v) > 0) ? null : Number(v));

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!tenantId) throw new Error("Missing tenant");
      const data: any = {
        tenant_id: tenantId, name: formData.name, description: formData.description || null,
        sku: formData.sku || null, category: formData.category || null,
        unit_price: parseFloat(formData.unit_price) || 0, cost_price: parseFloat(formData.cost_price) || 0,
        stock_quantity: parseFloat(formData.stock_quantity) || 0, image_url: formData.image_url || null, is_active: formData.is_active,
        barcode: formData.barcode || null, gtin: formData.gtin || null, internal_code: formData.internal_code || null,
        product_type: formData.product_type, is_favorite: formData.is_favorite, kitchen: formData.kitchen, show_in_menu: formData.show_in_menu,
        stock_min: parseInt(formData.stock_min) || 0, stock_location: formData.stock_location || null,
        batch: formData.batch || null, ncm: formData.ncm || null, cfop: formData.cfop || null,
        cst: formData.cst || null, cest: formData.cest || null, origin: formData.origin,
        margin: parseFloat(formData.margin) || 0,
        cclass_trib: formData.cclass_trib || null, nbs: formData.product_type === "service" ? (formData.nbs || null) : null,
        promo_price: num(formData.promo_price), promo_start: formData.promo_start || null, promo_end: formData.promo_end || null,
        wholesale_price: num(formData.wholesale_price), wholesale_min_qty: num(formData.wholesale_min_qty),
        take_qty: num(formData.take_qty), pay_qty: num(formData.pay_qty),
        commission_percent: formData.commission_percent.trim() === "" ? null : Math.min(100, Math.max(0, Number(formData.commission_percent) || 0)),
      };
      // O saldo só muda por movimentação (entrada, venda, inventário...), para ficar no histórico
      const initialStock = data.stock_quantity;
      delete data.stock_quantity;
      if (editingProduct) {
        const { error } = await db.from("products").update(data).eq("id", editingProduct.id);
        if (error) throw error;
      } else {
        const { data: created, error } = await db.from("products").insert({ ...data, stock_quantity: 0 }).select("id").single();
        if (error) throw error;
        if (initialStock > 0 && data.product_type !== "service" && created?.id) {
          const { error: e2 } = await db.functions.invoke("pdv", { body: { action: "adjust_stock", product_id: created.id, type: "entry", quantity: initialStock, reason: "Saldo inicial" } });
          if (e2) throw new Error(e2.message);
        }
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["products"] });
      toast({ title: editingProduct ? t("products.updated") : t("products.created") });
      resetForm();
    },
    onError: (err: any) => toast({ title: t("common.error"), description: err.message, variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await db.from("products").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["products"] });
      toast({ title: t("products.deleted") });
    },
  });

  const resetForm = () => {
    setDialogOpen(false); setEditingProduct(null);
    setFormData({ name: "", description: "", sku: "", category: "", unit_price: "0", cost_price: "0", stock_quantity: "0", image_url: "", is_active: true, barcode: "", gtin: "", internal_code: "", product_type: "product", is_favorite: false, kitchen: false, show_in_menu: false, stock_min: "0", stock_location: "", batch: "", ncm: "", cfop: "", cst: "", cest: "", origin: "0", margin: "0", cclass_trib: "", nbs: "", promo_price: "", promo_start: "", promo_end: "", wholesale_price: "", wholesale_min_qty: "", take_qty: "", pay_qty: "", commission_percent: "" });
  };

  const openEdit = (p: any) => {
    setEditingProduct(p);
    setFormData({
      name: p.name, description: p.description || "", sku: p.sku || "", category: p.category || "",
      unit_price: p.unit_price?.toString() || "0", cost_price: p.cost_price?.toString() || "0",
      stock_quantity: p.stock_quantity?.toString() || "0", image_url: p.image_url || "", is_active: p.is_active ?? true,
      barcode: p.barcode || "", gtin: p.gtin || "", internal_code: p.internal_code || "",
      product_type: p.product_type || "product", is_favorite: p.is_favorite ?? false, kitchen: [true, 1, "1"].includes(p.kitchen), show_in_menu: [true, 1, "1"].includes(p.show_in_menu),
      stock_min: p.stock_min?.toString() || "0", stock_location: p.stock_location || "",
      batch: p.batch || "", ncm: p.ncm || "", cfop: p.cfop || "",
      cst: p.cst || "", cest: p.cest || "", origin: ({ national: "0", imported: "1", national_imported_content: "5" } as Record<string, string>)[p.origin] ?? (p.origin || "0"),
      margin: p.margin?.toString() || "0",
      cclass_trib: p.cclass_trib || "", nbs: p.nbs || "",
      promo_price: p.promo_price?.toString() ?? "", promo_start: p.promo_start?.slice(0, 10) ?? "", promo_end: p.promo_end?.slice(0, 10) ?? "",
      wholesale_price: p.wholesale_price?.toString() ?? "", wholesale_min_qty: p.wholesale_min_qty != null ? String(Number(p.wholesale_min_qty)) : "",
      take_qty: p.take_qty?.toString() ?? "", pay_qty: p.pay_qty?.toString() ?? "",
      commission_percent: p.commission_percent != null ? String(Number(p.commission_percent)) : "",
    });
    setDialogOpen(true);
  };

  const filtered = products.filter((p: any) => !search || semAcento(p.name).includes(semAcento(search)) || p.sku?.toLowerCase().includes(search.toLowerCase()));

  return (
    <AppLayout>
      {janela}
      {sheetKind && <SheetImportDialog kind={sheetKind} tenantId={tenantId} open onOpenChange={(o) => !o && setSheetKind(null)}
        onDone={refreshStock} />}
      <div className="p-4 md:p-6 space-y-6">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="shrink-0">
            <h1 className="text-2xl font-bold flex items-center gap-2 whitespace-nowrap"><Package className="h-6 w-6 text-primary" /> {t("products.title")}</h1>
            <p className="text-muted-foreground text-sm">{t("products.subtitle")}</p>
          </div>
          <div className="flex flex-wrap gap-2 xl:justify-end">
            <Button variant="outline" onClick={() => setNfImportOpen(true)}><Upload className="h-4 w-4 mr-2" /> Entrada de nota (XML)</Button>
            {isAdmin && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild><Button variant="outline"><FileSpreadsheet className="h-4 w-4 mr-2" /> Planilha</Button></DropdownMenuTrigger>
                <DropdownMenuContent>
                  <DropdownMenuItem onClick={() => setSheetKind("products")}>Importar produtos</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setSheetKind("stock")}>Importar saldo de estoque</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            <Button variant="outline" onClick={() => setInventoryOpen(true)}><ClipboardCheck className="h-4 w-4 mr-2" /> Inventário</Button>
            <Button variant="outline" onClick={() => { setLabelProduct(null); setLabelsOpen(true); }}><Tag className="h-4 w-4 mr-2" /> Etiquetas</Button>
            <Button variant="outline" onClick={() => {
              const header = "Nome,SKU,Categoria,Preço Venda,Preço Custo,Estoque,Barcode,NCM,CFOP,Ativo\n";
              const rows = products.map((p: any) => `"${p.name}",${p.sku || ""},${p.category || ""},${p.unit_price},${p.cost_price || 0},${p.stock_quantity || 0},${p.barcode || ""},${p.ncm || ""},${p.cfop || ""},${p.is_active}`).join("\n");
              const blob = new Blob([header + rows], { type: "text/csv" });
              const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "produtos.csv"; a.click();
            }}><Download className="h-4 w-4 mr-2" /> Exportar</Button>
            <Button onClick={() => { resetForm(); setDialogOpen(true); }}><Plus className="h-4 w-4 mr-2" /> {t("products.newProduct")}</Button>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input placeholder={t("products.searchPlaceholder")} value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
          </div>
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="w-[180px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("products.allCategories")}</SelectItem>
              {categories.map((c: string) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="h-auto w-full flex-wrap justify-start">
            <TabsTrigger value="products"><Package className="h-4 w-4 mr-1" /> Produtos</TabsTrigger>
            <TabsTrigger value="stores"><Store className="h-4 w-4 mr-1" /> Lojas</TabsTrigger>
            <TabsTrigger value="restock"><ShoppingCart className="h-4 w-4 mr-1" /> Repor e validade</TabsTrigger>
            <TabsTrigger value="purchases"><Truck className="h-4 w-4 mr-1" /> Pedidos de compra</TabsTrigger>
            <TabsTrigger value="reservations"><Bookmark className="h-4 w-4 mr-1" /> Reservas</TabsTrigger>
            <TabsTrigger value="returns"><Undo2 className="h-4 w-4 mr-1" /> Devolução de compra</TabsTrigger>
            <TabsTrigger value="production"><Factory className="h-4 w-4 mr-1" /> Produção</TabsTrigger>
            {isAdmin && <TabsTrigger value="reprice"><Percent className="h-4 w-4 mr-1" /> Preços</TabsTrigger>}
            {stores.length > 0 && <TabsTrigger value="inventory"><ArrowRightLeft className="h-4 w-4 mr-1" /> Estoque por Loja</TabsTrigger>}
          </TabsList>

          <TabsContent value="products" className="mt-4">
            {isLoading ? (
              <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin" /></div>
            ) : filtered.length === 0 ? (
              <Card><CardContent className="p-12 text-center text-muted-foreground">{t("products.noProducts")}</CardContent></Card>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {filtered.map((p: any) => (
                  <Card key={p.id} className="cursor-pointer hover:shadow-md transition-shadow" onClick={() => openEdit(p)}>
                    <CardContent className="p-4">
                      {p.image_url && <img src={p.image_url} alt={p.name} className="w-full h-32 object-cover rounded-lg mb-3" />}
                      <div className="flex items-start justify-between">
                        <div>
                          <h3 className="font-semibold">{p.name}</h3>
                          {p.sku && <p className="text-xs text-muted-foreground">SKU: {p.sku}</p>}
                          <div className="flex flex-wrap gap-1 mt-1">
                            {p.category && <Badge variant="outline" className="text-xs">{p.category}</Badge>}
                            {p.product_type === "kit" && <Badge variant="secondary" className="text-xs gap-1"><Boxes className="h-3 w-3" />Kit</Badge>}
                            {p.product_type === "variable" && <Badge variant="secondary" className="text-xs gap-1"><Layers className="h-3 w-3" />{variationCount[p.id] || 0} variações</Badge>}
                            {p.parent_id && p.variation && <Badge variant="outline" className="text-xs">{Object.values(typeof p.variation === "string" ? JSON.parse(p.variation) : p.variation).join(" / ")}</Badge>}
                            {(overview?.batches?.[p.id] || 0) > 0 && <Badge variant="outline" className="text-xs">{overview?.batches[p.id]} lote(s)</Badge>}
                          </div>
                        </div>
                        <Badge variant={p.is_active ? "default" : "secondary"}>{p.is_active ? t("products.active") : t("products.inactive")}</Badge>
                      </div>
                      <div className="flex items-center justify-between mt-3">
                        <span className="text-lg font-bold text-primary">{brl(Number(p.unit_price || 0))}</span>
                        <div className="flex items-center gap-1">
                          {p.product_type === "kit" ? (
                            <span className="text-xs text-muted-foreground">Dá para montar: {overview?.kits?.[p.id] ?? "—"}</span>
                          ) : p.product_type === "variable" ? (
                            <span className="text-xs text-muted-foreground">Estoque nas variações</span>
                          ) : (
                            <>
                              {p.stock_quantity <= (p.stock_min || 0) && <AlertTriangle className="h-3 w-3 text-orange-500" />}
                              <span className="text-xs text-muted-foreground" title={reserved[p.id] ? `${reserved[p.id]} reservado(s); disponível ${Number(p.stock_quantity || 0) - reserved[p.id]}` : undefined}>
                                {t("products.stock")}: {p.stock_quantity || 0}{reserved[p.id] ? ` · ${reserved[p.id]} reserv.` : ""}
                              </span>
                              {p.product_type !== "service" && <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" onClick={(e) => { e.stopPropagation(); setStockProduct(p); }}>Ajustar</Button>}
                            </>
                          )}
                          {p.product_type !== "service" && (
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                                <Button size="sm" variant="ghost" className="h-6 w-6 p-0" title="Mais opções"><MoreVertical className="h-3 w-3" /></Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
                                {p.product_type !== "variable" && <DropdownMenuItem onClick={() => { setLabelProduct(p); setLabelsOpen(true); }}><Tag className="h-4 w-4 mr-2" /> Etiquetas</DropdownMenuItem>}
                                {!p.parent_id && p.product_type !== "variable" && <DropdownMenuItem onClick={() => setKitProduct(p)}><Boxes className="h-4 w-4 mr-2" /> {p.product_type === "kit" ? "Composição do kit" : "Transformar em kit"}</DropdownMenuItem>}
                                {!p.parent_id && p.product_type !== "kit" && <DropdownMenuItem onClick={() => setVariationsProduct(p)}><Layers className="h-4 w-4 mr-2" /> Variações (tamanho, cor)</DropdownMenuItem>}
                                {!["kit", "variable"].includes(p.product_type) && <DropdownMenuItem onClick={() => setActiveTab("reservations")}><Bookmark className="h-4 w-4 mr-2" /> Reservas</DropdownMenuItem>}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          )}
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
            <StockDialog product={stockProduct} stores={stores} onClose={() => setStockProduct(null)} onSaved={refreshStock} />
            <KitDialog product={kitProduct} products={products} onClose={() => setKitProduct(null)} onSaved={refreshStock} />
            <VariationsDialog product={variationsProduct} onClose={() => setVariationsProduct(null)} onSaved={refreshStock} onEdit={(c) => { setVariationsProduct(null); openEdit(c); }} />
          </TabsContent>

          <TabsContent value="restock" className="mt-4">
            {activeTab === "restock" && <RestockPanel tenantId={tenantId} />}
          </TabsContent>

          <TabsContent value="purchases" className="mt-4">
            {activeTab === "purchases" && <PurchaseOrdersPanel tenantId={tenantId} products={products} stores={stores} />}
          </TabsContent>

          <TabsContent value="reservations" className="mt-4">
            {activeTab === "reservations" && <ReservationsPanel tenantId={tenantId} products={products} reserved={reserved} />}
          </TabsContent>

          <TabsContent value="returns" className="mt-4">
            {activeTab === "returns" && <SupplierReturnsPanel tenantId={tenantId} products={products} />}
          </TabsContent>

          <TabsContent value="production" className="mt-4">
            {activeTab === "production" && <ProductionPanel tenantId={tenantId} products={products} stores={stores} isAdmin={isAdmin} />}
          </TabsContent>

          {isAdmin && (
            <TabsContent value="reprice" className="mt-4">
              {activeTab === "reprice" && <RepricePanel tenantId={tenantId} products={products} />}
            </TabsContent>
          )}

          <TabsContent value="stores" className="mt-4 space-y-4">
            <div className="flex justify-end">
              <Button onClick={async () => { const name = await perguntar("Nome da loja", { placeholder: "Ex.: Loja Centro", confirmar: "Criar loja" }); if (name) storeAction({ action: "save_store", name }, "Loja criada!"); }}><Plus className="h-4 w-4 mr-2" /> Nova Loja</Button>
            </div>
            {stores.length === 0 ? (
              <Card><CardContent className="p-12 text-center text-muted-foreground">Nenhuma loja cadastrada. Crie uma para gerenciar estoque por local.</CardContent></Card>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {stores.map((s: any) => (
                  <Card key={s.id}>
                    <CardContent className="p-4 flex justify-between items-center">
                      <div>
                        <h3 className="font-semibold flex items-center gap-2"><Store className="h-4 w-4 text-primary" /> {s.name}</h3>
                      </div>
                      <div className="flex gap-1">
                        <Button variant="outline" size="sm" onClick={async () => {
                          const newName = await perguntar("Novo nome da loja", { inicial: s.name, confirmar: "Salvar" });
                          if (newName) storeAction({ action: "save_store", id: s.id, name: newName }, "Loja atualizada!");
                        }}>Editar</Button>
                        <Button variant="destructive" size="sm" onClick={() => {
                          if (confirm("Excluir loja?")) storeAction({ action: "delete_store", id: s.id }, "Loja excluída.");
                        }}><Trash2 className="h-3 w-3" /></Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          {stores.length > 0 && (
            <TabsContent value="inventory" className="mt-4 space-y-4">
              <div className="flex justify-end">
                <Button variant="outline" onClick={() => setTransferDialog(true)}><ArrowRightLeft className="h-4 w-4 mr-2" /> Transferir entre Lojas</Button>
              </div>
              <Card>
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b bg-muted/50">
                          <th className="p-3 text-left">Produto</th>
                          <th className="p-3 text-left">SKU</th>
                          {stores.map((s: any) => <th key={s.id} className="p-3 text-center">{s.name}</th>)}
                          <th className="p-3 text-center" title="Estoque lançado sem loja definida">Sem loja</th>
                          <th className="p-3 text-center">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {products.map((p: any) => {
                          const inventoryByStore = stores.map((s: any) => {
                            const inv = storeInventory.find((si: any) => si.product_id === p.id && si.store_id === s.id);
                            return { storeId: s.id, qty: Number(inv?.quantity || 0), minQty: Number(inv?.min_quantity || 0) };
                          });
                          const totalQty = Number(p.stock_quantity || 0);
                          const unassigned = totalQty - inventoryByStore.reduce((s, i) => s + i.qty, 0);
                          return (
                            <tr key={p.id} className="border-b hover:bg-muted/30">
                              <td className="p-3 font-medium">{p.name}</td>
                              <td className="p-3 text-muted-foreground">{p.sku || "—"}</td>
                              {inventoryByStore.map((inv, idx) => (
                                <td key={idx} className="p-3 text-center">
                                  <span className={inv.qty <= inv.minQty && inv.minQty > 0 ? "text-orange-600 dark:text-orange-400 font-bold" : ""}>{inv.qty}</span>
                                </td>
                              ))}
                              <td className="p-3 text-center text-muted-foreground">{unassigned}</td>
                              <td className="p-3 text-center font-bold">{totalQty}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          )}
        </Tabs>

        {/* Transfer Dialog */}
        <Dialog open={transferDialog} onOpenChange={setTransferDialog}>
          <DialogContent className="max-w-sm">
            <DialogHeader><DialogTitle>Transferência de Estoque</DialogTitle><DialogDescription>Mover produtos entre lojas</DialogDescription></DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Produto</Label>
                <Select value={transferData.product_id} onValueChange={(v) => setTransferData({ ...transferData, product_id: v })}>
                  <SelectTrigger><SelectValue placeholder="Selecionar produto" /></SelectTrigger>
                  <SelectContent>{products.map((p: any) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>De (Loja Origem)</Label>
                <Select value={transferData.from_store_id} onValueChange={(v) => setTransferData({ ...transferData, from_store_id: v })}>
                  <SelectTrigger><SelectValue placeholder="Origem" /></SelectTrigger>
                  <SelectContent>{stores.map((s: any) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Para (Loja Destino)</Label>
                <Select value={transferData.to_store_id} onValueChange={(v) => setTransferData({ ...transferData, to_store_id: v })}>
                  <SelectTrigger><SelectValue placeholder="Destino" /></SelectTrigger>
                  <SelectContent>{stores.filter((s: any) => s.id !== transferData.from_store_id).map((s: any) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Quantidade</Label>
                <Input type="number" min="1" value={transferData.quantity} onChange={(e) => setTransferData({ ...transferData, quantity: e.target.value })} />
              </div>
              <Button className="w-full" onClick={() => transferMutation.mutate()} disabled={transferMutation.isPending || !transferData.product_id || !transferData.from_store_id || !transferData.to_store_id}>
                {transferMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />} Transferir
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{editingProduct ? t("products.editProduct") : t("products.newProduct")}</DialogTitle>
              <DialogDescription>{t("products.productDetails")}</DialogDescription>
            </DialogHeader>
            <Tabs defaultValue="basic" className="space-y-4">
              <TabsList className="grid grid-cols-4 w-full">
                <TabsTrigger value="basic">Identificação</TabsTrigger>
                <TabsTrigger value="stock">Estoque</TabsTrigger>
                <TabsTrigger value="fiscal">Fiscal</TabsTrigger>
                <TabsTrigger value="pricing">Financeiro</TabsTrigger>
              </TabsList>

              <TabsContent value="basic" className="space-y-4">
                <div className="space-y-2"><Label>{t("products.name")} *</Label><Input value={formData.name} onChange={(e) => setFormData({ ...formData, name: e.target.value })} /></div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2"><Label>SKU</Label><Input value={formData.sku} onChange={(e) => setFormData({ ...formData, sku: e.target.value })} /></div>
                  <div className="space-y-2"><Label>Código Interno</Label><Input value={formData.internal_code} onChange={(e) => setFormData({ ...formData, internal_code: e.target.value })} /></div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2"><Label>Código de Barras (EAN)</Label><Input value={formData.barcode} onChange={(e) => setFormData({ ...formData, barcode: e.target.value })} /></div>
                  <div className="space-y-2"><Label>GTIN</Label><Input value={formData.gtin} onChange={(e) => setFormData({ ...formData, gtin: e.target.value })} /></div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2"><Label>{t("products.category")}</Label><Input value={formData.category} onChange={(e) => setFormData({ ...formData, category: e.target.value })} /></div>
                  <div className="space-y-2">
                    <Label>Tipo</Label>
                    <Select value={formData.product_type} onValueChange={(v) => setFormData({ ...formData, product_type: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="product" disabled={["kit", "variable"].includes(formData.product_type)}>Produto</SelectItem>
                        <SelectItem value="service" disabled={["kit", "variable"].includes(formData.product_type)}>Serviço</SelectItem>
                        {formData.product_type === "kit" && <SelectItem value="kit">Kit (composição)</SelectItem>}
                        {formData.product_type === "variable" && <SelectItem value="variable">Com variações</SelectItem>}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="space-y-2"><Label>{t("products.image")} (URL)</Label><Input value={formData.image_url} onChange={(e) => setFormData({ ...formData, image_url: e.target.value })} placeholder="https://..." /></div>
                <div className="space-y-2"><Label>{t("products.description")}</Label><Textarea value={formData.description} onChange={(e) => setFormData({ ...formData, description: e.target.value })} rows={2} /></div>
                <div className="flex items-center gap-4">
                  <div className="flex items-center gap-2">
                    <Switch checked={formData.is_active} onCheckedChange={(v) => setFormData({ ...formData, is_active: v })} />
                    <Label>{formData.is_active ? t("products.active") : t("products.inactive")}</Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <Switch checked={formData.is_favorite} onCheckedChange={(v) => setFormData({ ...formData, is_favorite: v })} />
                    <Label>⭐ Favorito</Label>
                  </div>
                  <div className="flex items-center gap-2" title="Nas mesas e comandas, o pedido aparece na tela da cozinha">
                    <Switch checked={formData.kitchen} onCheckedChange={(v) => setFormData({ ...formData, kitchen: v })} />
                    <Label>🍳 Vai para a cozinha</Label>
                  </div>
                  <div className="flex items-center gap-2" title="Aparece no cardápio digital que o cliente abre pelo QR Code da mesa">
                    <Switch checked={formData.show_in_menu} onCheckedChange={(v) => setFormData({ ...formData, show_in_menu: v })} />
                    <Label>📱 Mostrar no cardápio digital</Label>
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="stock" className="space-y-4">
                <div className="grid grid-cols-3 gap-4">
                  <div className="space-y-2"><Label>{editingProduct ? t("products.stock") : "Saldo inicial"}</Label>{editingProduct && ["kit", "variable"].includes(editingProduct.product_type)
                    ? <p className="text-sm text-muted-foreground pt-2">{editingProduct.product_type === "kit" ? "Vem dos componentes" : "Fica em cada variação"}</p>
                    : editingProduct
                    ? <Button type="button" variant="outline" className="w-full justify-between" onClick={() => { setStockProduct(editingProduct); setDialogOpen(false); }}>{Number(editingProduct.stock_quantity || 0)} <span className="text-xs text-primary">Movimentar</span></Button>
                    : <Input type="number" min="0" step="0.001" value={formData.stock_quantity} onChange={(e) => setFormData({ ...formData, stock_quantity: e.target.value })} />}</div>
                  <div className="space-y-2"><Label>Estoque Mínimo</Label><Input type="number" value={formData.stock_min} onChange={(e) => setFormData({ ...formData, stock_min: e.target.value })} /></div>
                  <div className="space-y-2"><Label>Localização</Label><Input value={formData.stock_location} onChange={(e) => setFormData({ ...formData, stock_location: e.target.value })} placeholder="Ex: Prateleira A3" /></div>
                </div>
                <div className="space-y-2"><Label>Lote</Label><Input value={formData.batch} onChange={(e) => setFormData({ ...formData, batch: e.target.value })} /></div>
              </TabsContent>

              <TabsContent value="fiscal" className="space-y-4">
                <div className="rounded-md border p-3 space-y-3">
                  <div>
                    <p className="text-sm font-medium">Reforma tributária (CBS e IBS)</p>
                    <p className="text-xs text-muted-foreground">Classificação tributária usada no cálculo da CBS e do IBS. O CST são os 3 primeiros números. A busca usa as tabelas oficiais da Receita.</p>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2"><Label>Classificação tributária (cClassTrib)</Label><RtcCodePicker kind="classifications" value={formData.cclass_trib} onChange={(v) => setFormData({ ...formData, cclass_trib: v })} placeholder="Ex.: 000001" /></div>
                    {formData.product_type === "service" && <div className="space-y-2"><Label>NBS (serviço)</Label><RtcCodePicker kind="nbs" value={formData.nbs} onChange={(v) => setFormData({ ...formData, nbs: v })} placeholder="9 números" /></div>}
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2"><Label>NCM</Label><Input value={formData.ncm} onChange={(e) => setFormData({ ...formData, ncm: e.target.value })} placeholder="0000.00.00" /></div>
                  <div className="space-y-2"><Label>CFOP</Label><Input value={formData.cfop} onChange={(e) => setFormData({ ...formData, cfop: e.target.value })} placeholder="5102" /></div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2"><Label>CST</Label><Input value={formData.cst} onChange={(e) => setFormData({ ...formData, cst: e.target.value })} /></div>
                  <div className="space-y-2"><Label>CEST</Label><Input value={formData.cest} onChange={(e) => setFormData({ ...formData, cest: e.target.value })} /></div>
                </div>
                <div className="space-y-2">
                  <Label>Origem</Label>
                  <Select value={formData.origin} onValueChange={(v) => setFormData({ ...formData, origin: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="0">0 - Nacional</SelectItem>
                      <SelectItem value="1">1 - Estrangeira, importação direta</SelectItem>
                      <SelectItem value="2">2 - Estrangeira, adquirida no mercado interno</SelectItem>
                      <SelectItem value="3">3 - Nacional, conteúdo importado de 40% a 70%</SelectItem>
                      <SelectItem value="4">4 - Nacional, processos produtivos básicos</SelectItem>
                      <SelectItem value="5">5 - Nacional, conteúdo importado até 40%</SelectItem>
                      <SelectItem value="6">6 - Estrangeira, importação direta sem similar</SelectItem>
                      <SelectItem value="7">7 - Estrangeira, mercado interno sem similar</SelectItem>
                      <SelectItem value="8">8 - Nacional, conteúdo importado acima de 70%</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </TabsContent>

              <TabsContent value="pricing" className="space-y-4">
                <div className="grid grid-cols-3 gap-4">
                  <div className="space-y-2"><Label>{t("products.costPrice")}</Label><Input type="number" step="0.01" value={formData.cost_price} onChange={(e) => setFormData({ ...formData, cost_price: e.target.value })} /></div>
                  <div className="space-y-2"><Label>{t("products.unitPrice")}</Label><Input type="number" step="0.01" value={formData.unit_price} onChange={(e) => setFormData({ ...formData, unit_price: e.target.value })} /></div>
                  <div className="space-y-2"><Label>Margem (%)</Label><Input type="number" step="0.01" value={formData.margin} onChange={(e) => setFormData({ ...formData, margin: e.target.value })} /></div>
                </div>
                {parseFloat(formData.cost_price) > 0 && parseFloat(formData.unit_price) > 0 && (
                  <div className="p-3 bg-muted rounded-lg text-sm">
                    <strong>Margem calculada:</strong> {(((parseFloat(formData.unit_price) - parseFloat(formData.cost_price)) / parseFloat(formData.cost_price)) * 100).toFixed(1)}%
                  </div>
                )}
                {pricing && parseFloat(formData.cost_price) > 0 && suggestedPrice(parseFloat(formData.cost_price), pricing) > 0 && (
                  <div className="p-3 rounded-lg border text-sm flex flex-wrap items-center gap-2">
                    <span><strong>Preço sugerido:</strong> {brl(suggestedPrice(parseFloat(formData.cost_price), pricing))}</span>
                    <span className="text-xs text-muted-foreground">pela formação de preço da empresa (aba Preços)</span>
                    <Button type="button" size="sm" variant="outline" className="ml-auto" onClick={() => setFormData({ ...formData, unit_price: suggestedPrice(parseFloat(formData.cost_price), pricing).toFixed(2) })}>Usar este preço</Button>
                  </div>
                )}
                <div className="rounded-md border p-3 space-y-3">
                  <div>
                    <p className="text-sm font-medium">Promoções no PDV</p>
                    <p className="text-xs text-muted-foreground">O caixa usa o menor preço sozinho. Deixe vazio o que não usar. As datas valem para a oferta e para o leve X pague Y; sem datas, vale sempre.</p>
                  </div>
                  <div className="grid grid-cols-3 gap-4">
                    <div className="space-y-2"><Label>Preço de oferta</Label><Input type="number" step="0.01" min="0" value={formData.promo_price} onChange={(e) => setFormData({ ...formData, promo_price: e.target.value })} placeholder="R$" /></div>
                    <div className="space-y-2"><Label>Oferta de</Label><Input type="date" value={formData.promo_start} onChange={(e) => setFormData({ ...formData, promo_start: e.target.value })} /></div>
                    <div className="space-y-2"><Label>até</Label><Input type="date" value={formData.promo_end} onChange={(e) => setFormData({ ...formData, promo_end: e.target.value })} /></div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2"><Label>Preço de atacado</Label><Input type="number" step="0.01" min="0" value={formData.wholesale_price} onChange={(e) => setFormData({ ...formData, wholesale_price: e.target.value })} placeholder="R$" /></div>
                    <div className="space-y-2"><Label>A partir de (quantidade)</Label><Input type="number" step="1" min="0" value={formData.wholesale_min_qty} onChange={(e) => setFormData({ ...formData, wholesale_min_qty: e.target.value })} placeholder="Ex.: 12" /></div>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2"><Label>Leve (quantidade)</Label><Input type="number" step="1" min="0" value={formData.take_qty} onChange={(e) => setFormData({ ...formData, take_qty: e.target.value })} placeholder="Ex.: 3" /></div>
                    <div className="space-y-2"><Label>Pague (quantidade)</Label><Input type="number" step="1" min="0" value={formData.pay_qty} onChange={(e) => setFormData({ ...formData, pay_qty: e.target.value })} placeholder="Ex.: 2" /></div>
                  </div>
                  <div className="space-y-2">
                    <Label>Comissão do vendedor neste produto (%)</Label>
                    <Input type="number" step="0.01" min="0" max="100" value={formData.commission_percent} onChange={(e) => setFormData({ ...formData, commission_percent: e.target.value })} placeholder="Vazio = comissão do vendedor" />
                    <p className="text-xs text-muted-foreground">Entra no Relatório de vendas no lugar da comissão do vendedor para este produto.</p>
                  </div>
                </div>
              </TabsContent>
            </Tabs>

            <div className="flex justify-between pt-4 border-t">
              <div>
                {editingProduct && (
                  <Button variant="destructive" size="sm" onClick={(e) => { e.preventDefault(); deleteMutation.mutate(editingProduct.id); setDialogOpen(false); }}>
                    <Trash2 className="h-4 w-4 mr-1" /> {t("common.delete")}
                  </Button>
                )}
              </div>
              <div className="flex gap-2">
                <Button variant="outline" onClick={resetForm}>{t("products.cancel")}</Button>
                <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending || !formData.name.trim()}>
                  {saveMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  {editingProduct ? t("products.update") : t("products.create")}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
        {tenantId && <NFImportDialog open={nfImportOpen} onOpenChange={setNfImportOpen} tenantId={tenantId} products={products} stores={stores} onSuccess={() => { queryClient.invalidateQueries({ queryKey: ["products"] }); queryClient.invalidateQueries({ queryKey: ["store_inventory"] }); queryClient.invalidateQueries({ queryKey: ["restock_report"] }); }} />}
        <LabelPrintDialog open={labelsOpen} onOpenChange={setLabelsOpen} products={products} initial={labelProduct} />
        <InventoryCountDialog open={inventoryOpen} onOpenChange={setInventoryOpen} tenantId={tenantId} products={products} stores={stores} storeInventory={storeInventory}
          onSaved={() => { queryClient.invalidateQueries({ queryKey: ["products"] }); queryClient.invalidateQueries({ queryKey: ["store_inventory"] }); queryClient.invalidateQueries({ queryKey: ["restock_report"] }); }} />
      </div>
    </AppLayout>
  );
}
