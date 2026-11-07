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
import { db } from "@/lib/db";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useTenantAccess } from "@/hooks/useTenantAccess";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/hooks/useLanguage";
import { Plus, Search, ClipboardList, Loader2, Trash2, DollarSign, Calendar, User, Printer, Receipt, CreditCard, Wrench, ScanBarcode, Settings, Box, Star, AlertCircle, ShoppingCart, CheckSquare, Store, ArrowUpDown, ArrowDown, ArrowUp, Lock, Unlock, PieChart, X, History, Download, UserPlus, Edit } from "lucide-react";
import { format } from "date-fns";
import { Switch } from "@/components/ui/switch";
import { ReceiptPrinter } from "@/components/serviceOrders/ReceiptPrinter";
import { PDVPermissionsDialog } from "@/components/serviceOrders/PDVPermissionsDialog";
import { FiscalPanel } from "@/components/serviceOrders/FiscalPanel";
import { SaleCompletedDialog } from "@/components/serviceOrders/SaleCompletedDialog";
import { StoresTodayDialog } from "@/components/serviceOrders/StoresTodayDialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";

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
  first_due?: string;
}

const ON_ACCOUNT = ["carne", "boleto", "internal_credit"];

async function pdv<T = any>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.functions.invoke("pdv", { body });
  if (error) throw new Error(error.message);
  return data as T;
}

