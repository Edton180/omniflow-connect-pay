import {
  Home, MessageSquare, Users, Workflow, Settings, CreditCard, Palette,
  FileText, Users2, MessageCircle, Globe, DollarSign, Layout, BarChart3,
  Zap, ChevronLeft, ChevronDown, Star, TrendingUp, Building2, Shield, ShieldCheck, ClipboardCheck, Brain,
  Keyboard, Link2, DoorOpen, Bot, Send, FileCode, Webhook, Receipt, Plug,
  BarChart2, Database, Menu, X, ClipboardList, CalendarDays, Target, Package,
  HelpCircle, Wallet, Blocks, Layers, Radio, Smartphone, CalendarClock, KeyRound, CloudDownload, ListChecks, BookOpen, Coins, HeartPulse, FormInput, Sparkles, PhoneCall, Wand2, Store, UtensilsCrossed, ChefHat, Bike, GitFork, SlidersHorizontal, HardHat, Stethoscope, Grid3x3, Ambulance, GraduationCap, FileCheck2 } from "lucide-react";
import { NavLink, useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useBranding } from "@/hooks/useBranding";

// Posição de rolagem do menu: cada tela monta o layout de novo, então guardamos fora do componente
// para o menu não voltar ao topo a cada clique.
let savedNavScroll = 0;
try { savedNavScroll = Number(sessionStorage.getItem("sidebar-scroll") || 0); } catch { /* sem storage */ }

import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/hooks/useLanguage";
import { KeyboardShortcutsHelp } from "@/components/KeyboardShortcutsHelp";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { LanguageSelector } from "@/components/LanguageSelector";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useFeatureAccess, featureForPath } from "@/hooks/useFeatureAccess";
import { AuthorCredit } from "@/components/common/AuthorCredit";
import { Badge } from "@/components/ui/badge";
import { usePartner } from "@/hooks/usePartner";
import { useQuery } from "@tanstack/react-query";
import { db } from "@/lib/db";


import omniflowLogo from "@/assets/omniflow-logo.png";
interface NavItem {
  titleKey: string;
  href: string;
  icon: any;
  roles?: string[];
  badge?: string;
  section?: string;
}

