import { useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { useLanguage } from "@/hooks/useLanguage";
import { Plus, Search, Loader2, Package, Trash2, Upload, Download } from "lucide-react";
import { NFImportDialog } from "@/components/products/NFImportDialog";
export default function ProductCatalog() {
  const { toast } = useToast();
  const { t } = useLanguage();
  const { tenantId } = useTenantAccess();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [nfImportOpen, setNfImportOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<any>(null);
  const [formData, setFormData] = useState({
    name: "", description: "", sku: "", category: "", unit_price: "0", cost_price: "0", stock_quantity: "0", image_url: "", is_active: true,
    barcode: "", gtin: "", internal_code: "", product_type: "product", is_favorite: false,
    stock_min: "0", stock_location: "", batch: "", ncm: "", cfop: "", cst: "", cest: "", origin: "national", margin: "0",
  });

  const { data: products = [], isLoading } = useQuery({
    queryKey: ["products", tenantId, categoryFilter],
    queryFn: async () => {
      if (!tenantId) return [];
      let q = supabase.from("products").select("*").eq("tenant_id", tenantId).order("name");
      if (categoryFilter !== "all") q = q.eq("category", categoryFilter);
      const { data, error } = await q;
      if (error) throw error;
      return data || [];
    },
    enabled: !!tenantId,
  });

  const categories = [...new Set(products.map((p: any) => p.category).filter(Boolean))];

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!tenantId) throw new Error("Missing tenant");
      const data: any = {
        tenant_id: tenantId, name: formData.name, description: formData.description || null,
        sku: formData.sku || null, category: formData.category || null,
        unit_price: parseFloat(formData.unit_price) || 0, cost_price: parseFloat(formData.cost_price) || 0,
        stock_quantity: parseInt(formData.stock_quantity) || 0, image_url: formData.image_url || null, is_active: formData.is_active,
        barcode: formData.barcode || null, gtin: formData.gtin || null, internal_code: formData.internal_code || null,
        product_type: formData.product_type, is_favorite: formData.is_favorite,
        stock_min: parseInt(formData.stock_min) || 0, stock_location: formData.stock_location || null,
        batch: formData.batch || null, ncm: formData.ncm || null, cfop: formData.cfop || null,
        cst: formData.cst || null, cest: formData.cest || null, origin: formData.origin,
        margin: parseFloat(formData.margin) || 0,
      };
      if (editingProduct) {
        const { error } = await supabase.from("products").update(data).eq("id", editingProduct.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("products").insert(data);
        if (error) throw error;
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
      const { error } = await supabase.from("products").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["products"] });
      toast({ title: t("products.deleted") });
    },
  });

  const resetForm = () => {
    setDialogOpen(false); setEditingProduct(null);
    setFormData({ name: "", description: "", sku: "", category: "", unit_price: "0", cost_price: "0", stock_quantity: "0", image_url: "", is_active: true, barcode: "", gtin: "", internal_code: "", product_type: "product", is_favorite: false, stock_min: "0", stock_location: "", batch: "", ncm: "", cfop: "", cst: "", cest: "", origin: "national", margin: "0" });
  };

  const openEdit = (p: any) => {
    setEditingProduct(p);
    setFormData({
      name: p.name, description: p.description || "", sku: p.sku || "", category: p.category || "",
      unit_price: p.unit_price?.toString() || "0", cost_price: p.cost_price?.toString() || "0",
      stock_quantity: p.stock_quantity?.toString() || "0", image_url: p.image_url || "", is_active: p.is_active ?? true,
      barcode: p.barcode || "", gtin: p.gtin || "", internal_code: p.internal_code || "",
      product_type: p.product_type || "product", is_favorite: p.is_favorite ?? false,
      stock_min: p.stock_min?.toString() || "0", stock_location: p.stock_location || "",
      batch: p.batch || "", ncm: p.ncm || "", cfop: p.cfop || "",
      cst: p.cst || "", cest: p.cest || "", origin: p.origin || "national",
      margin: p.margin?.toString() || "0",
    });
    setDialogOpen(true);
  };

  const filtered = products.filter((p: any) => !search || p.name?.toLowerCase().includes(search.toLowerCase()) || p.sku?.toLowerCase().includes(search.toLowerCase()));

  return (
    <AppLayout>
      <div className="p-4 md:p-6 space-y-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2"><Package className="h-6 w-6 text-primary" /> {t("products.title")}</h1>
            <p className="text-muted-foreground text-sm">{t("products.subtitle")}</p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setNfImportOpen(true)}><Upload className="h-4 w-4 mr-2" /> Importar NF-e</Button>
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
                      {p.category && <Badge variant="outline" className="text-xs mt-1">{p.category}</Badge>}
                    </div>
                    <Badge variant={p.is_active ? "default" : "secondary"}>{p.is_active ? t("products.active") : t("products.inactive")}</Badge>
                  </div>
                  <div className="flex items-center justify-between mt-3">
                    <span className="text-lg font-bold text-primary">R$ {Number(p.unit_price || 0).toFixed(2)}</span>
                    <span className="text-xs text-muted-foreground">{t("products.stock")}: {p.stock_quantity || 0}</span>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}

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
                        <SelectItem value="product">Produto</SelectItem>
                        <SelectItem value="service">Serviço</SelectItem>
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
                </div>
              </TabsContent>

              <TabsContent value="stock" className="space-y-4">
                <div className="grid grid-cols-3 gap-4">
                  <div className="space-y-2"><Label>{t("products.stock")}</Label><Input type="number" value={formData.stock_quantity} onChange={(e) => setFormData({ ...formData, stock_quantity: e.target.value })} /></div>
                  <div className="space-y-2"><Label>Estoque Mínimo</Label><Input type="number" value={formData.stock_min} onChange={(e) => setFormData({ ...formData, stock_min: e.target.value })} /></div>
                  <div className="space-y-2"><Label>Localização</Label><Input value={formData.stock_location} onChange={(e) => setFormData({ ...formData, stock_location: e.target.value })} placeholder="Ex: Prateleira A3" /></div>
                </div>
                <div className="space-y-2"><Label>Lote</Label><Input value={formData.batch} onChange={(e) => setFormData({ ...formData, batch: e.target.value })} /></div>
              </TabsContent>

              <TabsContent value="fiscal" className="space-y-4">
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
                      <SelectItem value="national">Nacional</SelectItem>
                      <SelectItem value="imported">Importado</SelectItem>
                      <SelectItem value="national_imported_content">Nacional c/ conteúdo importado</SelectItem>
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
        {tenantId && <NFImportDialog open={nfImportOpen} onOpenChange={setNfImportOpen} tenantId={tenantId} onSuccess={() => queryClient.invalidateQueries({ queryKey: ["products"] })} />}
      </div>
    </AppLayout>
  );
}
