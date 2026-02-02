import { 
  Home, 
  MessageSquare, 
  Users, 
  Workflow,
  Settings,
  CreditCard,
  Palette,
  FileText,
  Users2,
  MessageCircle,
  Globe,
  DollarSign,
  Layout,
  BarChart3,
  LogOut,
  Zap,
  ChevronLeft,
  ChevronRight,
  TrendingUp,
  Building2,
  Kanban,
  Activity,
  Shield,
  Keyboard,
  Link2,
  Bot,
  Send,
  FileCode,
  Webhook,
  Download,
  Receipt,
  BarChart2,
  Database,
  Menu,
  X
} from "lucide-react";
import { NavLink, useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useState, useEffect } from "react";
import { useBranding } from "@/hooks/useBranding";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/hooks/useLanguage";
import { ThemeToggle } from "@/components/ThemeToggle";
import { KeyboardShortcutsHelp } from "@/components/KeyboardShortcutsHelp";
import { LanguageSelector } from "@/components/LanguageSelector";
import { motion, AnimatePresence } from "framer-motion";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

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
  { titleKey: "navigation.internalChat", href: "/internal-chat", icon: MessageCircle },
  { titleKey: "navigation.broadcast", href: "/broadcast", icon: Send },
  { titleKey: "navigation.templates", href: "/whatsapp-templates", icon: FileCode },
  { titleKey: "navigation.evaluations", href: "/evaluation-ranking", icon: TrendingUp },
];