const navItems: NavItem[] = [
  { titleKey: "navigation.dashboard", href: "/dashboard", icon: Home },
  { titleKey: "navigation.tickets", href: "/view-tickets", icon: MessageSquare, section: "atendimento" },
  { titleKey: "navigation.calls", href: "/calls", icon: PhoneCall, section: "atendimento" },
  { titleKey: "navigation.contacts", href: "/contacts", icon: Users, section: "atendimento" },
  { titleKey: "navigation.queues", href: "/queues", icon: Workflow, section: "atendimento", roles: ["super_admin", "tenant_admin", "supervisor"] },
  { titleKey: "navigation.channels", href: "/channels", icon: Globe, section: "atendimento", roles: ["super_admin", "tenant_admin"] },
  { titleKey: "navigation.flows", href: "/flows", icon: GitFork, section: "atendimento", roles: ["super_admin", "tenant_admin"] },
  { titleKey: "navigation.internalChat", href: "/internal-chat", icon: MessageCircle, section: "atendimento" },
  { titleKey: "navigation.crm", href: "/crm", icon: Target, section: "vendas", roles: ["super_admin", "tenant_admin"] },
  { titleKey: "navigation.products", href: "/products", icon: Package, section: "vendas", roles: ["super_admin", "tenant_admin"] },
  { titleKey: "navigation.serviceOrders", href: "/service-orders", icon: ClipboardList, section: "vendas", roles: ["super_admin", "tenant_admin"] },
  { titleKey: "navigation.restaurantTabs", href: "/pdv/mesas", icon: UtensilsCrossed, section: "vendas" },
  { titleKey: "navigation.kitchen", href: "/pdv/cozinha", icon: ChefHat, section: "vendas" },
  { titleKey: "navigation.delivery", href: "/pdv/delivery", icon: Bike, section: "vendas" },
  { titleKey: "navigation.accountsReceivable", href: "/financeiro", icon: Wallet, section: "vendas", roles: ["super_admin", "tenant_admin"] },
  { titleKey: "navigation.sstDashboard", href: "/sst", icon: ShieldCheck, section: "sst" },
  { titleKey: "navigation.sstCompanies", href: "/sst/empresas", icon: Building2, section: "sst" },
  { titleKey: "navigation.sstEmployees", href: "/sst/funcionarios", icon: HardHat, section: "sst" },
  { titleKey: "navigation.sstProfessionals", href: "/sst/profissionais", icon: Stethoscope, section: "sst" },
  { titleKey: "navigation.sstRiskMatrix", href: "/sst/matriz", icon: Grid3x3, section: "sst" },
  { titleKey: "navigation.sstExams", href: "/sst/exames", icon: Stethoscope, section: "sst" },
  { titleKey: "navigation.sstExamSchedules", href: "/sst/agenda", icon: CalendarClock, section: "sst" },
  { titleKey: "navigation.sstLeaves", href: "/sst/afastamentos", icon: Ambulance, section: "sst" },
  { titleKey: "navigation.sstPpe", href: "/sst/epi", icon: HardHat, section: "sst" },
  { titleKey: "navigation.sstTrainings", href: "/sst/treinamentos", icon: GraduationCap, section: "sst" },
  { titleKey: "navigation.sstCipa", href: "/sst/cipa", icon: ShieldCheck, section: "sst" },
  { titleKey: "navigation.sstInspections", href: "/sst/inspecoes", icon: ClipboardCheck, section: "sst" },
  { titleKey: "navigation.sstPsychosocial", href: "/sst/psicossocial", icon: Brain, section: "sst" },
  { titleKey: "navigation.sstEsocial", href: "/sst/esocial", icon: FileCheck2, section: "sst" },
  { titleKey: "navigation.sstPortals", href: "/sst/portais", icon: DoorOpen, section: "sst" },
  { titleKey: "navigation.sstIndicators", href: "/sst/indicadores", icon: BarChart3, section: "sst" },
  { titleKey: "navigation.sstBilling", href: "/sst/faturamento", icon: Receipt, section: "sst" },
  { titleKey: "navigation.sstIntegration", href: "/sst/integracao", icon: Plug, section: "sst" },
  { titleKey: "navigation.broadcast", href: "/broadcast", icon: Send, section: "ferramentas", roles: ["super_admin", "tenant_admin"] },
  { titleKey: "navigation.scheduledMessages", href: "/scheduled-messages", icon: CalendarClock, section: "ferramentas" },
  { titleKey: "navigation.templates", href: "/whatsapp-templates", icon: FileCode, section: "ferramentas" },
  { titleKey: "navigation.whatsappCosts", href: "/whatsapp-costs", icon: Coins, section: "ferramentas", roles: ["super_admin", "tenant_admin"] },
  { titleKey: "navigation.whatsappFlows", href: "/whatsapp-flows", icon: FormInput, section: "ferramentas", roles: ["super_admin", "tenant_admin"] },
  { titleKey: "navigation.tasks", href: "/tasks", icon: ListChecks, section: "ferramentas" },
  { titleKey: "navigation.calendar", href: "/calendar", icon: CalendarDays, section: "ferramentas" },
  { titleKey: "navigation.evaluations", href: "/evaluation-ranking", icon: TrendingUp, section: "ferramentas", roles: ["super_admin", "tenant_admin"] },
  { titleKey: "navigation.support", href: "/support", icon: HelpCircle, section: "ferramentas" },
];

