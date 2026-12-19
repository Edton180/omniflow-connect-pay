import { 
  Home, MessageSquare, Users, Workflow, Settings, CreditCard, Palette,
  FileText, Users2, MessageCircle, Globe, DollarSign, Layout, BarChart3,
  LogOut, Zap, ChevronLeft, TrendingUp, Building2, Shield, ShieldCheck,
  Keyboard, Link2, Bot, Send, FileCode, Webhook, Receipt,
  BarChart2, Database, Menu, X, ClipboardList, CalendarDays, Target, Package,
  HelpCircle, Wallet, Blocks, Layers, Radio, UserCog, Smartphone, CalendarClock, KeyRound, CloudDownload, ListChecks, BookOpen, Coins, HeartPulse, FormInput, Sparkles, PhoneCall, Wand2, Store, UtensilsCrossed, ChefHat, Bike } from "lucide-react";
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
import { ThemeToggle } from "@/components/ThemeToggle";
import { KeyboardShortcutsHelp } from "@/components/KeyboardShortcutsHelp";
import { useKeyboardShortcuts } from "@/hooks/useKeyboardShortcuts";
import { LanguageSelector } from "@/components/LanguageSelector";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useFeatureAccess, featureForPath } from "@/hooks/useFeatureAccess";
import { AuthorCredit } from "@/components/common/AuthorCredit";
import { Badge } from "@/components/ui/badge";
import { usePartner } from "@/hooks/usePartner";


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
  { titleKey: "navigation.internalChat", href: "/internal-chat", icon: MessageCircle, section: "atendimento" },
  { titleKey: "navigation.crm", href: "/crm", icon: Target, section: "vendas", roles: ["super_admin", "tenant_admin"] },
  { titleKey: "navigation.products", href: "/products", icon: Package, section: "vendas", roles: ["super_admin", "tenant_admin"] },
  { titleKey: "navigation.serviceOrders", href: "/service-orders", icon: ClipboardList, section: "vendas", roles: ["super_admin", "tenant_admin"] },
  { titleKey: "navigation.restaurantTabs", href: "/pdv/mesas", icon: UtensilsCrossed, section: "vendas" },
  { titleKey: "navigation.kitchen", href: "/pdv/cozinha", icon: ChefHat, section: "vendas" },
  { titleKey: "navigation.delivery", href: "/pdv/delivery", icon: Bike, section: "vendas" },
  { titleKey: "navigation.accountsReceivable", href: "/accounts-receivable", icon: Wallet, section: "vendas", roles: ["super_admin", "tenant_admin"] },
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
    ] as NavItem[],
  },
  {
    label: "Integrações",
    items: [
      { titleKey: "navigation.n8nIntegration", href: "/n8n-integration", icon: Webhook, roles: ["tenant_admin"] },
      { titleKey: "navigation.typebot", href: "/typebot-integration", icon: Blocks, roles: ["tenant_admin"] },
      { titleKey: "navigation.apiTokens", href: "/api-tokens", icon: KeyRound, roles: ["tenant_admin"] },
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
      { titleKey: "navigation.allUsers", href: "/admin/users", icon: Users, roles: ["super_admin"] },
      { titleKey: "navigation.allChannels", href: "/admin/all-channels", icon: Radio, roles: ["super_admin"] },
      { titleKey: "navigation.allTickets", href: "/admin/all-tickets", icon: BarChart3, roles: ["super_admin"] },
      { titleKey: "navigation.allCRM", href: "/admin/all-crm", icon: Users2, roles: ["super_admin"] },
      { titleKey: "navigation.allServiceOrders", href: "/admin/all-service-orders", icon: ClipboardList, roles: ["super_admin"] },
      { titleKey: "navigation.allProducts", href: "/admin/all-products", icon: Package, roles: ["super_admin"] },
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
      { titleKey: "navigation.systemHealth", href: "/admin/saude", icon: HeartPulse, roles: ["super_admin"] },
      { titleKey: "navigation.domains", href: "/admin/dominios", icon: Globe, roles: ["super_admin"] },
      { titleKey: "navigation.chatbot", href: "/chatbot-settings", icon: Bot, roles: ["super_admin"] },
      { titleKey: "navigation.aiAgents", href: "/ai-agents", icon: Sparkles, roles: ["super_admin"] },
      { titleKey: "navigation.aiSetup", href: "/ai-setup", icon: Wand2, roles: ["super_admin"] },
      { titleKey: "navigation.analytics", href: "/advanced-analytics", icon: BarChart2, roles: ["super_admin"] },
      { titleKey: "navigation.auditLogs", href: "/audit-logs", icon: Shield, roles: ["super_admin"] },
      { titleKey: "navigation.privacy", href: "/privacidade", icon: ShieldCheck, roles: ["super_admin", "tenant_admin"] },
      { titleKey: "navigation.backup", href: "/admin/backup", icon: Database, roles: ["super_admin"] },
      { titleKey: "navigation.systemUpdate", href: "/admin/atualizacao", icon: CloudDownload, roles: ["super_admin"] },
    ] as NavItem[],
  },
];

