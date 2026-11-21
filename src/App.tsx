import React, { useEffect } from "react";
import { applyRouteSeo } from "@/lib/seo";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { AuthGuard } from "./components/AuthGuard";
import { AppLayout } from "./components/layout/AppLayout";
import { CommandPalette } from "./components/CommandPalette";
import { LanguageProvider } from "./hooks/useLanguage";
import { useGlobalTheme } from "./hooks/useGlobalTheme";
import { ThemeEffects } from "./components/theme/ThemeEffects";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { Suspense, lazy } from "react";
import Index from "./pages/Index";
import Auth from "./pages/Auth";
import ResetPassword from "./pages/ResetPassword";
import { MaintenanceNotice } from "./components/MaintenanceNotice";
import { PaymentRequiredListener } from "./components/PaymentRequiredListener";
import Signup from "./pages/Signup";
import Dashboard from "./pages/Dashboard";
import TicketsImproved from "./pages/TicketsImproved";
import TicketDetail from "./pages/TicketDetail";
import Contacts from "./pages/Contacts";
import Queues from "./pages/Queues";
import Channels from "./pages/Channels";
import ChannelConfig from "./pages/ChannelConfig";
import Payments from "./pages/Payments";
import Branding from "./pages/Branding";
import Invoices from "./pages/Invoices";
import NotFound from "./pages/NotFound";
import { TenantManagement } from "./components/admin/TenantManagement";
import Profile from "./pages/Profile";
import Users from "./pages/Users";
import Settings from "./pages/Settings";
import SystemReset from "./pages/SystemReset";
import ForceLogout from "./pages/ForceLogout";
import TenantSettings from "./pages/TenantSettings";
import EmergencyReset from "./pages/EmergencyReset";
import { SetupWizard } from "./components/SetupWizard";
import Revenue from "./pages/Revenue";
import CRM from "./pages/CRM";
import InternalChat from "./pages/InternalChat";
import SuperAdminTickets from "./pages/SuperAdminTickets";
import SuperAdminInvoices from "./pages/SuperAdminInvoices";
import SuperAdminChannels from "./pages/SuperAdminChannels";
import SuperAdminCRM from "./pages/SuperAdminCRM";
import LandingPageEditor from "./pages/LandingPageEditor";
import EvaluationRanking from "./pages/EvaluationRanking";
import EvaluationDashboard from "./pages/EvaluationDashboard";
import PaymentRequired from "./pages/PaymentRequired";
import ManualPaymentProof from "./pages/ManualPaymentProof";
import ManualPaymentProofs from "./pages/ManualPaymentProofs";
import TransactionHistory from "./pages/TransactionHistory";
import WebhookDashboard from "./pages/WebhookDashboard";
import FinancialReports from "./pages/FinancialReports";
import WebhookConfig from "./pages/WebhookConfig";
import WhatsAppTemplates from "./pages/WhatsAppTemplates";
import WhatsAppCosts from "./pages/WhatsAppCosts";
import WhatsAppFlows from "./pages/WhatsAppFlows";
import AiAgents from "./pages/AiAgents";
import N8NIntegration from "./pages/N8NIntegration";
import AgentReports from "./pages/AgentReports";
import AuditLogs from "./pages/AuditLogs";
import Privacy from "./pages/Privacy";
import ThemeManagement from "./pages/ThemeManagement";
import BroadcastMessages from "./pages/BroadcastMessages";
import ScheduledMessages from "./pages/ScheduledMessages";
import ApiTokens from "./pages/ApiTokens";
import AdvancedAnalytics from "./pages/AdvancedAnalytics";
import ChatbotSettings from "./pages/ChatbotSettings";
import ExportReports from "./pages/ExportReports";
import WebChatSetup from "./pages/WebChatSetup";
import SuperAdminAIConfig from "./pages/SuperAdminAIConfig";
import SuperAdminBackup from "./pages/SuperAdminBackup";
import SystemUpdate from "./pages/SystemUpdate";
import Tasks from "./pages/Tasks";
import Calls from "./pages/Calls";
import HelpCenterAdmin from "./pages/HelpCenterAdmin";
import PublicHelpCenter from "./pages/PublicHelpCenter";
import { TaskReminders } from "@/hooks/useTaskReminders";
import { CallsProvider } from "@/components/calls/CallsProvider";
import { Softphone } from "@/components/calls/Softphone";
import SuperAdminEvolutionGo from "./pages/SuperAdminEvolutionGo";
import SuperAdminSystemHealth from "./pages/SuperAdminSystemHealth";
import SuperAdminWhatsappBob from "./pages/SuperAdminWhatsappBob";
import SuperAdminDomains from "./pages/SuperAdminDomains";
import ServiceOrders from "./pages/ServiceOrders";
import SalesFunnel from "./pages/SalesFunnel";
import AppointmentsCalendar from "./pages/AppointmentsCalendar";
import ProductCatalog from "./pages/ProductCatalog";
import FiscalReports from "./pages/FiscalReports";
import SuperAdminServiceOrders from "./pages/SuperAdminServiceOrders";
import SuperAdminProducts from "./pages/SuperAdminProducts";
import AccountsReceivable from "./pages/AccountsReceivable";
import SupportHub from "./pages/SupportHub";
import TypebotIntegration from "./pages/TypebotIntegration";
import Departments from "./pages/Departments";