const adminSections = [
  {
    label: "Administração",
    items: [
      { titleKey: "navigation.settings", href: "/tenant/settings", icon: Settings, roles: ["tenant_admin"] },
      { titleKey: "navigation.invoices", href: "/tenant/invoices", icon: FileText, roles: ["tenant_admin"] },
      { titleKey: "navigation.chatbot", href: "/chatbot-settings", icon: Bot, roles: ["tenant_admin"] },
      { titleKey: "navigation.aiAgents", href: "/ai-agents", icon: Sparkles, roles: ["tenant_admin"] },
      { titleKey: "navigation.aiSetup", href: "/ai-setup", icon: Wand2, roles: ["tenant_admin"] },
      { titleKey: "navigation.helpCenter", href: "/help-center", icon: BookOpen, roles: ["tenant_admin"] },
      { titleKey: "navigation.privacy", href: "/privacidade", icon: ShieldCheck, roles: ["tenant_admin"] },
    ] as NavItem[],
  },
  {
    label: "Integrações",
    items: [
      { titleKey: "navigation.n8nIntegration", href: "/n8n-integration", icon: Webhook, roles: ["tenant_admin"] },
      { titleKey: "navigation.typebot", href: "/typebot-integration", icon: Blocks, roles: ["tenant_admin"] },
      { titleKey: "navigation.apiTokens", href: "/api-tokens", icon: KeyRound, roles: ["tenant_admin"] },
      { titleKey: "navigation.webchatSetup", href: "/webchat-setup", icon: MessageSquare, roles: ["tenant_admin"] },
      { titleKey: "navigation.sstLinkedClinic", href: "/clinica-sst", icon: Link2, roles: ["tenant_admin"] },
    ] as NavItem[],
  },
  {
    label: "Relatórios",
    items: [
      { titleKey: "navigation.analytics", href: "/advanced-analytics", icon: BarChart2, roles: ["tenant_admin"] },
      { titleKey: "navigation.fiscalReports", href: "/fiscal-reports", icon: Receipt, roles: ["tenant_admin"] },
      { titleKey: "navigation.transactions", href: "/transactions", icon: Receipt, roles: ["tenant_admin"] },
    ] as NavItem[],
  },
];