// Administração da Empresa (apenas tenant_admin, NÃO super admin)
const adminItems: NavItem[] = [
  { titleKey: "navigation.settings", href: "/tenant/settings", icon: Settings, roles: ["tenant_admin"] },
  { titleKey: "navigation.invoices", href: "/tenant/invoices", icon: FileText, roles: ["tenant_admin"] },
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
  { titleKey: "navigation.allCRM", href: "/admin/all-crm", icon: Kanban, roles: ["super_admin"] },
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

// NavLink component with animation
function AnimatedNavLink({ item, collapsed, isActive }: { item: NavItem; collapsed: boolean; isActive: boolean }) {
  const { t } = useLanguage();
  
  const content = (
    <NavLink
      to={item.href}
      className={cn(
        "relative flex items-center gap-3 px-3 py-2.5 rounded-xl transition-all duration-200",
        isActive
          ? "text-white font-medium"
          : "hover:bg-white/10 text-primary-foreground/80 hover:text-white"
      )}
    >
      {/* Active indicator */}
      {isActive && (
        <motion.div
          layoutId="activeIndicator"
          className="absolute inset-0 bg-white/20 rounded-xl"
          initial={false}
          transition={{ type: "spring", stiffness: 500, damping: 35 }}
        />
      )}
      <item.icon className="h-5 w-5 flex-shrink-0 relative z-10" />
      <AnimatePresence>
        {!collapsed && (
          <motion.span
            initial={{ opacity: 0, width: 0 }}
            animate={{ opacity: 1, width: "auto" }}
            exit={{ opacity: 0, width: 0 }}
            transition={{ duration: 0.15 }}
            className="relative z-10 whitespace-nowrap overflow-hidden"
          >
            {t(item.titleKey)}
          </motion.span>
        )}
      </AnimatePresence>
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
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showShortcutsHelp, setShowShortcutsHelp] = useState(false);
  const { branding } = useBranding();
  const { hasRole, isSuperAdmin, signOut, roles } = useAuth();
  const { t } = useLanguage();
  const location = useLocation();
  
  // Close mobile drawer on route change
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);
  
  // Super Admin pode ter ou não um tenant associado
  const hasTenant = roles?.some(r => r.tenant_id !== null);

  const hasAccess = (item: NavItem) => {
    if (!item.roles || item.roles.length === 0) return true;
    return item.roles.some(role => {
      if (role === 'tenant_admin') return hasRole('tenant_admin');
      if (role === 'super_admin') return hasRole('super_admin');
      return false;
    });
  };

  const SidebarContent = () => (
    <TooltipProvider>
      <motion.aside
        initial={false}
        animate={{ width: collapsed ? 72 : 256 }}
        transition={{ duration: 0.2, ease: [0.4, 0, 0.2, 1] }}
        className={cn(
          "flex flex-col h-full bg-gradient-to-b from-primary to-primary-dark text-primary-foreground",
          "backdrop-blur-xl border-r border-white/10"
        )}
      >
        {/* Header */}
        <div className="p-4 flex items-center justify-between border-b border-white/10">
          <AnimatePresence>
            {!collapsed && (
              <motion.div
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -10 }}
                transition={{ duration: 0.15 }}
                className="flex items-center gap-3"
              >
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
              </motion.div>
            )}
          </AnimatePresence>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setCollapsed(!collapsed)}
            className="hover:bg-white/10 text-primary-foreground shrink-0"
          >
            <motion.div
              animate={{ rotate: collapsed ? 180 : 0 }}
              transition={{ duration: 0.2 }}
            >
              <ChevronLeft className="h-4 w-4" />
            </motion.div>
          </Button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto p-2 space-y-1 scrollbar-thin scrollbar-thumb-white/10">
          {/* Mostrar itens de navegação comum para TODOS os usuários incluindo Super Admin */}
          {navItems.map((item) => (
            <AnimatedNavLink
              key={item.href}
              item={item}
              collapsed={collapsed}
              isActive={location.pathname === item.href}
            />
          ))}

          {/* Administração da Empresa - para tenant_admin (não super admin) */}
          {hasRole("tenant_admin") && !isSuperAdmin && (
            <>
              <AnimatePresence>
                {!collapsed && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="px-3 py-2 mt-4"
                  >
                    <span className="text-xs font-semibold text-primary-foreground/60 uppercase tracking-wider">
                      {t('navigation.administration')}
                    </span>
                  </motion.div>
                )}
              </AnimatePresence>
              {adminItems.filter(hasAccess).map((item) => (
                <AnimatedNavLink
                  key={item.href}
                  item={item}
                  collapsed={collapsed}
                  isActive={location.pathname === item.href}
                />
              ))}
            </>
          )}

          {/* Painel Super Admin - sempre visível para super admin */}
          {isSuperAdmin && (
            <>
              <AnimatePresence>
                {!collapsed && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: "auto" }}
                    exit={{ opacity: 0, height: 0 }}
                    className="px-3 py-2 mt-4"
                  >
                    <span className="text-xs font-semibold text-primary-foreground/60 uppercase tracking-wider">
                      {t('navigation.superAdminPanel')}
                    </span>
                  </motion.div>
                )}
              </AnimatePresence>
              {superAdminItems.filter(hasAccess).map((item) => (
                <AnimatedNavLink
                  key={item.href}
                  item={item}
                  collapsed={collapsed}
                  isActive={location.pathname === item.href}
                />
              ))}
            </>
          )}
        </nav>

        {/* Footer */}
        <div className="p-2 border-t border-white/10 space-y-1">
          {/* Language Selector */}
          <AnimatePresence>
            {!collapsed && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="px-2 py-1"
              >
                <LanguageSelector variant="ghost" size="sm" className="w-full justify-start text-primary-foreground hover:bg-white/10 hover:text-white" />
              </motion.div>
            )}
          </AnimatePresence>
          <div className={cn("flex items-center gap-2", collapsed ? "justify-center" : "px-2")}>
            <ThemeToggle />
            <AnimatePresence>
              {!collapsed && (
                <motion.span
                  initial={{ opacity: 0, width: 0 }}
                  animate={{ opacity: 1, width: "auto" }}
                  exit={{ opacity: 0, width: 0 }}
                  className="text-sm text-primary-foreground/80"
                >
                  {t('navigation.theme')}
                </motion.span>
              )}
            </AnimatePresence>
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
                  onClick={signOut}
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
              onClick={signOut}
              className="w-full justify-start hover:bg-white/10 text-primary-foreground hover:text-white"
            >
              <LogOut className="h-5 w-5 flex-shrink-0" />
              <span className="ml-3">{t('navigation.logout')}</span>
            </Button>
          )}
        </div>

        <KeyboardShortcutsHelp 
          open={showShortcutsHelp} 
          onOpenChange={setShowShortcutsHelp} 
        />
      </motion.aside>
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
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setMobileOpen(false)}
            className="fixed inset-0 bg-black/50 backdrop-blur-sm z-40 md:hidden"
          />
        )}
      </AnimatePresence>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ x: -300 }}
            animate={{ x: 0 }}
            exit={{ x: -300 }}
            transition={{ type: "spring", damping: 25, stiffness: 300 }}
            className="fixed left-0 top-0 bottom-0 z-50 md:hidden"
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
          </motion.div>
        )}
      </AnimatePresence>

      {/* Desktop Sidebar */}
      <div className="hidden md:block sticky top-0 h-screen">
        <SidebarContent />
      </div>
    </>
  );
}
