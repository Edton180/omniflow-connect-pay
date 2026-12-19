/* Telas do menu (src/App.tsx) e quem pode abrir cada uma. */
export const COMMON = [
  "/dashboard", "/tickets", "/ticket-kanban", "/contacts", "/queues", "/channels", "/evaluation-ranking", "/invoices",
  "/crm", "/evaluation-dashboard", "/internal-chat", "/broadcast", "/scheduled-messages", "/whatsapp-templates",
  "/whatsapp-costs", "/whatsapp-flows", "/profile", "/service-orders", "/sales-funnel", "/tasks", "/calls",
  "/calendar", "/products", "/accounts-receivable", "/support", "/pdv/mesas", "/pdv/cozinha", "/pdv/delivery",
];

export const ADMINS = [
  "/transactions", "/branding", "/api-tokens", "/n8n-integration", "/agent-reports", "/advanced-analytics",
  "/ai-agents", "/ai-setup", "/chatbot-settings", "/export-reports", "/webchat-setup", "/help-center", "/fiscal-reports",
  "/typebot-integration", "/departments",
];

export const TENANT_ADMIN_ONLY = ["/tenant/settings", "/tenant/invoices", "/partner/clients"];

export const SUPER_ADMIN_ONLY = [
  "/admin/payment-proofs", "/payments", "/webhooks", "/financial-reports", "/webhook-config", "/landing-page-editor",
  "/admin/tenants", "/admin/users", "/admin/settings", "/admin/revenue", "/admin/all-tickets", "/admin/all-channels",
  "/admin/all-crm", "/admin/invoices", "/admin/ai-config", "/admin/backup", "/admin/atualizacao", "/admin/evolution-go",
  "/admin/saude", "/admin/whatsapp-bob", "/admin/dominios", "/audit-logs", "/admin/themes", "/admin/all-service-orders",
  "/admin/all-products",
];