const superAdminSections = [
  {
    label: "Gestão",
    items: [
      { titleKey: "navigation.allCompanies", href: "/admin/tenants", icon: Building2, roles: ["super_admin"] },
      { titleKey: "navigation.resellers", href: "/admin/revenda", icon: Store, roles: ["super_admin"] },
      { titleKey: "navigation.allUsers", href: "/admin/users", icon: Users, roles: ["super_admin"] },
      { titleKey: "navigation.allChannels", href: "/admin/all-channels", icon: Radio, roles: ["super_admin"] },
      { titleKey: "navigation.allTickets", href: "/admin/all-tickets", icon: BarChart3, roles: ["super_admin"] },
      { titleKey: "navigation.allCRM", href: "/admin/all-crm", icon: Users2, roles: ["super_admin"] },
      { titleKey: "navigation.allServiceOrders", href: "/admin/all-service-orders", icon: ClipboardList, roles: ["super_admin"] },
      { titleKey: "navigation.allProducts", href: "/admin/all-products", icon: Package, roles: ["super_admin"] },
    ] as NavItem[],
  },
  {
    // A empresa do próprio super admin: atendimento, perfis de acesso, feriados, Sua marca, fiscal...
    label: "Minha empresa",
    items: [
      { titleKey: "navigation.companySettings", href: "/tenant/settings", icon: Settings, roles: ["super_admin"] },
      { titleKey: "navigation.helpCenter", href: "/help-center", icon: BookOpen, roles: ["super_admin"] },
    ] as NavItem[],
  },
  {
    label: "Financeiro",
    items: [
      { titleKey: "navigation.payments", href: "/payments", icon: CreditCard, roles: ["super_admin"] },
      { titleKey: "navigation.allInvoices", href: "/admin/invoices", icon: FileText, roles: ["super_admin"] },
      { titleKey: "navigation.proofs", href: "/admin/payment-proofs", icon: FileText, roles: ["super_admin"] },
      { titleKey: "navigation.revenue", href: "/admin/revenue", icon: DollarSign, roles: ["super_admin"] },
      { titleKey: "navigation.fiscalReports", href: "/fiscal-reports", icon: Receipt, roles: ["super_admin"] },
    ] as NavItem[],
  },
  {
    label: "Personalização",
    items: [
      { titleKey: "navigation.branding", href: "/branding", icon: Palette, roles: ["super_admin"] },
      { titleKey: "navigation.landingPage", href: "/landing-page-editor", icon: Layout, roles: ["super_admin"] },
      { titleKey: "navigation.globalThemes", href: "/admin/themes", icon: Layers, roles: ["super_admin"] },
    ] as NavItem[],
  },
  {
    label: "Integrações",
    items: [
      { titleKey: "navigation.n8nIntegration", href: "/n8n-integration", icon: Webhook, roles: ["super_admin"] },
      { titleKey: "navigation.typebot", href: "/typebot-integration", icon: Blocks, roles: ["super_admin"] },
      { titleKey: "navigation.apiTokens", href: "/api-tokens", icon: KeyRound, roles: ["super_admin"] },
      { titleKey: "navigation.webhooksDashboard", href: "/webhooks", icon: Zap, roles: ["super_admin"] },
      { titleKey: "navigation.webhooksConfig", href: "/webhook-config", icon: Link2, roles: ["super_admin"] },
      { titleKey: "navigation.webchatSetup", href: "/webchat-setup", icon: MessageSquare, roles: ["super_admin"] },
    ] as NavItem[],
  },
  {
    label: "Sistema",
    items: [
      { titleKey: "navigation.evolutionGo", href: "/admin/evolution-go", icon: Smartphone, roles: ["super_admin"] },
      { titleKey: "navigation.whatsappBob", href: "/admin/whatsapp-bob", icon: Smartphone, roles: ["super_admin"] },
      { titleKey: "navigation.systemSettings", href: "/admin/settings", icon: SlidersHorizontal, roles: ["super_admin"] },
      { titleKey: "navigation.systemHealth", href: "/admin/saude", icon: HeartPulse, roles: ["super_admin"] },
      { titleKey: "navigation.domains", href: "/admin/dominios", icon: Globe, roles: ["super_admin"] },
      { titleKey: "navigation.chatbot", href: "/chatbot-settings", icon: Bot, roles: ["super_admin"] },
      { titleKey: "navigation.aiAgents", href: "/ai-agents", icon: Sparkles, roles: ["super_admin"] },
      { titleKey: "navigation.aiSetup", href: "/ai-setup", icon: Wand2, roles: ["super_admin"] },
      { titleKey: "navigation.analytics", href: "/advanced-analytics", icon: BarChart2, roles: ["super_admin"] },
      { titleKey: "navigation.auditLogs", href: "/audit-logs", icon: Shield, roles: ["super_admin"] },
      { titleKey: "navigation.privacy", href: "/privacidade", icon: ShieldCheck, roles: ["super_admin"] },
      { titleKey: "navigation.backup", href: "/admin/backup", icon: Database, roles: ["super_admin"] },
      { titleKey: "navigation.systemUpdate", href: "/admin/atualizacao", icon: CloudDownload, roles: ["super_admin"] },
    ] as NavItem[],
  },
];