// Wrap component in ErrorBoundary
function Safe({ children }: { children: React.ReactNode }) {
  return <ErrorBoundary>{children}</ErrorBoundary>;
}

/**
 * As telas antigas "Tickets" (lista) e "Kanban de atendimento" foram unidas em Atendimentos.
 * Leva para /view-tickets mantendo a busca e o ticket pedido (state.ticketId).
 */
function AtendimentosRedirect({ visao }: { visao?: "lista" | "kanban" }) {
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  if (visao) {
    params.set("visao", "quadro");
    params.set("modo", visao);
  } else if (location.pathname === "/tickets" && !params.has("new")) {
    params.set("visao", "quadro");
    params.set("modo", "lista");
  }
  const qs = params.toString();
  return <Navigate to={{ pathname: "/view-tickets", search: qs ? `?${qs}` : "" }} state={location.state} replace />;
}

/** Mantém título, descrição e "pode aparecer no Google" certos ao trocar de tela. */
function RouteSeo() {
  const { pathname } = useLocation();
  useEffect(() => { applyRouteSeo(pathname); }, [pathname]);
  return null;
}

const queryClient = new QueryClient();

function ThemeEffectsWrapper() {
  const { activeTheme, effectsEnabled } = useGlobalTheme();
  return activeTheme ? <ThemeEffects themeSlug={activeTheme.slug} enabled={effectsEnabled} /> : null;
}