function SimpleNavLink({ item, collapsed, isActive }: { item: NavItem; collapsed: boolean; isActive: boolean }) {
  const { t } = useLanguage();
  
  const content = (
    <NavLink
      to={item.href}
      className={cn(
        "relative flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-150",
        isActive
          ? "bg-primary-foreground/20 text-primary-foreground font-medium shadow-sm backdrop-blur-xs"
          : "hover:bg-primary-foreground/10 text-primary-foreground/80 hover:text-primary-foreground"
      )}
    >
      {isActive && (
        <span className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 bg-primary-foreground rounded-r-full" />
      )}
      <item.icon className="h-5 w-5 shrink-0" />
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
    </NavLink>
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

function SectionLabel({ label, collapsed }: { label: string; collapsed: boolean }) {
  if (collapsed) return <div className="my-2 mx-3 border-t border-primary-foreground/10" />;
  return (
    <div className="px-3 py-2 mt-3 first:mt-0">
      <span className="text-[10px] font-bold text-primary-foreground/50 uppercase tracking-widest select-none">
        {label}
      </span>
    </div>
  );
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
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showShortcutsHelp, setShowShortcutsHelp] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const { branding } = useBranding();
  const { hasRole, isSuperAdmin, signOut } = useAuth();
  const { t } = useLanguage();
  const location = useLocation();
  const { hasFeature } = useFeatureAccess();
  const { partner } = usePartner();
  const navRef = useRef<HTMLElement>(null);
  const initialScrollDone = useRef(false);
  
  useEffect(() => { setMobileOpen(false); }, [location.pathname]);

  // Stable role checks — computed once and cached
  const isTenantAdmin = useMemo(() => hasRole("tenant_admin"), [hasRole]);
  // Atalhos de teclado (G+D, G+T, G+C, G+S, / e ?) em todas as telas com o menu lateral
  const openShortcutsHelp = useCallback(() => setShowShortcutsHelp(true), []);
  useKeyboardShortcuts({ canOpenSettings: isSuperAdmin || isTenantAdmin, onHelp: openShortcutsHelp });

  const checkAccess = useCallback((item: NavItem) => {
    if (!item.roles || item.roles.length === 0) return true;
    if (isSuperAdmin) return true;
    return item.roles.some(role => hasRole(role as any));
  }, [hasRole, isSuperAdmin]);

  const isNavItemActive = useCallback((href: string) => {
    if (location.pathname === href) return true;
    const nested: Record<string, string[]> = {
      '/channels': ['/channels/'],
      '/view-tickets': ['/tickets/'],
      '/crm': ['/sales-funnel'],
    };
    return (nested[href] || []).some((p) => location.pathname.startsWith(p));
  }, [location.pathname]);

  const handleSignOut = useCallback(async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    try { await signOut(); } catch (error) { console.error('Sign out error:', error); } finally { setIsSigningOut(false); }
  }, [signOut, isSigningOut]);

  const sectionLabels: Record<string, string> = useMemo(() => ({
    atendimento: "Atendimento",
    vendas: "Vendas & CRM",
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
      items: section.items.filter(checkAccess),
    })).filter(s => s.items.length > 0);
    // Revenda: a empresa parceira ganha a tela "Meus clientes"
    if (partner) {
      sections.unshift({ label: "Revenda", items: [{ titleKey: "navigation.partnerClients", href: "/partner/clients", icon: Store }] });
    }
    return sections;
  }, [isSuperAdmin, isTenantAdmin, checkAccess, partner]);

  const filteredSuperAdminSections = useMemo(() => {
    if (!isSuperAdmin) return [];
    return superAdminSections.map(section => ({
      ...section,
      items: section.items.filter(checkAccess),
    })).filter(s => s.items.length > 0);
  }, [isSuperAdmin, checkAccess]);

  // Scroll active item into view on first mount only
  useEffect(() => {
    if (initialScrollDone.current || !navRef.current) return;
    initialScrollDone.current = true;
    if (savedNavScroll > 0) return; // já existe uma posição salva: mantém onde o usuário deixou
    requestAnimationFrame(() => {
      const active = navRef.current?.querySelector('a[class*="bg-primary-foreground/20"]');
      if (active) active.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    });
  }, []);

  const SidebarContent = () => (
    <TooltipProvider>
      <aside
        style={{ width: collapsed ? 72 : 264 }}
        className={cn(
          "flex flex-col h-full bg-linear-to-b from-primary to-primary-dark text-primary-foreground",
          "backdrop-blur-xl border-r border-primary-foreground/10 transition-[width] duration-200"
        )}
      >
        {/* Header */}
        <div className="p-4 flex items-center justify-between border-b border-primary-foreground/10">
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
                  <span className="text-[9px] text-primary-foreground/50 uppercase tracking-wider">Super Admin</span>
                )}
              </div>
            </div>
          )}
          <Button variant="ghost" size="icon" onClick={toggleCollapsed} className="hover:bg-primary-foreground/10 text-primary-foreground shrink-0">
            <ChevronLeft className={cn("h-4 w-4 transition-transform duration-200", collapsed && "rotate-180")} />
          </Button>
        </div>

        {/* Profile quick link */}
        {!collapsed && (
          <NavLink to="/profile" className="mx-2 mt-2 flex items-center gap-3 px-3 py-2 rounded-xl hover:bg-primary-foreground/10 transition-colors">
            <UserCog className="h-4 w-4 text-primary-foreground/60" />
            <span className="text-xs text-primary-foreground/70 truncate">Meu Perfil</span>
          </NavLink>
        )}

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
          className="flex-1 overflow-y-auto p-2 space-y-0.5 scrollbar-thin scrollbar-thumb-white/10">
          {/* Main nav items with section headers */}
          {(() => {
            let currentSection = "";
            return filteredNavItems.map((item) => {
              const showSection = item.section && item.section !== currentSection;
              if (item.section) currentSection = item.section;
              return (
                <div key={item.href}>
                  {showSection && <SectionLabel label={sectionLabels[item.section!] || item.section!} collapsed={collapsed} />}
                  <SimpleNavLink item={item} collapsed={collapsed} isActive={isNavItemActive(item.href)} />
                </div>
              );
            });
          })()}

          {/* Tenant Admin Sections */}
          {filteredAdminSections.map((section) => (
            <div key={section.label}>
              <SectionLabel label={section.label} collapsed={collapsed} />
              {section.items.map((item) => (
                <SimpleNavLink key={item.href} item={item} collapsed={collapsed} isActive={isNavItemActive(item.href)} />
              ))}
            </div>
          ))}

          {/* Super Admin Sections */}
          {filteredSuperAdminSections.map((section) => (
            <div key={section.label}>
              <SectionLabel label={section.label} collapsed={collapsed} />
              {section.items.map((item) => (
                <SimpleNavLink key={item.href} item={item} collapsed={collapsed} isActive={isNavItemActive(item.href)} />
              ))}
            </div>
          ))}
        </nav>

        {/* Footer */}
        <div className="p-2 border-t border-primary-foreground/10 space-y-1">
          {!collapsed && (
            <div className="px-2 py-1">
              <LanguageSelector variant="ghost" size="sm" className="w-full justify-start text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground" />
            </div>
          )}
          <div className={cn("flex items-center gap-2", collapsed ? "justify-center" : "px-2")}>
            <ThemeToggle />
            {!collapsed && <span className="text-sm text-primary-foreground/80">{t('navigation.theme')}</span>}
          </div>
          
          {collapsed ? (
            <Tooltip delayDuration={0}>
              <TooltipTrigger asChild>
                <Button variant="ghost" onClick={() => setShowShortcutsHelp(true)} className="w-full justify-center px-2 hover:bg-primary-foreground/10 text-primary-foreground hover:text-primary-foreground">
                  <Keyboard className="h-5 w-5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="right">{t('navigation.shortcuts')}</TooltipContent>
            </Tooltip>
          ) : (
            <Button variant="ghost" onClick={() => setShowShortcutsHelp(true)} className="w-full justify-start hover:bg-primary-foreground/10 text-primary-foreground hover:text-primary-foreground">
              <Keyboard className="h-5 w-5 shrink-0" />
              <span className="ml-3">{t('navigation.shortcuts')}</span>
            </Button>
          )}
          
          {collapsed ? (
            <Tooltip delayDuration={0}>
              <TooltipTrigger asChild>
                <Button variant="ghost" onClick={handleSignOut} disabled={isSigningOut} className="w-full justify-center px-2 hover:bg-primary-foreground/10 text-primary-foreground hover:text-primary-foreground">
                  <LogOut className="h-5 w-5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="right">{t('navigation.logout')}</TooltipContent>
            </Tooltip>
          ) : (
            <Button variant="ghost" onClick={handleSignOut} disabled={isSigningOut} className="w-full justify-start hover:bg-primary-foreground/10 text-primary-foreground hover:text-primary-foreground">
              <LogOut className="h-5 w-5 shrink-0" />
              <span className="ml-3">{isSigningOut ? "Saindo..." : t('navigation.logout')}</span>
            </Button>
          )}
          {!collapsed && <AuthorCredit className="px-2 pt-1 text-primary-foreground/60 [&_a]:text-primary-foreground/80" />}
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
        className="fixed top-4 left-4 z-50 md:hidden bg-primary text-primary-foreground shadow-lg"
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
              className="absolute top-4 right-4 z-10 text-primary-foreground hover:bg-primary-foreground/10"
            >
              <X className="h-5 w-5" />
            </Button>
            <SidebarContent />
          </div>
        </div>
      )}

      {/* Desktop Sidebar */}
      <div className="hidden md:block sticky top-0 h-screen">
        <SidebarContent />
      </div>
    </>
  );
}
