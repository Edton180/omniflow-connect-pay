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
import { Loader2 } from "lucide-react";
import Index from "./pages/Index";
import Auth from "./pages/Auth";
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
import { MaintenanceNotice } from "./components/MaintenanceNotice";
import { PaymentRequiredListener } from "./components/PaymentRequiredListener";
import { ImpersonationBar } from "./components/admin/Impersonation";
const Signup = lazy(() => import("./pages/Signup"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const TicketsImproved = lazy(() => import("./pages/TicketsImproved"));
const TicketDetail = lazy(() => import("./pages/TicketDetail"));
const Contacts = lazy(() => import("./pages/Contacts"));
const Queues = lazy(() => import("./pages/Queues"));
const Channels = lazy(() => import("./pages/Channels"));
const ChannelConfig = lazy(() => import("./pages/ChannelConfig"));
const Payments = lazy(() => import("./pages/Payments"));
const Branding = lazy(() => import("./pages/Branding"));
const Invoices = lazy(() => import("./pages/Invoices"));
import NotFound from "./pages/NotFound";
const TenantManagement = lazy(() => import("./components/admin/TenantManagement").then((m) => ({ default: m.TenantManagement })));
const Profile = lazy(() => import("./pages/Profile"));
const Users = lazy(() => import("./pages/Users"));
const Settings = lazy(() => import("./pages/Settings"));
const SystemReset = lazy(() => import("./pages/SystemReset"));
const ForceLogout = lazy(() => import("./pages/ForceLogout"));
const TenantSettings = lazy(() => import("./pages/TenantSettings"));
const EmergencyReset = lazy(() => import("./pages/EmergencyReset"));
const SetupWizard = lazy(() => import("./components/SetupWizard").then((m) => ({ default: m.SetupWizard })));
const Revenue = lazy(() => import("./pages/Revenue"));
const CRM = lazy(() => import("./pages/CRM"));
const InternalChat = lazy(() => import("./pages/InternalChat"));
const SuperAdminTickets = lazy(() => import("./pages/SuperAdminTickets"));
const SuperAdminInvoices = lazy(() => import("./pages/SuperAdminInvoices"));
const SuperAdminChannels = lazy(() => import("./pages/SuperAdminChannels"));
const SuperAdminCRM = lazy(() => import("./pages/SuperAdminCRM"));
const LandingPageEditor = lazy(() => import("./pages/LandingPageEditor"));
const EvaluationRanking = lazy(() => import("./pages/EvaluationRanking"));
const PaymentRequired = lazy(() => import("./pages/PaymentRequired"));
const ManualPaymentProof = lazy(() => import("./pages/ManualPaymentProof"));
const ManualPaymentProofs = lazy(() => import("./pages/ManualPaymentProofs"));
const TransactionHistory = lazy(() => import("./pages/TransactionHistory"));
const WebhookDashboard = lazy(() => import("./pages/WebhookDashboard"));
const WebhookConfig = lazy(() => import("./pages/WebhookConfig"));
const WhatsAppTemplates = lazy(() => import("./pages/WhatsAppTemplates"));
const WhatsAppCosts = lazy(() => import("./pages/WhatsAppCosts"));
const WhatsAppFlows = lazy(() => import("./pages/WhatsAppFlows"));
const AiAgents = lazy(() => import("./pages/AiAgents"));
const AiSetupAssistant = lazy(() => import("./pages/AiSetupAssistant"));
const PartnerClients = lazy(() => import("./pages/PartnerClients"));
const SuperAdminResellers = lazy(() => import("./pages/SuperAdminResellers"));
const SuperAdminResellerDetail = lazy(() => import("./pages/SuperAdminResellerDetail"));
const N8NIntegration = lazy(() => import("./pages/N8NIntegration"));
const AuditLogs = lazy(() => import("./pages/AuditLogs"));
const Privacy = lazy(() => import("./pages/Privacy"));
const ThemeManagement = lazy(() => import("./pages/ThemeManagement"));
const BroadcastMessages = lazy(() => import("./pages/BroadcastMessages"));
const Flows = lazy(() => import("./pages/Flows"));
const ScheduledMessages = lazy(() => import("./pages/ScheduledMessages"));
const ApiTokens = lazy(() => import("./pages/ApiTokens"));
const CustomActionPage = lazy(() => import("./pages/CustomActionPage"));
const WhatsAppLinkGenerator = lazy(() => import("./pages/WhatsAppLinkGenerator"));
const PublicStatus = lazy(() => import("./pages/PublicStatus"));
const SuggestionsAdmin = lazy(() => import("./pages/SuggestionsAdmin"));
const AdvancedAnalytics = lazy(() => import("./pages/AdvancedAnalytics"));
const ChatbotSettings = lazy(() => import("./pages/ChatbotSettings"));
const WebChatSetup = lazy(() => import("./pages/WebChatSetup"));
const SuperAdminBackup = lazy(() => import("./pages/SuperAdminBackup"));
const SystemUpdate = lazy(() => import("./pages/SystemUpdate"));
const Tasks = lazy(() => import("./pages/Tasks"));
const SstDashboard = lazy(() => import("./pages/sst/SstDashboard"));
const SstCompanies = lazy(() => import("./pages/sst/SstCompanies"));
const SstCompanyDetail = lazy(() => import("./pages/sst/SstCompanyDetail"));
const SstEmployees = lazy(() => import("./pages/sst/SstEmployees"));
const SstProfessionals = lazy(() => import("./pages/sst/SstProfessionals"));
const SstRiskMatrix = lazy(() => import("./pages/sst/SstRiskMatrix"));
const SstExams = lazy(() => import("./pages/sst/SstExams"));
const SstExamSchedules = lazy(() => import("./pages/sst/SstExamSchedules"));
const SstClinic = lazy(() => import("./pages/sst/SstClinic"));
const SstVaccines = lazy(() => import("./pages/sst/SstVaccines"));
const SstProviders = lazy(() => import("./pages/sst/SstProviders"));
const SstCallPanel = lazy(() => import("./pages/sst/SstCallPanel"));
const SstLeaves = lazy(() => import("./pages/sst/SstLeaves"));
const SstPpe = lazy(() => import("./pages/sst/SstPpe"));
const SstTrainings = lazy(() => import("./pages/sst/SstTrainings"));
const SstCipa = lazy(() => import("./pages/sst/SstCipa"));
const SstInspections = lazy(() => import("./pages/sst/SstInspections"));
const PublicReportChannel = lazy(() => import("./pages/PublicReportChannel"));
const SstPsychosocial = lazy(() => import("./pages/sst/SstPsychosocial"));
const PublicPsychosocialSurvey = lazy(() => import("./pages/PublicPsychosocialSurvey"));
const SstEsocial = lazy(() => import("./pages/sst/SstEsocial"));
const SstPortals = lazy(() => import("./pages/sst/SstPortals"));
const SstIndicators = lazy(() => import("./pages/sst/SstIndicators"));
const SstBilling = lazy(() => import("./pages/sst/SstBilling"));
const SstIntegration = lazy(() => import("./pages/sst/SstIntegration"));
const PublicSstQuote = lazy(() => import("./pages/PublicSstQuote"));
const SstLinkedClinic = lazy(() => import("./pages/SstLinkedClinic"));
const PublicSstPortal = lazy(() => import("./pages/PublicSstPortal"));
const PublicEsocialAccountant = lazy(() => import("./pages/PublicEsocialAccountant"));
const PublicCipaVote = lazy(() => import("./pages/PublicCipaVote"));
const PublicDocumentCheck = lazy(() => import("./pages/PublicDocumentCheck"));
const Calls = lazy(() => import("./pages/Calls"));
const HelpCenterAdmin = lazy(() => import("./pages/HelpCenterAdmin"));
const PublicHelpCenter = lazy(() => import("./pages/PublicHelpCenter"));
const PublicMenu = lazy(() => import("./pages/PublicMenu"));
const PublicAccountant = lazy(() => import("./pages/PublicAccountant"));
import { TaskReminders } from "@/hooks/useTaskReminders";
import { CallsProvider } from "@/components/calls/CallsProvider";
import { Softphone } from "@/components/calls/Softphone";
const SuperAdminEvolutionGo = lazy(() => import("./pages/SuperAdminEvolutionGo"));
const SuperAdminSystemHealth = lazy(() => import("./pages/SuperAdminSystemHealth"));
const SuperAdminWhatsappBob = lazy(() => import("./pages/SuperAdminWhatsappBob"));
const SuperAdminDomains = lazy(() => import("./pages/SuperAdminDomains"));
const ServiceOrders = lazy(() => import("./pages/ServiceOrders"));
const RestaurantTabs = lazy(() => import("./pages/RestaurantTabs"));
const Delivery = lazy(() => import("./pages/Delivery"));
const Kitchen = lazy(() => import("./pages/Kitchen"));
const AppointmentsCalendar = lazy(() => import("./pages/AppointmentsCalendar"));
const ProductCatalog = lazy(() => import("./pages/ProductCatalog"));
const FiscalReports = lazy(() => import("./pages/FiscalReports"));
const SuperAdminServiceOrders = lazy(() => import("./pages/SuperAdminServiceOrders"));
const SuperAdminProducts = lazy(() => import("./pages/SuperAdminProducts"));
const Finance = lazy(() => import("./pages/Finance"));
const SupportHub = lazy(() => import("./pages/SupportHub"));
const SupportTutorial = lazy(() => import("./pages/SupportTutorial"));
const TypebotIntegration = lazy(() => import("./pages/TypebotIntegration"));

/** Enquanto a tela (carregada sob demanda) chega. */
function PageFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center" role="status" aria-label="Carregando">
      <Loader2 className="h-8 w-8 animate-spin text-primary" />
    </div>
  );
}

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
          <ImpersonationBar />
          <ErrorBoundary>
          <Suspense fallback={<PageFallback />}>
          <Routes>
            <Route path="/" element={<Index />} />
            <Route path="/auth" element={<Auth />} />
            <Route path="/entrar/:slug" element={<Auth />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/signup" element={<Signup />} />
            <Route path="/gerador-de-link-whatsapp" element={<WhatsAppLinkGenerator />} />
            <Route path="/status" element={<PublicStatus />} />
            <Route path="/setup" element={<SetupWizard />} />
            <Route path="/force-logout" element={<ForceLogout />} />
            <Route path="/system-reset" element={<SystemReset />} />
            <Route path="/emergency-reset" element={<EmergencyReset />} />
            <Route path="/payment-required" element={<PaymentRequired />} />
            <Route path="/manual-payment-proof" element={<AuthGuard requireAuth><ManualPaymentProof /></AuthGuard>} />
            <Route path="/admin/payment-proofs" element={<AuthGuard requireAuth requiredRoles={['super_admin']} platformArea="financeiro"><ManualPaymentProofs /></AuthGuard>} />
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
            {/* Relatórios Financeiros agora é a aba "Por mês e gateway" de Receita e Faturamento */}
            <Route path="/financial-reports" element={<Navigate to="/admin/revenue?aba=relatorios" replace />} />
            <Route path="/webhook-config" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><WebhookConfig /></AuthGuard>} />
            <Route path="/branding" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><Branding /></AuthGuard>} />
            <Route path="/landing-page-editor" element={<AuthGuard requireAuth requiredRoles={['super_admin']} platformArea="site"><LandingPageEditor /></AuthGuard>} />
            <Route path="/admin/tenants" element={<AuthGuard requireAuth requiredRoles={['super_admin']} platformArea="empresas"><TenantManagement /></AuthGuard>} />
            <Route path="/admin/users" element={<AuthGuard requireAuth requiredRoles={['super_admin']} platformArea="empresas"><Users /></AuthGuard>} />
            <Route path="/admin/settings" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><Settings /></AuthGuard>} />
            <Route path="/admin/revenue" element={<AuthGuard requireAuth requiredRoles={['super_admin']} platformArea="financeiro"><Revenue /></AuthGuard>} />
            <Route path="/admin/all-tickets" element={<AuthGuard requireAuth requiredRoles={['super_admin']} platformArea="suporte"><SuperAdminTickets /></AuthGuard>} />
            <Route path="/admin/all-channels" element={<AuthGuard requireAuth requiredRoles={['super_admin']} platformArea="suporte"><SuperAdminChannels /></AuthGuard>} />
            <Route path="/admin/all-crm" element={<AuthGuard requireAuth requiredRoles={['super_admin']} platformArea="suporte"><SuperAdminCRM /></AuthGuard>} />
            <Route path="/admin/invoices" element={<AuthGuard requireAuth requiredRoles={['super_admin']} platformArea="financeiro"><SuperAdminInvoices /></AuthGuard>} />
            <Route path="/admin/backup" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><SuperAdminBackup /></AuthGuard>} />
            <Route path="/admin/atualizacao" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><SystemUpdate /></AuthGuard>} />
            <Route path="/admin/evolution-go" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><SuperAdminEvolutionGo /></AuthGuard>} />
            <Route path="/admin/saude" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><SuperAdminSystemHealth /></AuthGuard>} />
            <Route path="/admin/whatsapp-bob" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><SuperAdminWhatsappBob /></AuthGuard>} />
            <Route path="/admin/dominios" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><SuperAdminDomains /></AuthGuard>} />
            <Route path="/tenant/settings" element={<AuthGuard requireAuth requiredRoles={['tenant_admin']}><TenantSettings /></AuthGuard>} />
            <Route path="/tenant/invoices" element={<AuthGuard requireAuth requiredRoles={['tenant_admin']}><Invoices /></AuthGuard>} />
            <Route path="/crm" element={<AuthGuard requireAuth><CRM /></AuthGuard>} />
            {/* Dashboard de Avaliações agora é a aba "Painel" de Avaliações */}
            <Route path="/evaluation-dashboard" element={<Navigate to="/evaluation-ranking?aba=painel" replace />} />
            <Route path="/internal-chat" element={<AuthGuard requireAuth><InternalChat /></AuthGuard>} />
            <Route path="/broadcast" element={<AuthGuard requireAuth><BroadcastMessages /></AuthGuard>} />
            <Route path="/flows" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><Flows /></AuthGuard>} />
            <Route path="/flows/:id" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><Flows /></AuthGuard>} />
            <Route path="/scheduled-messages" element={<AuthGuard requireAuth><ScheduledMessages /></AuthGuard>} />
            <Route path="/admin/sugestoes-e-status" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><SuggestionsAdmin /></AuthGuard>} />
            <Route path="/acoes/:id" element={<AuthGuard requireAuth><CustomActionPage /></AuthGuard>} />
            <Route path="/api-tokens" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><ApiTokens /></AuthGuard>} />
            <Route path="/whatsapp-templates" element={<AuthGuard requireAuth><WhatsAppTemplates /></AuthGuard>} />
            <Route path="/whatsapp-costs" element={<AuthGuard requireAuth><WhatsAppCosts /></AuthGuard>} />
            <Route path="/whatsapp-flows" element={<AuthGuard requireAuth><WhatsAppFlows /></AuthGuard>} />
            <Route path="/n8n-integration" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><N8NIntegration /></AuthGuard>} />
            <Route path="/profile" element={<AuthGuard requireAuth><Profile /></AuthGuard>} />
            {/* Relatórios de Agentes e Exportar Relatórios agora são abas de Análises e relatórios */}
            <Route path="/agent-reports" element={<Navigate to="/advanced-analytics?aba=agentes" replace />} />
            <Route path="/audit-logs" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><AuditLogs /></AuthGuard>} />
            <Route path="/privacidade" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><Privacy /></AuthGuard>} />
            <Route path="/admin/themes" element={<AuthGuard requireAuth requiredRoles={['super_admin']} platformArea="site"><ThemeManagement /></AuthGuard>} />
            <Route path="/advanced-analytics" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><AdvancedAnalytics /></AuthGuard>} />
            <Route path="/ai-agents" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><AiAgents /></AuthGuard>} />
            <Route path="/ai-setup" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><AiSetupAssistant /></AuthGuard>} />
            <Route path="/admin/revenda" element={<AuthGuard requireAuth requiredRoles={['super_admin']} platformArea="revenda"><SuperAdminResellers /></AuthGuard>} />
            <Route path="/admin/revenda/:id" element={<AuthGuard requireAuth requiredRoles={['super_admin']} platformArea="revenda"><SuperAdminResellerDetail /></AuthGuard>} />
            <Route path="/partner/clients" element={<AuthGuard requireAuth requiredRoles={['tenant_admin']}><PartnerClients /></AuthGuard>} />
            <Route path="/chatbot-settings" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><ChatbotSettings /></AuthGuard>} />
            <Route path="/export-reports" element={<Navigate to="/advanced-analytics?aba=exportar" replace />} />
            <Route path="/webchat-setup" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><WebChatSetup /></AuthGuard>} />
            <Route path="/service-orders" element={<AuthGuard requireAuth><ServiceOrders /></AuthGuard>} />
            <Route path="/pdv/mesas" element={<AuthGuard requireAuth><RestaurantTabs /></AuthGuard>} />
            <Route path="/pdv/cozinha" element={<AuthGuard requireAuth><Kitchen /></AuthGuard>} />
            <Route path="/pdv/delivery" element={<AuthGuard requireAuth><Delivery /></AuthGuard>} />
            <Route path="/sales-funnel" element={<AuthGuard requireAuth><CRM /></AuthGuard>} />
            <Route path="/tasks" element={<AuthGuard requireAuth><Tasks /></AuthGuard>} />
            <Route path="/sst" element={<AuthGuard requireAuth><SstDashboard /></AuthGuard>} />
            <Route path="/sst/empresas" element={<AuthGuard requireAuth><SstCompanies /></AuthGuard>} />
            <Route path="/sst/empresas/:id" element={<AuthGuard requireAuth><SstCompanyDetail /></AuthGuard>} />
            <Route path="/sst/funcionarios" element={<AuthGuard requireAuth><SstEmployees /></AuthGuard>} />
            <Route path="/sst/profissionais" element={<AuthGuard requireAuth><SstProfessionals /></AuthGuard>} />
            <Route path="/sst/matriz" element={<AuthGuard requireAuth><SstRiskMatrix /></AuthGuard>} />
            <Route path="/sst/exames" element={<AuthGuard requireAuth><SstExams /></AuthGuard>} />
            <Route path="/sst/vacinas" element={<AuthGuard requireAuth><SstVaccines /></AuthGuard>} />
            <Route path="/sst/credenciados" element={<AuthGuard requireAuth><SstProviders /></AuthGuard>} />
            <Route path="/sst/agenda" element={<AuthGuard requireAuth><SstExamSchedules /></AuthGuard>} />
            <Route path="/sst/atendimento" element={<AuthGuard requireAuth><SstClinic /></AuthGuard>} />
            <Route path="/sst/painel-chamada" element={<AuthGuard requireAuth><SstCallPanel /></AuthGuard>} />
            <Route path="/sst/afastamentos" element={<AuthGuard requireAuth><SstLeaves /></AuthGuard>} />
            <Route path="/sst/epi" element={<AuthGuard requireAuth><SstPpe /></AuthGuard>} />
            <Route path="/sst/treinamentos" element={<AuthGuard requireAuth><SstTrainings /></AuthGuard>} />
            <Route path="/sst/cipa" element={<AuthGuard requireAuth><SstCipa /></AuthGuard>} />
            <Route path="/sst/inspecoes" element={<AuthGuard requireAuth><SstInspections /></AuthGuard>} />
            <Route path="/sst/psicossocial" element={<AuthGuard requireAuth requiredRoles={['tenant_admin', 'manager', 'supervisor']}><SstPsychosocial /></AuthGuard>} />
            <Route path="/sst/esocial" element={<AuthGuard requireAuth requiredRoles={['tenant_admin', 'manager', 'supervisor']}><SstEsocial /></AuthGuard>} />
            <Route path="/sst/portais" element={<AuthGuard requireAuth requiredRoles={['tenant_admin', 'manager', 'supervisor']}><SstPortals /></AuthGuard>} />
            <Route path="/sst/indicadores" element={<AuthGuard requireAuth><SstIndicators /></AuthGuard>} />
            <Route path="/sst/faturamento" element={<AuthGuard requireAuth requiredRoles={['tenant_admin', 'manager', 'supervisor']}><SstBilling /></AuthGuard>} />
            <Route path="/sst/integracao" element={<AuthGuard requireAuth requiredRoles={['tenant_admin', 'manager', 'supervisor']}><SstIntegration /></AuthGuard>} />
            <Route path="/clinica-sst" element={<AuthGuard requireAuth requiredRoles={['tenant_admin', 'manager', 'supervisor']}><SstLinkedClinic /></AuthGuard>} />
            <Route path="/calls" element={<AuthGuard requireAuth><Calls /></AuthGuard>} />
            <Route path="/help-center" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><HelpCenterAdmin /></AuthGuard>} />
            <Route path="/ajuda/:tenant" element={<PublicHelpCenter />} />
            <Route path="/cardapio/:token" element={<PublicMenu />} />
            <Route path="/validar" element={<PublicDocumentCheck />} />
            <Route path="/validar/:code" element={<PublicDocumentCheck />} />
            <Route path="/portal" element={<PublicSstPortal />} />
            <Route path="/portal/empresa/:key" element={<PublicSstPortal />} />
            <Route path="/proposta-sst/:key" element={<PublicSstQuote />} />
            <Route path="/contador/:token" element={<PublicAccountant />} />
            <Route path="/cipa/votar/:token" element={<PublicCipaVote />} />
            <Route path="/denuncia" element={<PublicReportChannel />} />
            <Route path="/denuncia/:key" element={<PublicReportChannel />} />
            <Route path="/psicossocial/:token" element={<PublicPsychosocialSurvey />} />
            <Route path="/contador/esocial/:key" element={<PublicEsocialAccountant />} />
            <Route path="/ajuda/:tenant/:article" element={<PublicHelpCenter />} />
            <Route path="/calendar" element={<AuthGuard requireAuth><AppointmentsCalendar /></AuthGuard>} />
            <Route path="/products" element={<AuthGuard requireAuth><ProductCatalog /></AuthGuard>} />
            <Route path="/fiscal-reports" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><FiscalReports /></AuthGuard>} />
            <Route path="/admin/all-service-orders" element={<AuthGuard requireAuth requiredRoles={['super_admin']} platformArea="suporte"><SuperAdminServiceOrders /></AuthGuard>} />
            <Route path="/admin/all-products" element={<AuthGuard requireAuth requiredRoles={['super_admin']} platformArea="suporte"><SuperAdminProducts /></AuthGuard>} />
            <Route path="/financeiro" element={<AuthGuard requireAuth><Finance /></AuthGuard>} />
            <Route path="/accounts-receivable" element={<Navigate to="/financeiro?aba=receber" replace />} />
            <Route path="/support" element={<AuthGuard requireAuth><SupportHub /></AuthGuard>} />
            <Route path="/support/tutorial/*" element={<AuthGuard requireAuth><SupportTutorial /></AuthGuard>} />
            <Route path="/typebot-integration" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><TypebotIntegration /></AuthGuard>} />
            {/* Departamentos eram o mesmo que Filas: viraram filas (migração 000050) */}
            <Route path="/departments" element={<Navigate to="/queues" replace />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
          </Suspense>
          </ErrorBoundary>
          </CallsProvider>
        </BrowserRouter>
      </TooltipProvider>
    </LanguageProvider>
  </QueryClientProvider>
);

export default App;
