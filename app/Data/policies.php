<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Quem pode ler e alterar cada tabela pela API de dados. O administrador do sistema
 * (super_admin) sempre tem acesso; as regras abaixo valem para os demais usuários.
 *
 * Regras (qualquer uma da lista libera):
 *   tenant             tenant_id é de uma empresa do usuário
 *   tenant_admin       tenant_id é de uma empresa em que o usuário é administrador
 *   tenant_or_null     tenant_id do usuário ou registro global (tenant_id nulo)
 *   null_tenant        só registros globais (tenant_id nulo)
 *   self:coluna        a coluna é o id do usuário
 *   via:coluna:tabela:regra   a coluna aponta para um registro de outra tabela que passa na regra
 *   my_tenants / my_admin_tenants   (tabela tenants) empresas do usuário / que ele administra
 *   profiles           o próprio perfil ou perfis da mesma empresa
 *   active             registros com is_active = true
 *   any                qualquer usuário logado
 *   public             qualquer visitante, mesmo sem login
 *   admin_any          administrador de qualquer empresa
 *
 * "all" vale para select, insert, update e delete; chaves específicas substituem "all".
 * Tabelas fora desta lista só são acessadas pelo administrador do sistema.
 */

return [
    'evaluation_rankings' => ['select' => ['tenant']],
    'payment_statistics' => ['select' => ['tenant_admin']],
    'accounts_receivable' => ['all' => ['tenant']],
    // Gateways: os da plataforma (tenant_id nulo) só o administrador do sistema vê;
    // os da empresa são lidos e salvos pela ação customer-charges, nunca pela API de dados.
    'ai_configs' => ['all' => ['tenant_admin']],
    'ai_knowledge_base' => ['select' => ['tenant'], 'all' => ['tenant_admin']],
    'appointments' => ['all' => ['tenant']],
    'audit_logs' => ['select' => ['tenant_admin'], 'insert' => [], 'update' => [], 'delete' => []],
    'automations' => ['select' => ['tenant'], 'all' => ['tenant_admin']],
    // Disparos: leitura pela empresa; criar e mudar só pela função broadcast (permissão e aprovação)
    'broadcast_campaigns' => ['select' => ['tenant'], 'insert' => [], 'update' => [], 'delete' => []],
    'broadcast_recipients' => ['select' => ['via:campaign_id:broadcast_campaigns:tenant'], 'insert' => [], 'update' => [], 'delete' => []],
    'calendar_integrations' => ['all' => ['self:user_id']],
    'cash_movements' => ['all' => ['via:cash_register_id:cash_registers:tenant']],
    'cash_registers' => ['all' => ['tenant']],
    'channel_configs' => ['all' => ['tenant_admin']],
    'channel_menus' => ['all' => ['via:channel_id:channels:tenant']],
    'channel_queues' => ['select' => ['via:channel_id:channels:tenant'], 'all' => ['via:channel_id:channels:tenant_admin']],
    'channel_sync_status' => ['all' => ['tenant']],
    'channels' => ['select' => ['tenant'], 'all' => ['tenant_admin']],
    'chatbot_intents' => ['select' => ['tenant'], 'all' => ['tenant_admin']],
    'chatbot_settings' => ['select' => ['tenant'], 'all' => ['tenant_admin']],
    'checkout_sessions' => ['select' => ['via:invoice_id:invoices:tenant'], 'insert' => [], 'update' => [], 'delete' => []],
    'contact_notes' => ['select' => ['tenant'], 'insert' => ['tenant'], 'update' => ['self:created_by'], 'delete' => ['self:created_by']],
    'contacts' => ['all' => ['contact_visible']],
    'contact_wallets' => ['select' => ['tenant'], 'all' => ['tenant_manager']],
    'conversation_metadata' => ['select' => ['via:ticket_id:tickets:tenant'], 'insert' => ['via:ticket_id:tickets:tenant'], 'update' => ['via:ticket_id:tickets:tenant_admin'], 'delete' => ['via:ticket_id:tickets:tenant_admin']],
    'conversations' => ['select' => ['tenant'], 'insert' => [], 'update' => [], 'delete' => []],
    'crm_columns' => ['all' => ['tenant']],
    'crm_leads' => ['all' => ['tenant']],
    'crm_pipelines' => ['all' => ['tenant']],
    'crm_loss_reasons' => ['all' => ['tenant']],
    'crm_fields' => ['all' => ['tenant']],
    'department_members' => ['select' => ['via:department_id:departments:tenant'], 'all' => ['via:department_id:departments:tenant_admin']],
    'departments' => ['select' => ['tenant'], 'all' => ['tenant_admin']],
    'evaluation_settings' => ['select' => ['tenant'], 'all' => ['tenant_admin']],
    'evaluations' => ['select' => ['tenant'], 'insert' => ['tenant'], 'update' => ['tenant_admin'], 'delete' => ['tenant_admin']],
    'fiscal_config' => ['all' => ['tenant_admin']],
    'global_themes' => ['select' => ['public'], 'insert' => [], 'update' => [], 'delete' => []],
    'help_resources' => ['select' => ['tenant_or_null'], 'all' => ['tenant_admin']],
    'internal_messages' => ['select' => ['self:sender_id', 'self:recipient_id', 'team_member'], 'insert' => ['tenant'], 'update' => ['self:recipient_id', 'self:sender_id'], 'delete' => ['self:sender_id']],
    'invoice_notifications' => ['select' => ['tenant'], 'insert' => [], 'update' => [], 'delete' => []],
    // Faturas, pagamentos e assinaturas da plataforma: só o administrador do sistema altera
    'invoices' => ['select' => ['tenant'], 'insert' => [], 'update' => [], 'delete' => []],
    'landing_page_settings' => ['select' => ['public'], 'insert' => [], 'update' => [], 'delete' => []],
    'menu_items' => ['all' => ['via:menu_id:channel_menus:via:channel_id:channels:tenant']],
    'call_menus' => ['select' => ['tenant'], 'all' => ['tenant_admin']],
    'csat_surveys' => ['select' => ['tenant'], 'all' => ['tenant_admin']],
    'custom_actions' => ['select' => ['tenant'], 'all' => ['tenant_admin']],
    'ad_spend' => ['select' => ['tenant_admin']],
    'calls' => ['select' => ['tenant'], 'insert' => [], 'update' => [], 'delete' => []],
    'messages' => ['select' => ['via:ticket_id:tickets:ticket_visible'], 'insert' => ['via:ticket_id:tickets:ticket_visible'], 'update' => ['via:ticket_id:tickets:tenant'], 'delete' => ['via:ticket_id:tickets:tenant_admin']],
    'n8n_configs' => ['all' => ['tenant_admin']],
    'payments' => ['select' => ['tenant_admin'], 'insert' => [], 'update' => [], 'delete' => []],
    'pdv_permissions' => ['all' => ['tenant']],
    'plans' => ['select' => ['tenant_or_null'], 'all' => ['tenant_admin']],
    'pre_chat_forms' => ['select' => ['tenant'], 'all' => ['tenant_admin']],
    'processed_messages' => ['select' => ['tenant'], 'insert' => [], 'update' => [], 'delete' => []],
    'products' => ['all' => ['tenant']],
    'profiles' => ['select' => ['profiles'], 'insert' => ['tenant_admin'], 'update' => ['self:id', 'tenant_admin'], 'delete' => []],
    'queue_members' => ['all' => ['tenant']],
    'holidays' => ['select' => ['tenant'], 'all' => ['tenant_admin']],
    'access_profiles' => ['select' => ['tenant'], 'all' => ['tenant_admin']],
    'close_reasons' => ['select' => ['tenant'], 'all' => ['tenant_admin']],
    'user_channels' => ['select' => ['tenant'], 'all' => ['tenant_admin']],
    'queues' => ['all' => ['tenant']],
    'quick_replies' => ['all' => ['tenant']],
    'scheduled_messages' => ['all' => ['tenant']],
    'sequences' => ['all' => ['tenant']],
    'sequence_steps' => ['all' => ['via:sequence_id:sequences:tenant']],
    'sequence_enrollments' => ['select' => ['tenant'], 'update' => ['tenant'], 'insert' => [], 'delete' => ['tenant']],
    'sales_funnel_stages' => ['all' => ['tenant']],
    'sales_opportunities' => ['all' => ['tenant']],
    'service_order_items' => ['all' => ['via:service_order_id:service_orders:tenant']],
    'service_orders' => ['all' => ['tenant']],
    'store_inventory' => ['all' => ['via:store_id:stores:tenant']],
    'store_users' => ['all' => ['via:store_id:stores:tenant']],
    'stores' => ['all' => ['tenant']],
    'subscriptions' => ['select' => ['tenant'], 'insert' => [], 'update' => [], 'delete' => []],
    'team_members' => ['select' => ['via:team_id:teams:tenant'], 'all' => ['via:team_id:teams:tenant_admin']],
    'teams' => ['select' => ['tenant'], 'all' => ['tenant_admin']],
    'telegram_qr_sessions' => ['all' => ['tenant_admin']],
    'tenant_feature_overrides' => ['select' => ['tenant'], 'insert' => [], 'update' => [], 'delete' => []],
    'tenants' => ['select' => ['my_tenants'], 'update' => ['my_admin_tenants'], 'insert' => [], 'delete' => []],
    'ticket_ai_sessions' => ['all' => ['tenant']],
    'ai_agent_logs' => ['select' => ['tenant']],
    'ticket_metrics' => ['all' => ['tenant']],
    // Apagar a conversa inteira é só de administrador (message-action delete_conversation apaga também os arquivos)
    'tickets' => ['select' => ['ticket_visible'], 'insert' => ['tenant'], 'update' => ['tenant'], 'delete' => ['tenant_admin']],
    'twilio_templates' => ['select' => ['via:channel_id:channels:tenant'], 'all' => ['via:channel_id:channels:tenant_admin']],
    'typing_indicators' => ['select' => ['tenant'], 'all' => ['self:user_id']],
    'user_permissions' => ['select' => ['self:user_id', 'tenant_admin'], 'all' => ['tenant_admin']],
    'user_presence' => ['select' => ['tenant'], 'all' => ['self:user_id']],
    'user_queues' => ['select' => ['via:queue_id:queues:tenant'], 'all' => ['via:queue_id:queues:tenant_admin']],
    'user_roles' => ['select' => ['self:user_id', 'tenant'], 'all' => ['tenant_admin_roles']],
    'waba_templates' => ['select' => ['tenant'], 'all' => ['tenant_admin']],
    'webhook_configs' => ['all' => ['tenant_admin']],
    'webhook_logs' => ['select' => [], 'insert' => [], 'update' => [], 'delete' => []],
    // Somente o administrador do sistema: system_settings, system_secrets, global_themes (escrita),
    // landing_page_settings (escrita), webhook_logs, tenant_feature_overrides (escrita).
    'flows' => ['select' => ['tenant'], 'all' => ['tenant_admin']],
    'flow_sessions' => ['select' => ['tenant'], 'insert' => [], 'update' => ['tenant'], 'delete' => ['tenant_admin']],
    'tasks' => ['all' => ['tenant']],
    'contact_fields' => ['select' => ['tenant'], 'all' => ['tenant_admin']],
    'help_articles' => ['select' => ['tenant'], 'all' => ['tenant_admin']],
    'stock_movements' => ['select' => ['tenant'], 'insert' => [], 'update' => [], 'delete' => []],
    // Privacidade (LGPD/GDPR): a empresa cuida da própria configuração e dos pedidos dos titulares.
    'privacy_settings' => ['select' => ['tenant'], 'all' => ['tenant_admin']],
    'privacy_requests' => ['select' => ['tenant'], 'insert' => ['tenant'], 'update' => ['tenant_admin'], 'delete' => []],
    // O histórico de consentimento é prova: grava pelo servidor e nunca muda nem é apagado pela tela.
    'consents' => ['select' => ['tenant'], 'insert' => [], 'update' => [], 'delete' => []],
    // Segurança do Trabalho: a equipe da clínica/consultoria lê e grava; cadastro de profissionais só o administrador.
    'sst_companies' => ['all' => ['tenant']],
    'sst_units' => ['all' => ['tenant']],
    'sst_sectors' => ['all' => ['tenant']],
    'sst_roles' => ['all' => ['tenant']],
    'sst_ghes' => ['all' => ['tenant']],
    'sst_employees' => ['all' => ['tenant']],
    'sst_professionals' => ['select' => ['tenant'], 'all' => ['tenant_admin']],
    // Histórico de cargo/setor: o servidor grava a cada mudança; a tela só lê.
    'sst_employee_history' => ['select' => ['tenant'], 'insert' => [], 'update' => [], 'delete' => []],
    'sst_risk_matrices' => ['select' => ['tenant'], 'all' => ['tenant_admin']],
    'sst_risks' => ['all' => ['tenant']],
    'sst_actions' => ['all' => ['tenant']],
    'sst_checklists' => ['all' => ['tenant']],
    'sst_inspections' => ['all' => ['tenant']],
    'sst_reports' => ['all' => ['tenant_manager']], // denúncias: só administradores e gerentes
    'sst_report_events' => ['all' => ['tenant_manager']],
    // Avaliação psicossocial: só administradores e gerentes. As respostas não saem pela API de dados (só o resultado por setor).
    'sst_psy_surveys' => ['all' => ['tenant_manager']],
    'sst_psy_invites' => ['select' => ['tenant_manager']],
    'sst_esocial_events' => ['select' => ['tenant_manager']],
    'sst_documents' => ['all' => ['tenant']], // GED; acessos, pedidos, conversas e ligações só pela function sst-portal
    // Programas: a equipe escreve o rascunho; o servidor congela riscos e ações ao emitir e não deixa mudar o emitido.
    'sst_programs' => ['all' => ['tenant']],
    'sst_machines' => ['all' => ['tenant']],
    'sst_machine_findings' => ['all' => ['tenant']],
    'sst_exams' => ['select' => ['tenant'], 'all' => ['tenant_admin']],
    'sst_exam_rules' => ['all' => ['tenant']],
    'sst_asos' => ['all' => ['tenant']],
    'sst_exam_schedules' => ['all' => ['tenant']],
    'sst_clinical_forms' => ['all' => ['tenant']],
    'sst_consultations' => ['all' => ['tenant']],
    'sst_vaccines' => ['all' => ['tenant']],
    'sst_employee_vaccines' => ['all' => ['tenant']],
    'sst_providers' => ['all' => ['tenant']],
    'sst_provider_prices' => ['all' => ['tenant']],
    'sst_provider_payouts' => ['select' => ['tenant']],
    'sst_accidents' => ['all' => ['tenant']],
    'sst_leaves' => ['all' => ['tenant']],
    'sst_ppe' => ['all' => ['tenant']],
    'sst_ppe_deliveries' => ['all' => ['tenant']],
    'sst_epcs' => ['all' => ['tenant']],
    'sst_courses' => ['all' => ['tenant']],
    'sst_course_requirements' => ['all' => ['tenant']],
    'sst_trainings' => ['all' => ['tenant']],
    'sst_training_participants' => ['all' => ['tenant']],
    'sst_cipa_terms' => ['all' => ['tenant']],
    'sst_cipa_candidates' => ['all' => ['tenant']],
    // Eleitores e cédulas só pelo servidor (link de votação); pela API, só leitura
    'sst_cipa_voters' => ['select' => ['tenant'], 'insert' => [], 'update' => [], 'delete' => []],
    'sst_cipa_ballots' => ['select' => ['tenant'], 'insert' => [], 'update' => [], 'delete' => []],
    'sst_cipa_members' => ['all' => ['tenant']],
    'sst_cipa_meetings' => ['all' => ['tenant']],
    'sst_brigade_members' => ['all' => ['tenant']],
    'sst_work_orders' => ['all' => ['tenant']],
    'sst_work_order_signs' => ['all' => ['tenant']],
    'sst_employee_exams' => ['all' => ['tenant']],
];