export default function ServiceOrders() {
  const { toast } = useToast();
  const { t } = useLanguage();
  const { tenantId } = useTenantAccess();
  const { user } = useAuth();
  const queryClient = useQueryClient();

  // State
  const [search, setSearch] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const [barcodeInput, setBarcodeInput] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [permissionsOpen, setPermissionsOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<any>(null);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [completedSale, setCompletedSale] = useState<any>(null);
  const [receiptType, setReceiptType] = useState<"receipt" | "cupom">("receipt");
  const [showMobileCatalog, setShowMobileCatalog] = useState(false);

  // Cash register state
  const [selectedStoreId, setSelectedStoreId] = useState<string>("");
  const [openCashDialog, setOpenCashDialog] = useState(false);
  const [closeCashDialog, setCloseCashDialog] = useState(false);
  const [movementDialog, setMovementDialog] = useState(false);
  const [movementType, setMovementType] = useState<"withdrawal" | "supplement">("withdrawal");
  const [movementAmount, setMovementAmount] = useState(0);
  const [movementReason, setMovementReason] = useState("");
  const [openingBalance, setOpeningBalance] = useState(0);
  const [closingBalanceReal, setClosingBalanceReal] = useState(0);
  const [showCashDashboard, setShowCashDashboard] = useState(false);

  // New states
  const [newContactDialog, setNewContactDialog] = useState(false);
  const [newContactData, setNewContactData] = useState({ name: "", phone: "", email: "", cpf_cnpj: "" });
  const [closedRegistersDialog, setClosedRegistersDialog] = useState(false);
  const [selectedClosedRegister, setSelectedClosedRegister] = useState<any>(null);
  const [cashReceived, setCashReceived] = useState(0);

  // PDV Form State
  const [formData, setFormData] = useState({
    title: "", description: "", status: "open", priority: "medium",
    due_date: new Date().toISOString().split('T')[0], notes: "",
    equipment: "", defect_reported: "", checklist: [] as string[],
  });
  const [items, setItems] = useState<ServiceOrderItem[]>([]);
  const [payments, setPayments] = useState<PaymentSplit[]>([]);
  const [selectedContactId, setSelectedContactId] = useState<string | null>(null);
  const [discount, setDiscount] = useState(0);
  const [assignedTo, setAssignedTo] = useState("");
  const [notifyCustomer, setNotifyCustomer] = useState(false);
  const [listView, setListView] = useState<"register" | "open_os">("register");
  const [storesTodayOpen, setStoresTodayOpen] = useState(false);
  const barcodeTimeout = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const paymentMethods = [
    { value: "pix_gateway", label: "PIX (Gateway)", icon: "💳" },
    { value: "pix_manual", label: "PIX (Manual)", icon: "📱" },
    { value: "credit_card", label: t("serviceOrders.creditCard") || "Cartão Crédito", icon: "💳" },
    { value: "debit_card", label: t("serviceOrders.debitCard") || "Cartão Débito", icon: "💳" },
    { value: "cash", label: t("serviceOrders.cash") || "Dinheiro", icon: "💵" },
    { value: "carne", label: "Carnê", icon: "📋" },
    { value: "boleto", label: "Boleto", icon: "📄" },
    { value: "transfer", label: t("serviceOrders.transfer") || "Transferência", icon: "🏦" },
    { value: "credit_installments", label: t("serviceOrders.creditInstallments") || "Crédito Parcelado", icon: "💳" },
    { value: "internal_credit", label: t("serviceOrders.internalCredit") || "Crédito Interno", icon: "🏷️" },
  ];

  const statusMap: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline"; className?: string }> = {
    open: { label: t("serviceOrders.statusOpen"), variant: "default" },
    in_progress: { label: t("serviceOrders.statusInProgress"), variant: "secondary" },
    awaiting_parts: { label: t("serviceOrders.awaitingParts") || "Aguardando Peça", variant: "outline", className: "text-orange-600 dark:text-orange-400 border-orange-600 dark:border-orange-400" },
    completed: { label: t("serviceOrders.statusCompleted"), variant: "outline", className: "text-green-600 dark:text-green-400 border-green-600 dark:border-green-400 bg-green-50 dark:bg-green-950" },
    delivered: { label: t("serviceOrders.delivered") || "Entregue", variant: "outline", className: "text-green-700 dark:text-green-300 border-green-700 dark:border-green-300 bg-green-100 dark:bg-green-900" },
    cancelled: { label: t("serviceOrders.statusCancelled"), variant: "destructive" },
  };

  // ========== QUERIES ==========
  const { data: userPermissions } = useQuery({
    queryKey: ["pdv_permissions", tenantId],
    queryFn: async () => {
      if (!tenantId) return null;
      const r = await pdv<{ permissions: Record<string, boolean> }>({ action: "permissions", tenant_id: tenantId });
      return r.permissions;
    },
    enabled: !!tenantId,
  });

  const { data: stores = [] } = useQuery({
    queryKey: ["stores", tenantId],
    queryFn: async () => {
      if (!tenantId) return [];
      const { data } = await db.from("stores").select("*").eq("tenant_id", tenantId).eq("is_active", true).order("name");
      return data || [];
    },
    enabled: !!tenantId,
  });

  useEffect(() => {
    if (stores.length > 0 && !selectedStoreId) setSelectedStoreId(stores[0].id);
  }, [stores, selectedStoreId]);

  const { data: currentCashRegister, refetch: refetchCash } = useQuery({
    queryKey: ["current_cash_register", selectedStoreId],
    queryFn: async () => {
      if (!selectedStoreId) return null;
      const { data } = await db.from("cash_registers").select("*").eq("store_id", selectedStoreId).eq("status", "open").order("opened_at", { ascending: false }).limit(1).maybeSingle();
      return data;
    },
    enabled: !!selectedStoreId,
  });

  const { data: cashMovements = [] } = useQuery({
    queryKey: ["cash_movements", currentCashRegister?.id],
    queryFn: async () => {
      if (!currentCashRegister) return [];
      const { data } = await db.from("cash_movements").select("*, profiles:created_by(full_name)").eq("cash_register_id", currentCashRegister.id).order("created_at", { ascending: false });
      return data || [];
    },
    enabled: !!currentCashRegister,
  });

  const { data: staff = [] } = useQuery({
    queryKey: ["pdv_staff", tenantId],
    queryFn: async () => {
      const { data } = await db.from("profiles").select("id, full_name").eq("tenant_id", tenantId!).order("full_name");
      return data || [];
    },
    enabled: !!tenantId,
  });

  const { data: cashSummary } = useQuery({
    queryKey: ["cash_summary", currentCashRegister?.id],
    queryFn: async () => (await pdv<{ summary: any }>({ action: "summary", register_id: currentCashRegister!.id })).summary,
    enabled: !!currentCashRegister,
  });

  const { data: orders = [], isLoading } = useQuery({
    queryKey: ["service_orders", tenantId, currentCashRegister?.id, listView],
    queryFn: async () => {
      if (!tenantId) return [];
      let query = db.from("service_orders").select("*, contacts(name, phone), profiles:created_by(full_name)").eq("tenant_id", tenantId).order("created_at", { ascending: false }).limit(listView === "open_os" ? 300 : 100);
      if (listView === "open_os") query = query.in("status", ["open", "in_progress", "awaiting_parts", "completed"]).neq("payment_status", "paid");
      else if (currentCashRegister) query = query.eq("cash_register_id", currentCashRegister.id);
      const { data, error } = await query;
      if (error) throw error;
      return data || [];
    },
    enabled: !!tenantId,
  });

  const { data: products = [] } = useQuery({
    queryKey: ["products_pdv", tenantId],
    queryFn: async () => {
      if (!tenantId) return [];
      const { data } = await db.from("products").select("*").eq("tenant_id", tenantId).eq("is_active", true).order("name");
      return data || [];
    },
    enabled: !!tenantId,
  });

  const { data: contacts = [], refetch: refetchContacts } = useQuery({
    queryKey: ["contacts_pdv", tenantId],
    queryFn: async () => {
      if (!tenantId) return [];
      const { data } = await db.from("contacts").select("id, name, phone, metadata").eq("tenant_id", tenantId).order("name").limit(200);
      return data || [];
    },
    enabled: !!tenantId,
  });

  const { data: fiscalConfig } = useQuery({
    queryKey: ["fiscal_config", tenantId],
    queryFn: async () => {
      if (!tenantId) return null;
      const { data } = await db.from("fiscal_config").select("*").eq("tenant_id", tenantId).maybeSingle();
      return data;
    },
    enabled: !!tenantId,
  });

  const { data: tenant } = useQuery({
    queryKey: ["tenant_pdv", tenantId],
    queryFn: async () => {
      if (!tenantId) return null;
      const { data } = await db.from("tenants").select("*").eq("id", tenantId).single();
      return data;
    },
    enabled: !!tenantId,
  });

  // All cash registers query (open + closed)
  const { data: allRegisters = [], refetch: refetchAllRegisters } = useQuery({
    queryKey: ["all_cash_registers", selectedStoreId],
    queryFn: async () => {
      if (!selectedStoreId) return [];
      const { data } = await db.from("cash_registers").select("*, opened_by_profile:profiles!cash_registers_opened_by_fkey(full_name), closed_by_profile:profiles!cash_registers_closed_by_fkey(full_name)").eq("store_id", selectedStoreId).order("opened_at", { ascending: false }).limit(50);
      return data || [];
    },
    enabled: !!selectedStoreId && closedRegistersDialog,
  });

  const closedRegisters = allRegisters.filter((r: any) => r.status === "closed");
  const openRegisters = allRegisters.filter((r: any) => r.status === "open");

  // Sales for selected closed register
  const { data: closedRegisterSales = [] } = useQuery({
    queryKey: ["closed_register_sales", selectedClosedRegister?.id],
    queryFn: async () => {
      if (!selectedClosedRegister) return [];
      const { data } = await db.from("service_orders").select("*, contacts(name), profiles:created_by(full_name)").eq("cash_register_id", selectedClosedRegister.id).order("created_at", { ascending: false });
      return data || [];
    },
    enabled: !!selectedClosedRegister,
  });

  // Delete cash register mutation
  const deleteCashRegisterMutation = useMutation({
    mutationFn: async (registerId: string) => {
      // Delete movements first
      await db.from("cash_movements").delete().eq("cash_register_id", registerId);
      // Unlink service orders
      await db.from("service_orders").update({ cash_register_id: null }).eq("cash_register_id", registerId);
      const { error } = await db.from("cash_registers").delete().eq("id", registerId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: t("common.success"), description: "Caixa excluído com sucesso!" });
      queryClient.invalidateQueries({ queryKey: ["all_cash_registers"] });
      refetchCash();
      setSelectedClosedRegister(null);
    },
    onError: (err: any) => toast({ title: t("common.error"), description: err.message, variant: "destructive" }),
  });

  // ========== CASH REGISTER MUTATIONS ==========
  const openCashMutation = useMutation({
    mutationFn: async () => {
      if (!tenantId || !selectedStoreId || !user) throw new Error("Missing data");
      await pdv({ action: "open_register", tenant_id: tenantId, store_id: selectedStoreId, opening_balance: openingBalance });
    },
    onSuccess: () => {
      toast({ title: t("common.success"), description: "Caixa aberto com sucesso!" });
      setOpenCashDialog(false);
      setOpeningBalance(0);
      refetchCash();
    },
    onError: (err: any) => toast({ title: t("common.error"), description: err.message, variant: "destructive" }),
  });

  const closeCashMutation = useMutation({
    mutationFn: async () => {
      if (!currentCashRegister || !user) throw new Error("No open register");
      await pdv({ action: "close_register", register_id: currentCashRegister.id, closing_balance: closingBalanceReal });
    },
    onSuccess: () => {
      toast({ title: t("common.success"), description: "Caixa fechado!" });
      setCloseCashDialog(false);
      setClosingBalanceReal(0);
      refetchCash();
      queryClient.invalidateQueries({ queryKey: ["service_orders"] });
    },
    onError: (err: any) => toast({ title: t("common.error"), description: err.message, variant: "destructive" }),
  });

  const movementMutation = useMutation({
    mutationFn: async () => {
      if (!currentCashRegister || !user) throw new Error("No open register");
      await pdv({ action: "movement", register_id: currentCashRegister.id, type: movementType, amount: movementAmount, reason: movementReason });
    },
    onSuccess: () => {
      toast({ title: t("common.success"), description: movementType === "withdrawal" ? "Sangria registrada" : "Suprimento registrado" });
      setMovementDialog(false);
      setMovementAmount(0);
      setMovementReason("");
      queryClient.invalidateQueries({ queryKey: ["cash_movements"] });
      queryClient.invalidateQueries({ queryKey: ["cash_summary"] });
    },
    onError: (err: any) => toast({ title: t("common.error"), description: err.message, variant: "destructive" }),
  });

  // New contact mutation
  const newContactMutation = useMutation({
    mutationFn: async () => {
      if (!tenantId || !newContactData.name) throw new Error("Nome é obrigatório");
      const { data, error } = await db.from("contacts").insert({
        tenant_id: tenantId,
        name: newContactData.name,
        phone: newContactData.phone || null,
        email: newContactData.email || null,
        metadata: newContactData.cpf_cnpj ? { cpf_cnpj: newContactData.cpf_cnpj } : {},
      }).select("id").single();
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      toast({ title: "Cliente cadastrado!", description: `${newContactData.name} adicionado com sucesso.` });
      setSelectedContactId(data.id);
      setNewContactDialog(false);
      setNewContactData({ name: "", phone: "", email: "", cpf_cnpj: "" });
      refetchContacts();
    },
    onError: (err: any) => toast({ title: t("common.error"), description: err.message, variant: "destructive" }),
  });

  // ========== BARCODE ==========
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!dialogOpen) return;
      if (e.key.length === 1) {
        setBarcodeInput(prev => prev + e.key);
        clearTimeout(barcodeTimeout.current);
        barcodeTimeout.current = setTimeout(() => {
          if (barcodeInput.length > 3) handleBarcodeScan(barcodeInput);
          setBarcodeInput("");
        }, 100);
      } else if (e.key === "Enter" && barcodeInput.length > 0) {
        handleBarcodeScan(barcodeInput);
        setBarcodeInput("");
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [barcodeInput, dialogOpen, products]);

  const handleBarcodeScan = (code: string) => {
    const product = products.find((p: any) => p.sku === code || p.barcode === code || p.gtin === code);
    if (product) { addItem(product); toast({ title: t("common.success"), description: `${product.name} adicionado!` }); }
    else toast({ title: t("common.error"), description: "Produto não encontrado", variant: "destructive" });
  };

  useEffect(() => {
    const handleShortcut = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.altKey && e.key.toLowerCase() === "p") { e.preventDefault(); document.getElementById("product-search")?.focus(); }
      if (e.altKey && e.key.toLowerCase() === "n") { e.preventDefault(); handleNewOrder("sale"); }
      if (e.key === "F2") { e.preventDefault(); saveMutation.mutate(); }
    };
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  // ========== FORM HELPERS ==========
  const handleNewOrder = (kind: "sale" | "os" = "sale") => {
    if (!currentCashRegister) {
      toast({ title: "Caixa fechado", description: "Abra o caixa antes de registrar vendas.", variant: "destructive" });
      return;
    }
    if (userPermissions && !userPermissions.can_create_sale) {
      toast({ title: "Sem permissão", description: "Você não tem permissão para criar vendas.", variant: "destructive" });
      return;
    }
    resetForm(kind);
    setDialogOpen(true);
  };

  const resetForm = (kind: "sale" | "os" = "sale") => {
    setEditingOrder(null);
    setAssignedTo(""); setNotifyCustomer(kind === "os");
    setFormData({
      title: kind === "os" ? "Ordem de serviço" : `Venda #${Math.floor(Date.now() / 1000).toString().slice(-6)}`,
      description: "", status: kind === "os" ? "open" : "completed", priority: "medium",
      due_date: new Date().toISOString().split('T')[0], notes: "",
      equipment: "", defect_reported: "", checklist: [],
    });
    setItems([]); setPayments([]); setDiscount(0); setSelectedContactId(null); setCashReceived(0);
  };

  const addItem = (product?: any) => {
    if (product) {
      setItems(prev => {
        const existing = prev.find(i => i.product_id === product.id);
        if (existing) return prev.map(i => i.product_id === product.id ? { ...i, quantity: i.quantity + 1 } : i);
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
    const remaining = Math.max(0, total - payments.reduce((s, p) => s + p.amount, 0));
    if (remaining <= 0) return;
    const installments = (method === "credit_card" || method === "credit_installments" || ON_ACCOUNT.includes(method)) ? 1 : undefined;
    const first_due = ON_ACCOUNT.includes(method) ? new Date(Date.now() + 30 * 86400000).toISOString().split("T")[0] : undefined;
    setPayments([...payments, { method, amount: remaining, installments, first_due }]);
  };

  const updatePayment = (index: number, field: string, value: any) => {
    setPayments(prev => prev.map((p, i) => i === index ? { ...p, [field]: value } : p));
  };

  const removePayment = (index: number) => setPayments(payments.filter((_, i) => i !== index));

  const subtotal = items.reduce((sum, i) => sum + (i.quantity * i.unit_price), 0);
  const total = Math.max(0, subtotal - discount);
  const totalPaid = payments.reduce((sum, p) => sum + p.amount, 0);
  const remaining = Math.max(0, total - totalPaid);
  const paymentStatus = totalPaid >= total ? "paid" : totalPaid > 0 ? "partially_paid" : "pending";

  // Cash change calculation
  const cashPayment = payments.find(p => p.method === "cash");
  const cashChange = cashPayment && cashReceived > 0 ? cashReceived - cashPayment.amount : 0;

  // ========== SAVE MUTATION ==========
  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!tenantId) throw new Error("Missing tenant");
      
      // PAYMENT VALIDATION: Block save without payment when items exist
      if (items.length > 0 && payments.length === 0 && ["completed", "delivered"].includes(formData.status)) {
        throw new Error("Selecione uma forma de pagamento antes de concluir. Para deixar a OS em aberto, mude o status em Detalhes.");
      }

      const r = await pdv<{ sale: any }>({
        action: "save_sale", tenant_id: tenantId, id: editingOrder?.id,
        title: formData.title || "Nova Venda", description: formData.description,
        status: formData.status === "cancelled" ? "completed" : formData.status, priority: formData.priority,
        due_date: formData.due_date, notes: formData.notes, equipment: formData.equipment,
        defect_reported: formData.defect_reported, checklist: formData.checklist,
        contact_id: selectedContactId, discount, items,
        payments: payments.map((p) => p.method === "cash" && cashReceived > p.amount ? { ...p, amount: cashReceived } : p),
        store_id: selectedStoreId || null, cash_register_id: currentCashRegister?.id || null,
        assigned_to: assignedTo || null, notify_customer: notifyCustomer,
      });
      return r.sale;
    },
    onSuccess: (sale: any) => {
      toast({ title: t("common.success"), description: ["completed", "delivered"].includes(sale?.status) ? `Venda Nº ${sale?.order_number ?? ""} registrada.` : `${t("serviceOrders.savedSuccess")} Nº ${sale?.order_number ?? ""}` });
      // Venda nova: abre a tela de impressão dos comprovantes (fiscal e não fiscal).
      if (!editingOrder && sale?.id) {
        const c: any = contacts.find((x: any) => x.id === sale.contact_id);
        const meta = typeof c?.metadata === "string" ? (() => { try { return JSON.parse(c.metadata); } catch { return {}; } })() : (c?.metadata || {});
        setCompletedSale({ sale, contact: c ? { name: c.name, cpf_cnpj: meta?.cpf_cnpj || "" } : null });
      }
      setDialogOpen(false);
      queryClient.invalidateQueries({ queryKey: ["service_orders"] });
      queryClient.invalidateQueries({ queryKey: ["cash_summary"] });
      queryClient.invalidateQueries({ queryKey: ["products_pdv"] });
    },
    onError: (err: any) => toast({ title: t("common.error"), description: err.message, variant: "destructive" }),
  });

  const filteredProducts = products.filter((p: any) =>
    !productSearch || p.name.toLowerCase().includes(productSearch.toLowerCase()) || p.sku?.toLowerCase().includes(productSearch.toLowerCase())
  );

  // Cash dashboard calculations
  const paidToday = orders.filter((o: any) => o.payment_status === "paid" && o.status !== "cancelled").length;
  const salesToday = Number(cashSummary?.sales_total ?? 0);
  const movementsNet = Number(cashSummary?.supplements ?? 0) - Number(cashSummary?.withdrawals ?? 0);
  const expectedCash = Number(cashSummary?.expected_cash ?? currentCashRegister?.opening_balance ?? 0);
  const paymentBreakdown: Record<string, number> = cashSummary?.by_method ?? {};
  const sellerChartData = ((cashSummary?.by_seller ?? []) as { name: string; total: number; count: number }[]).map(s => ({ name: s.name, value: s.total, count: s.count }));

  const currentStore = stores.find((s: any) => s.id === selectedStoreId);

  // Export closed register CSV
  const exportClosedRegisterCSV = (register: any) => {
    const rows = [
      `Caixa,${register.id}`,
      `Loja,${currentStore?.name || ""}`,
      `Aberto por,${register.opened_by_profile?.full_name || ""}`,
      `Aberto em,${register.opened_at ? format(new Date(register.opened_at), "dd/MM/yyyy HH:mm") : ""}`,
      `Fechado por,${register.closed_by_profile?.full_name || ""}`,
      `Fechado em,${register.closed_at ? format(new Date(register.closed_at), "dd/MM/yyyy HH:mm") : ""}`,
      `Saldo Inicial,${Number(register.opening_balance).toFixed(2)}`,
      `Saldo Esperado,${Number(register.expected_balance || 0).toFixed(2)}`,
      `Saldo Real,${Number(register.closing_balance || 0).toFixed(2)}`,
      `Diferença,${Number(register.difference || 0).toFixed(2)}`,
    ].join("\n");
    const blob = new Blob([rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = `caixa-${format(new Date(register.closed_at || new Date()), "yyyy-MM-dd")}.csv`; a.click();
  };

  return (
    <AppLayout>
      <div className="h-[calc(100vh-4rem)] flex flex-col">
        {/* Header Bar */}
        <div className="flex items-center justify-between p-3 border-b bg-card gap-2 flex-wrap">
          <div className="flex items-center gap-3">
            <h1 className="text-lg font-bold flex items-center gap-2">
              <Store className="h-5 w-5 text-primary" /> PDV
            </h1>
            {stores.length > 1 && (
              <Select value={selectedStoreId} onValueChange={setSelectedStoreId}>
                <SelectTrigger className="w-[180px] h-8"><SelectValue placeholder="Selecionar loja" /></SelectTrigger>
                <SelectContent>
                  {stores.map((s: any) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                </SelectContent>
              </Select>
            )}
            {stores.length === 0 && tenantId && (
              <Button size="sm" variant="outline" onClick={async () => {
                const { error } = await db.from("stores").insert({ tenant_id: tenantId, name: "Loja Principal" });
                if (!error) { queryClient.invalidateQueries({ queryKey: ["stores"] }); toast({ title: "Loja criada!" }); }
              }}>
                <Plus className="h-3 w-3 mr-1" /> Criar Loja
              </Button>
            )}
          </div>
          
          {/* Cash register status */}
          <div className="flex items-center gap-2 flex-wrap">
            {currentCashRegister ? (
              <>
                <Badge className="bg-green-600 text-white gap-1"><Unlock className="h-3 w-3" /> Caixa Aberto</Badge>
                <span className="text-xs text-muted-foreground">
                  desde {format(new Date(currentCashRegister.opened_at), "HH:mm")}
                </span>
                <Button size="sm" variant="outline" onClick={() => { setMovementType("withdrawal"); setMovementDialog(true); }}>
                  <ArrowDown className="h-3 w-3 mr-1" /> Sangria
                </Button>
                <Button size="sm" variant="outline" onClick={() => { setMovementType("supplement"); setMovementDialog(true); }}>
                  <ArrowUp className="h-3 w-3 mr-1" /> Suprimento
                </Button>
                <Button size="sm" variant="outline" onClick={() => setShowCashDashboard(!showCashDashboard)}>
                  <PieChart className="h-3 w-3 mr-1" /> Resumo
                </Button>
                <Button size="sm" variant="outline" onClick={() => setClosedRegistersDialog(true)}>
                  <History className="h-3 w-3 mr-1" /> Histórico
                </Button>
                <Button size="sm" variant="destructive" onClick={() => setCloseCashDialog(true)}>
                  <Lock className="h-3 w-3 mr-1" /> Fechar Caixa
                </Button>
              </>
            ) : (
              <>
                <Button size="sm" onClick={() => selectedStoreId ? setOpenCashDialog(true) : toast({ title: "Selecione uma loja primeiro", variant: "destructive" })}>
                  <Unlock className="h-3 w-3 mr-1" /> Abrir Caixa
                </Button>
                <Button size="sm" variant="outline" onClick={() => setClosedRegistersDialog(true)}>
                  <History className="h-3 w-3 mr-1" /> Histórico
                </Button>
              </>
            )}
          </div>
          
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={() => handleNewOrder("sale")} disabled={!currentCashRegister} className="gap-1">
              <Plus className="h-4 w-4" /> Nova Venda
            </Button>
            <Button size="sm" variant="secondary" onClick={() => handleNewOrder("os")} disabled={!currentCashRegister} className="gap-1">
              <ClipboardList className="h-4 w-4" /> Nova OS
            </Button>
            <Select value={listView} onValueChange={(v) => setListView(v as "register" | "open_os")}>
              <SelectTrigger className="h-8 w-40"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="register">Vendas deste caixa</SelectItem>
                <SelectItem value="open_os">OS em aberto</SelectItem>
              </SelectContent>
            </Select>
            <Button size="sm" variant="outline" onClick={() => setStoresTodayOpen(true)} className="gap-1">
              <Store className="h-4 w-4" /> Caixas das lojas
            </Button>
            <Button size="sm" variant="outline" onClick={() => setPermissionsOpen(true)} className="gap-1">
              <Settings className="h-4 w-4" />
            </Button>
            <div className="relative">
              <Search className="absolute left-2 top-2 h-4 w-4 text-muted-foreground" />
              <Input placeholder="Buscar..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-48 h-8 pl-8" />
            </div>
          </div>
        </div>

        {/* Cash Dashboard (toggle) */}
        {showCashDashboard && currentCashRegister && (
          <div className="p-4 border-b bg-muted/30 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Resumo do Caixa — {currentStore?.name || "Loja"}</h3>
              <Button size="sm" variant="ghost" onClick={() => setShowCashDashboard(false)}><X className="h-4 w-4" /></Button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
              <Card><CardContent className="p-3 text-center"><div className="text-lg font-bold">R$ {Number(currentCashRegister.opening_balance).toFixed(2)}</div><div className="text-xs text-muted-foreground">Saldo Inicial</div></CardContent></Card>
              <Card><CardContent className="p-3 text-center"><div className="text-lg font-bold text-green-600 dark:text-green-400">R$ {salesToday.toFixed(2)}</div><div className="text-xs text-muted-foreground">Vendas ({orders.length})</div></CardContent></Card>
              <Card><CardContent className="p-3 text-center"><div className="text-lg font-bold text-blue-600 dark:text-blue-400">{paidToday}</div><div className="text-xs text-muted-foreground">Vendas Pagas</div></CardContent></Card>
              <Card><CardContent className="p-3 text-center"><div className={`text-lg font-bold ${movementsNet >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}>R$ {movementsNet.toFixed(2)}</div><div className="text-xs text-muted-foreground">Movimentações</div></CardContent></Card>
              <Card><CardContent className="p-3 text-center"><div className="text-lg font-bold">R$ {expectedCash.toFixed(2)}</div><div className="text-xs text-muted-foreground">Dinheiro esperado na gaveta</div></CardContent></Card>
              <Card><CardContent className="p-3"><div className="text-xs space-y-1">
                {Object.entries(paymentBreakdown).map(([k, v]) => (
                  <div key={k} className="flex justify-between"><span className="capitalize">{paymentMethods.find(m => m.value === k)?.label || k}</span><span className="font-medium">R$ {Number(v).toFixed(2)}</span></div>
                ))}
              </div></CardContent></Card>
            </div>

            {/* Seller chart */}
            {sellerChartData.length > 0 && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <Card>
                  <CardHeader className="p-3 pb-1"><CardTitle className="text-sm">Vendas por Vendedor</CardTitle></CardHeader>
                  <CardContent className="p-3 h-48">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={sellerChartData}>
                        <CartesianGrid strokeDasharray="3 3" />
                        <XAxis dataKey="name" fontSize={10} />
                        <YAxis fontSize={10} />
                        <Tooltip formatter={(v: number) => `R$ ${v.toFixed(2)}`} />
                        <Bar dataKey="value" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader className="p-3 pb-1"><CardTitle className="text-sm">Detalhes por Vendedor</CardTitle></CardHeader>
                  <CardContent className="p-3">
                    <div className="space-y-2">
                      {sellerChartData.map((s, i) => (
                        <div key={i} className="flex justify-between items-center p-2 rounded bg-muted/50">
                          <div>
                            <span className="font-medium text-sm">{s.name}</span>
                            <span className="text-xs text-muted-foreground ml-2">({s.count} vendas)</span>
                          </div>
                          <span className="font-bold text-sm text-primary">R$ {s.value.toFixed(2)}</span>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              </div>
            )}

            {cashMovements.length > 0 && (
              <div className="text-sm space-y-1">
                <h4 className="font-medium text-xs text-muted-foreground uppercase">Movimentações</h4>
                {cashMovements.slice(0, 5).map((m: any) => (
                  <div key={m.id} className="flex justify-between items-center text-xs p-1 rounded bg-card">
                    <span><Badge variant="outline" className={m.type === "withdrawal" ? "text-red-600 dark:text-red-400" : "text-green-600 dark:text-green-400"}>{m.type === "withdrawal" ? "Sangria" : "Suprimento"}</Badge> {m.reason} <span className="text-muted-foreground">— {(m as any).profiles?.full_name}</span></span>
                    <span className="font-medium">R$ {Number(m.amount).toFixed(2)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Content - Orders list */}
        <div className="flex-1 p-4 overflow-auto">
          {!selectedStoreId || stores.length === 0 ? (
            <Card className="h-full flex items-center justify-center">
              <div className="text-center space-y-4 p-8">
                <Store className="h-16 w-16 text-muted-foreground mx-auto" />
                <h3 className="text-lg font-medium">Configure uma loja para começar</h3>
                <p className="text-sm text-muted-foreground">O PDV precisa de pelo menos uma loja cadastrada.</p>
                <Button 
                  size="lg" 
                  className="mt-4"
                  onClick={async () => {
                    if (!tenantId) return;
                    try {
                      const { error } = await db.from("stores").insert({
                        tenant_id: tenantId,
                        name: "Loja Principal",
                        is_active: true,
                      });
                      if (error) throw error;
                      toast({ title: "Loja criada!", description: "Loja Principal criada com sucesso." });
                      queryClient.invalidateQueries({ queryKey: ["stores"] });
                    } catch (err: any) {
                      toast({ title: "Erro", description: err.message, variant: "destructive" });
                    }
                  }}
                >
                  <Plus className="h-5 w-5 mr-2" /> Criar Loja
                </Button>
              </div>
            </Card>
          ) : !currentCashRegister ? (
            <Card className="h-full flex items-center justify-center">
              <div className="text-center space-y-4">
                <Lock className="h-16 w-16 text-muted-foreground mx-auto" />
                <h3 className="text-lg font-medium">Caixa Fechado</h3>
                <p className="text-sm text-muted-foreground">Abra o caixa para registrar vendas em "{currentStore?.name}"</p>
                <Button onClick={() => setOpenCashDialog(true)}><Unlock className="h-4 w-4 mr-2" /> Abrir Caixa</Button>
              </div>
            </Card>
          ) : isLoading ? (
            <div className="flex justify-center py-12"><Loader2 className="h-8 w-8 animate-spin" /></div>
          ) : orders.length === 0 ? (
            <Card className="h-full flex items-center justify-center">
              <div className="text-center space-y-4">
                <ShoppingCart className="h-16 w-16 text-muted-foreground mx-auto" />
                <h3 className="text-lg font-medium">Nenhuma venda neste caixa</h3>
                <Button onClick={() => handleNewOrder("sale")}><Plus className="h-4 w-4 mr-2" /> Nova Venda</Button>
              </div>
            </Card>
          ) : (
            <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 auto-rows-max">
              {orders.filter((o: any) => !search || o.title?.toLowerCase().includes(search.toLowerCase()) || o.order_number?.toString().includes(search)).map((order: any) => {
                const statusGradient = order.payment_status === "paid"
                  ? "border-t-4 border-t-green-500"
                  : order.payment_status === "partially_paid"
                  ? "border-t-4 border-t-orange-500"
                  : order.status === "cancelled"
                  ? "border-t-4 border-t-red-500"
                  : "border-t-4 border-t-blue-500";
                return (
                <Card key={order.id} className={`cursor-pointer hover:border-primary/50 hover:shadow-md transition-all group ${statusGradient}`} onClick={() => {
                  setEditingOrder(order);
                  setFormData({
                    title: order.title, description: order.description || "", status: order.status,
                    priority: order.priority, due_date: order.due_date?.split('T')[0] || "",
                    notes: order.notes || "", equipment: order.equipment || "",
                    defect_reported: order.defect_reported || "",
                    checklist: Array.isArray(order.checklist) ? order.checklist : [],
                  });
                  setSelectedContactId(order.contact_id);
                  setAssignedTo(order.assigned_to || ""); setNotifyCustomer(false);
                  setDiscount(Number(order.discount_value) || 0);
                  setPayments(Array.isArray(order.payment_details) ? order.payment_details : []);
                  db.from("service_order_items").select("*").eq("service_order_id", order.id).then(({ data }) => {
                    setItems(data?.map((i: any) => ({ description: i.description, quantity: i.quantity, unit_price: i.unit_price, product_id: i.product_id })) || []);
                    setDialogOpen(true);
                  });
                }}>
                  <CardHeader className="p-3 pb-1">
                    <div className="flex justify-between items-start">
                      <Badge variant={statusMap[order.status]?.variant || "secondary"} className={`text-xs ${statusMap[order.status]?.className || ""}`}>
                        {statusMap[order.status]?.label}
                      </Badge>
                      <span className="text-xs text-muted-foreground font-mono">#{order.order_number}</span>
                    </div>
                    <CardTitle className="text-sm truncate">{order.title}</CardTitle>
                  </CardHeader>
                  <CardContent className="p-3 pt-1 space-y-1">
                    <div className="flex items-center gap-1 text-xs text-muted-foreground">
                      <User className="h-3 w-3" /> {order.contacts?.name || "—"}
                    </div>
                    <div className="flex justify-between items-center pt-1 border-t">
                      <span className="text-xs text-muted-foreground">{format(new Date(order.created_at), "HH:mm")}</span>
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className={`text-xs ${order.payment_status === "paid" ? "text-green-600 dark:text-green-400 border-green-500" : order.payment_status === "partially_paid" ? "text-orange-600 dark:text-orange-400 border-orange-500" : "text-muted-foreground"}`}>
                          {order.payment_status === "paid" ? "Pago" : order.payment_status === "partially_paid" ? "Parcial" : "Pendente"}
                        </Badge>
                        <span className="font-bold text-sm">R$ {Number(order.total_value).toFixed(2)}</span>
                      </div>
                    </div>
                  </CardContent>
                </Card>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* ========== MAIN PDV DIALOG ========== */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-[95vw] w-full h-[95vh] md:h-[90vh] p-0 gap-0 overflow-hidden">
          <div className="flex flex-col md:flex-row h-full">
            {/* Mobile catalog toggle */}
            <div className="md:hidden p-2 border-b">
              <Button variant="outline" size="sm" className="w-full" onClick={() => setShowMobileCatalog(!showMobileCatalog)}>
                <Box className="h-4 w-4 mr-2" /> {showMobileCatalog ? "Ocultar Catálogo" : "Mostrar Catálogo"}
              </Button>
            </div>

            {/* Left: Catalog */}
            <div className={`${showMobileCatalog ? "flex" : "hidden"} md:flex w-full md:w-[25%] border-r flex-col bg-muted/10`}>
              <div className="p-3 border-b space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold flex items-center gap-2 text-sm"><Box className="h-4 w-4" /> Catálogo</h3>
                  <Badge variant="outline" className="text-xs">Alt+P</Badge>
                </div>
                <div className="relative">
                  <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input id="product-search" placeholder="Buscar produto..." value={productSearch} onChange={(e) => setProductSearch(e.target.value)} className="pl-8 h-9" />
                </div>
              </div>
              <ScrollArea className="flex-1 p-2">
                <div className="space-y-1">
                  {filteredProducts.map((product: any) => (
                    <div key={product.id} className="p-2 bg-card border rounded-lg hover:border-primary cursor-pointer transition-all flex items-center gap-2" onClick={() => addItem(product)}>
                      <div className="w-8 h-8 rounded bg-muted flex items-center justify-center shrink-0">
                        {product.image_url ? <img src={product.image_url} alt="" className="w-8 h-8 rounded object-cover" /> : <Box className="h-4 w-4 text-muted-foreground" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium truncate">{product.name}</div>
                        <div className="flex justify-between text-xs text-muted-foreground">
                          <span>{product.sku}</span>
                          <span className="text-primary font-bold">R$ {Number(product.unit_price).toFixed(2)}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            </div>

            {/* Center: Items + Details */}
            <div className="flex-1 flex flex-col border-r">
              <div className="p-3 border-b flex justify-between items-center bg-card gap-2">
                <div>
                  <h2 className="font-bold">{formData.title}</h2>
                  <div className="text-xs text-muted-foreground flex gap-2 items-center">
                    <Badge variant={statusMap[formData.status]?.variant || "secondary"} className={`text-xs ${statusMap[formData.status]?.className || ""}`}>{statusMap[formData.status]?.label}</Badge>
                    <span>{format(new Date(), "dd/MM/yyyy HH:mm")}</span>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <Select value={selectedContactId || ""} onValueChange={setSelectedContactId}>
                    <SelectTrigger className="w-[160px] h-8"><SelectValue placeholder="Cliente" /></SelectTrigger>
                    <SelectContent>{contacts.map((c: any) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                  </Select>
                  <Button size="icon" variant="outline" className="h-8 w-8" onClick={() => setNewContactDialog(true)} title="Novo Cliente">
                    <UserPlus className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              <Tabs defaultValue="items" className="flex-1 flex flex-col">
                <div className="px-3 pt-2">
                  <TabsList>
                    <TabsTrigger value="items"><ShoppingCart className="h-4 w-4 mr-1" /> Itens</TabsTrigger>
                    <TabsTrigger value="details"><ClipboardList className="h-4 w-4 mr-1" /> Detalhes</TabsTrigger>
                  </TabsList>
                </div>
                <TabsContent value="items" className="flex-1 flex flex-col p-0 m-0">
                  <ScrollArea className="flex-1 p-3">
                    <div className="space-y-2">
                      {items.map((item, idx) => (
                        <div key={idx} className="flex items-center gap-2 p-2 border rounded-md bg-card">
                          <Input value={item.description} onChange={(e) => updateItem(idx, "description", e.target.value)} className="flex-1 h-8" />
                          <div className="w-16"><Input type="number" value={item.quantity} onChange={(e) => updateItem(idx, "quantity", Number(e.target.value))} min="1" className="h-8" /></div>
                          <div className="w-24"><Input type="number" value={item.unit_price} onChange={(e) => updateItem(idx, "unit_price", Number(e.target.value))} min="0" step="0.01" className="h-8" /></div>
                          <div className="w-24 font-bold text-right text-sm">R$ {(item.quantity * item.unit_price).toFixed(2)}</div>
                          <Button size="icon" variant="ghost" className="text-destructive h-8 w-8" onClick={() => removeItem(idx)}><Trash2 className="h-4 w-4" /></Button>
                        </div>
                      ))}
                      <Button variant="outline" className="w-full border-dashed" onClick={() => addItem()}><Plus className="h-4 w-4 mr-2" /> Adicionar Item</Button>
                    </div>
                  </ScrollArea>
                </TabsContent>
                <TabsContent value="details" className="flex-1 p-3 space-y-3 overflow-auto">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1"><Label className="text-xs">Equipamento</Label><Input value={formData.equipment} onChange={(e) => setFormData({ ...formData, equipment: e.target.value })} className="h-8" /></div>
                    <div className="space-y-1"><Label className="text-xs">Defeito</Label><Input value={formData.defect_reported} onChange={(e) => setFormData({ ...formData, defect_reported: e.target.value })} className="h-8" /></div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1"><Label className="text-xs">Técnico responsável</Label>
                      <Select value={assignedTo || "none"} onValueChange={(v) => setAssignedTo(v === "none" ? "" : v)}>
                        <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Ninguém</SelectItem>
                          {staff.map((p: any) => <SelectItem key={p.id} value={p.id}>{p.full_name || "Sem nome"}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1"><Label className="text-xs">Previsão de entrega</Label><Input type="date" value={formData.due_date} onChange={(e) => setFormData({ ...formData, due_date: e.target.value })} className="h-8" /></div>
                  </div>
                  <label className="flex items-center gap-2 text-xs"><Switch checked={notifyCustomer} onCheckedChange={setNotifyCustomer} />Avisar o cliente pelo WhatsApp/canal quando o status mudar</label>
                  {Array.isArray(editingOrder?.metadata?.status_history) && editingOrder.metadata.status_history.length > 0 && (
                    <div className="space-y-1">
                      <Label className="text-xs">Histórico</Label>
                      <div className="text-xs space-y-0.5 border rounded p-2 max-h-28 overflow-auto">
                        {editingOrder.metadata.status_history.map((h: any, i: number) => (
                          <div key={i} className="flex justify-between"><span>{statusMap[h.status]?.label || h.status}</span><span className="text-muted-foreground">{format(new Date(h.at), "dd/MM/yyyy HH:mm")}</span></div>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="space-y-1"><Label className="text-xs">Observações</Label><Textarea value={formData.notes} onChange={(e) => setFormData({ ...formData, notes: e.target.value })} rows={3} /></div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1"><Label className="text-xs">Status</Label>
                      <Select value={formData.status} onValueChange={(v) => setFormData({ ...formData, status: v })}>
                        <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                        <SelectContent>{Object.entries(statusMap).filter(([k]) => k !== "cancelled").map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}</SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1"><Label className="text-xs">Prioridade</Label>
                      <Select value={formData.priority} onValueChange={(v) => setFormData({ ...formData, priority: v })}>
                        <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="low">Baixa</SelectItem><SelectItem value="medium">Média</SelectItem>
                          <SelectItem value="high">Alta</SelectItem><SelectItem value="urgent">Urgente</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </TabsContent>
              </Tabs>
            </div>

            {/* Right: Payment */}
            <div className="w-full md:w-[28%] flex flex-col bg-muted/10">
              <div className="p-3 border-b bg-card">
                <h3 className="font-semibold flex items-center gap-2 text-sm"><DollarSign className="h-4 w-4" /> Pagamento</h3>
              </div>
              <div className="flex-1 p-3 space-y-3 overflow-y-auto">
                <div className="space-y-1.5">
                  <div className="flex justify-between text-sm"><span>Subtotal</span><span>R$ {subtotal.toFixed(2)}</span></div>
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-sm">Desconto</span>
                    <Input type="number" className="w-24 h-7 text-right text-sm" value={discount} onChange={(e) => setDiscount(Number(e.target.value))} disabled={!userPermissions?.can_give_discount} />
                  </div>
                  <div className="flex justify-between text-lg font-bold pt-2 border-t"><span>Total</span><span className="text-primary">R$ {total.toFixed(2)}</span></div>
                </div>

                <div className={`space-y-2 pt-3 border-t ${items.length > 0 && payments.length === 0 && total > 0 ? "ring-2 ring-destructive/50 rounded-lg p-2 animate-pulse" : ""}`}>
                  <Label className="text-xs font-semibold flex items-center gap-1">
                    Formas de Pagamento
                    {items.length > 0 && payments.length === 0 && total > 0 && (
                      <span className="text-destructive text-xs font-normal ml-1">⚠ Obrigatório</span>
                    )}
                  </Label>
                  {payments.map((p, idx) => {
                    const methodInfo = paymentMethods.find(m => m.value === p.method);
                    const iconMap: Record<string, string> = {
                      pix_gateway: "⚡", pix_manual: "📱", credit_card: "💳", debit_card: "💳",
                      cash: "💵", carne: "📋", boleto: "📄", transfer: "🏦",
                      credit_installments: "🔄", internal_credit: "🏷️",
                    };
                    return (
                    <div key={idx} className="p-2.5 bg-card border-2 border-primary/20 rounded-lg space-y-1.5 shadow-sm">
                      <div className="flex justify-between items-center">
                        <div className="flex items-center gap-2">
                          <span className="text-base leading-none">{iconMap[p.method] || "💳"}</span>
                          <span className="text-xs font-semibold">{methodInfo?.label || p.method}</span>
                        </div>
                        <Button size="icon" variant="ghost" className="h-6 w-6 text-destructive hover:bg-destructive/10" onClick={() => removePayment(idx)}><Trash2 className="h-3 w-3" /></Button>
                      </div>
                      <div className="flex items-center gap-2">
                        <Input type="number" className="h-7 text-sm" value={p.amount} onChange={(e) => updatePayment(idx, "amount", Number(e.target.value))} min="0" step="0.01" />
                        {(p.method === "credit_card" || p.method === "credit_installments" || ON_ACCOUNT.includes(p.method)) && (
                          <Select value={String(p.installments || 1)} onValueChange={(v) => updatePayment(idx, "installments", Number(v))}>
                            <SelectTrigger className="w-20 h-7"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              {Array.from({ length: ON_ACCOUNT.includes(p.method) ? 24 : 12 }, (_, i) => i + 1).map(n => (
                                <SelectItem key={n} value={String(n)}>{n}x</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      </div>
                      {p.method === "cash" && (
                        <div className="space-y-1 pt-1">
                          <div className="flex items-center gap-2">
                            <Label className="text-xs whitespace-nowrap">Recebido:</Label>
                            <Input type="number" className="h-7 text-sm" value={cashReceived} onChange={(e) => setCashReceived(Number(e.target.value))} min="0" step="0.01" />
                          </div>
                          {cashReceived > 0 && (
                            <div className={`text-xs font-bold ${cashReceived >= p.amount ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}>
                              Troco: R$ {Math.max(0, cashReceived - p.amount).toFixed(2)}
                            </div>
                          )}
                        </div>
                      )}
                      {ON_ACCOUNT.includes(p.method) && (
                        <div className="flex items-center gap-2">
                          <Label className="text-xs whitespace-nowrap">1º vencimento:</Label>
                          <Input type="date" className="h-7 text-sm" value={p.first_due || ""} onChange={(e) => updatePayment(idx, "first_due", e.target.value)} />
                        </div>
                      )}
                      {(p.method === "credit_card" || p.method === "credit_installments" || ON_ACCOUNT.includes(p.method)) && p.installments && p.installments > 1 && (
                        <div className="text-xs text-muted-foreground">
                          {p.installments}x de R$ {(p.amount / p.installments).toFixed(2)}
                        </div>
                      )}
                    </div>
                    );
                  })}
                  {remaining > 0 && (
                    <div className="space-y-2 p-3 border-2 border-dashed border-primary/30 rounded-lg bg-primary/5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-primary">Restante</span>
                        <span className="text-sm font-bold text-primary">R$ {remaining.toFixed(2)}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {paymentMethods.map(m => {
                          const iconMap: Record<string, string> = {
                            pix_gateway: "⚡", pix_manual: "📱", credit_card: "💳", debit_card: "💳",
                            cash: "💵", carne: "📋", boleto: "📄", transfer: "🏦",
                            credit_installments: "🔄", internal_credit: "🏷️",
                          };
                          const isSelected = payments.some(p => p.method === m.value);
                          return (
                            <button
                              key={m.value}
                              className={`flex items-center gap-2 p-2 rounded-lg border-2 text-left transition-all text-xs hover:shadow-md hover:scale-[1.02] ${isSelected ? "border-primary bg-primary/10 shadow-sm" : "border-border bg-card hover:border-primary/50"}`}
                              onClick={() => addPayment(m.value)}
                            >
                              <span className="text-lg leading-none">{iconMap[m.value] || m.icon}</span>
                              <span className="font-medium truncate">{m.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {items.length > 0 && payments.length === 0 && total > 0 && (
                    <div className="p-2 bg-destructive/10 border border-destructive/30 rounded text-xs text-destructive font-medium text-center">
                      <AlertCircle className="h-3 w-3 inline mr-1" />
                      Selecione pelo menos uma forma de pagamento
                    </div>
                  )}
                </div>
              </div>

              <div className="p-3 border-t bg-card space-y-2">
                <Button className="w-full h-10" onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending || !formData.title}>
                  {saveMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {editingOrder ? "Atualizar" : "Finalizar"} (F2)
                </Button>
                {editingOrder && (
                  <div className="grid grid-cols-3 gap-1">
                    <Button variant="outline" size="sm" className="text-xs" onClick={() => { setReceiptType("receipt"); setReceiptOpen(true); }}>Recibo</Button>
                    <Button variant="outline" size="sm" className="text-xs" onClick={() => { setReceiptType("cupom"); setReceiptOpen(true); }}>Comprovante</Button>
                    <Button variant="destructive" size="sm" className="text-xs" disabled={editingOrder.status === "cancelled"} onClick={async () => {
                      if (!userPermissions?.can_cancel_sale) {
                        toast({ title: "Sem permissão para cancelar vendas", variant: "destructive" }); return;
                      }
                      const reason = prompt("Motivo do cancelamento (o estoque volta e as parcelas em aberto são canceladas):");
                      if (reason === null) return;
                      try {
                        await pdv({ action: "cancel_sale", id: editingOrder.id, reason });
                        toast({ title: t("common.success"), description: "Venda cancelada" });
                        setDialogOpen(false);
                        queryClient.invalidateQueries({ queryKey: ["service_orders"] });
                        queryClient.invalidateQueries({ queryKey: ["cash_summary"] });
                        queryClient.invalidateQueries({ queryKey: ["products_pdv"] });
                      } catch (err: any) {
                        toast({ title: t("common.error"), description: err.message, variant: "destructive" });
                      }
                    }}><Trash2 className="h-3 w-3 mr-1" /> Cancelar</Button>
                  </div>
                )}
                {editingOrder && editingOrder.status !== "cancelled" && (
                  <FiscalPanel order={editingOrder} onChange={(fiscal) => { setEditingOrder({ ...editingOrder, fiscal_data: fiscal }); queryClient.invalidateQueries({ queryKey: ["service_orders"] }); }} />
                )}
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ========== NEW CONTACT DIALOG ========== */}
      <Dialog open={newContactDialog} onOpenChange={setNewContactDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle><UserPlus className="h-5 w-5 inline mr-2" />Novo Cliente</DialogTitle><DialogDescription>Cadastre um novo cliente para esta venda</DialogDescription></DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1"><Label>Nome *</Label><Input value={newContactData.name} onChange={(e) => setNewContactData({ ...newContactData, name: e.target.value })} placeholder="Nome completo" /></div>
            <div className="space-y-1"><Label>Telefone</Label><Input value={newContactData.phone} onChange={(e) => setNewContactData({ ...newContactData, phone: e.target.value })} placeholder="(11) 99999-9999" /></div>
            <div className="space-y-1"><Label>CPF/CNPJ</Label><Input value={newContactData.cpf_cnpj} onChange={(e) => setNewContactData({ ...newContactData, cpf_cnpj: e.target.value })} placeholder="000.000.000-00" /></div>
            <div className="space-y-1"><Label>E-mail</Label><Input type="email" value={newContactData.email} onChange={(e) => setNewContactData({ ...newContactData, email: e.target.value })} placeholder="email@exemplo.com" /></div>
            <Button className="w-full" onClick={() => newContactMutation.mutate()} disabled={newContactMutation.isPending || !newContactData.name}>
              {newContactMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Cadastrar Cliente
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ========== CASH REGISTERS HISTORY ========== */}
      <Dialog open={closedRegistersDialog} onOpenChange={(o) => { setClosedRegistersDialog(o); if (!o) setSelectedClosedRegister(null); }}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle><History className="h-5 w-5 inline mr-2" />Histórico de Caixas</DialogTitle>
            <DialogDescription>{currentStore?.name || "Loja"} — Abertos e Fechados</DialogDescription>
          </DialogHeader>

          {selectedClosedRegister ? (() => {
            const regSales = closedRegisterSales;
            const regTotal = regSales.reduce((s: number, o: any) => s + (Number(o.total_value) || 0), 0);
            const regPaid = regSales.filter((o: any) => o.payment_status === "paid").length;
            const regPaymentBreakdown: Record<string, number> = {};
            regSales.forEach((o: any) => {
              const details = Array.isArray(o.payment_details) ? o.payment_details : [];
              details.forEach((p: any) => { regPaymentBreakdown[p.method] = (regPaymentBreakdown[p.method] || 0) + Number(p.amount || 0); });
            });
            const regSellerMap: Record<string, { name: string; total: number; count: number }> = {};
            regSales.forEach((o: any) => {
              const sid = o.created_by || "unknown";
              if (!regSellerMap[sid]) regSellerMap[sid] = { name: o.profiles?.full_name || "—", total: 0, count: 0 };
              regSellerMap[sid].total += Number(o.total_value) || 0;
              regSellerMap[sid].count++;
            });
            const regSellerChart = Object.values(regSellerMap).map(s => ({ name: s.name, value: s.total, count: s.count }));
            const regPaymentChart = Object.entries(regPaymentBreakdown).map(([k, v]) => ({ name: paymentMethods.find(m => m.value === k)?.label || k, value: v }));
            const isOpen = selectedClosedRegister.status === "open";

            return (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <Button variant="ghost" size="sm" onClick={() => setSelectedClosedRegister(null)}>← Voltar</Button>
                  <div className="flex items-center gap-2">
                    <Badge className={isOpen ? "bg-green-600 text-white" : "bg-muted text-muted-foreground"}>
                      {isOpen ? "🟢 Aberto" : "🔴 Fechado"}
                    </Badge>
                    <Button variant="outline" size="sm" onClick={() => exportClosedRegisterCSV(selectedClosedRegister)}>
                      <Download className="h-3 w-3 mr-1" /> CSV
                    </Button>
                    <Button variant="destructive" size="sm" onClick={() => {
                      if (!confirm("Deseja realmente excluir este caixa e desvincular todas as vendas?")) return;
                      deleteCashRegisterMutation.mutate(selectedClosedRegister.id);
                    }} disabled={deleteCashRegisterMutation.isPending}>
                      <Trash2 className="h-3 w-3 mr-1" /> Excluir
                    </Button>
                  </div>
                </div>

                {/* Summary cards */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                  <div className="p-3 border rounded bg-card"><span className="text-muted-foreground block text-xs">Aberto por</span><span className="font-medium">{selectedClosedRegister.opened_by_profile?.full_name || "—"}</span><span className="block text-xs text-muted-foreground">{selectedClosedRegister.opened_at ? format(new Date(selectedClosedRegister.opened_at), "dd/MM/yyyy HH:mm") : "—"}</span></div>
                  <div className="p-3 border rounded bg-card"><span className="text-muted-foreground block text-xs">{isOpen ? "Status" : "Fechado por"}</span><span className="font-medium">{isOpen ? "Em operação" : selectedClosedRegister.closed_by_profile?.full_name || "—"}</span>{!isOpen && <span className="block text-xs text-muted-foreground">{selectedClosedRegister.closed_at ? format(new Date(selectedClosedRegister.closed_at), "dd/MM/yyyy HH:mm") : "—"}</span>}</div>
                  <div className="p-3 border rounded bg-card"><span className="text-muted-foreground block text-xs">Saldo Inicial</span><span className="font-bold">R$ {Number(selectedClosedRegister.opening_balance).toFixed(2)}</span></div>
                  <div className="p-3 border rounded bg-card"><span className="text-muted-foreground block text-xs">{isOpen ? "Vendas" : "Saldo Real"}</span><span className="font-bold">{isOpen ? `R$ ${regTotal.toFixed(2)}` : `R$ ${Number(selectedClosedRegister.closing_balance || 0).toFixed(2)}`}</span></div>
                </div>

                {!isOpen && (
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div className="p-3 border rounded bg-card"><span className="text-muted-foreground block text-xs">Saldo Esperado</span><span className="font-bold">R$ {Number(selectedClosedRegister.expected_balance || 0).toFixed(2)}</span></div>
                    <div className="p-3 border rounded bg-card"><span className="text-muted-foreground block text-xs">Diferença</span><span className={`font-bold ${Number(selectedClosedRegister.difference || 0) === 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}>R$ {Number(selectedClosedRegister.difference || 0).toFixed(2)}</span></div>
                  </div>
                )}

                {/* Charts */}
                {regSales.length > 0 && (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {regPaymentChart.length > 0 && (
                      <Card>
                        <CardHeader className="p-3 pb-1"><CardTitle className="text-sm">Vendas por Forma de Pagamento</CardTitle></CardHeader>
                        <CardContent className="p-3 h-48">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={regPaymentChart}>
                              <CartesianGrid strokeDasharray="3 3" />
                              <XAxis dataKey="name" fontSize={10} />
                              <YAxis fontSize={10} />
                              <Tooltip formatter={(v: number) => `R$ ${v.toFixed(2)}`} />
                              <Bar dataKey="value" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                            </BarChart>
                          </ResponsiveContainer>
                        </CardContent>
                      </Card>
                    )}
                    {regSellerChart.length > 0 && (
                      <Card>
                        <CardHeader className="p-3 pb-1"><CardTitle className="text-sm">Vendas por Vendedor</CardTitle></CardHeader>
                        <CardContent className="p-3 h-48">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={regSellerChart}>
                              <CartesianGrid strokeDasharray="3 3" />
                              <XAxis dataKey="name" fontSize={10} />
                              <YAxis fontSize={10} />
                              <Tooltip formatter={(v: number) => `R$ ${v.toFixed(2)}`} />
                              <Bar dataKey="value" fill="hsl(var(--secondary))" radius={[4, 4, 0, 0]} />
                            </BarChart>
                          </ResponsiveContainer>
                        </CardContent>
                      </Card>
                    )}
                  </div>
                )}

                {/* Sales summary */}
                <div className="border-t pt-3">
                  <h4 className="font-semibold text-sm mb-2">Vendas deste Caixa ({regSales.length} vendas — R$ {regTotal.toFixed(2)} — {regPaid} pagas)</h4>
                  {regSales.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-4">Nenhuma venda registrada neste caixa.</p>
                  ) : (
                    <div className="space-y-1 max-h-48 overflow-y-auto">
                      {regSales.map((o: any) => (
                        <div key={o.id} className="flex justify-between items-center p-2 rounded bg-muted/30 text-sm">
                          <div>
                            <span className="font-medium">#{o.order_number}</span>
                            <span className="text-muted-foreground ml-2">{o.title}</span>
                            <span className="text-xs text-muted-foreground ml-2">{o.contacts?.name || ""}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <Badge variant="outline" className={`text-xs ${o.payment_status === "paid" ? "text-green-600 border-green-500" : "text-muted-foreground"}`}>
                              {o.payment_status === "paid" ? "Pago" : "Pendente"}
                            </Badge>
                            <span className="font-bold">R$ {Number(o.total_value).toFixed(2)}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })() : (
            <Tabs defaultValue="all" className="space-y-3">
              <TabsList>
                <TabsTrigger value="all">Todos ({allRegisters.length})</TabsTrigger>
                <TabsTrigger value="open">Abertos ({openRegisters.length})</TabsTrigger>
                <TabsTrigger value="closed">Fechados ({closedRegisters.length})</TabsTrigger>
              </TabsList>
              {["all", "open", "closed"].map(tab => (
                <TabsContent key={tab} value={tab} className="space-y-2">
                  {(tab === "all" ? allRegisters : tab === "open" ? openRegisters : closedRegisters).length === 0 ? (
                    <p className="text-center text-muted-foreground py-8">Nenhum caixa encontrado.</p>
                  ) : (
                    (tab === "all" ? allRegisters : tab === "open" ? openRegisters : closedRegisters).map((reg: any) => (
                      <div key={reg.id} className="p-3 border rounded-lg hover:bg-muted/50 cursor-pointer flex justify-between items-center group" onClick={() => setSelectedClosedRegister(reg)}>
                        <div className="flex items-center gap-3">
                          <Badge className={reg.status === "open" ? "bg-green-600 text-white" : "bg-muted text-muted-foreground"}>
                            {reg.status === "open" ? <><Unlock className="h-3 w-3 mr-1" />Aberto</> : <><Lock className="h-3 w-3 mr-1" />Fechado</>}
                          </Badge>
                          <div>
                            <div className="font-medium text-sm">{reg.opened_at ? format(new Date(reg.opened_at), "dd/MM/yyyy") : "—"}</div>
                            <div className="text-xs text-muted-foreground">
                              {reg.opened_at ? format(new Date(reg.opened_at), "HH:mm") : ""} {reg.closed_at ? `→ ${format(new Date(reg.closed_at), "HH:mm")}` : "→ agora"}
                              {" — "}{reg.opened_by_profile?.full_name || ""}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="text-right">
                            <div className="font-bold text-sm">R$ {Number(reg.closing_balance || reg.opening_balance || 0).toFixed(2)}</div>
                            {reg.status === "closed" && (
                              <div className={`text-xs ${Number(reg.difference || 0) === 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}>
                                Dif: R$ {Number(reg.difference || 0).toFixed(2)}
                              </div>
                            )}
                          </div>
                          <Button variant="ghost" size="icon" className="h-8 w-8 opacity-0 group-hover:opacity-100 text-destructive" onClick={(e) => {
                            e.stopPropagation();
                            if (!confirm("Excluir este caixa?")) return;
                            deleteCashRegisterMutation.mutate(reg.id);
                          }}><Trash2 className="h-4 w-4" /></Button>
                        </div>
                      </div>
                    ))
                  )}
                </TabsContent>
              ))}
            </Tabs>
          )}
        </DialogContent>
      </Dialog>

      {/* ========== OPEN CASH DIALOG ========== */}
      <Dialog open={openCashDialog} onOpenChange={setOpenCashDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Abrir Caixa</DialogTitle><DialogDescription>Informe o saldo inicial do caixa para "{currentStore?.name}"</DialogDescription></DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2"><Label>Saldo Inicial (R$)</Label><Input type="number" value={openingBalance} onChange={(e) => setOpeningBalance(Number(e.target.value))} min="0" step="0.01" /></div>
            <Button className="w-full" onClick={() => openCashMutation.mutate()} disabled={openCashMutation.isPending}>
              {openCashMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Abrir Caixa
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* ========== CLOSE CASH DIALOG ========== */}
      <Dialog open={closeCashDialog} onOpenChange={setCloseCashDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Fechar Caixa</DialogTitle><DialogDescription>Conferência do caixa — {currentStore?.name}</DialogDescription></DialogHeader>
          {currentCashRegister && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div><span className="text-muted-foreground">Saldo Inicial:</span> <span className="font-bold">R$ {Number(currentCashRegister.opening_balance).toFixed(2)}</span></div>
                <div><span className="text-muted-foreground">Vendas:</span> <span className="font-bold text-green-600 dark:text-green-400">R$ {salesToday.toFixed(2)}</span></div>
                <div><span className="text-muted-foreground">Movimentações:</span> <span className="font-bold">R$ {movementsNet.toFixed(2)}</span></div>
                <div><span className="text-muted-foreground">Esperado:</span> <span className="font-bold">R$ {expectedCash.toFixed(2)}</span></div>
              </div>
              <div className="border-t pt-3 space-y-2">
                <h4 className="font-medium text-sm">Vendas por Forma de Pagamento</h4>
                {Object.entries(paymentBreakdown).map(([k, v]) => (
                  <div key={k} className="flex justify-between text-sm"><span>{paymentMethods.find(m => m.value === k)?.label || k}</span><span>R$ {Number(v).toFixed(2)}</span></div>
                ))}
              </div>
              {sellerChartData.length > 0 && (
                <div className="border-t pt-3 space-y-2">
                  <h4 className="font-medium text-sm">Vendas por Vendedor</h4>
                  {sellerChartData.map((s, i) => (
                    <div key={i} className="flex justify-between text-sm"><span>{s.name} ({s.count})</span><span className="font-bold">R$ {s.value.toFixed(2)}</span></div>
                  ))}
                </div>
              )}
              <div className="space-y-2 border-t pt-3">
                <Label>Saldo Real Conferido (R$)</Label>
                <Input type="number" value={closingBalanceReal} onChange={(e) => setClosingBalanceReal(Number(e.target.value))} min="0" step="0.01" />
                {closingBalanceReal > 0 && (
                  <div className={`text-sm font-bold ${(closingBalanceReal - expectedCash) === 0 ? "text-green-600" : "text-red-600"}`}>
                    Diferença: R$ {(closingBalanceReal - expectedCash).toFixed(2)}
                  </div>
                )}
              </div>
              <Button className="w-full" variant="destructive" onClick={() => closeCashMutation.mutate()} disabled={closeCashMutation.isPending}>
                {closeCashMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Confirmar Fechamento
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ========== MOVEMENT DIALOG ========== */}
      <Dialog open={movementDialog} onOpenChange={setMovementDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>{movementType === "withdrawal" ? "Sangria" : "Suprimento"}</DialogTitle>
            <DialogDescription>{movementType === "withdrawal" ? "Registrar retirada de dinheiro do caixa" : "Registrar entrada de dinheiro no caixa"}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2"><Label>Valor (R$)</Label><Input type="number" value={movementAmount} onChange={(e) => setMovementAmount(Number(e.target.value))} min="0.01" step="0.01" /></div>
            <div className="space-y-2"><Label>Motivo</Label><Input value={movementReason} onChange={(e) => setMovementReason(e.target.value)} placeholder="Ex: Troco, pagamento fornecedor..." /></div>
            <Button className="w-full" onClick={() => movementMutation.mutate()} disabled={movementMutation.isPending || movementAmount <= 0}>
              {movementMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Registrar
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <PDVPermissionsDialog open={permissionsOpen} onOpenChange={setPermissionsOpen} tenantId={tenantId} />
      <StoresTodayDialog open={storesTodayOpen} onOpenChange={setStoresTodayOpen} tenantId={tenantId} />
      <SaleCompletedDialog
        sale={completedSale?.sale ?? null}
        contact={completedSale?.contact}
        tenant={tenant}
        fiscalConfig={fiscalConfig}
        onClose={() => setCompletedSale(null)}
        onNewSale={() => { setCompletedSale(null); handleNewOrder("sale"); }}
        onFiscalChange={() => queryClient.invalidateQueries({ queryKey: ["service_orders"] })}
      />
      <ReceiptPrinter open={receiptOpen} onOpenChange={setReceiptOpen} order={editingOrder} items={items} tenant={tenant} fiscalConfig={fiscalConfig} type={receiptType} payments={payments} />
    </AppLayout>
  );
}
