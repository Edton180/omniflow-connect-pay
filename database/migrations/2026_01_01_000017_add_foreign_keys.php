<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 * Estrutura gerada a partir do banco original e revisada para MySQL 8 / MariaDB 10.6.
 */

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('profiles', function (Blueprint $table) {
            $table->foreign(['id'], 'profiles_id_fkey')->references(['id'])->on('users')->onDelete('cascade');
            $table->foreign(['tenant_id'], 'profiles_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
            $table->foreign(['department_id'], 'profiles_department_id_fkey')->references(['id'])->on('departments');
        });

        Schema::table('user_roles', function (Blueprint $table) {
            $table->foreign(['user_id'], 'user_roles_user_id_fkey')->references(['id'])->on('users')->onDelete('cascade');
            $table->foreign(['tenant_id'], 'user_roles_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
        });

        Schema::table('queues', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'queues_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
        });

        Schema::table('contacts', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'contacts_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
        });

        Schema::table('messages', function (Blueprint $table) {
            $table->foreign(['ticket_id'], 'messages_ticket_id_fkey')->references(['id'])->on('tickets')->onDelete('cascade');
            $table->foreign(['sender_id'], 'messages_sender_id_fkey')->references(['id'])->on('users')->onDelete('set null');
            $table->foreign(['contact_id'], 'messages_contact_id_fkey')->references(['id'])->on('contacts')->onDelete('set null');
        });

        Schema::table('plans', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'plans_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
        });

        Schema::table('subscriptions', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'subscriptions_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
            $table->foreign(['plan_id'], 'subscriptions_plan_id_fkey')->references(['id'])->on('plans');
        });

        Schema::table('payments', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'payments_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
            $table->foreign(['subscription_id'], 'payments_subscription_id_fkey')->references(['id'])->on('subscriptions');
        });

        Schema::table('payment_gateways', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'payment_gateways_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
        });

        Schema::table('channels', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'channels_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
            $table->foreign(['queue_id'], 'channels_queue_id_fkey')->references(['id'])->on('queues')->onDelete('set null');
        });

        Schema::table('tickets', function (Blueprint $table) {
            $table->foreign(['assigned_to'], 'tickets_assigned_to_fkey')->references(['id'])->on('profiles')->onDelete('set null');
            $table->foreign(['contact_id'], 'tickets_contact_id_fkey')->references(['id'])->on('contacts')->onDelete('cascade');
            $table->foreign(['queue_id'], 'tickets_queue_id_fkey')->references(['id'])->on('queues')->onDelete('set null');
            $table->foreign(['tenant_id'], 'tickets_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
        });

        Schema::table('user_queues', function (Blueprint $table) {
            $table->foreign(['user_id'], 'user_queues_user_id_fkey')->references(['id'])->on('users')->onDelete('cascade');
            $table->foreign(['queue_id'], 'user_queues_queue_id_fkey')->references(['id'])->on('queues')->onDelete('cascade');
        });

        Schema::table('invoices', function (Blueprint $table) {
            $table->foreign(['subscription_id'], 'invoices_subscription_id_fkey')->references(['id'])->on('subscriptions');
            $table->foreign(['payment_id'], 'invoices_payment_id_fkey')->references(['id'])->on('payments');
            $table->foreign(['tenant_id'], 'fk_invoices_tenant')->references(['id'])->on('tenants')->onDelete('cascade');
        });

        Schema::table('crm_columns', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'crm_columns_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
        });

        Schema::table('crm_leads', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'crm_leads_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
            $table->foreign(['column_id'], 'crm_leads_column_id_fkey')->references(['id'])->on('crm_columns')->onDelete('cascade');
            $table->foreign(['contact_id'], 'crm_leads_contact_id_fkey')->references(['id'])->on('contacts')->onDelete('set null');
            $table->foreign(['ticket_id'], 'crm_leads_ticket_id_fkey')->references(['id'])->on('tickets')->onDelete('set null');
        });

        Schema::table('tenants', function (Blueprint $table) {
            $table->foreign(['plan_id'], 'tenants_plan_id_fkey')->references(['id'])->on('plans');
        });

        Schema::table('team_members', function (Blueprint $table) {
            $table->foreign(['team_id'], 'team_members_team_id_fkey')->references(['id'])->on('teams')->onDelete('cascade');
        });

        Schema::table('channel_queues', function (Blueprint $table) {
            $table->foreign(['channel_id'], 'channel_queues_channel_id_fkey')->references(['id'])->on('channels')->onDelete('cascade');
            $table->foreign(['queue_id'], 'channel_queues_queue_id_fkey')->references(['id'])->on('queues')->onDelete('cascade');
        });

        Schema::table('channel_configs', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'channel_configs_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
        });

        Schema::table('telegram_qr_sessions', function (Blueprint $table) {
            $table->foreign(['channel_id'], 'telegram_qr_sessions_channel_id_fkey')->references(['id'])->on('channels')->onDelete('cascade');
            $table->foreign(['tenant_id'], 'telegram_qr_sessions_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
        });

        Schema::table('channel_menus', function (Blueprint $table) {
            $table->foreign(['channel_id'], 'channel_menus_channel_id_fkey')->references(['id'])->on('channels')->onDelete('cascade');
            $table->foreign(['parent_menu_id'], 'channel_menus_parent_menu_id_fkey')->references(['id'])->on('channel_menus')->onDelete('cascade');
        });

        Schema::table('menu_items', function (Blueprint $table) {
            $table->foreign(['menu_id'], 'menu_items_menu_id_fkey')->references(['id'])->on('channel_menus')->onDelete('cascade');
        });

        Schema::table('conversation_metadata', function (Blueprint $table) {
            $table->foreign(['ticket_id'], 'conversation_metadata_ticket_id_fkey')->references(['id'])->on('tickets')->onDelete('cascade');
            $table->foreign(['channel_id'], 'conversation_metadata_channel_id_fkey')->references(['id'])->on('channels');
            $table->foreign(['contact_id'], 'conversation_metadata_contact_id_fkey')->references(['id'])->on('contacts');
            $table->foreign(['menu_id'], 'conversation_metadata_menu_id_fkey')->references(['id'])->on('channel_menus');
            $table->foreign(['menu_item_id'], 'conversation_metadata_menu_item_id_fkey')->references(['id'])->on('menu_items');
        });

        Schema::table('evaluation_settings', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'evaluation_settings_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
        });

        Schema::table('contact_notes', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'contact_notes_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
            $table->foreign(['created_by'], 'contact_notes_created_by_fkey')->references(['id'])->on('profiles');
            $table->foreign(['contact_id'], 'contact_notes_contact_id_fkey')->references(['id'])->on('contacts')->onDelete('cascade');
        });

        Schema::table('pre_chat_forms', function (Blueprint $table) {
            $table->foreign(['channel_id'], 'pre_chat_forms_channel_id_fkey')->references(['id'])->on('channels')->onDelete('cascade');
            $table->foreign(['tenant_id'], 'pre_chat_forms_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
        });

        Schema::table('ai_configs', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'ai_configs_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
        });

        Schema::table('evaluations', function (Blueprint $table) {
            $table->foreign(['ticket_id'], 'evaluations_ticket_id_fkey')->references(['id'])->on('tickets')->onDelete('cascade');
            $table->foreign(['contact_id'], 'evaluations_contact_id_fkey')->references(['id'])->on('contacts')->onDelete('cascade');
            $table->foreign(['agent_id'], 'evaluations_agent_id_fkey')->references(['id'])->on('users')->onDelete('set null');
            $table->foreign(['tenant_id'], 'evaluations_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
        });

        Schema::table('service_order_items', function (Blueprint $table) {
            $table->foreign(['service_order_id'], 'service_order_items_service_order_id_fkey')->references(['id'])->on('service_orders')->onDelete('cascade');
            $table->foreign(['product_id'], 'service_order_items_product_id_fkey')->references(['id'])->on('products');
        });

        Schema::table('sales_funnel_stages', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'sales_funnel_stages_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
        });

        Schema::table('sales_opportunities', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'sales_opportunities_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
            $table->foreign(['stage_id'], 'sales_opportunities_stage_id_fkey')->references(['id'])->on('sales_funnel_stages')->onDelete('cascade');
            $table->foreign(['contact_id'], 'sales_opportunities_contact_id_fkey')->references(['id'])->on('contacts');
            $table->foreign(['assigned_to'], 'sales_opportunities_assigned_to_fkey')->references(['id'])->on('users')->onDelete('cascade');
        });

        Schema::table('quick_replies', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'quick_replies_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
        });

        Schema::table('checkout_sessions', function (Blueprint $table) {
            $table->foreign(['invoice_id'], 'checkout_sessions_invoice_id_fkey')->references(['id'])->on('invoices')->onDelete('cascade');
        });

        Schema::table('system_secrets', function (Blueprint $table) {
            $table->foreign(['created_by'], 'system_secrets_created_by_fkey')->references(['id'])->on('users')->onDelete('cascade');
        });

        Schema::table('webhook_configs', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'webhook_configs_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
        });

        Schema::table('invoice_notifications', function (Blueprint $table) {
            $table->foreign(['invoice_id'], 'invoice_notifications_invoice_id_fkey')->references(['id'])->on('invoices')->onDelete('cascade');
            $table->foreign(['tenant_id'], 'invoice_notifications_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
        });

        Schema::table('gateway_customers', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'gateway_customers_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
        });

        Schema::table('audit_logs', function (Blueprint $table) {
            $table->foreign(['user_id'], 'audit_logs_user_id_fkey')->references(['id'])->on('users')->onDelete('cascade');
            $table->foreign(['tenant_id'], 'audit_logs_tenant_id_fkey')->references(['id'])->on('tenants');
        });

        Schema::table('automations', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'automations_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
        });

        Schema::table('internal_messages', function (Blueprint $table) {
            $table->foreign(['sender_id'], 'internal_messages_sender_id_fkey')->references(['id'])->on('profiles')->onDelete('cascade');
            $table->foreign(['recipient_id'], 'internal_messages_recipient_id_fkey')->references(['id'])->on('profiles')->onDelete('cascade');
            $table->foreign(['team_id'], 'internal_messages_team_id_fkey')->references(['id'])->on('teams')->onDelete('cascade');
            $table->foreign(['tenant_id'], 'internal_messages_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
        });

        Schema::table('user_presence', function (Blueprint $table) {
            $table->foreign(['user_id'], 'user_presence_user_id_fkey')->references(['id'])->on('profiles')->onDelete('cascade');
            $table->foreign(['tenant_id'], 'user_presence_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
        });

        Schema::table('typing_indicators', function (Blueprint $table) {
            $table->foreign(['user_id'], 'typing_indicators_user_id_fkey')->references(['id'])->on('profiles')->onDelete('cascade');
            $table->foreign(['conversation_user_id'], 'typing_indicators_conversation_user_id_fkey')->references(['id'])->on('profiles')->onDelete('cascade');
            $table->foreign(['team_id'], 'typing_indicators_team_id_fkey')->references(['id'])->on('teams')->onDelete('cascade');
            $table->foreign(['tenant_id'], 'typing_indicators_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
        });

        Schema::table('waba_templates', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'waba_templates_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
            $table->foreign(['channel_id'], 'waba_templates_channel_id_fkey')->references(['id'])->on('channels')->onDelete('cascade');
        });

        Schema::table('n8n_configs', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'n8n_configs_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
        });

        Schema::table('broadcast_campaigns', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'broadcast_campaigns_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
            $table->foreign(['channel_id'], 'broadcast_campaigns_channel_id_fkey')->references(['id'])->on('channels')->onDelete('cascade');
            $table->foreign(['created_by'], 'broadcast_campaigns_created_by_fkey')->references(['id'])->on('profiles');
        });

        Schema::table('broadcast_recipients', function (Blueprint $table) {
            $table->foreign(['campaign_id'], 'broadcast_recipients_campaign_id_fkey')->references(['id'])->on('broadcast_campaigns')->onDelete('cascade');
            $table->foreign(['contact_id'], 'broadcast_recipients_contact_id_fkey')->references(['id'])->on('contacts')->onDelete('cascade');
        });

        Schema::table('channel_sync_status', function (Blueprint $table) {
            $table->foreign(['channel_id'], 'channel_sync_status_channel_id_fkey')->references(['id'])->on('channels')->onDelete('cascade');
            $table->foreign(['tenant_id'], 'channel_sync_status_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
        });

        Schema::table('ticket_metrics', function (Blueprint $table) {
            $table->foreign(['ticket_id'], 'ticket_metrics_ticket_id_fkey')->references(['id'])->on('tickets')->onDelete('cascade');
            $table->foreign(['tenant_id'], 'ticket_metrics_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
            $table->foreign(['agent_id'], 'ticket_metrics_agent_id_fkey')->references(['id'])->on('profiles');
            $table->foreign(['ticket_id'], 'fk_ticket_metrics_ticket')->references(['id'])->on('tickets')->onDelete('cascade');
        });

        Schema::table('chatbot_intents', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'chatbot_intents_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
        });

        Schema::table('chatbot_settings', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'chatbot_settings_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
        });

        Schema::table('ticket_ai_sessions', function (Blueprint $table) {
            $table->foreign(['ticket_id'], 'ticket_ai_sessions_ticket_id_fkey')->references(['id'])->on('tickets')->onDelete('cascade');
            $table->foreign(['tenant_id'], 'ticket_ai_sessions_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
            $table->foreign(['taken_over_by'], 'ticket_ai_sessions_taken_over_by_fkey')->references(['id'])->on('profiles');
        });

        Schema::table('ai_knowledge_base', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'ai_knowledge_base_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
            $table->foreign(['created_by'], 'ai_knowledge_base_created_by_fkey')->references(['id'])->on('users')->onDelete('cascade');
        });

        Schema::table('processed_messages', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'processed_messages_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
            $table->foreign(['channel_id'], 'processed_messages_channel_id_fkey')->references(['id'])->on('channels')->onDelete('cascade');
        });

        Schema::table('conversations', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'conversations_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
            $table->foreign(['channel_id'], 'conversations_channel_id_fkey')->references(['id'])->on('channels')->onDelete('cascade');
            $table->foreign(['contact_id'], 'conversations_contact_id_fkey')->references(['id'])->on('contacts')->onDelete('cascade');
            $table->foreign(['ticket_id'], 'conversations_ticket_id_fkey')->references(['id'])->on('tickets')->onDelete('set null');
        });

        Schema::table('tenant_feature_overrides', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'tenant_feature_overrides_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
            $table->foreign(['created_by'], 'tenant_feature_overrides_created_by_fkey')->references(['id'])->on('users')->onDelete('cascade');
        });

        Schema::table('service_orders', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'service_orders_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
            $table->foreign(['contact_id'], 'service_orders_contact_id_fkey')->references(['id'])->on('contacts');
            $table->foreign(['ticket_id'], 'service_orders_ticket_id_fkey')->references(['id'])->on('tickets');
            $table->foreign(['assigned_to'], 'service_orders_assigned_to_fkey')->references(['id'])->on('users')->onDelete('cascade');
            $table->foreign(['store_id'], 'service_orders_store_id_fkey')->references(['id'])->on('stores');
            $table->foreign(['cash_register_id'], 'service_orders_cash_register_id_fkey')->references(['id'])->on('cash_registers');
        });

        Schema::table('appointments', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'appointments_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
            $table->foreign(['contact_id'], 'appointments_contact_id_fkey')->references(['id'])->on('contacts');
            $table->foreign(['user_id'], 'appointments_user_id_fkey')->references(['id'])->on('users')->onDelete('cascade');
        });

        Schema::table('calendar_integrations', function (Blueprint $table) {
            $table->foreign(['user_id'], 'calendar_integrations_user_id_fkey')->references(['id'])->on('users')->onDelete('cascade');
            $table->foreign(['tenant_id'], 'calendar_integrations_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
        });

        Schema::table('products', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'products_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
        });

        Schema::table('fiscal_config', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'fiscal_config_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
        });

        Schema::table('queue_members', function (Blueprint $table) {
            $table->foreign(['queue_id'], 'queue_members_queue_id_fkey')->references(['id'])->on('queues')->onDelete('cascade');
        });

        Schema::table('tenant_payment_connections', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'tenant_payment_connections_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
        });

        Schema::table('stores', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'stores_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
            $table->foreign(['manager_id'], 'stores_manager_id_fkey')->references(['id'])->on('profiles');
        });

        Schema::table('store_users', function (Blueprint $table) {
            $table->foreign(['store_id'], 'store_users_store_id_fkey')->references(['id'])->on('stores')->onDelete('cascade');
            $table->foreign(['user_id'], 'store_users_user_id_fkey')->references(['id'])->on('profiles')->onDelete('cascade');
        });

        Schema::table('cash_registers', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'cash_registers_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
            $table->foreign(['store_id'], 'cash_registers_store_id_fkey')->references(['id'])->on('stores')->onDelete('cascade');
            $table->foreign(['opened_by'], 'cash_registers_opened_by_fkey')->references(['id'])->on('profiles');
            $table->foreign(['closed_by'], 'cash_registers_closed_by_fkey')->references(['id'])->on('profiles');
        });

        Schema::table('cash_movements', function (Blueprint $table) {
            $table->foreign(['cash_register_id'], 'cash_movements_cash_register_id_fkey')->references(['id'])->on('cash_registers')->onDelete('cascade');
            $table->foreign(['created_by'], 'cash_movements_created_by_fkey')->references(['id'])->on('profiles');
        });

        Schema::table('store_inventory', function (Blueprint $table) {
            $table->foreign(['store_id'], 'store_inventory_store_id_fkey')->references(['id'])->on('stores')->onDelete('cascade');
            $table->foreign(['product_id'], 'store_inventory_product_id_fkey')->references(['id'])->on('products')->onDelete('cascade');
        });

        Schema::table('accounts_receivable', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'accounts_receivable_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
            $table->foreign(['contact_id'], 'accounts_receivable_contact_id_fkey')->references(['id'])->on('contacts')->onDelete('set null');
            $table->foreign(['service_order_id'], 'accounts_receivable_service_order_id_fkey')->references(['id'])->on('service_orders')->onDelete('set null');
        });

        Schema::table('user_permissions', function (Blueprint $table) {
            $table->foreign(['user_id'], 'user_permissions_user_id_fkey')->references(['id'])->on('users')->onDelete('cascade');
            $table->foreign(['tenant_id'], 'user_permissions_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
            $table->foreign(['granted_by'], 'user_permissions_granted_by_fkey')->references(['id'])->on('users')->onDelete('cascade');
        });

        Schema::table('departments', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'departments_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
            $table->foreign(['supervisor_id'], 'departments_supervisor_id_fkey')->references(['id'])->on('profiles');
        });

        Schema::table('department_members', function (Blueprint $table) {
            $table->foreign(['department_id'], 'department_members_department_id_fkey')->references(['id'])->on('departments')->onDelete('cascade');
            $table->foreign(['user_id'], 'department_members_user_id_fkey')->references(['id'])->on('profiles')->onDelete('cascade');
        });

        Schema::table('help_resources', function (Blueprint $table) {
            $table->foreign(['tenant_id'], 'help_resources_tenant_id_fkey')->references(['id'])->on('tenants')->onDelete('cascade');
        });

        Schema::table('twilio_templates', function (Blueprint $table) {
            $table->foreign(['channel_id'], 'twilio_templates_channel_id_fkey')->references(['id'])->on('channels')->onDelete('cascade');
        });
    }

    public function down(): void
    {
        Schema::table('profiles', function (Blueprint $table) {
            $table->dropForeign('profiles_id_fkey');
            $table->dropForeign('profiles_tenant_id_fkey');
            $table->dropForeign('profiles_department_id_fkey');
        });

        Schema::table('user_roles', function (Blueprint $table) {
            $table->dropForeign('user_roles_user_id_fkey');
            $table->dropForeign('user_roles_tenant_id_fkey');
        });

        Schema::table('queues', function (Blueprint $table) {
            $table->dropForeign('queues_tenant_id_fkey');
        });

        Schema::table('contacts', function (Blueprint $table) {
            $table->dropForeign('contacts_tenant_id_fkey');
        });

        Schema::table('messages', function (Blueprint $table) {
            $table->dropForeign('messages_ticket_id_fkey');
            $table->dropForeign('messages_sender_id_fkey');
            $table->dropForeign('messages_contact_id_fkey');
        });

        Schema::table('plans', function (Blueprint $table) {
            $table->dropForeign('plans_tenant_id_fkey');
        });

        Schema::table('subscriptions', function (Blueprint $table) {
            $table->dropForeign('subscriptions_tenant_id_fkey');
            $table->dropForeign('subscriptions_plan_id_fkey');
        });

        Schema::table('payments', function (Blueprint $table) {
            $table->dropForeign('payments_tenant_id_fkey');
            $table->dropForeign('payments_subscription_id_fkey');
        });

        Schema::table('payment_gateways', function (Blueprint $table) {
            $table->dropForeign('payment_gateways_tenant_id_fkey');
        });

        Schema::table('channels', function (Blueprint $table) {
            $table->dropForeign('channels_tenant_id_fkey');
            $table->dropForeign('channels_queue_id_fkey');
        });

        Schema::table('tickets', function (Blueprint $table) {
            $table->dropForeign('tickets_assigned_to_fkey');
            $table->dropForeign('tickets_contact_id_fkey');
            $table->dropForeign('tickets_queue_id_fkey');
            $table->dropForeign('tickets_tenant_id_fkey');
        });

        Schema::table('user_queues', function (Blueprint $table) {
            $table->dropForeign('user_queues_user_id_fkey');
            $table->dropForeign('user_queues_queue_id_fkey');
        });

        Schema::table('invoices', function (Blueprint $table) {
            $table->dropForeign('invoices_subscription_id_fkey');
            $table->dropForeign('invoices_payment_id_fkey');
            $table->dropForeign('fk_invoices_tenant');
        });

        Schema::table('crm_columns', function (Blueprint $table) {
            $table->dropForeign('crm_columns_tenant_id_fkey');
        });

        Schema::table('crm_leads', function (Blueprint $table) {
            $table->dropForeign('crm_leads_tenant_id_fkey');
            $table->dropForeign('crm_leads_column_id_fkey');
            $table->dropForeign('crm_leads_contact_id_fkey');
            $table->dropForeign('crm_leads_ticket_id_fkey');
        });

        Schema::table('tenants', function (Blueprint $table) {
            $table->dropForeign('tenants_plan_id_fkey');
        });

        Schema::table('team_members', function (Blueprint $table) {
            $table->dropForeign('team_members_team_id_fkey');
        });

        Schema::table('channel_queues', function (Blueprint $table) {
            $table->dropForeign('channel_queues_channel_id_fkey');
            $table->dropForeign('channel_queues_queue_id_fkey');
        });

        Schema::table('channel_configs', function (Blueprint $table) {
            $table->dropForeign('channel_configs_tenant_id_fkey');
        });

        Schema::table('telegram_qr_sessions', function (Blueprint $table) {
            $table->dropForeign('telegram_qr_sessions_channel_id_fkey');
            $table->dropForeign('telegram_qr_sessions_tenant_id_fkey');
        });

        Schema::table('channel_menus', function (Blueprint $table) {
            $table->dropForeign('channel_menus_channel_id_fkey');
            $table->dropForeign('channel_menus_parent_menu_id_fkey');
        });

        Schema::table('menu_items', function (Blueprint $table) {
            $table->dropForeign('menu_items_menu_id_fkey');
        });

        Schema::table('conversation_metadata', function (Blueprint $table) {
            $table->dropForeign('conversation_metadata_ticket_id_fkey');
            $table->dropForeign('conversation_metadata_channel_id_fkey');
            $table->dropForeign('conversation_metadata_contact_id_fkey');
            $table->dropForeign('conversation_metadata_menu_id_fkey');
            $table->dropForeign('conversation_metadata_menu_item_id_fkey');
        });

        Schema::table('evaluation_settings', function (Blueprint $table) {
            $table->dropForeign('evaluation_settings_tenant_id_fkey');
        });

        Schema::table('contact_notes', function (Blueprint $table) {
            $table->dropForeign('contact_notes_tenant_id_fkey');
            $table->dropForeign('contact_notes_created_by_fkey');
            $table->dropForeign('contact_notes_contact_id_fkey');
        });

        Schema::table('pre_chat_forms', function (Blueprint $table) {
            $table->dropForeign('pre_chat_forms_channel_id_fkey');
            $table->dropForeign('pre_chat_forms_tenant_id_fkey');
        });

        Schema::table('ai_configs', function (Blueprint $table) {
            $table->dropForeign('ai_configs_tenant_id_fkey');
        });

        Schema::table('evaluations', function (Blueprint $table) {
            $table->dropForeign('evaluations_ticket_id_fkey');
            $table->dropForeign('evaluations_contact_id_fkey');
            $table->dropForeign('evaluations_agent_id_fkey');
            $table->dropForeign('evaluations_tenant_id_fkey');
        });

        Schema::table('service_order_items', function (Blueprint $table) {
            $table->dropForeign('service_order_items_service_order_id_fkey');
            $table->dropForeign('service_order_items_product_id_fkey');
        });

        Schema::table('sales_funnel_stages', function (Blueprint $table) {
            $table->dropForeign('sales_funnel_stages_tenant_id_fkey');
        });

        Schema::table('sales_opportunities', function (Blueprint $table) {
            $table->dropForeign('sales_opportunities_tenant_id_fkey');
            $table->dropForeign('sales_opportunities_stage_id_fkey');
            $table->dropForeign('sales_opportunities_contact_id_fkey');
            $table->dropForeign('sales_opportunities_assigned_to_fkey');
        });

        Schema::table('quick_replies', function (Blueprint $table) {
            $table->dropForeign('quick_replies_tenant_id_fkey');
        });

        Schema::table('checkout_sessions', function (Blueprint $table) {
            $table->dropForeign('checkout_sessions_invoice_id_fkey');
        });

        Schema::table('system_secrets', function (Blueprint $table) {
            $table->dropForeign('system_secrets_created_by_fkey');
        });

        Schema::table('webhook_configs', function (Blueprint $table) {
            $table->dropForeign('webhook_configs_tenant_id_fkey');
        });

        Schema::table('invoice_notifications', function (Blueprint $table) {
            $table->dropForeign('invoice_notifications_invoice_id_fkey');
            $table->dropForeign('invoice_notifications_tenant_id_fkey');
        });

        Schema::table('gateway_customers', function (Blueprint $table) {
            $table->dropForeign('gateway_customers_tenant_id_fkey');
        });

        Schema::table('audit_logs', function (Blueprint $table) {
            $table->dropForeign('audit_logs_user_id_fkey');
            $table->dropForeign('audit_logs_tenant_id_fkey');
        });

        Schema::table('automations', function (Blueprint $table) {
            $table->dropForeign('automations_tenant_id_fkey');
        });

        Schema::table('internal_messages', function (Blueprint $table) {
            $table->dropForeign('internal_messages_sender_id_fkey');
            $table->dropForeign('internal_messages_recipient_id_fkey');
            $table->dropForeign('internal_messages_team_id_fkey');
            $table->dropForeign('internal_messages_tenant_id_fkey');
        });

        Schema::table('user_presence', function (Blueprint $table) {
            $table->dropForeign('user_presence_user_id_fkey');
            $table->dropForeign('user_presence_tenant_id_fkey');
        });

        Schema::table('typing_indicators', function (Blueprint $table) {
            $table->dropForeign('typing_indicators_user_id_fkey');
            $table->dropForeign('typing_indicators_conversation_user_id_fkey');
            $table->dropForeign('typing_indicators_team_id_fkey');
            $table->dropForeign('typing_indicators_tenant_id_fkey');
        });

        Schema::table('waba_templates', function (Blueprint $table) {
            $table->dropForeign('waba_templates_tenant_id_fkey');
            $table->dropForeign('waba_templates_channel_id_fkey');
        });

        Schema::table('n8n_configs', function (Blueprint $table) {
            $table->dropForeign('n8n_configs_tenant_id_fkey');
        });

        Schema::table('broadcast_campaigns', function (Blueprint $table) {
            $table->dropForeign('broadcast_campaigns_tenant_id_fkey');
            $table->dropForeign('broadcast_campaigns_channel_id_fkey');
            $table->dropForeign('broadcast_campaigns_created_by_fkey');
        });

        Schema::table('broadcast_recipients', function (Blueprint $table) {
            $table->dropForeign('broadcast_recipients_campaign_id_fkey');
            $table->dropForeign('broadcast_recipients_contact_id_fkey');
        });

        Schema::table('channel_sync_status', function (Blueprint $table) {
            $table->dropForeign('channel_sync_status_channel_id_fkey');
            $table->dropForeign('channel_sync_status_tenant_id_fkey');
        });

        Schema::table('ticket_metrics', function (Blueprint $table) {
            $table->dropForeign('ticket_metrics_ticket_id_fkey');
            $table->dropForeign('ticket_metrics_tenant_id_fkey');
            $table->dropForeign('ticket_metrics_agent_id_fkey');
            $table->dropForeign('fk_ticket_metrics_ticket');
        });

        Schema::table('chatbot_intents', function (Blueprint $table) {
            $table->dropForeign('chatbot_intents_tenant_id_fkey');
        });

        Schema::table('chatbot_settings', function (Blueprint $table) {
            $table->dropForeign('chatbot_settings_tenant_id_fkey');
        });

        Schema::table('ticket_ai_sessions', function (Blueprint $table) {
            $table->dropForeign('ticket_ai_sessions_ticket_id_fkey');
            $table->dropForeign('ticket_ai_sessions_tenant_id_fkey');
            $table->dropForeign('ticket_ai_sessions_taken_over_by_fkey');
        });

        Schema::table('ai_knowledge_base', function (Blueprint $table) {
            $table->dropForeign('ai_knowledge_base_tenant_id_fkey');
            $table->dropForeign('ai_knowledge_base_created_by_fkey');
        });

        Schema::table('processed_messages', function (Blueprint $table) {
            $table->dropForeign('processed_messages_tenant_id_fkey');
            $table->dropForeign('processed_messages_channel_id_fkey');
        });

        Schema::table('conversations', function (Blueprint $table) {
            $table->dropForeign('conversations_tenant_id_fkey');
            $table->dropForeign('conversations_channel_id_fkey');
            $table->dropForeign('conversations_contact_id_fkey');
            $table->dropForeign('conversations_ticket_id_fkey');
        });

        Schema::table('tenant_feature_overrides', function (Blueprint $table) {
            $table->dropForeign('tenant_feature_overrides_tenant_id_fkey');
            $table->dropForeign('tenant_feature_overrides_created_by_fkey');
        });

        Schema::table('service_orders', function (Blueprint $table) {
            $table->dropForeign('service_orders_tenant_id_fkey');
            $table->dropForeign('service_orders_contact_id_fkey');
            $table->dropForeign('service_orders_ticket_id_fkey');
            $table->dropForeign('service_orders_assigned_to_fkey');
            $table->dropForeign('service_orders_store_id_fkey');
            $table->dropForeign('service_orders_cash_register_id_fkey');
        });

        Schema::table('appointments', function (Blueprint $table) {
            $table->dropForeign('appointments_tenant_id_fkey');
            $table->dropForeign('appointments_contact_id_fkey');
            $table->dropForeign('appointments_user_id_fkey');
        });

        Schema::table('calendar_integrations', function (Blueprint $table) {
            $table->dropForeign('calendar_integrations_user_id_fkey');
            $table->dropForeign('calendar_integrations_tenant_id_fkey');
        });

        Schema::table('products', function (Blueprint $table) {
            $table->dropForeign('products_tenant_id_fkey');
        });

        Schema::table('fiscal_config', function (Blueprint $table) {
            $table->dropForeign('fiscal_config_tenant_id_fkey');
        });

        Schema::table('queue_members', function (Blueprint $table) {
            $table->dropForeign('queue_members_queue_id_fkey');
        });

        Schema::table('tenant_payment_connections', function (Blueprint $table) {
            $table->dropForeign('tenant_payment_connections_tenant_id_fkey');
        });

        Schema::table('stores', function (Blueprint $table) {
            $table->dropForeign('stores_tenant_id_fkey');
            $table->dropForeign('stores_manager_id_fkey');
        });

        Schema::table('store_users', function (Blueprint $table) {
            $table->dropForeign('store_users_store_id_fkey');
            $table->dropForeign('store_users_user_id_fkey');
        });

        Schema::table('cash_registers', function (Blueprint $table) {
            $table->dropForeign('cash_registers_tenant_id_fkey');
            $table->dropForeign('cash_registers_store_id_fkey');
            $table->dropForeign('cash_registers_opened_by_fkey');
            $table->dropForeign('cash_registers_closed_by_fkey');
        });

        Schema::table('cash_movements', function (Blueprint $table) {
            $table->dropForeign('cash_movements_cash_register_id_fkey');
            $table->dropForeign('cash_movements_created_by_fkey');
        });

        Schema::table('store_inventory', function (Blueprint $table) {
            $table->dropForeign('store_inventory_store_id_fkey');
            $table->dropForeign('store_inventory_product_id_fkey');
        });

        Schema::table('accounts_receivable', function (Blueprint $table) {
            $table->dropForeign('accounts_receivable_tenant_id_fkey');
            $table->dropForeign('accounts_receivable_contact_id_fkey');
            $table->dropForeign('accounts_receivable_service_order_id_fkey');
        });

        Schema::table('user_permissions', function (Blueprint $table) {
            $table->dropForeign('user_permissions_user_id_fkey');
            $table->dropForeign('user_permissions_tenant_id_fkey');
            $table->dropForeign('user_permissions_granted_by_fkey');
        });

        Schema::table('departments', function (Blueprint $table) {
            $table->dropForeign('departments_tenant_id_fkey');
            $table->dropForeign('departments_supervisor_id_fkey');
        });

        Schema::table('department_members', function (Blueprint $table) {
            $table->dropForeign('department_members_department_id_fkey');
            $table->dropForeign('department_members_user_id_fkey');
        });

        Schema::table('help_resources', function (Blueprint $table) {
            $table->dropForeign('help_resources_tenant_id_fkey');
        });

        Schema::table('twilio_templates', function (Blueprint $table) {
            $table->dropForeign('twilio_templates_channel_id_fkey');
        });
    }
};
