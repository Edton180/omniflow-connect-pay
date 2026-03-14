import { 
  Home, MessageSquare, Users, Workflow, Settings, CreditCard, Palette,
  FileText, Users2, MessageCircle, Globe, DollarSign, Layout, BarChart3,
  LogOut, Zap, ChevronLeft, TrendingUp, Building2, Activity, Shield,
  Keyboard, Link2, Bot, Send, FileCode, Webhook, Download, Receipt,
  BarChart2, Database, Menu, X, ClipboardList, CalendarDays, Target, Package,
  HelpCircle, Wallet
} from "lucide-react";
import { NavLink, useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useState, useEffect, useCallback } from "react";
import { useBranding } from "@/hooks/useBranding";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/hooks/useLanguage";
import { ThemeToggle } from "@/components/ThemeToggle";
import { KeyboardShortcutsHelp } from "@/components/KeyboardShortcutsHelp";
import { LanguageSelector } from "@/components/LanguageSelector";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useFeatureAccess, ModuleKey } from "@/hooks/useFeatureAccess";

// Map sidebar href to feature module key
const hrefToFeatureKey: Record<string, ModuleKey> = {
  "/crm": "crm",
  "/service-orders": "service_orders",
  "/products": "products",
  "/sales-funnel": "sales_funnel",
  "/calendar": "calendar",
  "/internal-chat": "internal_chat",
  "/broadcast": "broadcast",
  "/chatbot-settings": "chatbot",
  "/advanced-analytics": "analytics",
  "/queues": "queues",
  "/channels": "channels",
  "/evaluation-ranking": "evaluations",
  "/n8n-integration": "n8n",
};

interface NavItem {
  titleKey: string;
  href: string;
  icon: any;
  roles?: string[];
}

// Itens de navegação principal - apenas para usuários com tenant (empresas)
const navItems: NavItem[] = [
  { titleKey: "navigation.dashboard", href: "/dashboard", icon: Home },
  { titleKey: "navigation.tickets", href: "/view-tickets", icon: MessageSquare },
  { titleKey: "navigation.contacts", href: "/contacts", icon: Users },
  { titleKey: "navigation.queues", href: "/queues", icon: Workflow },
  { titleKey: "navigation.channels", href: "/channels", icon: Globe },
  { titleKey: "navigation.crm", href: "/crm", icon: Users2 },
  { titleKey: "navigation.serviceOrders", href: "/service-orders", icon: ClipboardList },
  { titleKey: "navigation.products", href: "/products", icon: Package },
  { titleKey: "navigation.salesFunnel", href: "/sales-funnel", icon: Target },
  { titleKey: "navigation.calendar", href: "/calendar", icon: CalendarDays },
  { titleKey: "navigation.internalChat", href: "/internal-chat", icon: MessageCircle },
  { titleKey: "navigation.broadcast", href: "/broadcast", icon: Send },
  { titleKey: "navigation.templates", href: "/whatsapp-templates", icon: FileCode },
  { titleKey: "navigation.evaluations", href: "/evaluation-ranking", icon: TrendingUp },
  { titleKey: "navigation.accountsReceivable", href: "/accounts-receivable", icon: Wallet },
  { titleKey: "navigation.support", href: "/support", icon: HelpCircle },
];

// Administração da Empresa (apenas tenant_admin, NÃO super admin)
const adminItems: NavItem[] = [
  { titleKey: "navigation.settings", href: "/tenant/settings", icon: Settings, roles: ["tenant_admin"] },
  { titleKey: "navigation.invoices", href: "/tenant/invoices", icon: FileText, roles: ["tenant_admin"] },
  { titleKey: "navigation.fiscalReports", href: "/fiscal-reports", icon: Receipt, roles: ["tenant_admin"] },
  { titleKey: "navigation.n8nIntegration", href: "/n8n-integration", icon: Webhook, roles: ["tenant_admin"] },
  { titleKey: "navigation.agentReports", href: "/agent-reports", icon: Activity, roles: ["tenant_admin"] },
  { titleKey: "navigation.analytics", href: "/advanced-analytics", icon: BarChart2, roles: ["tenant_admin"] },
  { titleKey: "navigation.chatbot", href: "/chatbot-settings", icon: Bot, roles: ["tenant_admin"] },
  { titleKey: "navigation.exportReports", href: "/export-reports", icon: Download, roles: ["tenant_admin"] },
  { titleKey: "navigation.transactions", href: "/transactions", icon: Receipt, roles: ["tenant_admin"] },
];