function SimpleNavLink({ item, collapsed, isActive, pinned, onPin, count }: {
  item: NavItem; collapsed: boolean; isActive: boolean; pinned?: boolean; onPin?: (href: string) => void; count?: string;
}) {
  const { t } = useLanguage();
  
  const content = (
    <div className="group/nav relative">
    <NavLink
      to={item.href}
      className={cn(
        "relative flex items-center gap-3 px-3 py-2 rounded-lg transition-colors duration-150",
        isActive
          ? "bg-primary/10 text-primary font-medium"
          : "text-muted-foreground hover:bg-muted hover:text-foreground"
      )}
      data-active={isActive || undefined}
    >
      {isActive && (
        <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 bg-primary rounded-r-full" />
      )}
      <item.icon className="h-[18px] w-[18px] shrink-0" />
      {!collapsed && (
        <span className="whitespace-nowrap overflow-hidden text-ellipsis flex-1 text-sm">
          {t(item.titleKey)}
        </span>
      )}
      {!collapsed && item.badge && (
        <Badge variant="secondary" className="text-[9px] px-1.5 py-0 h-4 bg-accent text-accent-foreground">
          {item.badge}
        </Badge>
      )}
      {!collapsed && count && (
        <span className="text-[10px] tabular-nums text-muted-foreground group-hover/nav:invisible" title="Conectadas / total">{count}</span>
      )}
    </NavLink>
    {!collapsed && onPin && (
      <button
        type="button"
        onClick={() => onPin(item.href)}
        aria-label={pinned ? "Desafixar do menu" : "Fixar no topo do menu"}
        title={pinned ? "Desafixar" : "Fixar no topo"}
        className={cn("absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:text-foreground",
          pinned ? "opacity-0 group-hover/nav:opacity-100" : "opacity-0 group-hover/nav:opacity-100 focus:opacity-100")}
      >
        <Star className={cn("h-3.5 w-3.5", pinned && "fill-amber-400 text-amber-500")} />
      </button>
    )}
    </div>
  );

  if (collapsed) {
    return (
      <Tooltip delayDuration={0}>
        <TooltipTrigger asChild>{content}</TooltipTrigger>
        <TooltipContent side="right" sideOffset={10}>{t(item.titleKey)}</TooltipContent>
      </Tooltip>
    );
  }

  return content;
}

/** Grupo do menu: título que recolhe/abre os itens (o grupo da tela aberta fica sempre aberto). */
function NavGroup({ label, items, collapsed, closed, onToggle, isActive, pinned, onPin, counts }: {
  label: string; items: NavItem[]; collapsed: boolean; closed: boolean;
  onToggle: (label: string) => void; isActive: (href: string) => boolean;
  pinned: string[]; onPin: (href: string) => void; counts: Record<string, string>;
}) {
  const hasActive = items.some((i) => isActive(i.href));
  const open = collapsed || hasActive || !closed;
  return (
    <div>
      {collapsed ? (
        <div className="my-2 mx-3 border-t" />
      ) : (
        <button
          type="button"
          onClick={() => onToggle(label)}
          aria-expanded={open}
          className="mt-3 flex w-full items-center justify-between rounded-md px-3 py-1.5 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/80 hover:text-foreground select-none"
        >
          {label}
          <ChevronDown className={cn("h-3 w-3 transition-transform", !open && "-rotate-90")} />
        </button>
      )}
      {open && items.map((item) => (
        <SimpleNavLink key={item.href} item={item} collapsed={collapsed} isActive={isActive(item.href)}
          pinned={pinned.includes(item.href)} onPin={onPin} count={counts[item.href]} />
      ))}
    </div>
  );
}