const App = () => (
  <QueryClientProvider client={queryClient}>
    <LanguageProvider>
      <ThemeEffectsWrapper />
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <RouteSeo />
          <CallsProvider>
          <Softphone />
          <CommandPalette />
          <TaskReminders />
          <MaintenanceNotice />
          <PaymentRequiredListener />
          <ErrorBoundary>
          <Routes>
            <Route path="/" element={<Index />} />
            <Route path="/auth" element={<Auth />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/signup" element={<Signup />} />
            <Route path="/setup" element={<SetupWizard />} />
            <Route path="/force-logout" element={<ForceLogout />} />
            <Route path="/system-reset" element={<SystemReset />} />
            <Route path="/emergency-reset" element={<EmergencyReset />} />
            <Route path="/payment-required" element={<PaymentRequired />} />
            <Route path="/manual-payment-proof" element={<AuthGuard requireAuth><ManualPaymentProof /></AuthGuard>} />
            <Route path="/admin/payment-proofs" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><ManualPaymentProofs /></AuthGuard>} />
            <Route path="/dashboard" element={<AuthGuard requireAuth><Dashboard /></AuthGuard>} />
            {/* Atendimentos: chat + quadro de tickets (lista e kanban) numa só tela */}
            <Route path="/view-tickets" element={<AuthGuard requireAuth><TicketsImproved /></AuthGuard>} />
            {/* Endereços antigos continuam funcionando (favoritos, links e atalhos) */}
            <Route path="/tickets" element={<AtendimentosRedirect />} />
            <Route path="/tickets-improved" element={<AtendimentosRedirect />} />
            <Route path="/ticket-kanban" element={<AtendimentosRedirect visao="kanban" />} />
            <Route path="/tickets/:id" element={<AuthGuard requireAuth><TicketDetail /></AuthGuard>} />
            <Route path="/contacts" element={<AuthGuard requireAuth><Contacts /></AuthGuard>} />
            <Route path="/queues" element={<AuthGuard requireAuth><Queues /></AuthGuard>} />
            <Route path="/channels" element={<AuthGuard requireAuth><Channels /></AuthGuard>} />
            <Route path="/channels/:id/config" element={<AuthGuard requireAuth><ChannelConfig /></AuthGuard>} />
            <Route path="/evaluation-ranking" element={<AuthGuard requireAuth><EvaluationRanking /></AuthGuard>} />
            <Route path="/payments" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><Payments /></AuthGuard>} />
            <Route path="/invoices" element={<AuthGuard requireAuth><Invoices /></AuthGuard>} />
            <Route path="/transactions" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><TransactionHistory /></AuthGuard>} />
            <Route path="/webhooks" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><WebhookDashboard /></AuthGuard>} />
            <Route path="/financial-reports" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><FinancialReports /></AuthGuard>} />
            <Route path="/webhook-config" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><WebhookConfig /></AuthGuard>} />
            <Route path="/branding" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><Branding /></AuthGuard>} />
            <Route path="/landing-page-editor" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><LandingPageEditor /></AuthGuard>} />
            <Route path="/admin/tenants" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><TenantManagement /></AuthGuard>} />
            <Route path="/admin/users" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><Users /></AuthGuard>} />
            <Route path="/admin/settings" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><Settings /></AuthGuard>} />
            <Route path="/admin/revenue" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><Revenue /></AuthGuard>} />
            <Route path="/admin/all-tickets" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><SuperAdminTickets /></AuthGuard>} />
            <Route path="/admin/all-channels" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><SuperAdminChannels /></AuthGuard>} />
            <Route path="/admin/all-crm" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><SuperAdminCRM /></AuthGuard>} />
            <Route path="/admin/invoices" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><SuperAdminInvoices /></AuthGuard>} />
            <Route path="/admin/ai-config" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><SuperAdminAIConfig /></AuthGuard>} />
            <Route path="/admin/backup" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><SuperAdminBackup /></AuthGuard>} />
            <Route path="/admin/atualizacao" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><SystemUpdate /></AuthGuard>} />
            <Route path="/admin/evolution-go" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><SuperAdminEvolutionGo /></AuthGuard>} />
            <Route path="/admin/saude" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><SuperAdminSystemHealth /></AuthGuard>} />
            <Route path="/admin/whatsapp-bob" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><SuperAdminWhatsappBob /></AuthGuard>} />
            <Route path="/admin/dominios" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><SuperAdminDomains /></AuthGuard>} />
            <Route path="/tenant/settings" element={<AuthGuard requireAuth requiredRoles={['tenant_admin']}><TenantSettings /></AuthGuard>} />
            <Route path="/tenant/invoices" element={<AuthGuard requireAuth requiredRoles={['tenant_admin']}><Invoices /></AuthGuard>} />
            <Route path="/crm" element={<AuthGuard requireAuth><CRM /></AuthGuard>} />
            <Route path="/evaluation-dashboard" element={<AuthGuard requireAuth><EvaluationDashboard /></AuthGuard>} />
            <Route path="/internal-chat" element={<AuthGuard requireAuth><InternalChat /></AuthGuard>} />
            <Route path="/broadcast" element={<AuthGuard requireAuth><BroadcastMessages /></AuthGuard>} />
            <Route path="/scheduled-messages" element={<AuthGuard requireAuth><ScheduledMessages /></AuthGuard>} />
            <Route path="/api-tokens" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><ApiTokens /></AuthGuard>} />
            <Route path="/whatsapp-templates" element={<AuthGuard requireAuth><WhatsAppTemplates /></AuthGuard>} />
            <Route path="/whatsapp-costs" element={<AuthGuard requireAuth><WhatsAppCosts /></AuthGuard>} />
            <Route path="/whatsapp-flows" element={<AuthGuard requireAuth><WhatsAppFlows /></AuthGuard>} />
            <Route path="/n8n-integration" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><N8NIntegration /></AuthGuard>} />
            <Route path="/profile" element={<AuthGuard requireAuth><Profile /></AuthGuard>} />
            <Route path="/agent-reports" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><AgentReports /></AuthGuard>} />
            <Route path="/audit-logs" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><AuditLogs /></AuthGuard>} />
            <Route path="/privacidade" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><Privacy /></AuthGuard>} />
            <Route path="/admin/themes" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><ThemeManagement /></AuthGuard>} />
            <Route path="/advanced-analytics" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><AdvancedAnalytics /></AuthGuard>} />
            <Route path="/ai-agents" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><AiAgents /></AuthGuard>} />
            <Route path="/chatbot-settings" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><ChatbotSettings /></AuthGuard>} />
            <Route path="/export-reports" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><ExportReports /></AuthGuard>} />
            <Route path="/webchat-setup" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><WebChatSetup /></AuthGuard>} />
            <Route path="/service-orders" element={<AuthGuard requireAuth><ServiceOrders /></AuthGuard>} />
            <Route path="/sales-funnel" element={<AuthGuard requireAuth><CRM /></AuthGuard>} />
            <Route path="/tasks" element={<AuthGuard requireAuth><Tasks /></AuthGuard>} />
            <Route path="/calls" element={<AuthGuard requireAuth><Calls /></AuthGuard>} />
            <Route path="/help-center" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><HelpCenterAdmin /></AuthGuard>} />
            <Route path="/ajuda/:tenant" element={<PublicHelpCenter />} />
            <Route path="/ajuda/:tenant/:article" element={<PublicHelpCenter />} />
            <Route path="/calendar" element={<AuthGuard requireAuth><AppointmentsCalendar /></AuthGuard>} />
            <Route path="/products" element={<AuthGuard requireAuth><ProductCatalog /></AuthGuard>} />
            <Route path="/fiscal-reports" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><FiscalReports /></AuthGuard>} />
            <Route path="/admin/all-service-orders" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><SuperAdminServiceOrders /></AuthGuard>} />
            <Route path="/admin/all-products" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><SuperAdminProducts /></AuthGuard>} />
            <Route path="/accounts-receivable" element={<AuthGuard requireAuth><AccountsReceivable /></AuthGuard>} />
            <Route path="/support" element={<AuthGuard requireAuth><SupportHub /></AuthGuard>} />
            <Route path="/typebot-integration" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><TypebotIntegration /></AuthGuard>} />
            <Route path="/departments" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><Departments /></AuthGuard>} />
            <Route path="*" element={<NotFound />} />
          </Routes>
          </ErrorBoundary>
          </CallsProvider>
        </BrowserRouter>
      </TooltipProvider>
    </LanguageProvider>
  </QueryClientProvider>
);

export default App;