// Painel Super Admin - métricas e gestão global do sistema (EXCLUSIVO super admin)
const superAdminItems: NavItem[] = [
  { titleKey: "navigation.allCompanies", href: "/admin/tenants", icon: Building2, roles: ["super_admin"] },
  { titleKey: "navigation.allUsers", href: "/admin/users", icon: Users, roles: ["super_admin"] },
  { titleKey: "navigation.allChannels", href: "/admin/all-channels", icon: Globe, roles: ["super_admin"] },
  { titleKey: "navigation.allTickets", href: "/admin/all-tickets", icon: BarChart3, roles: ["super_admin"] },
  { titleKey: "navigation.allCRM", href: "/admin/all-crm", icon: Users2, roles: ["super_admin"] },
  { titleKey: "navigation.allServiceOrders", href: "/admin/all-service-orders", icon: ClipboardList, roles: ["super_admin"] },
  { titleKey: "navigation.allProducts", href: "/admin/all-products", icon: Package, roles: ["super_admin"] },
  { titleKey: "navigation.fiscalReports", href: "/fiscal-reports", icon: Receipt, roles: ["super_admin"] },
  { titleKey: "navigation.globalAI", href: "/admin/ai-config", icon: Bot, roles: ["super_admin"] },
  { titleKey: "navigation.payments", href: "/payments", icon: CreditCard, roles: ["super_admin"] },
  { titleKey: "navigation.proofs", href: "/admin/payment-proofs", icon: FileText, roles: ["super_admin"] },
  { titleKey: "navigation.webhooksDashboard", href: "/webhooks", icon: Zap, roles: ["super_admin"] },
  { titleKey: "navigation.webhooksConfig", href: "/webhook-config", icon: Link2, roles: ["super_admin"] },
  { titleKey: "navigation.financialReports", href: "/financial-reports", icon: TrendingUp, roles: ["super_admin"] },
  { titleKey: "navigation.revenue", href: "/admin/revenue", icon: DollarSign, roles: ["super_admin"] },
  { titleKey: "navigation.branding", href: "/branding", icon: Palette, roles: ["super_admin"] },
  { titleKey: "navigation.landingPage", href: "/landing-page-editor", icon: Layout, roles: ["super_admin"] },
  { titleKey: "navigation.globalThemes", href: "/admin/themes", icon: Palette, roles: ["super_admin"] },
  { titleKey: "navigation.allInvoices", href: "/admin/invoices", icon: FileText, roles: ["super_admin"] },
  { titleKey: "navigation.agentReports", href: "/agent-reports", icon: Activity, roles: ["super_admin"] },
  { titleKey: "navigation.auditLogs", href: "/audit-logs", icon: Shield, roles: ["super_admin"] },
  { titleKey: "navigation.backup", href: "/admin/backup", icon: Database, roles: ["super_admin"] },
];

