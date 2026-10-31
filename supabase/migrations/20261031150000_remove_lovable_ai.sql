-- Remove o provedor "lovable" (gateway de IA do Lovable). A IA passa a usar
-- diretamente a chave de API de cada provedor, cadastrada pela empresa.
ALTER TABLE public.chatbot_settings ALTER COLUMN ai_provider SET DEFAULT 'openai';
ALTER TABLE public.chatbot_settings ALTER COLUMN default_model SET DEFAULT 'openai/gpt-4.1-mini';

UPDATE public.chatbot_settings SET ai_provider = 'openai' WHERE ai_provider IS NULL OR ai_provider = 'lovable';

-- Modelos que só existiam no gateway do Lovable voltam para o padrão
UPDATE public.chatbot_settings
   SET default_model = 'openai/gpt-4.1-mini'
 WHERE default_model IN (
   'google/gemini-3-flash-preview', 'google/gemini-3.1-pro-preview',
   'openai/gpt-5.2', 'openai/gpt-5', 'openai/gpt-5-mini', 'openai/gpt-5-nano'
 );

DELETE FROM public.system_secrets WHERE secret_name = 'LOVABLE_API_KEY';