/** Telas que a pessoa vê no menu (também usadas pela busca Ctrl+K). */
export function useMenuSections() {
  const { hasRole, isSuperAdmin, profile } = useAuth();
  const { hasFeature } = useFeatureAccess();
  const { partner } = usePartner();
  const isTenantAdmin = useMemo(() => hasRole("tenant_admin"), [hasRole]);

  const checkAccess = useCallback((item: NavItem) => {
    if (!item.roles || item.roles.length === 0) return true;
    if (isSuperAdmin) return true;
    // Disparos: quem não é administrador entra se tiver permissão de campanhas
    if (item.href === "/broadcast" && ["full", "creator"].includes(profile?.campaign_access ?? "")) return true;
    return item.roles.some(role => hasRole(role as any));
  }, [hasRole, isSuperAdmin, profile?.campaign_access]);

  const sectionLabels: Record<string, string> = useMemo(() => ({
    atendimento: "Atendimento",
    vendas: "Vendas & CRM",
    sst: "Segurança do Trabalho",
    ferramentas: "Ferramentas",
  }), []);

  // Pre-compute all visible items — stable across renders unless deps change
  const filteredNavItems = useMemo(() => {
    return navItems.filter((item) => {
      if (!checkAccess(item)) return false;
      if (!isSuperAdmin) {
        const featureKey = featureForPath(item.href);
        if (featureKey && !hasFeature(featureKey)) return false;
      }
      return true;
    });
  }, [isSuperAdmin, checkAccess, hasFeature]);

  const filteredAdminSections = useMemo(() => {
    if (isSuperAdmin) return [];
    if (!isTenantAdmin) return [];
    const sections = adminSections.map(section => ({
      ...section,
      // Telas ligadas a um módulo do plano (ex.: WebChat) somem quando o plano não inclui
      items: section.items.filter((item) => checkAccess(item) && (() => { const f = featureForPath(item.href); return !f || hasFeature(f); })()),
    })).filter(s => s.items.length > 0);
    // Revenda: a empresa parceira ganha a tela "Meus clientes"
    if (partner) {
      sections.unshift({ label: "Revenda", items: [{ titleKey: "navigation.partnerClients", href: "/partner/clients", icon: Store }] });
    }
    return sections;
  }, [isSuperAdmin, isTenantAdmin, checkAccess, partner, hasFeature]);

  const filteredSuperAdminSections = useMemo(() => {
    if (!isSuperAdmin) return [];
    return superAdminSections.map(section => ({
      ...section,
      items: section.items.filter(checkAccess),
    })).filter(s => s.items.length > 0);
  }, [isSuperAdmin, checkAccess]);

  return { filteredNavItems, filteredAdminSections, filteredSuperAdminSections, sectionLabels };
}