// Simple NavLink without complex animations to prevent flickering
function SimpleNavLink({ item, collapsed, isActive }: { item: NavItem; collapsed: boolean; isActive: boolean }) {
  const { t } = useLanguage();
  
  const content = (
    <NavLink
      to={item.href}
      className={cn(
        "relative flex items-center gap-3 px-3 py-2.5 rounded-xl transition-colors duration-150",
        isActive
          ? "bg-white/20 text-white font-medium"
          : "hover:bg-white/10 text-primary-foreground/80 hover:text-white"
      )}
    >
      <item.icon className="h-5 w-5 flex-shrink-0" />
      {!collapsed && (
        <span className="whitespace-nowrap overflow-hidden text-ellipsis">
          {t(item.titleKey)}
        </span>
      )}
    </NavLink>
  );

  if (collapsed) {
    return (
      <Tooltip delayDuration={0}>
        <TooltipTrigger asChild>
          {content}
        </TooltipTrigger>
        <TooltipContent side="right" sideOffset={10}>
          {t(item.titleKey)}
        </TooltipContent>
      </Tooltip>
    );
  }

  return content;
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
  const { hasRole, isSuperAdmin, signOut, roles } = useAuth();
  const { t } = useLanguage();
  const location = useLocation();
  const { hasFeature } = useFeatureAccess();
  
  // Close mobile drawer on route change
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const hasAccess = useCallback((item: NavItem) => {
    if (!item.roles || item.roles.length === 0) return true;
    return item.roles.some(role => {
      if (role === 'tenant_admin') return hasRole('tenant_admin');
      if (role === 'super_admin') return hasRole('super_admin');
      return false;
    });
  }, [hasRole]);

  const isNavItemActive = useCallback((href: string) => {
    if (location.pathname === href) return true;

    const nestedRoutes: Record<string, string[]> = {
      '/channels': ['/channels/'],
      '/view-tickets': ['/tickets/', '/ticket-kanban'],
    };

    return (nestedRoutes[href] || []).some((prefix) => location.pathname.startsWith(prefix));
  }, [location.pathname]);

  const handleSignOut = useCallback(async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    try {
      await signOut();
    } catch (error) {
      console.error('Sign out error:', error);
    } finally {
      setIsSigningOut(false);
    }
  }, [signOut, isSigningOut]);

  const SidebarContent = () => (
    <TooltipProvider>
      <aside
        style={{ width: collapsed ? 72 : 256 }}
        className={cn(
          "flex flex-col h-full bg-gradient-to-b from-primary to-primary-dark text-primary-foreground",
          "backdrop-blur-xl border-r border-white/10 transition-[width] duration-200"
        )}
      >
        {/* Header */}
        <div className="p-4 flex items-center justify-between border-b border-white/10">
          {!collapsed && (
            <div className="flex items-center gap-3">
              {branding.logo_url ? (
                <img
                  src={branding.logo_url}
                  alt={branding.name}
                  className="w-8 h-8 rounded-lg object-contain"
                />
              ) : (
                <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center backdrop-blur-sm">
                  <Zap className="w-5 h-5" />
                </div>
              )}
              <span className="font-bold text-lg">{branding.name}</span>
            </div>
          )}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setCollapsed(!collapsed)}
            className="hover:bg-white/10 text-primary-foreground shrink-0"
          >
            <ChevronLeft className={cn("h-4 w-4 transition-transform duration-200", collapsed && "rotate-180")} />
          </Button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto p-2 space-y-1 scrollbar-thin scrollbar-thumb-white/10">
          {/* Mostrar itens de navegação comum - com feature gating */}
          {navItems.filter((item) => {
            // Super admin sees everything
            if (isSuperAdmin) return true;
            // Check feature gating for modules that have a feature key
            const featureKey = hrefToFeatureKey[item.href];
            if (featureKey) return hasFeature(featureKey);
            // Items without feature key are always visible (dashboard, tickets, contacts, etc.)
            return true;
          }).map((item) => (
            <SimpleNavLink
              key={item.href}
              item={item}
              collapsed={collapsed}
              isActive={isNavItemActive(item.href)}
            />
          ))}

          {/* Administração da Empresa - para tenant_admin (não super admin) */}
          {hasRole("tenant_admin") && !isSuperAdmin && (
            <>
              {!collapsed && (
                <div className="px-3 py-2 mt-4">
                  <span className="text-xs font-semibold text-primary-foreground/60 uppercase tracking-wider">
                    {t('navigation.administration')}
                  </span>
                </div>
              )}
              {adminItems.filter(hasAccess).map((item) => (
                <SimpleNavLink
                  key={item.href}
                  item={item}
                  collapsed={collapsed}
                  isActive={isNavItemActive(item.href)}
                />
              ))}
            </>
          )}

          {/* Painel Super Admin - sempre visível para super admin */}
          {isSuperAdmin && (
            <>
              {!collapsed && (
                <div className="px-3 py-2 mt-4">
                  <span className="text-xs font-semibold text-primary-foreground/60 uppercase tracking-wider">
                    {t('navigation.superAdminPanel')}
                  </span>
                </div>
              )}
              {superAdminItems.filter(hasAccess).map((item) => (
                <SimpleNavLink
                  key={item.href}
                  item={item}
                  collapsed={collapsed}
                  isActive={isNavItemActive(item.href)}
                />
              ))}
            </>
          )}
        </nav>

        {/* Footer */}
        <div className="p-2 border-t border-white/10 space-y-1">
          {/* Language Selector */}
          {!collapsed && (
            <div className="px-2 py-1">
              <LanguageSelector variant="ghost" size="sm" className="w-full justify-start text-primary-foreground hover:bg-white/10 hover:text-white" />
            </div>
          )}
          <div className={cn("flex items-center gap-2", collapsed ? "justify-center" : "px-2")}>
            <ThemeToggle />
            {!collapsed && (
              <span className="text-sm text-primary-foreground/80">
                {t('navigation.theme')}
              </span>
            )}
          </div>
          
          {collapsed ? (
            <Tooltip delayDuration={0}>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  onClick={() => setShowShortcutsHelp(true)}
                  className="w-full justify-center px-2 hover:bg-white/10 text-primary-foreground hover:text-white"
                >
                  <Keyboard className="h-5 w-5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="right">{t('navigation.shortcuts')}</TooltipContent>
            </Tooltip>
          ) : (
            <Button
              variant="ghost"
              onClick={() => setShowShortcutsHelp(true)}
              className="w-full justify-start hover:bg-white/10 text-primary-foreground hover:text-white"
            >
              <Keyboard className="h-5 w-5 flex-shrink-0" />
              <span className="ml-3">{t('navigation.shortcuts')}</span>
            </Button>
          )}
          
          {collapsed ? (
            <Tooltip delayDuration={0}>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  onClick={handleSignOut}
                  disabled={isSigningOut}
                  className="w-full justify-center px-2 hover:bg-white/10 text-primary-foreground hover:text-white"
                >
                  <LogOut className="h-5 w-5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="right">{t('navigation.logout')}</TooltipContent>
            </Tooltip>
          ) : (
            <Button
              variant="ghost"
              onClick={handleSignOut}
              disabled={isSigningOut}
              className="w-full justify-start hover:bg-white/10 text-primary-foreground hover:text-white"
            >
              <LogOut className="h-5 w-5 flex-shrink-0" />
              <span className="ml-3">{isSigningOut ? "Saindo..." : t('navigation.logout')}</span>
            </Button>
          )}
        </div>

        <KeyboardShortcutsHelp 
          open={showShortcutsHelp} 
          onOpenChange={setShowShortcutsHelp} 
        />
      </aside>
    </TooltipProvider>
  );

  return (
    <>
      {/* Mobile Menu Button */}
      <Button
        variant="ghost"
        size="icon"
        onClick={() => setMobileOpen(true)}
        className="fixed top-4 left-4 z-50 md:hidden bg-primary text-primary-foreground shadow-lg"
      >
        <Menu className="h-5 w-5" />
      </Button>

      {/* Mobile Overlay */}
      {mobileOpen && (
        <div
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 bg-black/50 backdrop-blur-sm z-40 md:hidden"
        />
      )}

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div
          className="fixed left-0 top-0 bottom-0 z-50 md:hidden"
          style={{ transform: 'translateX(0)' }}
        >
          <div className="relative h-full">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setMobileOpen(false)}
              className="absolute top-4 right-4 z-10 text-primary-foreground hover:bg-white/10"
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
