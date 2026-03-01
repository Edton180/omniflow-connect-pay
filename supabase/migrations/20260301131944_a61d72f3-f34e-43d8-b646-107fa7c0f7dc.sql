
CREATE OR REPLACE FUNCTION public.route_ticket_transaction(
  p_ticket_id uuid,
  p_queue_id uuid,
  p_conversation_id uuid DEFAULT NULL,
  p_metadata jsonb DEFAULT '{}'::jsonb
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  UPDATE tickets
  SET queue_id = p_queue_id,
      status = CASE WHEN status = 'open' THEN 'in_progress' ELSE status END,
      updated_at = now()
  WHERE id = p_ticket_id;
END;
$$;
