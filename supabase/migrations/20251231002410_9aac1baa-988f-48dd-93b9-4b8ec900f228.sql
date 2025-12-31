-- ===========================================
-- FASE 1: Remover completamente tabela baileys_sessions
-- ===========================================

DROP TABLE IF EXISTS public.baileys_sessions CASCADE;

-- Atualizar check constraint de channels para remover whatsapp_baileys
ALTER TABLE public.channels DROP CONSTRAINT IF EXISTS channels_type_check;

ALTER TABLE public.channels 
ADD CONSTRAINT channels_type_check 
CHECK (type IN ('telegram', 'waba', 'email', 'webchat', 'instagram', 'facebook', 'whatsapp', 'sms'));

-- ===========================================
-- FASE 2: Correções de Segurança - Views
-- ===========================================

-- 2.1 Recriar view payment_statistics com SECURITY INVOKER
DROP VIEW IF EXISTS public.payment_statistics CASCADE;

CREATE OR REPLACE VIEW public.payment_statistics 
WITH (security_invoker = true) AS
SELECT 
    tenant_id,
    COUNT(*) as total_payments,
    SUM(CASE WHEN status = 'completed' THEN amount ELSE 0 END) as total_revenue,
    SUM(CASE WHEN status = 'pending' THEN amount ELSE 0 END) as pending_revenue,
    SUM(CASE WHEN status = 'failed' THEN amount ELSE 0 END) as failed_revenue,
    COUNT(CASE WHEN status = 'completed' THEN 1 END) as completed_count,
    COUNT(CASE WHEN status = 'pending' THEN 1 END) as pending_count,
    COUNT(CASE WHEN status = 'failed' THEN 1 END) as failed_count,
    AVG(CASE WHEN status = 'completed' THEN amount END) as avg_payment_value,
    MAX(created_at) as last_payment_date
FROM public.payments
GROUP BY tenant_id;

-- 2.2 Recriar view evaluation_rankings com SECURITY INVOKER
DROP VIEW IF EXISTS public.evaluation_rankings CASCADE;

CREATE OR REPLACE VIEW public.evaluation_rankings 
WITH (security_invoker = true) AS
SELECT 
    e.tenant_id,
    e.agent_id,
    p.full_name as agent_name,
    p.avatar_url,
    COUNT(e.id) as total_evaluations,
    ROUND(AVG(e.score)::numeric, 2) as average_score,
    COUNT(CASE WHEN e.score >= 4 THEN 1 END) as positive_evaluations,
    COUNT(CASE WHEN e.score <= 2 THEN 1 END) as negative_evaluations,
    ROUND(
        (COUNT(CASE WHEN e.score >= 4 THEN 1 END)::numeric / NULLIF(COUNT(e.id), 0) * 100)::numeric, 
        1
    ) as satisfaction_rate
FROM public.evaluations e
LEFT JOIN public.profiles p ON e.agent_id = p.id
WHERE e.agent_id IS NOT NULL
GROUP BY e.tenant_id, e.agent_id, p.full_name, p.avatar_url;

-- 2.3 Drop e recriar materialized view agent_performance (usando user_roles para filtrar)
DROP MATERIALIZED VIEW IF EXISTS public.agent_performance CASCADE;

CREATE MATERIALIZED VIEW public.agent_performance AS
SELECT 
    p.id as agent_id,
    p.full_name as agent_name,
    p.avatar_url,
    p.tenant_id,
    COALESCE(ticket_stats.total_tickets, 0) as total_tickets,
    COALESCE(ticket_stats.resolved_tickets, 0) as resolved_tickets,
    COALESCE(ticket_stats.avg_resolution_time, INTERVAL '0') as avg_resolution_time,
    COALESCE(eval_stats.average_score, 0) as average_score,
    COALESCE(eval_stats.total_evaluations, 0) as total_evaluations,
    COALESCE(msg_stats.total_messages_sent, 0) as total_messages_sent,
    NOW() as last_refreshed