export function AppSidebar() {
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem('sidebar_collapsed') === 'true'; } catch { return false; }
  });
  const toggleCollapsed = useCallback(() => {
    setCollapsed(prev => {
      const next = !prev;
      try { localStorage.setItem('sidebar_collapsed', String(next)); } catch {}
      return next;
    });
  }, []);
  const [closedGroups, setClosedGroups] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('sidebar_closed_groups') || '[]'); } catch { return []; }
  });
  const toggleGroup = useCallback((label: string) => {
    setClosedGroups((prev) => {
      const next = prev.includes(label) ? prev.filter((l) => l !== label) : [...prev, label];
      try { localStorage.setItem('sidebar_closed_groups', JSON.stringify(next)); } catch { /* sem storage */ }
      return next;
    });
  }, []);
  // Itens fixados pelo usuário aparecem no topo do menu (grupo "Fixados")
  const [pinned, setPinned] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('sidebar_pinned') || '[]'); } catch { return []; }
  });
  const togglePin = useCallback((href: string) => {
    setPinned((prev) => {
      const next = prev.includes(href) ? prev.filter((h) => h !== href) : [...prev, href];
      try { localStorage.setItem('sidebar_pinned', JSON.stringify(next)); } catch { /* sem storage */ }
      return next;
    });
  }, []);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showShortcutsHelp, setShowShortcutsHelp] = useState(false);
  const { branding } = useBranding();
  const { hasRole, isSuperAdmin } = useAuth();
  const { t } = useLanguage();
  const location = useLocation();
  const navRef = useRef<HTMLElement>(null);
  const initialScrollDone = useRef(false);
  
  useEffect(() => { setMobileOpen(false); }, [location.pathname]);

  // Stable role checks — computed once and cached
  const isTenantAdmin = useMemo(() => hasRole("tenant_admin"), [hasRole]);
  // Atalhos de teclado (G+D, G+T, G+C, G+S, / e ?) em todas as telas com o menu lateral
  const openShortcutsHelp = useCallback(() => setShowShortcutsHelp(true), []);
  useKeyboardShortcuts({ canOpenSettings: isSuperAdmin || isTenantAdmin, onHelp: openShortcutsHelp });

  const isNavItemActive = useCallback((href: string) => {
    if (location.pathname === href) return true;
    const nested: Record<string, string[]> = {
      '/channels': ['/channels/'],
      '/view-tickets': ['/tickets/'],
      '/crm': ['/sales-funnel'],
      '/sst/empresas': ['/sst/empresas/'],
    };
    return (nested[href] || []).some((p) => location.pathname.startsWith(p));
  }, [location.pathname]);
  const { filteredNavItems, filteredAdminSections, filteredSuperAdminSections, sectionLabels } = useMenuSections();

  // Contador de conexões (conectadas / total) ao lado de Canais
  const canSeeChannels = isSuperAdmin || isTenantAdmin;
  const { data: channelCount } = useQuery({
    queryKey: ["sidebar-channel-count"],
    enabled: canSeeChannels,
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await db.from("channels").select("status");
      const rows = (data || []) as { status: string | null }[];
      return rows.length ? `${rows.filter((r) => r.status === "connected" || r.status === "active").length}/${rows.length}` : "";
    },
  });
  const counts = useMemo<Record<string, string>>(() => (channelCount ? { "/channels": channelCount } : {}), [channelCount]);

  // Scroll active item into view on first mount only
  useEffect(() => {
    if (initialScrollDone.current || !navRef.current) return;
    initialScrollDone.current = true;
    if (savedNavScroll > 0) return; // já existe uma posição salva: mantém onde o usuário deixou
    requestAnimationFrame(() => {
      const active = navRef.current?.querySelector('a[data-active]');
      if (active) active.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    });
  }, []);

  const sidebarContent = (
    <TooltipProvider>
      <aside
        style={{ width: collapsed ? 72 : 264 }}
        className={cn(
          "flex flex-col h-full bg-card text-foreground",
          "border-r transition-[width] duration-200"
        )}
      >
        {/* Header */}
        <div className="h-14 px-3 flex items-center justify-between border-b">
          {!collapsed && (
            <div className="flex items-center gap-3 min-w-0">
              {branding.logo_url ? (
                <img src={branding.logo_url} alt={branding.name} className="w-8 h-8 rounded-lg object-contain shrink-0" />
              ) : (
                <img src={omniflowLogo} alt={branding.name} className="w-8 h-8 object-contain shrink-0" />
              )}
              <div className="min-w-0">
                <span className="font-bold text-sm block truncate">{branding.name}</span>
                {isSuperAdmin && (
                  <span className="text-[9px] text-muted-foreground uppercase tracking-wider">Super Admin</span>
                )}
              </div>
            </div>
          )}
          <Button variant="ghost" size="icon" onClick={toggleCollapsed} className="text-muted-foreground shrink-0">
            <ChevronLeft className={cn("h-4 w-4 transition-transform duration-200", collapsed && "rotate-180")} />
          </Button>
        </div>

        {/* Navigation */}
        <nav
          ref={(el) => {
            navRef.current = el;
            if (el && el.dataset.restored !== "1") {
              el.dataset.restored = "1";
              // os itens do menu chegam aos poucos (permissões): reaplica a posição até a lista crescer
              const target = savedNavScroll;
              el.dataset.restoring = "1";
              el.scrollTop = target;
              const obs = new MutationObserver(() => { el.scrollTop = target; });
              obs.observe(el, { childList: true, subtree: true });
              const stop = () => { obs.disconnect(); delete el.dataset.restoring; };
              setTimeout(stop, 1500);
              el.addEventListener("wheel", stop, { once: true, passive: true });
              el.addEventListener("touchstart", stop, { once: true, passive: true });
            }
          }}
          onScroll={(e) => {
            if (e.currentTarget.dataset.restoring === "1") return;
            savedNavScroll = e.currentTarget.scrollTop;
            try { sessionStorage.setItem("sidebar-scroll", String(savedNavScroll)); } catch { /* sem storage */ }
          }}
          className="flex-1 overflow-y-auto p-2 space-y-0.5 scrollbar-thin">
          {/* Itens sem grupo (Painel) e depois os grupos recolhíveis */}
          {filteredNavItems.filter((item) => !item.section).map((item) => (
            <SimpleNavLink key={item.href} item={item} collapsed={collapsed} isActive={isNavItemActive(item.href)} count={counts[item.href]} />
          ))}
          {(() => {
            const all = [...filteredNavItems, ...filteredAdminSections.flatMap((g) => g.items), ...filteredSuperAdminSections.flatMap((g) => g.items)];
            const items = pinned.map((h) => all.find((i) => i.href === h)).filter(Boolean) as NavItem[];
            return items.length > 0 ? (
              <NavGroup label="Fixados" items={items} collapsed={collapsed} closed={closedGroups.includes("Fixados")}
                onToggle={toggleGroup} isActive={isNavItemActive} pinned={pinned} onPin={togglePin} counts={counts} />
            ) : null;
          })()}
          {[
            ...Object.keys(sectionLabels).map((key) => ({ label: sectionLabels[key], items: filteredNavItems.filter((item) => item.section === key) })),
            ...filteredAdminSections,
            ...filteredSuperAdminSections,
          ].filter((g) => g.items.length > 0).map((g) => (
            <NavGroup key={g.label} label={g.label} items={g.items} collapsed={collapsed}
              closed={closedGroups.includes(g.label)} onToggle={toggleGroup} isActive={isNavItemActive}
              pinned={pinned} onPin={togglePin} counts={counts} />
          ))}
        </nav>

        {/* Rodapé (tema, perfil e sair ficam na barra superior) */}
        <div className="p-2 border-t space-y-1">
          {!collapsed && (
            <div className="px-2 py-1">
              <LanguageSelector variant="ghost" size="sm" className="w-full justify-start text-muted-foreground" />
            </div>
          )}
          {collapsed ? (
            <Tooltip delayDuration={0}>
              <TooltipTrigger asChild>
                <Button variant="ghost" onClick={() => setShowShortcutsHelp(true)} className="w-full justify-center px-2 text-muted-foreground">
                  <Keyboard className="h-5 w-5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="right">{t('navigation.shortcuts')}</TooltipContent>
            </Tooltip>
          ) : (
            <Button variant="ghost" onClick={() => setShowShortcutsHelp(true)} className="w-full justify-start text-muted-foreground">
              <Keyboard className="h-5 w-5 shrink-0" />
              <span className="ml-3">{t('navigation.shortcuts')}</span>
            </Button>
          )}
          {!collapsed && <AuthorCredit className="px-2 pt-1 text-muted-foreground" />}
        </div>

        <KeyboardShortcutsHelp open={showShortcutsHelp} onOpenChange={setShowShortcutsHelp} />
      </aside>
    </TooltipProvider>
  );

  return (
    <>
      {/* Mobile Menu Button */}
      <Button
        variant="ghost" size="icon" onClick={() => setMobileOpen(true)}
        className="fixed top-2 left-3 z-50 md:hidden bg-primary text-primary-foreground shadow-lg"
      >
        <Menu className="h-5 w-5" />
      </Button>

      {/* Mobile Overlay */}
      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 bg-black/50 backdrop-blur-xs z-40 md:hidden animate-in fade-in duration-200"
        />
      )}

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed left-0 top-0 bottom-0 z-50 md:hidden animate-in slide-in-from-left duration-200">
          <div className="relative h-full">
            <Button
              variant="ghost" size="icon" onClick={() => setMobileOpen(false)}
              className="absolute top-2 right-2 z-10 text-muted-foreground"
            >
              <X className="h-5 w-5" />
            </Button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Desktop Sidebar */}
      <div className="hidden md:block sticky top-0 h-screen">
        {sidebarContent}
      </div>
    </>
  );
}
