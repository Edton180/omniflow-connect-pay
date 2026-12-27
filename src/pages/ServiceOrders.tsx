import { semAcento } from "@/lib/utils";
import { usePrompt } from "@/components/common/usePrompt";
import { useState, useEffect, useRef, useCallback } from "react";
import { RtcTaxEstimate } from "@/components/fiscal/RtcTaxEstimate";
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
import { ChevronDown, PackageSearch, Plus, Search, ClipboardList, Loader2, Trash2, DollarSign, Calendar, User, Printer, Receipt, CreditCard, Wrench, ScanBarcode, Settings, Box, Star, AlertCircle, ShoppingCart, CheckSquare, Store, ArrowUpDown, ArrowDown, ArrowUp, Lock, Unlock, PieChart, X, History, Download, UserPlus, Edit, MoreVertical, RotateCcw, Scale, Keyboard, Gift, PauseCircle, BarChart3, Tag, UtensilsCrossed, QrCode, Camera, Send, ShieldCheck, FileText, PackageOpen } from "lucide-react";
import { Link } from "react-router-dom";
import { format } from "date-fns";
import { Switch } from "@/components/ui/switch";
import { ReceiptPrinter } from "@/components/serviceOrders/ReceiptPrinter";
import { PDVPermissionsDialog } from "@/components/serviceOrders/PDVPermissionsDialog";
import { FiscalPanel } from "@/components/serviceOrders/FiscalPanel";
import { SaleCompletedDialog } from "@/components/serviceOrders/SaleCompletedDialog";
import { DiscountInput } from "@/components/serviceOrders/DiscountInput";
import { NumberField } from "@/components/serviceOrders/NumberField";
import { ItemProductPicker } from "@/components/serviceOrders/ItemProductPicker";
import { brl } from "@/lib/rtc";
import { PdvShortcutsDialog, shortcutAction, shortcutKeys, type ShortcutMap } from "@/components/serviceOrders/PdvShortcutsDialog";
import { CameraScanner, cameraScanSupported } from "@/components/common/CameraScanner";
import { PixQrDialog, pixReady, type PixSettings } from "@/components/serviceOrders/PixQrDialog";
import { HeldSalesDialog, heldSales, type HeldSale, type Presale } from "@/components/serviceOrders/HeldSalesDialog";
import { QuotesDialog, SaveQuoteDialog } from "@/components/serviceOrders/QuotesDialog";
import { ConsignmentsDialog, SaveConsignmentDialog, type Consignment } from "@/components/serviceOrders/ConsignmentsDialog";
import { PickingDialog } from "@/components/serviceOrders/PickingDialog";
import { DiscountApprovalsDialog, DiscountRequestDialog, useDiscountApprovals } from "@/components/serviceOrders/DiscountApproval";
import { PdvExtrasDialog, getScalePrefs } from "@/components/serviceOrders/PdvExtrasDialog";
import { OfflineSalesBar } from "@/components/serviceOrders/OfflineSalesBar";
import { canSellOffline, enqueueOffline, isOfflineError } from "@/lib/offlineSales";
import { SalesReportDialog } from "@/components/serviceOrders/SalesReportDialog";
import { applyPriceRules, parseScaleBarcode, promoLabel, tablePrice, type PriceTable } from "@/lib/priceRules";
import { ReturnSaleDialog } from "@/components/serviceOrders/ReturnSaleDialog";
import { printCashReport } from "@/components/serviceOrders/cashReport";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Checkbox } from "@/components/ui/checkbox";
import { StoresTodayDialog } from "@/components/serviceOrders/StoresTodayDialog";
import { TefTerminalsDialog, tef, type TefTerminal } from "@/components/serviceOrders/TefTerminalsDialog";
import { TefPaymentDialog, type TefTransaction } from "@/components/serviceOrders/TefPaymentDialog";
import { TefReconciliationDialog } from "@/components/serviceOrders/TefReconciliationDialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CustomerFinanceDialog } from "@/components/finance/CustomerFinanceDialog";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";

interface ServiceOrderItem {
  id?: string;
  description: string;
  quantity: number;
  unit_price: number;
  discount?: number;
  product_id?: string;
  /** Preço e desconto vêm da promoção do produto (refeitos quando a quantidade muda). */
  auto?: boolean;
}

const itemTotal = (i: ServiceOrderItem) => Math.max(0, Number(i.quantity || 0) * Number(i.unit_price || 0) - Number(i.discount || 0));

/** Preferências do caixa guardadas no navegador (forma padrão, o que fazer ao fechar a venda). */
const pref = {
  get: (k: string, d = "") => { try { return localStorage.getItem(`omniflow_pdv_${k}`) ?? d; } catch { return d; } },
  set: (k: string, v: string) => { try { localStorage.setItem(`omniflow_pdv_${k}`, v); } catch { /* sem armazenamento */ } },
};

interface PaymentSplit {
  method: string;
  amount: number;
  installments?: number;
  first_due?: string;
  /** Transação da maquininha (TEF) que pagou esta parte. Ver docs/pdv/tef.md. */
  tef_transaction_id?: string;
  tef_nsu?: string | null;
  tef_brand?: string | null;
  tef_last4?: string | null;
  tef_simulated?: boolean;
}

/** Formas do PDV capturadas pela maquininha → forma do TEF. */
const CARD_TEF: Record<string, string> = { credit_card: "credit", credit_installments: "credit", debit_card: "debit" };

const ON_ACCOUNT = ["carne", "boleto", "internal_credit"];

async function pdv<T = any>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.functions.invoke("pdv", { body });
  if (error) throw Object.assign(new Error(error.message), { status: error.status, code: error.code });
  return data as T;
}