FROM public.profiles p
INNER JOIN public.user_roles ur ON p.id = ur.user_id
LEFT JOIN LATERAL (
    SELECT 
        COUNT(*) as total_tickets,
        COUNT(CASE WHEN status = 'closed' THEN 1 END) as resolved_tickets,
        AVG(CASE WHEN closed_at IS NOT NULL THEN closed_at - created_at END) as avg_resolution_time
    FROM public.tickets t
    WHERE t.assigned_to = p.id
) ticket_stats ON true
LEFT JOIN LATERAL (
    SELECT 
        ROUND(AVG(score)::numeric, 2) as average_score,
        COUNT(*) as total_evaluations
    FROM public.evaluations ev
    WHERE ev.agent_id = p.id
) eval_stats ON true
LEFT JOIN LATERAL (
    SELECT COUNT(*) as total_messages_sent
    FROM public.messages m
    WHERE m.sender_id = p.id AND m.is_from_contact = false
) msg_stats ON true
WHERE ur.role IN ('agent', 'admin');

CREATE UNIQUE INDEX IF NOT EXISTS idx_agent_performance_agent_id 
ON public.agent_performance (agent_id);

-- ===========================================
-- FASE 3: Correções de Segurança - RLS Policies
-- ===========================================

-- 3.1 Melhorar RLS policies para contacts
DROP POLICY IF EXISTS "Users can view contacts in their tenant" ON public.contacts;
CREATE POLICY "Users can view contacts in their tenant" 
ON public.contacts 
FOR SELECT 
TO authenticated
USING (
    auth.uid() IS NOT NULL 
    AND tenant_id IN (
        SELECT tenant_id FROM public.profiles WHERE id = auth.uid()
    )
);

DROP POLICY IF EXISTS "Users can create contacts in their tenant" ON public.contacts;
CREATE POLICY "Users can create contacts in their tenant" 
ON public.contacts 
FOR INSERT 
TO authenticated
WITH CHECK (
    auth.uid() IS NOT NULL 
    AND tenant_id IN (
        SELECT tenant_id FROM public.profiles WHERE id = auth.uid()
    )
);

DROP POLICY IF EXISTS "Users can update contacts in their tenant" ON public.contacts;
CREATE POLICY "Users can update contacts in their tenant" 
ON public.contacts 
FOR UPDATE 
TO authenticated
USING (
    auth.uid() IS NOT NULL 
    AND tenant_id IN (
        SELECT tenant_id FROM public.profiles WHERE id = auth.uid()
    )
);

DROP POLICY IF EXISTS "Users can delete contacts in their tenant" ON public.contacts;
CREATE POLICY "Users can delete contacts in their tenant" 
ON public.contacts 
FOR DELETE 
TO authenticated
USING (
    auth.uid() IS NOT NULL 
    AND tenant_id IN (
        SELECT tenant_id FROM public.profiles WHERE id = auth.uid()
    )
);

-- 3.2 Melhorar RLS para profiles
DROP POLICY IF EXISTS "Users can view profiles in their tenant" ON public.profiles;
CREATE POLICY "Users can view profiles in their tenant" 
ON public.profiles 
FOR SELECT 
TO authenticated
USING (
    auth.uid() IS NOT NULL 
    AND (
        id = auth.uid() 
        OR tenant_id IN (SELECT tenant_id FROM public.profiles WHERE id = auth.uid())
    )
);

-- 3.3 Service role bypass policies para Edge Functions
DROP POLICY IF EXISTS "Service role can manage all contacts" ON public.contacts;
CREATE POLICY "Service role can manage all contacts" 
ON public.contacts 
FOR ALL 
TO service_role
USING (true)
WITH CHECK (true);

DROP POLICY IF EXISTS "Service role can manage all tickets" ON public.tickets;
CREATE POLICY "Service role can manage all tickets" 
ON public.tickets 
FOR ALL 
TO service_role
USING (true)
WITH CHECK (true);

DROP POLICY IF EXISTS "Service role can manage all messages" ON public.messages;
CREATE POLICY "Service role can manage all messages" 
ON public.messages 
FOR ALL 
TO service_role
USING (true)
WITH CHECK (true);

DROP POLICY IF EXISTS "Service role can manage all channels" ON public.channels;
CREATE POLICY "Service role can manage all channels" 
ON public.channels 
FOR ALL 
TO service_role
USING (true)
WITH CHECK (true);