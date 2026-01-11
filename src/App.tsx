import { lazy, Suspense } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthGuard } from "./components/AuthGuard";
import { CommandPalette } from "./components/CommandPalette";
import { LanguageProvider } from "./hooks/useLanguage";
import { Loader2 } from "lucide-react";

// Lazy load all pages for better performance
const Index = lazy(() => import("./pages/Index"));
const Auth = lazy(() => import("./pages/Auth"));
const Signup = lazy(() => import("./pages/Signup"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const Tickets = lazy(() => import("./pages/Tickets"));
const TicketsImproved = lazy(() => import("./pages/TicketsImproved"));
const TicketDetail = lazy(() => import("./pages/TicketDetail"));
const Contacts = lazy(() => import("./pages/Contacts"));
const Queues = lazy(() => import("./pages/Queues"));
const Channels = lazy(() => import("./pages/Channels"));
const ChannelConfig = lazy(() => import("./pages/ChannelConfig"));
const Payments = lazy(() => import("./pages/Payments"));
const Branding = lazy(() => import("./pages/Branding"));
const Invoices = lazy(() => import("./pages/Invoices"));
const NotFound = lazy(() => import("./pages/NotFound"));
const Profile = lazy(() => import("./pages/Profile"));
const Users = lazy(() => import("./pages/Users"));
const Settings = lazy(() => import("./pages/Settings"));
const SystemReset = lazy(() => import("./pages/SystemReset"));
const ForceLogout = lazy(() => import("./pages/ForceLogout"));
const TenantSettings = lazy(() => import("./pages/TenantSettings"));
const EmergencyReset = lazy(() => import("./pages/EmergencyReset"));
const Revenue = lazy(() => import("./pages/Revenue"));
const CRM = lazy(() => import("./pages/CRM"));
const InternalChat = lazy(() => import("./pages/InternalChat"));
const SuperAdminTickets = lazy(() => import("./pages/SuperAdminTickets"));
const ViewTickets = lazy(() => import("./pages/ViewTickets"));
const SuperAdminInvoices = lazy(() => import("./pages/SuperAdminInvoices"));
const SuperAdminChannels = lazy(() => import("./pages/SuperAdminChannels"));
const SuperAdminCRM = lazy(() => import("./pages/SuperAdminCRM"));
const LandingPageEditor = lazy(() => import("./pages/LandingPageEditor"));
const EvaluationRanking = lazy(() => import("./pages/EvaluationRanking"));
const EvaluationDashboard = lazy(() => import("./pages/EvaluationDashboard"));
const TicketKanban = lazy(() => import("./pages/TicketKanban"));
const PaymentRequired = lazy(() => import("./pages/PaymentRequired"));
const ManualPaymentProof = lazy(() => import("./pages/ManualPaymentProof"));
const ManualPaymentProofs = lazy(() => import("./pages/ManualPaymentProofs"));
const TransactionHistory = lazy(() => import("./pages/TransactionHistory"));
const WebhookDashboard = lazy(() => import("./pages/WebhookDashboard"));
const FinancialReports = lazy(() => import("./pages/FinancialReports"));
const WebhookConfig = lazy(() => import("./pages/WebhookConfig"));
const WhatsAppTemplates = lazy(() => import("./pages/WhatsAppTemplates"));
const N8NIntegration = lazy(() => import("./pages/N8NIntegration"));
const AgentReports = lazy(() => import("./pages/AgentReports"));
const AuditLogs = lazy(() => import("./pages/AuditLogs"));
const ThemeManagement = lazy(() => import("./pages/ThemeManagement"));
const BroadcastMessages = lazy(() => import("./pages/BroadcastMessages"));
const AdvancedAnalytics = lazy(() => import("./pages/AdvancedAnalytics"));
const ChatbotSettings = lazy(() => import("./pages/ChatbotSettings"));
const ExportReports = lazy(() => import("./pages/ExportReports"));
const WebChatSetup = lazy(() => import("./pages/WebChatSetup"));
const SuperAdminAIConfig = lazy(() => import("./pages/SuperAdminAIConfig"));
const SuperAdminBackup = lazy(() => import("./pages/SuperAdminBackup"));

// Lazy load components
const TenantManagement = lazy(() => import("./components/admin/TenantManagement").then(m => ({ default: m.TenantManagement })));
const SetupWizard = lazy(() => import("./components/SetupWizard").then(m => ({ default: m.SetupWizard })));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5 * 60 * 1000, // 5 minutes
      gcTime: 10 * 60 * 1000, // 10 minutes (formerly cacheTime)
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

// Loading fallback component
const PageLoader = () => (
  <div className="min-h-screen flex items-center justify-center bg-background">
    <div className="flex flex-col items-center gap-3">
      <Loader2 className="h-8 w-8 animate-spin text-primary" />
      <span className="text-sm text-muted-foreground">Carregando...</span>
    </div>
  </div>
);

const App = () => (
  <QueryClientProvider client={queryClient}>
    <LanguageProvider>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <CommandPalette />
          <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path="/" element={<Index />} />
              <Route path="/auth" element={<Auth />} />
              <Route path="/signup" element={<Signup />} />
              <Route path="/setup" element={<SetupWizard />} />
              <Route path="/force-logout" element={<ForceLogout />} />
              <Route path="/system-reset" element={<SystemReset />} />
              <Route path="/emergency-reset" element={<EmergencyReset />} />
              <Route path="/payment-required" element={<PaymentRequired />} />
              <Route path="/manual-payment-proof" element={<ManualPaymentProof />} />
              <Route path="/admin/payment-proofs" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><ManualPaymentProofs /></AuthGuard>} />
              <Route path="/dashboard" element={<AuthGuard requireAuth><Dashboard /></AuthGuard>} />
              <Route path="/view-tickets" element={<AuthGuard requireAuth><ViewTickets /></AuthGuard>} />
              <Route path="/tickets" element={<AuthGuard requireAuth><Tickets /></AuthGuard>} />
              <Route path="/tickets-improved" element={<AuthGuard requireAuth><TicketsImproved /></AuthGuard>} />
              <Route path="/ticket-kanban" element={<AuthGuard requireAuth><TicketKanban /></AuthGuard>} />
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
              <Route path="/branding" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><Branding /></AuthGuard>} />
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
              <Route path="/tenant/settings" element={<AuthGuard requireAuth requiredRoles={['tenant_admin']}><TenantSettings /></AuthGuard>} />
              <Route path="/tenant/invoices" element={<AuthGuard requireAuth requiredRoles={['tenant_admin']}><Invoices /></AuthGuard>} />
              <Route path="/crm" element={<AuthGuard requireAuth><CRM /></AuthGuard>} />
              <Route path="/evaluation-dashboard" element={<AuthGuard requireAuth><EvaluationDashboard /></AuthGuard>} />
              <Route path="/internal-chat" element={<AuthGuard requireAuth><InternalChat /></AuthGuard>} />
              <Route path="/broadcast" element={<AuthGuard requireAuth><BroadcastMessages /></AuthGuard>} />
              <Route path="/whatsapp-templates" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><WhatsAppTemplates /></AuthGuard>} />
              <Route path="/n8n-integration" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><N8NIntegration /></AuthGuard>} />
              <Route path="/profile" element={<AuthGuard requireAuth><Profile /></AuthGuard>} />
              <Route path="/agent-reports" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><AgentReports /></AuthGuard>} />
              <Route path="/audit-logs" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><AuditLogs /></AuthGuard>} />
              <Route path="/admin/themes" element={<AuthGuard requireAuth requiredRoles={['super_admin']}><ThemeManagement /></AuthGuard>} />
              <Route path="/advanced-analytics" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><AdvancedAnalytics /></AuthGuard>} />
              <Route path="/chatbot-settings" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><ChatbotSettings /></AuthGuard>} />
              <Route path="/export-reports" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><ExportReports /></AuthGuard>} />
              <Route path="/webchat-setup" element={<AuthGuard requireAuth requiredRoles={['super_admin', 'tenant_admin']}><WebChatSetup /></AuthGuard>} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </TooltipProvider>
    </LanguageProvider>
  </QueryClientProvider>
);

export default App;