export default function ServiceOrders() {
  const [perguntar, janela] = usePrompt();
  const { toast } = useToast();
  const { t } = useLanguage();
  const { tenantId } = useTenantAccess();
  const { user, hasRole } = useAuth();
  // Botão do cashback: o servidor confere de novo (só o administrador da empresa salva)
  const isTenantAdmin = hasRole("tenant_admin") || hasRole("super_admin");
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
  const [saleTab, setSaleTab] = useState("product");
  // Pagamento é uma aba da tela da venda (Produto, Cliente, Pagamento, Detalhes)
  const paymentOpen = dialogOpen && saleTab === "payment";
  const setPaymentOpen = (v: boolean) => setSaleTab(v ? "payment" : "product");
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [pixAmount, setPixAmount] = useState<number | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [heldOpen, setHeldOpen] = useState(false);
  // Pré-venda: venda montada sem caixa aberto e mandada ao caixa
  const [presaleMode, setPresaleMode] = useState(false);
  // Desconto acima do limite: pedido ao gerente; a aprovação vai junto ao gravar a venda
  const [approvalAsk, setApprovalAsk] = useState(false);
  const [approvalsOpen, setApprovalsOpen] = useState(() => new URLSearchParams(window.location.search).has("aprovar"));
  const approvalRef = useRef<string | null>(null);
  // Pré-venda recebida: sai da lista do caixa quando a venda é gravada
  const presaleRef = useRef<string | null>(null);
  // Orçamento aberto na tela: finalizar converte em venda; salvar orçamento cria a versão seguinte
  const quoteRef = useRef<string | null>(null);
  const [quotesOpen, setQuotesOpen] = useState(false);
  const [pickingOpen, setPickingOpen] = useState(false);
  const consignmentRef = useRef<string | null>(null);
  const [consignmentsOpen, setConsignmentsOpen] = useState(false);
  const [saveConsignmentOpen, setSaveConsignmentOpen] = useState(false);
  const [saveQuoteOpen, setSaveQuoteOpen] = useState(false);
  const [heldList, setHeldList] = useState<HeldSale[]>([]);
  const [extrasOpen, setExtrasOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [focusProduct, setFocusProduct] = useState<any>(null);
  const [focusQty, setFocusQty] = useState(1);
  const [focusPrice, setFocusPrice] = useState(0);
  const [focusDiscount, setFocusDiscount] = useState(0);
  const [favoritesView, setFavoritesViewState] = useState<"blocks" | "list">(() => (pref.get("favorites_view", "blocks") === "list" ? "list" : "blocks"));
  const setFavoritesView = (v: "blocks" | "list") => { setFavoritesViewState(v); pref.set("favorites_view", v); };
  const [returnOpen, setReturnOpen] = useState(false);
  const [returnOrderId, setReturnOrderId] = useState<string | null>(null);
  const [countedByMethod, setCountedByMethod] = useState<Record<string, number>>({});
  const [afterPrint, setAfterPrintState] = useState(() => pref.get("after_print", "1") === "1");
  const setAfterPrint = (v: boolean) => { setAfterPrintState(v); pref.set("after_print", v ? "1" : "0"); };
  const [afterNfce, setAfterNfceState] = useState(() => pref.get("after_nfce", "0") === "1");
  const setAfterNfce = (v: boolean) => { setAfterNfceState(v); pref.set("after_nfce", v ? "1" : "0"); };
  const [defaultPayment, setDefaultPaymentState] = useState(() => pref.get("default_payment"));
  const setDefaultPayment = (v: string) => { setDefaultPaymentState(v); pref.set("default_payment", v); };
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
  const [sheetContactId, setSheetContactId] = useState<string | null>(null);
  const [discount, setDiscount] = useState(0);
  const [assignedTo, setAssignedTo] = useState("");
  const [notifyCustomer, setNotifyCustomer] = useState(false);
  const [listView, setListView] = useState<"register" | "open_os">("register");
  const [storesTodayOpen, setStoresTodayOpen] = useState(false);
  const [terminalsOpen, setTerminalsOpen] = useState(false);
  const [reconciliationOpen, setReconciliationOpen] = useState(false);
  const [tefTerminals, setTefTerminals] = useState<TefTerminal[]>([]);
  const [tefAsk, setTefAsk] = useState<{ method: string; tefMethod: string; amount: number; installments: number } | null>(null);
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
    { value: "store_credit", label: "Crédito de devolução", icon: "🎟️" },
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
  // Configurações do caixa da empresa: Pix do caixa e teclas de atalho (Configurações do caixa)
  const { data: pdvConfig } = useQuery({
    queryKey: ["pdv_config", tenantId],
    queryFn: async () => (await pdv<{ settings: PixSettings & { shortcuts?: ShortcutMap } }>({ action: "settings", tenant_id: tenantId })).settings,
    enabled: !!tenantId,
    staleTime: 5 * 60_000,
  });
  const sk = shortcutKeys(pdvConfig?.shortcuts);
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
      const { data } = await db.from("fiscal_config").select("*").eq("tenant_id", tenantId).is("store_id", null).maybeSingle();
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
      const r = await pdv<{ summary: any }>({
        action: "close_register", register_id: currentCashRegister.id,
        closing_balance: countedByMethod.cash ?? closingBalanceReal, counted_by_method: countedByMethod,
      });
      return r.summary;
    },
    onSuccess: (summary: any) => {
      toast({ title: t("common.success"), description: "Caixa fechado!" });
      printCashReport(summary, { company: tenant?.name, store: currentStore?.name });
      setCloseCashDialog(false);
      setClosingBalanceReal(0);
      setCountedByMethod({});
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
      if (!dialogOpen || paymentOpen) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key.length === 1) {
        const code = barcodeInput + e.key;
        setBarcodeInput(code);
        clearTimeout(barcodeTimeout.current);
        // Leitor sem Enter no fim: o código completo (com o último dígito) vai depois de 100 ms parado
        barcodeTimeout.current = setTimeout(() => {
          if (code.length > 3) handleBarcodeScan(code);
          setBarcodeInput("");
        }, 100);
      } else if (e.key === "Enter" && barcodeInput.length > 0) {
        clearTimeout(barcodeTimeout.current); // senão o mesmo código entra duas vezes
        handleBarcodeScan(barcodeInput);
        setBarcodeInput("");
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [barcodeInput, dialogOpen, paymentOpen, products]);

  const handleBarcodeScan = (code: string) => {
    const product = products.find((p: any) => p.sku === code || p.barcode === code || p.gtin === code);
    if (product) { addItem(product); toast({ title: t("common.success"), description: `${product.name} adicionado!` }); return; }
    if (addScaleLabel(code)) return;
    toast({ title: t("common.error"), description: "Produto não encontrado", variant: "destructive" });
  };
  // Etiqueta da balança (2 + código + preço ou peso): o código casa com o código interno, SKU ou código de barras
  const addScaleLabel = (code: string): boolean => {
    const prefs = getScalePrefs();
    const label = parseScaleBarcode(code, prefs.codeLength);
    if (!label) return false;
    const n = Number(label.code);
    const product = products.find((p: any) => [p.internal_code, p.sku, p.barcode].some((v) => v && /^\d+$/.test(String(v)) && Number(v) === n));
    if (!product) { toast({ title: "Produto da balança não encontrado", description: `Código ${label.code}: cadastre-o no "Código interno" do produto.`, variant: "destructive" }); return true; }
    const unit = applyPriceRules(product, 1).unit_price;
    const qty = prefs.mode === "weight" ? label.value / 1000 : unit > 0 ? Math.round((label.value / 100 / unit) * 1000) / 1000 : 0;
    if (qty <= 0) { toast({ title: "Etiqueta sem peso ou preço", variant: "destructive" }); return true; }
    addItem(product, qty, true);
    toast({ title: "Balança", description: `${product.name}: ${qty.toLocaleString("pt-BR")} ${product.unit || "kg"}` });
    return true;
  };

  useEffect(() => {
    const handleShortcut = (e: KeyboardEvent) => keysRef.current(e);
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  // ========== FORM HELPERS ==========
  const handleNewOrder = (kind: "sale" | "os" = "sale", presale = false) => {
    if (!currentCashRegister && !presale) {
      toast({ title: "Caixa fechado", description: "Abra o caixa antes de registrar vendas.", variant: "destructive" });
      return;
    }
    if (userPermissions && !userPermissions.can_create_sale) {
      toast({ title: "Sem permissão", description: "Você não tem permissão para criar vendas.", variant: "destructive" });
      return;
    }
    resetForm(kind);
    setPresaleMode(presale);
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
    setItems([]); setPayments([]); setDiscount(0); setSelectedContactId(null); setCashReceived(0); setReservationIds([]);
    setFocusProduct(null); setSaleTab("product"); setProductSearch("");
    setPresaleMode(false); approvalRef.current = null; presaleRef.current = null; quoteRef.current = null; consignmentRef.current = null;
  };

  // Tabela de preço do cliente escolhido: os itens automáticos são refeitos quando o cliente muda
  const { data: priceTable } = useQuery({
    queryKey: ["pdv_price_table_for", tenantId, selectedContactId],
    queryFn: async () => (await pdv<{ table: PriceTable | null }>({ action: "price_table_for", tenant_id: tenantId, contact_id: selectedContactId })).table,
    enabled: !!tenantId && !!selectedContactId,
  });
  useEffect(() => { setItems((prev) => prev.map(priced)); }, [priceTable?.id, selectedContactId]); // eslint-disable-line react-hooks/exhaustive-deps
  // Item com a promoção do produto aplicada (oferta, atacarejo, leve X pague Y)
  // Cliente com tabela de preço: vale o menor entre a tabela e a promoção
  const rulePrice = (product: any, qty: number) => {
    const r = applyPriceRules(product, qty);
    const tp = tablePrice(priceTable, product);
    return tp != null && tp < r.unit_price ? { unit_price: tp, discount: 0 } : r;
  };
  const priced = (item: ServiceOrderItem): ServiceOrderItem => {
    const product = item.auto && item.product_id ? products.find((p: any) => p.id === item.product_id) : null;
    if (!product) return item;
    const r = rulePrice(product, Number(item.quantity) || 0);
    return { ...item, unit_price: r.unit_price, discount: r.discount };
  };
  const addItem = (product?: any, qty = 1, separate = false) => {
    if (product) {
      setItems(prev => {
        const existing = separate ? undefined : prev.find(i => i.product_id === product.id && i.auto);
        if (existing) return prev.map(i => i === existing ? priced({ ...i, quantity: i.quantity + qty }) : i);
        return [...prev, priced({ description: product.name, quantity: qty, unit_price: Number(product.unit_price) || 0, product_id: product.id, auto: true })];
      });
    } else {
      setNewRow(items.length);
      setItems([...items, { description: "", quantity: 1, unit_price: 0 }]);
    }
  };
  // Linha do item avulso recém-criada: o cursor vai direto para a descrição
  const [newRow, setNewRow] = useState<number | null>(null);

  const updateItem = (index: number, field: keyof ServiceOrderItem, value: any) => {
    // Item avulso tem preço livre; produto do estoque só com permissão de alterar preço
    if (field === "unit_price" && items[index]?.product_id && userPermissions && !userPermissions.can_change_price) return;
    setItems((prev) => prev.map((it, i) => {
      if (i !== index) return it;
      const next: ServiceOrderItem = { ...it, [field]: value };
      // Mexeu no preço ou desconto: a promoção deixa de recalcular este item
      if (field === "unit_price" || field === "discount") next.auto = false;
      return field === "quantity" ? priced(next) : next;
    }));
  };
  // Item avulso: escolheu um produto do estoque na lista → vira o produto, com preço e promoção dele
  const pickItemProduct = (index: number, product: any) => {
    setItems((prev) => prev.map((it, i) => i !== index ? it
      : priced({ description: product.name, quantity: Number(it.quantity) > 0 ? Number(it.quantity) : 1, unit_price: Number(product.unit_price) || 0, product_id: product.id, auto: true })));
    setNewRow(null);
  };

  const removeItem = (index: number) => setItems(items.filter((_, i) => i !== index));

  const r2 = (v: number) => Math.round(v * 100) / 100;
  // Várias formas na mesma venda: ao mudar o valor de uma, a última outra forma (fora as da
  // maquininha, que já foram cobradas) fica com o que falta para fechar o total.
  const rebalance = (list: PaymentSplit[], changed: number): PaymentSplit[] => {
    if (!list.length) return list;
    let j = -1;
    for (let k = list.length - 1; k >= 0; k--) if (k !== changed && !list[k].tef_transaction_id) { j = k; break; }
    if (j < 0) return list;
    const others = list.reduce((s, p, k) => (k === j ? s : s + Number(p.amount || 0)), 0);
    return list.map((p, k) => (k === j ? { ...p, amount: r2(Math.max(0, total - others)) } : p));
  };
  // Valor digitado antes de escolher a forma ("R$ 50 no Pix, o resto no cartão")
  const [payValue, setPayValue] = useState(0);
  const addPayment = (method: string) => {
    const open = r2(Math.max(0, total - payments.reduce((s, p) => s + p.amount, 0)));
    // Sem valor digitado: a forma nova fica com o que falta (ou entra zerada para dividir)
    const amount = r2(payValue > 0 ? payValue : open);
    setPayValue(0);
    // Cartão com maquininha ativa: a cobrança passa nela antes de entrar na venda.
    if (CARD_TEF[method] && tefReady) {
      if (amount <= 0) { toast({ title: "Digite o valor que vai no cartão", description: "O total já está coberto: informe quanto passar na maquininha." }); return; }
      setTefAsk({ method, tefMethod: CARD_TEF[method], amount, installments: 1 });
      return;
    }
    const installments = (method === "credit_card" || method === "credit_installments" || ON_ACCOUNT.includes(method)) ? 1 : undefined;
    const first_due = ON_ACCOUNT.includes(method) ? new Date(Date.now() + 30 * 86400000).toISOString().split("T")[0] : undefined;
    const next = [...payments, { method, amount, installments, first_due }];
    // Dinheiro pode passar do total (troco); as outras formas dividem com a anterior
    setPayments(amount > open + 0.009 && method !== "cash" ? rebalance(next, next.length - 1) : next);
    if (amount <= 0) setTimeout(() => (document.getElementById(`pay-amount-${next.length - 1}`) as HTMLInputElement | null)?.focus(), 50);
  };

  const updatePayment = (index: number, field: string, value: any) => {
    setPayments(prev => {
      const next = prev.map((p, i) => i === index ? { ...p, [field]: value } : p);
      return field === "amount" ? rebalance(next, index) : next;
    });
  };

  const removePayment = (index: number) => setPayments(payments.filter((_, i) => i !== index));

  const subtotal = items.reduce((sum, i) => sum + itemTotal(i), 0);
  const total = Math.max(0, subtotal - discount);
  const totalPaid = payments.reduce((sum, p) => sum + p.amount, 0);
  const remaining = Math.max(0, total - totalPaid);
  const paymentStatus = totalPaid >= total ? "paid" : totalPaid > 0 ? "partially_paid" : "pending";

  // Cash change calculation
  // Troco só no primeiro pagamento em dinheiro (o "Recebido" aparece nele)
  const cashIndex = payments.findIndex(p => p.method === "cash");
  const overPaid = r2(totalPaid - total);
  const closingSale = ["completed", "delivered"].includes(formData.status);

  // ========== PDV: item em foco, favoritos, cliente e finalização ==========
  const selectProduct = (product: any) => {
    const r = rulePrice(product, 1);
    setFocusProduct(product); setFocusQty(1); setFocusPrice(r.unit_price); setFocusDiscount(r.discount); setFocusManual(false);
    setProductSearch("");
    setTimeout(() => document.getElementById("product-search")?.focus(), 0);
  };
  const [focusManual, setFocusManual] = useState(false);
  const changeFocusQty = (q: number) => {
    setFocusQty(q);
    if (focusProduct && !focusManual) { const r = rulePrice(focusProduct, q); setFocusPrice(r.unit_price); setFocusDiscount(r.discount); }
  };
  const addFocused = () => {
    if (!focusProduct || focusQty <= 0) return;
    setItems((prev) => [...prev, {
      description: focusProduct.name, quantity: focusQty, unit_price: focusPrice,
      discount: Math.min(focusDiscount, focusQty * focusPrice), product_id: focusProduct.id, auto: !focusManual,
    }]);
    setFocusProduct(null); setFocusDiscount(0); setFocusQty(1);
    document.getElementById("product-search")?.focus();
  };
  const favoriteProducts = products.filter((p: any) => [true, 1, "1"].includes(p.pdv_favorite));
  const favoriteIds = favoriteProducts.map((p: any) => p.id);
  const toggleFavorite = async (id: string) => {
    const on = !favoriteIds.includes(id);
    const { error } = await db.from("products").update({ pdv_favorite: on }).eq("id", id);
    if (error) { toast({ title: t("common.error"), description: error.message, variant: "destructive" }); return; }
    queryClient.invalidateQueries({ queryKey: ["products_pdv"] });
  };
  const selectedContact: any = contacts.find((c: any) => c.id === selectedContactId) || null;
  const selectedContactDoc = (() => {
    const m = selectedContact?.metadata;
    const meta = typeof m === "string" ? (() => { try { return JSON.parse(m); } catch { return {}; } })() : (m || {});
    return (meta?.cpf_cnpj as string) || "";
  })();
  // Reservas do cliente (produto separado para ele) e o reservado/kit de cada produto
  const [reservationIds, setReservationIds] = useState<string[]>([]);
  const { data: contactReservations = [] } = useQuery({
    queryKey: ["pdv_reservations", tenantId, selectedContactId],
    queryFn: async () => (await pdv<{ reservations: any[] }>({ action: "reservations", tenant_id: tenantId, contact_id: selectedContactId, status: "active" })).reservations || [],
    enabled: !!tenantId && !!selectedContactId,
  });
  const { data: stockOverview } = useQuery({
    queryKey: ["stock_overview", tenantId],
    queryFn: async () => await pdv<{ reserved: Record<string, number>; kits: Record<string, number | null> }>({ action: "stock_overview", tenant_id: tenantId }),
    enabled: !!tenantId && dialogOpen,
  });
  const stockLabel = (p: any) => {
    if (p.product_type === "service") return "";
    if (p.product_type === "kit") return ` · kit: dá ${stockOverview?.kits?.[p.id] ?? "—"}`;
    const r = stockOverview?.reserved?.[p.id] || 0;
    return p.stock_quantity != null ? ` · estoque ${Number(p.stock_quantity)}${r ? ` (${r} reservado)` : ""}` : "";
  };
  const addReservation = (r: any) => {
    if (reservationIds.includes(r.id)) return;
    const product = products.find((p: any) => p.id === r.product_id);
    // auto: a reserva também segue a promoção e a tabela de preço do cliente
    setItems((prev) => [...prev, priced({ description: r.product_name, quantity: Number(r.quantity), unit_price: Number(product?.unit_price ?? r.unit_price) || 0, product_id: r.product_id, auto: !!product })]);
    setReservationIds((prev) => [...prev, r.id]);
    toast({ title: "Reserva na venda", description: `${r.product_name} × ${Number(r.quantity)}` });
  };
  // Situação do cliente: crédito na loja, limite de crédito do crediário e parcelas vencidas
  const { data: customerStatus } = useQuery({
    queryKey: ["pdv_credit", tenantId, selectedContactId],
    queryFn: async () => (await pdv<{ status: { credit_limit: number | null; open: number; available: number | null; overdue: number; overdue_count: number; store_credit: number } }>({ action: "customer_status", tenant_id: tenantId, contact_id: selectedContactId })).status,
    enabled: !!tenantId && !!selectedContactId,
  });
  const creditBalance = selectedContactId ? Number(customerStatus?.store_credit) || 0 : 0;
  const onAccountTotal = payments.reduce((s, p) => s + (ON_ACCOUNT.includes(p.method) ? p.amount : 0), 0);
  const overLimit = customerStatus?.available != null && onAccountTotal > customerStatus.available + 0.001;

  // Vendas em espera, por caixa, guardadas neste computador
  const refreshHeld = () => setHeldList(currentCashRegister ? heldSales.list(currentCashRegister.id) : []);
  const holdSale = (): boolean => {
    if (!currentCashRegister || editingOrder || items.length === 0) return false;
    const entry: HeldSale = {
      id: `${Date.now()}`, at: new Date().toISOString(), title: formData.title, total,
      contactName: selectedContact?.name,
      state: { formData, items, discount, selectedContactId, reservationIds, assignedTo, quoteId: quoteRef.current, consignmentId: consignmentRef.current },
    };
    heldSales.save(currentCashRegister.id, [...heldSales.list(currentCashRegister.id), entry]);
    refreshHeld();
    return true;
  };
  const holdAndClose = () => {
    if (!holdSale()) { toast({ title: "Nada para pôr em espera", description: "Lance ao menos um item numa venda nova." }); return; }
    toast({ title: "Venda em espera", description: `Retome em Vendas em espera (${sk.held}).` });
    resetForm("sale");
  };
  const resumeHeld = (h: HeldSale) => {
    if (!currentCashRegister) return;
    holdSale(); // a venda que está na tela vai para a espera
    heldSales.save(currentCashRegister.id, heldSales.list(currentCashRegister.id).filter((x) => x.id !== h.id));
    loadSaleState(h.state);
  };
  const loadSaleState = (st: Record<string, any>) => {
    if (!dialogOpen) { resetForm("sale"); setDialogOpen(true); }
    setEditingOrder(null); setFormData(st.formData); setItems(st.items || []); setDiscount(st.discount || 0); setPayments([]);
    setSelectedContactId(st.selectedContactId || null); setReservationIds(st.reservationIds || []); setAssignedTo(st.assignedTo || "");
    setPresaleMode(false); approvalRef.current = null; presaleRef.current = null; quoteRef.current = st.quoteId || null; consignmentRef.current = st.consignmentId || null;
    refreshHeld(); setHeldOpen(false);
  };

  // Pré-vendas: o vendedor manda, o caixa vê em Vendas em espera (confere a cada 20 segundos)
  const sendPresale = async () => {
    if (items.length === 0) { toast({ title: "Lance ao menos um item." }); return; }
    try {
      await pdv({ action: "presale_send", tenant_id: tenantId, store_id: selectedStoreId || null, title: formData.title, total,
        contact_name: selectedContact?.name || null, state: { formData, items, discount, selectedContactId, assignedTo, quoteId: quoteRef.current, consignmentId: consignmentRef.current } });
      toast({ title: "Pré-venda enviada ao caixa", description: "O caixa recebe em Vendas em espera." });
      resetForm("sale"); setDialogOpen(false);
    } catch (err: any) { toast({ title: t("common.error"), description: err.message, variant: "destructive" }); }
  };
  // Orçamentos: a venda da tela vira orçamento (ou versão nova do orçamento aberto)
  const saveQuote = async (validDays: number, notes: string) => {
    try {
      const r = await pdv<{ quote: { number: number; version: number } }>({ action: "quote_save", tenant_id: tenantId, id: quoteRef.current, store_id: selectedStoreId || null,
        title: /^Venda #/.test(formData.title) ? (selectedContact?.name || "Orçamento") : formData.title, total, contact_id: selectedContactId, contact_name: selectedContact?.name || null, valid_days: validDays, notes,
        state: { formData, items: items.map(priced), discount, selectedContactId, assignedTo } });
      toast({ title: `Orçamento nº ${r.quote.number}${r.quote.version > 1 ? ` (versão ${r.quote.version})` : ""} salvo`, description: "Mande ao cliente em Orçamentos." });
      setSaveQuoteOpen(false); resetForm("sale"); setDialogOpen(false);
      queryClient.invalidateQueries({ queryKey: ["pdv_quotes"] });
    } catch (err: any) { toast({ title: t("common.error"), description: err.message, variant: "destructive" }); }
  };
  // Consignado: os produtos da tela saem do estoque com o cliente; o acerto abre no caixa
  const saveConsignment = async (dueDate: string, notes: string) => {
    try {
      const r = await pdv<{ consignment: { number: number } }>({ action: "consignment_save", tenant_id: tenantId, store_id: selectedStoreId || null, contact_id: selectedContactId,
        due_date: dueDate || null, notes, items: items.map((i) => ({ product_id: i.product_id, description: i.description, quantity: i.quantity, unit_price: i.unit_price })) });
      toast({ title: `Consignado nº ${r.consignment.number} registrado`, description: "Os produtos saíram do estoque. Imprima o romaneio em Consignados." });
      setSaveConsignmentOpen(false); resetForm("sale"); setDialogOpen(false);
      queryClient.invalidateQueries({ queryKey: ["pdv_consignments"] });
      queryClient.invalidateQueries({ queryKey: ["products_pdv"] });
    } catch (err: any) { toast({ title: t("common.error"), description: err.message, variant: "destructive" }); }
  };
  const settleConsignment = (c: Consignment) => {
    holdSale(); // a venda que está na tela vai para a espera
    resetForm("sale"); setDialogOpen(true);
    setFormData((f: any) => ({ ...f, title: `Acerto do consignado nº ${c.number}` }));
    setItems(c.items.map((i) => ({ product_id: i.product_id, description: i.description, quantity: Number(i.quantity), unit_price: Number(i.unit_price), discount: 0 })));
    setSelectedContactId(c.contact_id);
    if (c.store_id) setSelectedStoreId(c.store_id); // o acerto baixa o estoque da loja de onde o consignado saiu
    consignmentRef.current = c.id;
    if (!currentCashRegister) setPresaleMode(true);
    toast({ title: "Tire da venda o que voltou", description: "Diminua ou remova os produtos devolvidos e finalize: só o vendido é cobrado." });
  };
  const openQuote = (id: string, state: Record<string, any>) => {
    holdSale(); // a venda que está na tela vai para a espera
    loadSaleState({ ...state, quoteId: id });
    // Sem caixa aberto, o vendedor ainda pode revisar o orçamento ou mandar ao caixa como pré-venda
    if (!currentCashRegister) setPresaleMode(true);
  };
  const { data: presales = [] } = useQuery({
    queryKey: ["pdv_presales", tenantId, selectedStoreId],
    queryFn: async () => (await pdv<{ presales: Presale[] }>({ action: "presales", tenant_id: tenantId, store_id: selectedStoreId || null })).presales,
    enabled: !!tenantId && !!currentCashRegister,
    refetchInterval: 20000,
  });
  const seenPresales = useRef<Set<string> | null>(null);
  useEffect(() => {
    const ids = new Set(presales.map((p) => p.id));
    if (seenPresales.current) {
      const fresh = presales.filter((p) => !seenPresales.current!.has(p.id));
      if (fresh.length) toast({ title: "Pré-venda chegou", description: `${fresh[0].seller_name || "Vendedor"}: ${fresh[0].title} · ${brl(Number(fresh[0].total))}. Receba em Vendas em espera (${sk.held}).` });
    }
    seenPresales.current = ids;
  }, [presales]); // eslint-disable-line react-hooks/exhaustive-deps
  const takePresale = async (p: Presale) => {
    try {
      const r = await pdv<{ presale: { state: Record<string, any> } }>({ action: "presale_take", tenant_id: tenantId, id: p.id });
      holdSale(); // a venda que está na tela vai para a espera
      loadSaleState(r.presale.state);
      presaleRef.current = p.id;
    } catch (err: any) { toast({ title: t("common.error"), description: err.message, variant: "destructive" }); }
    queryClient.invalidateQueries({ queryKey: ["pdv_presales"] });
  };
  const cancelPresale = async (p: Presale) => {
    if (!window.confirm(`Apagar a pré-venda "${p.title}"?`)) return;
    try { await pdv({ action: "presale_cancel", tenant_id: tenantId, id: p.id }); }
    catch (err: any) { toast({ title: t("common.error"), description: err.message, variant: "destructive" }); }
    queryClient.invalidateQueries({ queryKey: ["pdv_presales"] });
  };
  const { data: discountQueue } = useDiscountApprovals(tenantId);
  const pendingApprovals = discountQueue?.can_approve ? discountQueue.approvals : [];
  const discardHeld = (id: string) => {
    if (!currentCashRegister) return;
    heldSales.save(currentCashRegister.id, heldSales.list(currentCashRegister.id).filter((x) => x.id !== id));
    refreshHeld();
  };
  useEffect(() => { refreshHeld(); }, [currentCashRegister?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const fiscalActive = [true, 1, "1", "true"].includes(fiscalConfig?.is_active);
  const openPayment = () => {
    if (!formData.title) return;
    // Linha de item avulso deixada em branco não entra na venda
    const blank = (i: ServiceOrderItem) => !i.product_id && !i.description.trim() && !Number(i.unit_price);
    const kept = items.filter((i) => !blank(i));
    if (kept.length !== items.length) setItems(kept); // valem zero: o total não muda
    const unnamed = kept.findIndex((i) => !i.product_id && !i.description.trim());
    if (unnamed >= 0) {
      toast({ title: "Item sem descrição", description: `Digite o produto ou a descrição do item ${unnamed + 1}.`, variant: "destructive" });
      setNewRow(unnamed);
      return;
    }
    if (kept.length === 0 && !editingOrder) return;
    if (presaleMode) { sendPresale(); return; }
    // Forma padrão: entra sozinha cobrindo o total quando ainda não há pagamento
    if (!editingOrder && payments.length === 0 && total > 0 && ["completed", "delivered"].includes(formData.status)) {
      const auto: PaymentSplit[] = [];
      // Troca: o crédito de devolução do cliente entra primeiro
      const credit = Math.min(creditBalance, total);
      if (selectedContactId && credit > 0) auto.push({ method: "store_credit", amount: Math.round(credit * 100) / 100 });
      const rest = Math.round((total - credit) * 100) / 100;
      if (rest > 0 && defaultPayment) auto.push({ method: defaultPayment, amount: rest, installments: defaultPayment === "credit_card" ? 1 : undefined });
      if (auto.length) setPayments(auto);
    } else if (payments.length && Math.abs(totalPaid - total) > 0.009) {
      // Itens mudaram depois do pagamento (ou venda reaberta para editar): a última forma acompanha o total novo
      setPayments(rebalance(payments, -1));
    }
    setPaymentOpen(true);
  };
  const contactInfo = (contactId?: string | null) => {
    const c: any = contacts.find((x: any) => x.id === contactId);
    if (!c) return null;
    const meta = typeof c.metadata === "string" ? (() => { try { return JSON.parse(c.metadata); } catch { return {}; } })() : (c.metadata || {});
    return { name: c.name, cpf_cnpj: meta?.cpf_cnpj || "" };
  };
  const reprintLast = async () => {
    if (!currentCashRegister) return;
    try {
      const r = await pdv<{ sale: any }>({ action: "last_sale", register_id: currentCashRegister.id });
      if (!r.sale) { toast({ title: "Nenhuma venda neste caixa ainda." }); return; }
      setCompletedSale({ sale: r.sale, contact: contactInfo(r.sale.contact_id), autoPrint: true });
    } catch (err: any) { toast({ title: t("common.error"), description: err.message, variant: "destructive" }); }
  };
  const startExchange = (contactId: string) => {
    handleNewOrder("sale");
    setTimeout(() => { setSelectedContactId(contactId); setSaleTab("product"); }, 0);
    toast({ title: "Troca", description: "Lance os produtos novos. Na finalização, use a forma Crédito de devolução." });
  };
  const f2Ref = useRef<() => void>(() => {});
  f2Ref.current = () => {
    if (paymentOpen) {
      if (saveMutation.isPending) return;
      if (closingSale && items.length > 0 && remaining > 0.009) { toast({ title: `Faltam ${brl(remaining)}`, description: "Escolha a forma de pagamento do que falta.", variant: "destructive" }); return; }
      saveMutation.mutate();
    } else if (dialogOpen) openPayment();
  };

  // Teclas de atalho do caixa (lista em PdvShortcutsDialog). As teclas F funcionam mesmo com o cursor num campo.
  const keysRef = useRef<(e: KeyboardEvent) => void>(() => {});
  keysRef.current = (e: KeyboardEvent) => {
    const inField = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
    const isF = /^F([1-9]|1[0-2])$/.test(e.key);
    if (!isF && inField) return;
    const focusSoon = (fn: () => void) => setTimeout(fn, 50);
    if (e.altKey && e.key.toLowerCase() === "p") { e.preventDefault(); setSaleTab("product"); focusSoon(() => document.getElementById("product-search")?.focus()); return; }
    if (e.altKey && e.key.toLowerCase() === "n") { e.preventDefault(); handleNewOrder("sale"); return; }
    if (!isF) return;
    const action = shortcutAction(e.key, pdvConfig?.shortcuts);
    switch (action) {
      case "help": e.preventDefault(); setShortcutsOpen(true); return;
      case "finish": e.preventDefault(); f2Ref.current(); return;
      case "hold":
      case "held":
        if (dialogOpen && !paymentOpen) { e.preventDefault(); if (action === "hold") holdAndClose(); else { refreshHeld(); setHeldOpen(true); } return; }
        if (!currentCashRegister || dialogOpen) return;
        e.preventDefault(); setMovementType(action === "hold" ? "withdrawal" : "supplement"); setMovementDialog(true); return;
    }
    if (!action || !dialogOpen || paymentOpen) return;
    e.preventDefault();
    switch (action) {
      case "customer": setSaleTab("customer"); return;
      case "discount": focusSoon(() => (document.querySelector("#sale-discount input") as HTMLInputElement | null)?.focus()); return;
      case "product": setSaleTab("product"); focusSoon(() => document.getElementById("product-search")?.focus()); return;
      case "payment": openPayment(); return;
      case "remove_last": if (items.length) removeItem(items.length - 1); return;
      case "details": setSaleTab("details"); return;
    }
  };

  // ========== SAVE MUTATION ==========
  const saveMutation = useMutation({
    // Sem internet a venda é guardada neste computador: não pode esperar a conexão voltar
    networkMode: "always",
    mutationFn: async () => {
      if (!tenantId) throw new Error("Missing tenant");
      
      // PAYMENT VALIDATION: Block save without payment when items exist
      if (items.length > 0 && payments.length === 0 && ["completed", "delivered"].includes(formData.status)) {
        throw new Error("Selecione uma forma de pagamento antes de concluir. Para deixar a OS em aberto, mude o status em Detalhes.");
      }

      const body = {
        action: "save_sale", tenant_id: tenantId, id: editingOrder?.id,
        title: formData.title || "Nova Venda", description: formData.description,
        status: formData.status === "cancelled" ? "completed" : formData.status, priority: formData.priority,
        due_date: formData.due_date, notes: formData.notes, equipment: formData.equipment,
        defect_reported: formData.defect_reported, checklist: formData.checklist,
        contact_id: selectedContactId, discount,
        items: items.map((i) => ({ product_id: i.product_id, description: i.description, quantity: i.quantity, unit_price: i.unit_price, discount: i.discount || 0 })),
        payments: payments.map((p, k) => k === cashIndex && cashReceived > p.amount ? { ...p, amount: cashReceived } : p),
        store_id: selectedStoreId || null, cash_register_id: currentCashRegister?.id || null,
        assigned_to: assignedTo || null, notify_customer: notifyCustomer,
        reservation_ids: reservationIds.filter((id) => contactReservations.some((r: any) => r.id === id)),
        // Código da venda nova: se a internet cair, ela é guardada e reenviada sem duplicar
        offline_id: editingOrder ? undefined : crypto.randomUUID(),
        discount_approval_id: approvalRef.current,
        presale_id: editingOrder ? undefined : presaleRef.current,
        quote_id: editingOrder ? undefined : quoteRef.current,
        consignment_id: editingOrder ? undefined : consignmentRef.current,
      };
      try {
        return (await pdv<{ sale: any }>(body)).sale;
      } catch (err: any) {
        if (editingOrder || !isOfflineError(err) || !["completed", "delivered"].includes(body.status)) throw err;
        if (!canSellOffline(body.payments)) throw Object.assign(new Error("Sem internet: use dinheiro, cartão na maquininha ou Pix conferido no celular. As outras formas precisam do servidor."), { cause: err });
        enqueueOffline(tenantId, { offline_id: body.offline_id!, created_at: new Date().toISOString(), total: Math.max(0, items.reduce((acc, i) => acc + i.quantity * i.unit_price - (i.discount || 0), 0) - discount),
          body: { ...body, notes: [body.notes, `Venda feita sem internet em ${new Date().toLocaleString("pt-BR")}`].filter(Boolean).join(" · ") } });
        return { offline: true };
      }
    },
    onSuccess: (sale: any) => {
      if (sale?.offline) {
        toast({ title: "Sem internet: venda guardada", description: "Ela fica neste computador e é enviada sozinha quando a internet voltar. Emita a nota fiscal depois, na lista de vendas." });
        setPaymentOpen(false);
        setDialogOpen(false);
        return;
      }
      toast({ title: t("common.success"), description: ["completed", "delivered"].includes(sale?.status) ? `Venda Nº ${sale?.order_number ?? ""} ${editingOrder ? "atualizada" : "registrada"}.` : `${t("serviceOrders.savedSuccess")} Nº ${sale?.order_number ?? ""}` });
      // Venda nova: abre a tela de impressão dos comprovantes (fiscal e não fiscal).
      if (!editingOrder && sale?.id) {
        const c: any = contacts.find((x: any) => x.id === sale.contact_id);
        const meta = typeof c?.metadata === "string" ? (() => { try { return JSON.parse(c.metadata); } catch { return {}; } })() : (c?.metadata || {});
        setCompletedSale({
          sale, contact: c ? { name: c.name, cpf_cnpj: meta?.cpf_cnpj || "" } : null,
          autoPrint: afterPrint, autoNfce: afterNfce && fiscalActive && ["completed", "delivered"].includes(sale.status),
        });
      }
      setPaymentOpen(false);
      setDialogOpen(false);
      queryClient.invalidateQueries({ queryKey: ["pdv_credit"] });
      queryClient.invalidateQueries({ queryKey: ["service_orders"] });
      queryClient.invalidateQueries({ queryKey: ["cash_summary"] });
      queryClient.invalidateQueries({ queryKey: ["products_pdv"] });
      queryClient.invalidateQueries({ queryKey: ["stock_overview"] });
      queryClient.invalidateQueries({ queryKey: ["pdv_reservations"] });
      queryClient.invalidateQueries({ queryKey: ["pdv_presales"] });
      queryClient.invalidateQueries({ queryKey: ["pdv_quotes"] });
    },
    onError: (err: any) => {
      // Desconto acima do limite: oferece pedir ao gerente em vez de só mostrar o erro
      if (/Peça a aprovação do gerente|Peça de novo/.test(err.message || "")) { approvalRef.current = null; setApprovalAsk(true); return; }
      toast({ title: t("common.error"), description: err.message, variant: "destructive" });
    },
  });

  const filteredProducts = products.filter((p: any) => {
    if (p.product_type === "variable") return false; // vende-se a variação (tamanho/cor), não o produto principal
    const q = semAcento(productSearch.trim());
    return !q || semAcento(p.name).includes(q) || [p.sku, p.barcode, p.gtin, p.internal_code].some((v) => v && String(v).toLowerCase().includes(q));
  });

  // Cash dashboard calculations
  const paidToday = orders.filter((o: any) => o.payment_status === "paid" && o.status !== "cancelled").length;
  const salesToday = Number(cashSummary?.sales_total ?? 0);
  const movementsNet = Number(cashSummary?.supplements ?? 0) - Number(cashSummary?.withdrawals ?? 0);
  const expectedCash = Number(cashSummary?.expected_cash ?? currentCashRegister?.opening_balance ?? 0);
  const paymentBreakdown: Record<string, number> = cashSummary?.by_method ?? {};
  const sellerChartData = ((cashSummary?.by_seller ?? []) as { name: string; total: number; count: number }[]).map(s => ({ name: s.name, value: s.total, count: s.count }));

  const currentStore = stores.find((s: any) => s.id === selectedStoreId);

  // Maquininhas (TEF) da loja: com uma ativa, cartão passa na maquininha antes de fechar a venda.
  const loadTerminals = useCallback(async () => {
    if (!tenantId) { setTefTerminals([]); return; }
    try {
      const { terminals } = await tef({ action: "terminals", tenant_id: tenantId, store_id: selectedStoreId || undefined, only_active: true });
      setTefTerminals(terminals || []);
    } catch {
      setTefTerminals([]);
    }
  }, [tenantId, selectedStoreId]);
  useEffect(() => { loadTerminals(); }, [loadTerminals]);
  const tefReady = tefTerminals.some((t) => t.is_active && t.available);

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
      {janela}
      <div className="h-[calc(100vh-4rem)] flex flex-col">
        {tenantId && <div className="px-3 pt-2 empty:hidden"><OfflineSalesBar tenantId={tenantId} registerId={currentCashRegister?.id || null} /></div>}
        {/* Cabeçalho do PDV: ações de venda à esquerda, caixa à direita; o resto agrupado em menus */}
        <div className="space-y-2 border-b bg-card p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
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
            <div className="flex flex-wrap items-center gap-2">
              {currentCashRegister ? (
                <>
                  <Badge className="bg-green-600 text-white gap-1"><Unlock className="h-3 w-3" /> Caixa aberto · {format(new Date(currentCashRegister.opened_at), "HH:mm")}</Badge>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button size="sm" variant="outline" aria-label="Ações do caixa"><Lock className="h-4 w-4 mr-1" /> Caixa <ChevronDown className="h-3 w-3 ml-1" /></Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-64">
                      <DropdownMenuLabel>Caixa</DropdownMenuLabel>
                      <DropdownMenuItem onClick={() => setShowCashDashboard(!showCashDashboard)}><PieChart className="h-4 w-4 mr-2" /> {showCashDashboard ? "Esconder resumo" : "Resumo do caixa"}</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => { setMovementType("withdrawal"); setMovementDialog(true); }}><ArrowDown className="h-4 w-4 mr-2" /> Sangria (retirada)</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => { setMovementType("supplement"); setMovementDialog(true); }}><ArrowUp className="h-4 w-4 mr-2" /> Suprimento (reforço)</DropdownMenuItem>
                      <DropdownMenuItem onClick={reprintLast}><Printer className="h-4 w-4 mr-2" /> Reimprimir última venda</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => { setReturnOrderId(null); setReturnOpen(true); }}><RotateCcw className="h-4 w-4 mr-2" /> Devolução e troca</DropdownMenuItem>
                      <DropdownMenuItem onClick={async () => { const r = await pdv<{ summary: any }>({ action: "summary", register_id: currentCashRegister.id }); printCashReport(r.summary, { company: tenant?.name, store: currentStore?.name }); }}><Printer className="h-4 w-4 mr-2" /> Imprimir parcial do caixa</DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={() => setStoresTodayOpen(true)}><Store className="h-4 w-4 mr-2" /> Caixas das lojas hoje</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => setClosedRegistersDialog(true)}><History className="h-4 w-4 mr-2" /> Histórico de caixas</DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => setCloseCashDialog(true)}><Lock className="h-4 w-4 mr-2" /> Fechar caixa</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </>
              ) : (
                <>
                  <Button size="sm" onClick={() => selectedStoreId ? setOpenCashDialog(true) : toast({ title: "Selecione uma loja primeiro", variant: "destructive" })}>
                    <Unlock className="h-3 w-3 mr-1" /> Abrir caixa
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setClosedRegistersDialog(true)}>
                    <History className="h-3 w-3 mr-1" /> Histórico
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setStoresTodayOpen(true)}>
                    <Store className="h-3 w-3 mr-1" /> Caixas das lojas
                  </Button>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" onClick={() => handleNewOrder("sale")} disabled={!currentCashRegister} className="gap-1">
              <Plus className="h-4 w-4" /> Nova venda
            </Button>
            <Button size="sm" variant="secondary" onClick={() => handleNewOrder("os")} disabled={!currentCashRegister} className="gap-1">
              <ClipboardList className="h-4 w-4" /> Nova OS
            </Button>
            <Button size="sm" variant="outline" onClick={() => handleNewOrder("sale", true)} className="gap-1" title="Monte a venda e mande ao caixa (não precisa de caixa aberto)">
              <Send className="h-4 w-4" /> Pré-venda
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="outline" className="gap-1"><ShoppingCart className="h-4 w-4" /> Pedidos <ChevronDown className="h-3 w-3" /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-64">
                <DropdownMenuItem onClick={() => setQuotesOpen(true)}><FileText className="h-4 w-4 mr-2" /> Orçamentos</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setConsignmentsOpen(true)}><PackageOpen className="h-4 w-4 mr-2" /> Consignados</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setPickingOpen(true)}><PackageSearch className="h-4 w-4 mr-2" /> Separação de pedidos</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild><Link to="/pdv/mesas"><UtensilsCrossed className="h-4 w-4 mr-2" /> Mesas e comandas</Link></DropdownMenuItem>
                <DropdownMenuItem asChild><Link to="/pdv/delivery"><Send className="h-4 w-4 mr-2" /> Delivery e retirada</Link></DropdownMenuItem>
                <DropdownMenuItem asChild><Link to="/pdv/cozinha"><UtensilsCrossed className="h-4 w-4 mr-2" /> Cozinha</Link></DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="outline" className="gap-1"><BarChart3 className="h-4 w-4" /> Relatórios <ChevronDown className="h-3 w-3" /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-64">
                <DropdownMenuItem onClick={() => setReportOpen(true)}><BarChart3 className="h-4 w-4 mr-2" /> Vendas, comissão e curva ABC</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setReconciliationOpen(true)}><Scale className="h-4 w-4 mr-2" /> Conciliação da maquininha</DropdownMenuItem>
                {currentCashRegister && <DropdownMenuItem onClick={() => setShowCashDashboard(true)}><PieChart className="h-4 w-4 mr-2" /> Resumo do caixa</DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="outline" className="gap-1"><Settings className="h-4 w-4" /> Configurar <ChevronDown className="h-3 w-3" /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-72">
                <DropdownMenuItem onClick={() => setExtrasOpen(true)}><Settings className="h-4 w-4 mr-2" /> Configurações do caixa (Pix, atalhos, balança, cashback)</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setTerminalsOpen(true)}><CreditCard className="h-4 w-4 mr-2" /> Maquininhas de cartão</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setPermissionsOpen(true)}><ShieldCheck className="h-4 w-4 mr-2" /> Permissões dos operadores</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setShortcutsOpen(true)}><Keyboard className="h-4 w-4 mr-2" /> Teclas de atalho</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            {pendingApprovals.length > 0 && (
              <Button size="sm" variant="destructive" onClick={() => setApprovalsOpen(true)} className="gap-1">
                <ShieldCheck className="h-4 w-4" /> Descontos para aprovar ({pendingApprovals.length})
              </Button>
            )}
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <Select value={listView} onValueChange={(v) => setListView(v as "register" | "open_os")}>
                <SelectTrigger className="h-8 w-44"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="register">Vendas deste caixa</SelectItem>
                  <SelectItem value="open_os">OS em aberto</SelectItem>
                </SelectContent>
              </Select>
              <div className="relative">
                <Search className="absolute left-2 top-2 h-4 w-4 text-muted-foreground" />
                <Input placeholder="Buscar venda..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-48 h-8 pl-8" />
              </div>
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
              <Card><CardContent className="p-3 text-center"><div className="text-lg font-bold">{brl(Number(currentCashRegister.opening_balance))}</div><div className="text-xs text-muted-foreground">Saldo Inicial</div></CardContent></Card>
              <Card><CardContent className="p-3 text-center"><div className="text-lg font-bold text-green-600 dark:text-green-400">{brl(salesToday)}</div><div className="text-xs text-muted-foreground">Vendas ({orders.length})</div></CardContent></Card>
              <Card><CardContent className="p-3 text-center"><div className="text-lg font-bold text-blue-600 dark:text-blue-400">{paidToday}</div><div className="text-xs text-muted-foreground">Vendas Pagas</div></CardContent></Card>
              <Card><CardContent className="p-3 text-center"><div className={`text-lg font-bold ${movementsNet >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}>{brl(movementsNet)}</div><div className="text-xs text-muted-foreground">Movimentações</div></CardContent></Card>
              <Card><CardContent className="p-3 text-center"><div className="text-lg font-bold">{brl(expectedCash)}</div><div className="text-xs text-muted-foreground">Dinheiro esperado na gaveta</div></CardContent></Card>
              <Card><CardContent className="p-3"><div className="text-xs space-y-1">
                {Object.entries(paymentBreakdown).map(([k, v]) => (
                  <div key={k} className="flex justify-between"><span className="capitalize">{paymentMethods.find(m => m.value === k)?.label || k}</span><span className="font-medium">{brl(Number(v))}</span></div>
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
                        <Tooltip formatter={(v: number) => `${brl(v)}`} />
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
                          <span className="font-bold text-sm text-primary">{brl(s.value)}</span>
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
                    <span className="font-medium">{brl(Number(m.amount))}</span>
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
                    setItems(data?.map((i: any) => ({ id: i.id, description: i.description, quantity: Number(i.quantity), unit_price: Number(i.unit_price), discount: Number(i.discount) || 0, product_id: i.product_id })) || []);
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
                        <span className="font-bold text-sm">{brl(Number(order.total_value))}</span>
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
        <DialogContent className="max-w-[98vw] w-full h-[96vh] p-0 gap-0 overflow-hidden flex flex-col">
          {/* Barra superior da venda */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b bg-primary px-4 py-2 pr-12 text-primary-foreground">
            <div className="flex items-center gap-3 min-w-0">
              <ShoppingCart className="h-5 w-5 shrink-0" />
              <div className="min-w-0">
                <h2 className="font-bold leading-tight truncate">{formData.title}</h2>
                <p className="text-xs opacity-90 truncate">
                  {editingOrder ? statusMap[formData.status]?.label : formData.status === "completed" ? "Nova venda" : "Nova"} · {currentStore?.name || "Loja"} · {format(new Date(), "dd/MM/yyyy HH:mm")}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs">
              {presaleMode && <Badge variant="secondary" className="gap-1"><Send className="h-3 w-3" />Pré-venda: vai para o caixa</Badge>}
              {selectedContactId && priceTable && <Badge variant="secondary" title="Preços da tabela do cliente">Tabela: {priceTable.name}</Badge>}
              {selectedContact && <Badge variant="secondary" className="gap-1"><User className="h-3 w-3" />{selectedContact.name}</Badge>}
              {!editingOrder && (
                <button type="button" onClick={holdAndClose} title={`Pôr esta venda de lado e atender o próximo (${sk.hold})`}>
                  <Badge variant="secondary" className="gap-1 cursor-pointer"><PauseCircle className="h-3 w-3" />{sk.hold} espera</Badge>
                </button>
              )}
              <button type="button" onClick={() => { refreshHeld(); setHeldOpen(true); }} title={`Vendas em espera (${sk.held})`}>
                <Badge variant="secondary" className="gap-1 cursor-pointer">{sk.held} em espera ({heldList.length + presales.length})</Badge>
              </button>
              <button type="button" onClick={() => setShortcutsOpen(true)} title="Ver todas as teclas de atalho">
                <Badge variant="secondary" className="gap-1 cursor-pointer"><Keyboard className="h-3 w-3" />{sk.help} atalhos · {sk.finish} finalizar</Badge>
              </button>
            </div>
          </div>

          <div className="flex flex-1 min-h-0 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
            {/* ===== Esquerda: produto, cliente e detalhes ===== */}
            <div className="flex w-full shrink-0 flex-col border-b lg:w-[44%] lg:shrink lg:border-b-0 lg:border-r bg-muted/20 lg:min-h-0">
              <Tabs value={saleTab} onValueChange={(v) => (v === "payment" ? openPayment() : setSaleTab(v))} className="flex flex-1 flex-col min-h-0">
                <TabsList className={`m-3 mb-0 grid ${presaleMode ? "grid-cols-3" : "grid-cols-4"}`}>
                  <TabsTrigger value="product"><Box className="h-4 w-4 mr-1" /> Produto</TabsTrigger>
                  <TabsTrigger value="customer"><User className="h-4 w-4 mr-1" /> Cliente</TabsTrigger>
                  {!presaleMode && <TabsTrigger value="payment"><DollarSign className="h-4 w-4 mr-1" /> Pagamento</TabsTrigger>}
                  <TabsTrigger value="details"><ClipboardList className="h-4 w-4 mr-1" /> Detalhes</TabsTrigger>
                </TabsList>

                <TabsContent value="product" className="flex flex-1 flex-col gap-3 p-3 m-0 min-h-0">
                  <div className="relative">
                    <Search className="absolute left-3 top-3 h-5 w-5 text-muted-foreground" />
                    <Input
                      id="product-search"
                      autoFocus
                      placeholder="Pesquise por descrição, código (SKU) ou código de barras"
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          if (addScaleLabel(productSearch.trim())) { setProductSearch(""); return; }
                          const exact = products.find((p: any) => [p.sku, p.barcode, p.gtin].includes(productSearch.trim()));
                          const pick = exact || (productSearch.trim() ? filteredProducts[0] : focusProduct);
                          if (pick && pick === focusProduct) { addFocused(); return; }
                          if (pick) { if (exact) { addItem(exact); setProductSearch(""); } else selectProduct(pick); }
                        }
                      }}
                      className={`h-11 pl-10 text-base bg-background ${cameraScanSupported() ? "pr-12" : ""}`}
                    />
                    {cameraScanSupported() && (
                      <Button type="button" size="icon" variant="ghost" className="absolute right-1 top-1 h-9 w-9" title="Ler código pela câmera" aria-label="Ler código pela câmera" onClick={() => setCameraOpen(true)}>
                        <Camera className="h-5 w-5" />
                      </Button>
                    )}
                    {productSearch.trim() && (
                      <div className="absolute z-20 mt-1 w-full rounded-md border bg-popover shadow-lg max-h-72 overflow-auto">
                        {filteredProducts.slice(0, 30).map((product: any) => (
                          <button key={product.id} type="button" onClick={() => selectProduct(product)} className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-accent">
                            <div className="h-9 w-9 shrink-0 rounded bg-muted flex items-center justify-center overflow-hidden">
                              {product.image_url ? <img src={product.image_url} alt="" className="h-9 w-9 object-cover" /> : <Box className="h-4 w-4 text-muted-foreground" />}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium">{product.name}</p>
                              <p className="text-xs text-muted-foreground">{product.sku || product.barcode || "sem código"}{stockLabel(product)}</p>
                              {promoLabel(product) && <p className="text-xs font-medium text-orange-600">{promoLabel(product)}</p>}
                            </div>
                            <span className="text-sm font-semibold">{brl(Number(product.unit_price))}</span>
                          </button>
                        ))}
                        {filteredProducts.length === 0 && <p className="p-3 text-sm text-muted-foreground">Nenhum produto encontrado.</p>}
                      </div>
                    )}
                  </div>

                  {/* Item em foco: confere e ajusta antes de lançar */}
                  <div className="rounded-lg border bg-card p-3">
                    {focusProduct ? (
                      <div className="flex gap-3">
                        <div className="h-24 w-24 shrink-0 rounded-md bg-muted flex items-center justify-center overflow-hidden">
                          {focusProduct.image_url ? <img src={focusProduct.image_url} alt="" className="h-24 w-24 object-cover" /> : <Box className="h-8 w-8 text-muted-foreground" />}
                        </div>
                        <div className="min-w-0 flex-1 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-semibold leading-tight">{focusProduct.name}</p>
                              <p className="text-xs text-muted-foreground">{focusProduct.sku || focusProduct.barcode || "sem código"}</p>
                              {promoLabel(focusProduct) && <p className="mt-0.5 flex items-center gap-1 text-xs font-medium text-orange-600"><Tag className="h-3 w-3" /> {promoLabel(focusProduct)}</p>}
                            </div>
                            <button type="button" title={favoriteIds.includes(focusProduct.id) ? "Tirar dos favoritos" : "Destacar nos favoritos"} onClick={() => toggleFavorite(focusProduct.id)}>
                              <Star className={`h-5 w-5 ${favoriteIds.includes(focusProduct.id) ? "fill-amber-400 text-amber-400" : "text-muted-foreground"}`} />
                            </button>
                          </div>
                          <div className="grid grid-cols-3 gap-2">
                            <div><Label className="text-[11px]">Preço</Label><Input type="number" className="h-8" value={focusPrice} onChange={(e) => { setFocusPrice(Number(e.target.value)); setFocusManual(true); }} disabled={!userPermissions?.can_change_price} /></div>
                            <div><Label className="text-[11px]">Quantidade</Label><Input type="number" className="h-8" min="0.001" step="1" value={focusQty} onChange={(e) => changeFocusQty(Number(e.target.value))} /></div>
                            <div><Label className="text-[11px]">Desconto</Label><DiscountInput value={focusDiscount} base={focusQty * focusPrice} onChange={(v) => { setFocusDiscount(v); setFocusManual(true); }} disabled={!userPermissions?.can_give_discount} /></div>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-sm">Subtotal <b>{brl(Math.max(0, focusQty * focusPrice - focusDiscount))}</b></span>
                            <Button size="sm" onClick={addFocused}><Plus className="h-4 w-4 mr-1" /> Adicionar (Enter)</Button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center gap-3 py-4 text-sm text-muted-foreground">
                        <ScanBarcode className="h-8 w-8" />
                        <p>Pesquise ou passe o leitor no código de barras. O produto aparece aqui para conferir quantidade, preço e desconto.</p>
                      </div>
                    )}
                  </div>

                  {/* Favoritos */}
                  <div className={`max-h-64 flex-col rounded-lg border bg-card min-h-0 lg:flex lg:max-h-none lg:flex-1 ${favoriteProducts.length ? "flex" : "hidden"}`}>
                    <div className="flex items-center justify-between rounded-t-lg bg-primary/90 px-3 py-1.5 text-primary-foreground">
                      <span className="text-sm font-semibold flex items-center gap-1"><Star className="h-4 w-4" /> Favoritos</span>
                      <div className="flex gap-1">
                        <button type="button" className={`rounded px-2 py-0.5 text-xs ${favoritesView === "blocks" ? "bg-white/25" : ""}`} onClick={() => setFavoritesView("blocks")}>Blocos</button>
                        <button type="button" className={`rounded px-2 py-0.5 text-xs ${favoritesView === "list" ? "bg-white/25" : ""}`} onClick={() => setFavoritesView("list")}>Lista</button>
                      </div>
                    </div>
                    <ScrollArea className="flex-1 p-2">
                      {favoriteProducts.length === 0 ? (
                        <p className="p-3 text-xs text-muted-foreground">Marque a estrela de um produto para ele aparecer aqui e entrar na venda com um clique.</p>
                      ) : favoritesView === "blocks" ? (
                        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                          {favoriteProducts.map((product: any) => (
                            <button key={product.id} type="button" onClick={() => addItem(product)} className="rounded-lg border bg-background p-2 text-left hover:border-primary hover:shadow-sm">
                              <div className="mb-1 flex h-14 items-center justify-center overflow-hidden rounded bg-muted">
                                {product.image_url ? <img src={product.image_url} alt="" className="h-14 w-full object-cover" /> : <Box className="h-5 w-5 text-muted-foreground" />}
                              </div>
                              <p className="truncate text-xs font-medium">{product.name}</p>
                              <p className="text-xs font-semibold text-primary">{brl(Number(product.unit_price))}</p>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="divide-y">
                          {favoriteProducts.map((product: any) => (
                            <button key={product.id} type="button" onClick={() => addItem(product)} className="flex w-full items-center justify-between px-2 py-1.5 text-left text-sm hover:bg-accent">
                              <span className="truncate">{product.name}</span><span className="font-semibold">{brl(Number(product.unit_price))}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </ScrollArea>
                  </div>
                </TabsContent>

                <TabsContent value="customer" className="flex-1 space-y-3 p-3 m-0 overflow-auto">
                  <div className="space-y-1">
                    <Label className="text-xs">Cliente</Label>
                    <div className="flex gap-2">
                      <Select value={selectedContactId || "none"} onValueChange={(v) => setSelectedContactId(v === "none" ? null : v)}>
                        <SelectTrigger className="h-10"><SelectValue placeholder="Consumidor não identificado" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Consumidor não identificado</SelectItem>
                          {contacts.map((c: any) => <SelectItem key={c.id} value={c.id}>{c.name}{c.phone ? ` · ${c.phone}` : ""}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <Button variant="outline" className="h-10 shrink-0" onClick={() => setNewContactDialog(true)}><UserPlus className="h-4 w-4 mr-1" /> Novo</Button>
                    </div>
                  </div>
                  {selectedContact ? (
                    <div className="rounded-lg border bg-card p-3 text-sm space-y-1">
                      <p className="font-semibold">{selectedContact.name}</p>
                      {selectedContact.phone && <p className="text-muted-foreground">Telefone: {selectedContact.phone}</p>}
                      {selectedContactDoc && <p className="text-muted-foreground">CPF/CNPJ: {selectedContactDoc}</p>}
                      <p className={creditBalance > 0 ? "font-medium text-green-600 dark:text-green-400" : "text-muted-foreground"}>
                        Crédito na loja (devolução e cashback): {brl(creditBalance)}
                      </p>
                      {customerStatus?.credit_limit != null && (
                        <p className="text-muted-foreground">
                          Limite do crediário: {brl(customerStatus.credit_limit)} · em aberto {brl(customerStatus.open)} ·{" "}
                          <span className={customerStatus.available && customerStatus.available > 0 ? "font-medium text-foreground" : "font-medium text-destructive"}>disponível {brl((customerStatus.available ?? 0))}</span>
                        </p>
                      )}
                      {customerStatus && customerStatus.overdue_count > 0 && (
                        <p className="flex items-center gap-1 font-medium text-destructive">
                          <AlertCircle className="h-4 w-4" /> {customerStatus.overdue_count} parcela(s) vencida(s): {brl(customerStatus.overdue)}
                        </p>
                      )}
                      <Button type="button" variant="link" size="sm" className="h-auto p-0" onClick={() => setSheetContactId(selectedContact.id)}>Ver ficha financeira</Button>
                      {contactReservations.length > 0 && (
                        <div className="mt-2 space-y-1 border-t pt-2">
                          <p className="text-xs font-semibold uppercase text-muted-foreground">Reservado para este cliente</p>
                          {contactReservations.map((r: any) => (
                            <div key={r.id} className="flex items-center justify-between gap-2">
                              <span>{r.product_name} × {Number(r.quantity)}{r.expires_at && <span className="text-xs text-muted-foreground"> · até {format(new Date(String(r.expires_at).slice(0, 10) + "T12:00:00"), "dd/MM")}</span>}</span>
                              {reservationIds.includes(r.id)
                                ? <Badge variant="secondary">Na venda</Badge>
                                : <Button size="sm" variant="outline" className="h-7" onClick={() => addReservation(r)}>Adicionar à venda</Button>}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">Sem cliente, a venda sai como consumidor não identificado. Para carnê, boleto, crédito da loja ou crédito de devolução, escolha o cliente.</p>
                  )}
                </TabsContent>

                <TabsContent value="details" className="flex-1 p-3 space-y-3 overflow-auto m-0">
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
                    <div className="space-y-1"><Label className="text-xs">{editingOrder ? "Status" : "Status ao salvar"}</Label>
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
                {/* Pagamento na própria tela da venda: os itens continuam à vista ao lado */}
                <TabsContent value="payment" className="flex-1 space-y-3 overflow-auto p-3 m-0">
                  <div className="flex items-end justify-between rounded-lg border bg-card p-3">
                    <div>
                      <p className="text-xs uppercase tracking-wide text-muted-foreground">{editingOrder ? "Atualizar venda" : "Total a pagar"}</p>
                      <p className="text-2xl font-bold text-primary">{brl(total)}</p>
                    </div>
                    <div className="text-right text-xs text-muted-foreground">
                      <p>Subtotal {brl(subtotal)}{discount > 0 ? ` − desconto ${brl(discount)}` : ""}</p>
                      <p>Cliente: {selectedContact?.name || "não identificado"}</p>
                    </div>
                  </div>
                  <div className="space-y-3">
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
                          credit_installments: "🔄", internal_credit: "🏷️", store_credit: "🎟️",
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
                            <NumberField id={`pay-amount-${idx}`} className="h-7 text-sm" value={p.amount} decimals={2} onValueChange={(v) => updatePayment(idx, "amount", v)} disabled={!!p.tef_transaction_id} aria-label={`Valor em ${methodInfo?.label || p.method}`} />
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
                          {p.method === "pix_manual" && pixReady(pdvConfig) && p.amount > 0 && (
                            <Button type="button" size="sm" variant="outline" className="h-7 w-full text-xs" onClick={() => setPixAmount(Math.round(p.amount * 100) / 100)}>
                              <QrCode className="mr-1 h-3 w-3" /> Mostrar QR Code do Pix
                            </Button>
                          )}
                          {idx === cashIndex && (
                            <div className="space-y-1 pt-1">
                              <div className="flex items-center gap-2">
                                <Label className="text-xs whitespace-nowrap">Recebido:</Label>
                                <NumberField className="h-7 text-sm" value={cashReceived} decimals={2} onValueChange={setCashReceived} aria-label="Dinheiro recebido" />
                              </div>
                              {cashReceived > 0 && (
                                <div className={`text-xs font-bold ${cashReceived >= p.amount ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}>
                                  {cashReceived >= p.amount ? `Troco: ${brl(cashReceived - p.amount)}` : `Faltam ${brl(p.amount - cashReceived)} em dinheiro`}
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
                              {p.installments}x de {brl((p.amount / p.installments))}
                            </div>
                          )}
                          {p.tef_transaction_id && (
                            <div className="text-[11px] text-green-700 dark:text-green-400">
                              Maquininha: NSU {p.tef_nsu}{p.tef_brand ? ` · ${p.tef_brand}` : ""}{p.tef_last4 ? ` ••••${p.tef_last4}` : ""}
                              {p.tef_simulated && <span className="text-amber-600"> · simulado</span>}
                            </div>
                          )}
                        </div>
                        );
                      })}
                      {overLimit && (
                        <p className="flex items-start gap-1 rounded-lg border border-destructive/40 bg-destructive/5 p-2 text-xs text-destructive">
                          <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" /> A prazo passa do limite do cliente: disponível {brl((customerStatus?.available ?? 0))}. Ajuste o valor ou use outra forma.
                        </p>
                      )}
                      {payments.length > 0 && (
                        <div className="space-y-0.5 rounded-lg bg-muted/50 p-2 text-xs">
                          <div className="flex justify-between"><span>Pago</span><b>{brl(totalPaid)}</b></div>
                          {remaining > 0.009 && <div className="flex justify-between text-destructive"><span>Falta</span><b>{brl(remaining)}</b></div>}
                          {overPaid > 0.009 && (payments[cashIndex] ? <div className="flex justify-between text-green-700 dark:text-green-400"><span>Troco (dinheiro)</span><b>{brl(overPaid)}</b></div>
                            : <div className="flex justify-between text-destructive"><span>Passou do total</span><b>{brl(overPaid)}</b></div>)}
                        </div>
                      )}
                      {/* Formas sempre à mostra: dá para dividir a venda em quantas formas quiser */}
                      <div className={`space-y-2 rounded-lg border-2 border-dashed p-3 ${remaining > 0 ? "border-primary/30 bg-primary/5" : "border-border"}`}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-primary">{payments.length ? "Adicionar outra forma" : "Escolha a forma"}</span>
                          <div className="flex items-center gap-1">
                            <Label htmlFor="pay-value" className="text-[11px] text-muted-foreground whitespace-nowrap">Valor</Label>
                            <NumberField id="pay-value" className="h-7 w-28 text-sm" value={payValue} decimals={2} onValueChange={setPayValue} placeholder={remaining > 0 ? remaining.toFixed(2).replace(".", ",") : "0,00"} aria-label="Valor da próxima forma de pagamento" />
                          </div>
                        </div>
                        <p className="text-[11px] text-muted-foreground">Digite o valor e clique na forma. Sem valor, a forma fica com o que falta{payments.length ? "; ao mudar um valor acima, a última forma se ajusta sozinha" : ""}.</p>
                        <div className="grid grid-cols-2 gap-1.5">
                          {paymentMethods.filter(m => m.value !== "store_credit" || creditBalance > 0).map(m => {
                            const iconMap: Record<string, string> = {
                              pix_gateway: "⚡", pix_manual: "📱", credit_card: "💳", debit_card: "💳",
                              cash: "💵", carne: "📋", boleto: "📄", transfer: "🏦",
                              credit_installments: "🔄", internal_credit: "🏷️", store_credit: "🎟️",
                            };
                            const isSelected = payments.some(p => p.method === m.value);
                            return (
                              <button
                                key={m.value}
                                type="button"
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
                      {items.length > 0 && payments.length === 0 && total > 0 && (
                        <div className="p-2 bg-destructive/10 border border-destructive/30 rounded text-xs text-destructive font-medium text-center">
                          <AlertCircle className="h-3 w-3 inline mr-1" />
                          Selecione pelo menos uma forma de pagamento
                        </div>
                      )}
                    </div>
                  </div>
                    <div className="space-y-2 border-t pt-3">
                      <p className="text-xs font-semibold">Ao fechar a venda</p>
                      <div className="flex flex-wrap gap-4 text-sm">
                        <label className="flex items-center gap-2"><Checkbox checked={afterPrint} onCheckedChange={(v) => setAfterPrint(!!v)} /> Imprimir comprovante</label>
                        {fiscalActive && <label className="flex items-center gap-2"><Checkbox checked={afterNfce} onCheckedChange={(v) => setAfterNfce(!!v)} /> Gerar NFC-e</label>}
                      </div>
                      <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <span>Forma de pagamento padrão:</span>
                        <Select value={defaultPayment || "none"} onValueChange={(v) => setDefaultPayment(v === "none" ? "" : v)}>
                          <SelectTrigger className="h-7 w-44"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">Nenhuma</SelectItem>
                            {paymentMethods.filter((m) => !ON_ACCOUNT.includes(m.value) && m.value !== "store_credit").map((m) => <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>)}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    <p className="text-xs text-muted-foreground">Confira e clique em <b>{editingOrder ? "Salvar" : "Fechar venda"}</b> (ou {sk.finish}), embaixo do total.</p>
                    <Button variant="outline" className="w-full" onClick={() => setPaymentOpen(false)}>Voltar aos produtos</Button>
                </TabsContent>
              </Tabs>
            </div>

            {/* ===== Direita: itens da venda e total (no celular o total fica preso embaixo) ===== */}
            <div className="flex flex-col lg:flex-1 lg:min-h-0">
              <div className="flex items-center justify-between border-b bg-card px-3 py-2">
                <h3 className="font-semibold text-sm flex items-center gap-2"><ShoppingCart className="h-4 w-4" /> Itens da venda ({items.length})</h3>
                <Button size="sm" variant="ghost" onClick={() => addItem()}><Plus className="h-4 w-4 mr-1" /> Item avulso</Button>
              </div>
              <ScrollArea className="min-h-[8rem] lg:flex-1">
                {items.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center gap-2 p-10 text-center text-muted-foreground">
                    <ShoppingCart className="h-10 w-10" />
                    <p className="text-sm">Nenhum item na venda. Pesquise um produto à esquerda ou use o leitor de código de barras.</p>
                  </div>
                ) : (
                  <div className="text-sm">
                    {/* Cabeçalho só na tela larga; no celular cada campo tem o nome em cima */}
                    <div className="sticky top-0 z-10 hidden md:grid grid-cols-[2rem_minmax(0,1fr)_5.5rem_6.5rem_7.5rem_6.5rem_2.25rem] gap-2 bg-muted/60 px-2 py-1.5 text-xs text-muted-foreground">
                      <span>#</span><span>Produto</span><span className="text-right">Qtd</span><span className="text-right">Unitário</span><span className="text-right">Desconto</span><span className="text-right">Subtotal</span><span />
                    </div>
                    {items.map((item, idx) => (
                      <div key={idx} className="grid grid-cols-[2rem_minmax(0,1fr)_2.25rem] items-center gap-x-2 gap-y-1 border-b px-2 py-1.5 hover:bg-muted/30 md:grid-cols-[2rem_minmax(0,1fr)_5.5rem_6.5rem_7.5rem_6.5rem_2.25rem]">
                        <span className="text-xs text-muted-foreground">{String(idx + 1).padStart(2, "0")}</span>
                        <div className="min-w-0">
                          <ItemProductPicker
                            value={item.description}
                            onChange={(v) => updateItem(idx, "description", v)}
                            linked={!!item.product_id}
                            products={products}
                            stockLabel={stockLabel}
                            onPick={(p) => pickItemProduct(idx, p)}
                            autoFocus={newRow === idx}
                            id={`item-desc-${idx}`}
                          />
                          {!item.product_id && <p className="px-1 text-[10px] text-muted-foreground">Item avulso: digite para procurar no estoque</p>}
                        </div>
                        <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive md:order-last" onClick={() => removeItem(idx)} aria-label="Remover item"><Trash2 className="h-4 w-4" /></Button>
                        <div className="col-span-3 grid grid-cols-4 gap-2 md:contents">
                          <label className="space-y-0.5"><span className="text-[10px] text-muted-foreground md:hidden">Qtd</span>
                            <NumberField value={item.quantity} onValueChange={(v) => updateItem(idx, "quantity", v)} className="h-8 text-right" aria-label={`Quantidade do item ${idx + 1}`} /></label>
                          <label className="space-y-0.5"><span className="text-[10px] text-muted-foreground md:hidden">Unitário</span>
                            <NumberField value={item.unit_price} decimals={2} onValueChange={(v) => updateItem(idx, "unit_price", v)} className="h-8 text-right" disabled={!!item.product_id && !userPermissions?.can_change_price} aria-label={`Preço do item ${idx + 1}`} /></label>
                          <label className="space-y-0.5"><span className="text-[10px] text-muted-foreground md:hidden">Desconto</span>
                            <DiscountInput value={item.discount || 0} base={item.quantity * item.unit_price} onChange={(v) => updateItem(idx, "discount", v)} disabled={!userPermissions?.can_give_discount} /></label>
                          <div className="space-y-0.5 text-right"><span className="block text-[10px] text-muted-foreground md:hidden">Subtotal</span>
                            <span className="font-semibold leading-8">{brl(itemTotal(item))}</span></div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </ScrollArea>

              <div className="sticky bottom-0 z-20 border-t bg-card p-3 space-y-2 lg:static lg:max-h-[70%] lg:shrink-0 lg:overflow-y-auto">
                <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 text-sm">
                  <span className="hidden text-muted-foreground sm:inline">Itens: <b className="text-foreground">{items.reduce((s, i) => s + Number(i.quantity || 0), 0)}</b></span>
                  <span className="text-muted-foreground">Subtotal: <b className="text-foreground">{brl(subtotal)}</b></span>
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground"><span className="hidden sm:inline">Desconto na venda</span><span className="sm:hidden">Desconto</span></span>
                    <div id="sale-discount"><DiscountInput className="w-32" value={discount} base={subtotal} onChange={setDiscount} disabled={!userPermissions?.can_give_discount} /></div>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-3 rounded-lg bg-muted/50 px-3 py-2 sm:flex-wrap sm:px-4 sm:py-3">
                  <div className="shrink-0">
                    <p className="text-xs uppercase tracking-wide text-muted-foreground">Total</p>
                    <p className="text-2xl font-bold text-primary sm:text-3xl">{brl(total)}</p>
                    {discount > 0 && <p className="text-xs text-muted-foreground">Subtotal {brl(subtotal)} − desconto {brl(discount)}</p>}
                  </div>
                  <div className="flex flex-wrap justify-end gap-2">
                    {!editingOrder && (
                      <Button variant="outline" className="h-12 w-10 px-0 sm:w-auto sm:px-4" disabled={items.length === 0} onClick={() => setSaveQuoteOpen(true)} title="Guardar como orçamento para o cliente aprovar" aria-label="Orçamento">
                        <FileText className="h-4 w-4 sm:mr-1" /><span className="hidden sm:inline">Orçamento</span>
                      </Button>
                    )}
                    {!editingOrder && !consignmentRef.current && !quoteRef.current && (
                      <Button variant="outline" className="h-12 w-10 px-0 sm:w-auto sm:px-4" disabled={!items.some((i) => i.product_id)} onClick={() => setSaveConsignmentOpen(true)} title="Mandar os produtos em consignado com o cliente" aria-label="Consignado">
                        <PackageOpen className="h-4 w-4 sm:mr-1" /><span className="hidden sm:inline">Consignado</span>
                      </Button>
                    )}
                    <Button variant="outline" className="h-12 w-10 px-0 sm:w-auto sm:px-4" disabled={items.length === 0} onClick={() => { setReceiptType("cupom"); setReceiptOpen(true); }} title="Imprimir" aria-label="Imprimir">
                      <Printer className="h-4 w-4 sm:mr-1" /><span className="hidden sm:inline">Imprimir</span>
                    </Button>
                    <Button className="h-12 px-4 text-base sm:px-8" onClick={() => f2Ref.current()} disabled={!formData.title || (items.length === 0 && !editingOrder) || saveMutation.isPending}
                      title={paymentOpen && closingSale && remaining > 0.009 ? `Faltam ${brl(remaining)} para fechar a venda` : undefined}>
                      {saveMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                      {presaleMode ? <><Send className="h-4 w-4 mr-1" /> Enviar ao caixa</> : paymentOpen ? (editingOrder ? "Salvar" : "Fechar venda") : editingOrder ? "Atualizar" : "Finalizar"}<span className="hidden sm:inline">{" "}({sk.finish})</span>
                    </Button>
                  </div>
                </div>
                <RtcTaxEstimate tenantId={editingOrder?.tenant_id || tenantId} items={items} discount={discount} />
                {editingOrder && (
                  <div className="grid grid-cols-4 gap-1">
                    <Button variant="outline" size="sm" className="text-xs" disabled={!["completed", "delivered"].includes(editingOrder.status)} onClick={() => { setReturnOrderId(editingOrder.id); setReturnOpen(true); }}><RotateCcw className="h-3 w-3 mr-1" /> Devolução</Button>
                    <Button variant="outline" size="sm" className="text-xs" onClick={() => { setReceiptType("receipt"); setReceiptOpen(true); }}>Recibo</Button>
                    <Button variant="outline" size="sm" className="text-xs" onClick={() => { setReceiptType("cupom"); setReceiptOpen(true); }}>Comprovante</Button>
                    <Button variant="destructive" size="sm" className="text-xs" disabled={editingOrder.status === "cancelled"} onClick={async () => {
                      if (!userPermissions?.can_cancel_sale) {
                        toast({ title: "Sem permissão para cancelar vendas", variant: "destructive" }); return;
                      }
                      const reason = await perguntar("Motivo do cancelamento. O estoque volta e as parcelas em aberto são canceladas.", { minimo: 0, placeholder: "Opcional", confirmar: "Cancelar venda" });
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
                    {editingOrder.status !== "cancelled" && (
                      <Button variant="outline" size="sm" className="text-xs col-span-4" disabled={["pending", "picking"].includes(editingOrder.picking_status)} onClick={async () => {
                        try {
                          const r = await pdv<{ order: { picking_status: string } }>({ action: "picking_request", tenant_id: tenantId, id: editingOrder.id });
                          setEditingOrder({ ...editingOrder, picking_status: r.order.picking_status });
                          toast({ title: "Pedido na fila de separação", description: "Abra Separação para bipar os itens." });
                          queryClient.invalidateQueries({ queryKey: ["picking"] });
                        } catch (err: any) {
                          toast({ title: t("common.error"), description: err.message, variant: "destructive" });
                        }
                      }}><PackageSearch className="h-3 w-3 mr-1" />
                        {editingOrder.picking_status === "done" ? "Separado · separar de novo" : ["pending", "picking"].includes(editingOrder.picking_status) ? "Na fila de separação" : "Separar"}
                      </Button>
                    )}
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
                  <div className="p-3 border rounded bg-card"><span className="text-muted-foreground block text-xs">Saldo Inicial</span><span className="font-bold">{brl(Number(selectedClosedRegister.opening_balance))}</span></div>
                  <div className="p-3 border rounded bg-card"><span className="text-muted-foreground block text-xs">{isOpen ? "Vendas" : "Saldo Real"}</span><span className="font-bold">{isOpen ? `${brl(regTotal)}` : `${brl(Number(selectedClosedRegister.closing_balance || 0))}`}</span></div>
                </div>

                {!isOpen && (
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div className="p-3 border rounded bg-card"><span className="text-muted-foreground block text-xs">Saldo Esperado</span><span className="font-bold">{brl(Number(selectedClosedRegister.expected_balance || 0))}</span></div>
                    <div className="p-3 border rounded bg-card"><span className="text-muted-foreground block text-xs">Diferença</span><span className={`font-bold ${Number(selectedClosedRegister.difference || 0) === 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}>{brl(Number(selectedClosedRegister.difference || 0))}</span></div>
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
                              <Tooltip formatter={(v: number) => `${brl(v)}`} />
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
                              <Tooltip formatter={(v: number) => `${brl(v)}`} />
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
                  <h4 className="font-semibold text-sm mb-2">Vendas deste Caixa ({regSales.length} vendas — {brl(regTotal)} — {regPaid} pagas)</h4>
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
                            <span className="font-bold">{brl(Number(o.total_value))}</span>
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
                            <div className="font-bold text-sm">{brl(Number(reg.closing_balance || reg.opening_balance || 0))}</div>
                            {reg.status === "closed" && (
                              <div className={`text-xs ${Number(reg.difference || 0) === 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}>
                                Dif: {brl(Number(reg.difference || 0))}
                              </div>
                            )}
                          </div>
                          <Button variant="ghost" size="icon" className="h-8 w-8" title="Imprimir relatório do caixa" onClick={async (e) => {
                            e.stopPropagation();
                            try {
                              const r = await pdv<{ summary: any }>({ action: "summary", register_id: reg.id });
                              printCashReport(r.summary, { company: tenant?.name, store: currentStore?.name, openedBy: reg.opened_by_profile?.full_name, closedBy: reg.closed_by_profile?.full_name });
                            } catch (err: any) { toast({ title: t("common.error"), description: err.message, variant: "destructive" }); }
                          }}><Printer className="h-4 w-4" /></Button>
                          {reg.status === "closed" && (
                            <Button variant="ghost" size="icon" className="h-8 w-8" title="Reabrir caixa para corrigir lançamentos" onClick={async (e) => {
                              e.stopPropagation();
                              if (!confirm("Reabrir este caixa? Ele volta a receber vendas até ser fechado de novo.")) return;
                              try {
                                await pdv({ action: "reopen_register", register_id: reg.id });
                                toast({ title: "Caixa reaberto" });
                                refetchCash();
                                queryClient.invalidateQueries({ queryKey: ["all_cash_registers"] });
                              } catch (err: any) { toast({ title: t("common.error"), description: err.message, variant: "destructive" }); }
                            }}><Unlock className="h-4 w-4" /></Button>
                          )}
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
        <DialogContent className="max-w-xl max-h-[92vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Fechar Caixa</DialogTitle><DialogDescription>Conferência do caixa — {currentStore?.name}</DialogDescription></DialogHeader>
          {currentCashRegister && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div><span className="text-muted-foreground">Saldo Inicial:</span> <span className="font-bold">{brl(Number(currentCashRegister.opening_balance))}</span></div>
                <div><span className="text-muted-foreground">Vendas:</span> <span className="font-bold text-green-600 dark:text-green-400">{brl(salesToday)}</span></div>
                <div><span className="text-muted-foreground">Movimentações:</span> <span className="font-bold">{brl(movementsNet)}</span></div>
                <div><span className="text-muted-foreground">Esperado:</span> <span className="font-bold">{brl(expectedCash)}</span></div>
              </div>
              <div className="border-t pt-3 space-y-2">
                <h4 className="font-medium text-sm">Vendas por Forma de Pagamento</h4>
                {Object.entries(paymentBreakdown).map(([k, v]) => (
                  <div key={k} className="flex justify-between text-sm"><span>{paymentMethods.find(m => m.value === k)?.label || k}</span><span>{brl(Number(v))}</span></div>
                ))}
              </div>
              {sellerChartData.length > 0 && (
                <div className="border-t pt-3 space-y-2">
                  <h4 className="font-medium text-sm">Vendas por Vendedor</h4>
                  {sellerChartData.map((s, i) => (
                    <div key={i} className="flex justify-between text-sm"><span>{s.name} ({s.count})</span><span className="font-bold">{brl(s.value)}</span></div>
                  ))}
                </div>
              )}
              {cashSummary?.tef && (
                <div className="space-y-1 border-t pt-3">
                  <h4 className="font-medium text-sm">Cartão conferido pela maquininha</h4>
                  <div className="flex justify-between text-sm"><span>Aprovado na maquininha ({cashSummary.tef.count})</span><span>{brl(Number(cashSummary.tef.sales))}</span></div>
                  <div className="flex justify-between text-sm"><span>Lançado em cartão na venda</span><span>{brl(Number(cashSummary.tef.pdv_card_total))}</span></div>
                  {Number(cashSummary.tef.refunds) > 0 && (
                    <div className="flex justify-between text-sm"><span>Estornos na maquininha</span><span>- {brl(Number(cashSummary.tef.refunds))}</span></div>
                  )}
                  {Math.abs(Number(cashSummary.tef.difference)) < 0.005 ? (
                    <p className="text-xs text-green-600 dark:text-green-400">O cartão do caixa bate com a maquininha.</p>
                  ) : (
                    <p className="text-xs text-red-600 dark:text-red-400">
                      Diferença de {brl(Number(cashSummary.tef.difference))}
                      {Number(cashSummary.tef.difference) > 0
                        ? " lançado em cartão além do que passou na maquininha."
                        : " passou na maquininha e não entrou em nenhuma venda. Veja a conciliação."}
                    </p>
                  )}
                </div>
              )}
              <div className="space-y-2 border-t pt-3">
                <h4 className="font-medium text-sm">Conferência por forma de pagamento</h4>
                <p className="text-xs text-muted-foreground">Informe o que você contou na gaveta e o que fechou na maquininha e no extrato de cada forma.</p>
                <table className="w-full text-sm">
                  <thead className="text-xs text-muted-foreground"><tr><th className="text-left">Forma</th><th className="text-right">Esperado</th><th className="text-right w-28">Conferido</th><th className="text-right w-20">Diferença</th></tr></thead>
                  <tbody>
                    {Array.from(new Set(["cash", ...Object.keys(paymentBreakdown)])).filter((m) => !ON_ACCOUNT.includes(m) && m !== "store_credit").map((m) => {
                      const exp = m === "cash" ? expectedCash : Number(paymentBreakdown[m]) || 0;
                      const got = countedByMethod[m];
                      const diff = got === undefined ? null : got - exp;
                      return (
                        <tr key={m} className="border-t">
                          <td className="py-1">{m === "cash" ? "Dinheiro na gaveta" : paymentMethods.find(x => x.value === m)?.label || m}</td>
                          <td className="text-right whitespace-nowrap">{brl(exp)}</td>
                          <td className="py-1"><Input type="number" min="0" step="0.01" className="h-8 text-right" value={got ?? ""} placeholder={exp.toFixed(2)} onChange={(e) => setCountedByMethod({ ...countedByMethod, [m]: e.target.value === "" ? (undefined as any) : Number(e.target.value) })} /></td>
                          <td className={`text-right text-xs font-semibold ${diff === null ? "" : Math.abs(diff) < 0.005 ? "text-green-600" : "text-red-600"}`}>{diff === null ? "—" : diff.toFixed(2)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                {Object.keys(paymentBreakdown).some((m) => ON_ACCOUNT.includes(m) || m === "store_credit") && <p className="text-xs text-muted-foreground">Carnê, boleto, crédito da loja e crédito de devolução não são dinheiro recebido e não entram na conferência.</p>}
              </div>
              <Button className="w-full" variant="destructive" onClick={() => closeCashMutation.mutate()} disabled={closeCashMutation.isPending || countedByMethod.cash === undefined}>
                {closeCashMutation.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Confirmar fechamento e imprimir relatório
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

      <PdvShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} custom={pdvConfig?.shortcuts} />
      <CameraScanner open={cameraOpen} onOpenChange={setCameraOpen} onCode={handleBarcodeScan} />
      <PixQrDialog open={pixAmount !== null} onOpenChange={(o) => { if (!o) setPixAmount(null); }} settings={pdvConfig} amount={pixAmount ?? undefined} />
      <HeldSalesDialog open={heldOpen} onOpenChange={setHeldOpen} sales={heldList} onResume={resumeHeld} onDiscard={discardHeld}
        presales={currentCashRegister ? presales : []} onTakePresale={takePresale} onCancelPresale={cancelPresale} />
      <DiscountRequestDialog open={approvalAsk} onOpenChange={setApprovalAsk} tenantId={tenantId} items={items} discount={discount} contactId={selectedContactId}
        onApproved={(id) => { approvalRef.current = id; saveMutation.mutate(); }} />
      <QuotesDialog open={quotesOpen} onOpenChange={setQuotesOpen} tenantId={tenantId} onOpen={openQuote} />
      <PickingDialog open={pickingOpen} onOpenChange={setPickingOpen} tenantId={tenantId} />
      <ConsignmentsDialog open={consignmentsOpen} onOpenChange={setConsignmentsOpen} tenantId={tenantId} onSettle={settleConsignment} />
      <SaveConsignmentDialog open={saveConsignmentOpen} onOpenChange={setSaveConsignmentOpen} hasContact={!!selectedContactId} onSave={saveConsignment} />
      <SaveQuoteDialog open={saveQuoteOpen} onOpenChange={setSaveQuoteOpen} revising={!!quoteRef.current} onSave={saveQuote} />
      <DiscountApprovalsDialog open={approvalsOpen} onOpenChange={setApprovalsOpen} tenantId={tenantId} approvals={pendingApprovals} />
      <PdvExtrasDialog open={extrasOpen} onOpenChange={setExtrasOpen} tenantId={tenantId} isAdmin={isTenantAdmin} />
      <SalesReportDialog open={reportOpen} onOpenChange={setReportOpen} tenantId={tenantId} stores={stores} />
      <PDVPermissionsDialog open={permissionsOpen} onOpenChange={setPermissionsOpen} tenantId={tenantId} />
      <StoresTodayDialog open={storesTodayOpen} onOpenChange={setStoresTodayOpen} tenantId={tenantId} />
      <TefReconciliationDialog open={reconciliationOpen} onOpenChange={setReconciliationOpen} tenantId={tenantId} />
      <TefTerminalsDialog
        open={terminalsOpen}
        onOpenChange={setTerminalsOpen}
        tenantId={tenantId}
        stores={stores as { id: string; name: string }[]}
        onChanged={loadTerminals}
      />
      <TefPaymentDialog
        open={!!tefAsk}
        onOpenChange={(o) => { if (!o) setTefAsk(null); }}
        tenantId={tenantId}
        terminals={tefTerminals}
        amount={tefAsk?.amount || 0}
        method={tefAsk?.tefMethod || "credit"}
        installments={tefAsk?.installments || 1}
        registerId={currentCashRegister?.id}
        serviceOrderId={editingOrder?.id}
        onApproved={(tx: TefTransaction) => {
          if (!tefAsk) return;
          setPayments((prev) => [...prev, {
            method: tefAsk.method, amount: tx.amount, installments: tx.installments || 1,
            tef_transaction_id: tx.id, tef_nsu: tx.nsu, tef_brand: tx.brand, tef_last4: tx.card_last4,
            tef_simulated: tx.simulated,
          }]);
          setTefAsk(null);
        }}
      />
      <ReturnSaleDialog
        open={returnOpen}
        onOpenChange={setReturnOpen}
        tenantId={tenantId}
        registerId={currentCashRegister?.id || null}
        tenant={tenant}
        initialOrderId={returnOrderId}
        onExchange={startExchange}
        onDone={() => {
          queryClient.invalidateQueries({ queryKey: ["service_orders"] });
          queryClient.invalidateQueries({ queryKey: ["cash_summary"] });
          queryClient.invalidateQueries({ queryKey: ["products_pdv"] });
          queryClient.invalidateQueries({ queryKey: ["pdv_credit"] });
          if (returnOrderId) setDialogOpen(false);
        }}
      />
      <SaleCompletedDialog
        sale={completedSale?.sale ?? null}
        contact={completedSale?.contact}
        autoPrint={completedSale?.autoPrint}
        autoNfce={completedSale?.autoNfce}
        tenant={tenant}
        fiscalConfig={fiscalConfig}
        onClose={() => setCompletedSale(null)}
        onNewSale={() => { setCompletedSale(null); handleNewOrder("sale"); }}
        onFiscalChange={() => queryClient.invalidateQueries({ queryKey: ["service_orders"] })}
      />
      <ReceiptPrinter open={receiptOpen} onOpenChange={setReceiptOpen} order={editingOrder} items={items} tenant={tenant} fiscalConfig={fiscalConfig} type={receiptType} payments={payments} />
      <CustomerFinanceDialog contactId={sheetContactId} onClose={() => setSheetContactId(null)} />
    </AppLayout>
  );
}
