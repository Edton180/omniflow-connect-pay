import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.74.0'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    
    if (!supabaseUrl || !serviceRoleKey) {
      throw new Error('Configuração do servidor incompleta');
    }
    
    const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false }
    })

    // ALWAYS require authentication - no emergency bypass
    const authHeader = req.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return new Response(JSON.stringify({ success: false, error: 'Autenticação obrigatória' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    const token = authHeader.replace('Bearer ', '');
    const { data: { user }, error: userError } = await supabaseAdmin.auth.getUser(token);
    
    if (userError || !user) {
      return new Response(JSON.stringify({ success: false, error: 'Token inválido' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Verify super_admin role
    const { data: roles } = await supabaseAdmin
      .from('user_roles')
      .select('role')
      .eq('user_id', user.id)
      .eq('role', 'super_admin');

    if (!roles || roles.length === 0) {
      return new Response(JSON.stringify({ success: false, error: 'Apenas super_admin pode executar esta operação' }), {
        status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Parse and validate body
    let body: { secret?: string; confirmation?: string };
    try {
      body = await req.json();
    } catch {
      throw new Error('Corpo da requisição inválido');
    }

    // Verify secret from environment (not hardcoded)
    const deletionSecret = Deno.env.get('USER_DELETION_SECRET');
    if (!deletionSecret || body.secret !== deletionSecret) {
      return new Response(JSON.stringify({ success: false, error: 'Token de confirmação inválido' }), {
        status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      })
    }

    // Rate limit: check last execution
    const { data: lastAudit } = await supabaseAdmin
      .from('audit_logs')
      .select('created_at')
      .eq('action', 'SYSTEM_RESET')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (lastAudit) {
      const lastRun = new Date(lastAudit.created_at).getTime();
      const oneHourAgo = Date.now() - 3600000;
      if (lastRun > oneHourAgo) {
        return new Response(JSON.stringify({ success: false, error: 'Aguarde 1 hora entre resets do sistema' }), {
          status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' }
        })
      }
    }

    // Log the action BEFORE execution
    await supabaseAdmin.from('audit_logs').insert({
      user_id: user.id,
      action: 'SYSTEM_RESET',
      entity_type: 'system',
      new_data: { initiated_by: user.email, timestamp: new Date().toISOString() }
    });

    console.log(`🔴 SYSTEM RESET initiated by ${user.email}`);

    const tablesToClean = [
      'broadcast_recipients', 'broadcast_campaigns',
      'invoice_notifications', 'checkout_sessions', 'invoices',
      'messages', 'evaluations', 'conversation_metadata', 'tickets',
      'contact_notes', 'contacts',
      'menu_items', 'channel_menus', 'channel_queues', 'channel_sync_status', 'channel_configs', 'channels',
      'queue_members', 'user_queues', 'queues',
      'team_members', 'teams',
      'internal_messages', 'typing_indicators', 'user_presence',
      'crm_leads', 'crm_columns',
      'ai_knowledge_base', 'chatbot_intents', 'chatbot_settings', 'ai_configs',
      'automations', 'evaluation_settings', 'n8n_configs',
      'quick_replies', 'pre_chat_forms',
      'waba_templates', 'webhook_logs', 'webhook_configs',
      'telegram_qr_sessions',
      'payments', 'subscriptions', 'payment_gateways', 'gateway_customers',
      'plans', 'landing_page_settings',
      'audit_logs', 'user_roles', 'profiles', 'tenants'
    ];

    let cleanedTables = 0;
    for (const table of tablesToClean) {
      try {
        const { error } = await supabaseAdmin.from(table).delete().neq('id', '00000000-0000-0000-0000-000000000000');
        if (!error) cleanedTables++;
      } catch { /* skip */ }
    }

    const { data: { users }, error: listError } = await supabaseAdmin.auth.admin.listUsers();
    if (listError) throw new Error('Erro ao listar usuários');

    let deletedCount = 0;
    for (const authUser of users) {
      const { error } = await supabaseAdmin.auth.admin.deleteUser(authUser.id);
      if (!error) deletedCount++;
    }

    return new Response(JSON.stringify({ 
      success: true, 
      message: `Sistema limpo. ${deletedCount} usuários deletados, ${cleanedTables} tabelas limpas.`,
      stats: { users_deleted: deletedCount, tables_cleaned: cleanedTables }
    }), { 
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 200
    })
  } catch (error: any) {
    return new Response(JSON.stringify({ success: false, error: error.message }), { 
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 400
    })
  }
})
