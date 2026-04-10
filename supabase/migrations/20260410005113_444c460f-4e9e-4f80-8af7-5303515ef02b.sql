
-- Create help_resources table
CREATE TABLE IF NOT EXISTS public.help_resources (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  url TEXT,
  category TEXT NOT NULL DEFAULT 'geral',
  tenant_id UUID REFERENCES public.tenants(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.help_resources ENABLE ROW LEVEL SECURITY;

-- Everyone authenticated can view tutorials (global ones where tenant_id IS NULL, or their own tenant's)
CREATE POLICY "Anyone can view tutorials"
  ON public.help_resources FOR SELECT TO authenticated
  USING (tenant_id IS NULL OR public.has_tenant_access(auth.uid(), tenant_id));

-- Super Admin and Tenant Admin can manage tutorials
CREATE POLICY "Admins can insert tutorials"
  ON public.help_resources FOR INSERT TO authenticated
  WITH CHECK (
    public.has_role(auth.uid(), 'super_admin')
    OR public.has_role(auth.uid(), 'tenant_admin')
  );

CREATE POLICY "Admins can update tutorials"
  ON public.help_resources FOR UPDATE TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin')
    OR public.has_role(auth.uid(), 'tenant_admin')
  );

CREATE POLICY "Admins can delete tutorials"
  ON public.help_resources FOR DELETE TO authenticated
  USING (
    public.has_role(auth.uid(), 'super_admin')
    OR public.has_role(auth.uid(), 'tenant_admin')
  );

CREATE TRIGGER update_help_resources_updated_at
  BEFORE UPDATE ON public.help_resources
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Insert 37 pre-built tutorials (global, tenant_id = NULL)
INSERT INTO public.help_resources (title, description, url, category) VALUES
-- Início Rápido
('Primeiros Passos — Configure sua Empresa', 'Aprenda como preencher os dados da sua empresa: nome, logo, endereço e cores da marca. Acesse Configurações → Dados da Empresa e preencha todos os campos. O logo aparecerá na sidebar e nos documentos gerados pelo sistema.', 'https://docs.omniflow.app/inicio/configurar-empresa', 'inicio'),
('Como Convidar sua Equipe', 'Passo a passo para cadastrar agentes, supervisores e administradores. Acesse Configurações → Usuários e clique em "Novo Usuário". Defina o nome, email e perfil de acesso (Agente, Supervisor ou Admin).', 'https://docs.omniflow.app/inicio/convidar-equipe', 'inicio'),
('Conectando seu Primeiro Canal', 'Como adicionar WhatsApp, Telegram ou Webchat. Acesse Canais → Novo Canal, selecione o tipo desejado e preencha as credenciais. Cada canal possui documentação específica com passo a passo.', 'https://docs.omniflow.app/inicio/primeiro-canal', 'inicio'),
('Realizando seu Primeiro Atendimento', 'Como receber e responder uma mensagem de cliente. Quando um cliente enviar mensagem por qualquer canal, um ticket será criado automaticamente. Acesse Atendimentos para ver e responder.', 'https://docs.omniflow.app/inicio/primeiro-atendimento', 'inicio'),
('Configurando o Chatbot com IA', 'Como ativar e configurar o atendimento automático com inteligência artificial. Acesse Chatbot com IA, ative o bot, configure a personalidade e adicione itens na Base de Conhecimento.', 'https://docs.omniflow.app/inicio/chatbot-ia', 'inicio'),
-- Canais
('Como Conectar o WhatsApp (Z-API)', 'Passo a passo completo: 1) Crie uma conta em z-api.io. 2) Crie uma instância e copie Instance ID, Token e Client Token. 3) No OmniFlow, vá em Canais → Novo Canal → Z-API WhatsApp. 4) Cole as credenciais. 5) Configure o Webhook URL no painel da Z-API.', 'https://docs.omniflow.app/canais/zapi', 'canais'),
('Como Conectar o WhatsApp Oficial (Cloud API)', 'Configuração do número oficial Meta: 1) Acesse developers.facebook.com. 2) Crie um App de negócios. 3) Adicione o produto WhatsApp. 4) Obtenha Phone Number ID e Access Token. 5) Configure no OmniFlow em Canais → WABA.', 'https://docs.omniflow.app/canais/waba', 'canais'),
('Como Configurar o Telegram', 'Abra o @BotFather no Telegram, envie /newbot, defina um nome e username. Copie o token gerado e cole em Canais → Novo Canal → Telegram Bot. O webhook será configurado automaticamente.', 'https://docs.omniflow.app/canais/telegram', 'canais'),
('Como Usar o Webchat', 'O Webchat é um widget de chat que você instala no seu site. Crie o canal Webchat, personalize cores e mensagem de boas-vindas. Copie o código JavaScript gerado e cole antes do </body> do seu site.', 'https://docs.omniflow.app/canais/webchat', 'canais'),
('Como Configurar o Canal de E-mail', 'Configure IMAP e SMTP para receber e enviar emails. Informe host, porta, email e senha. Para Gmail, use uma Senha de App (não a senha normal). Emails recebidos criarão tickets automaticamente.', 'https://docs.omniflow.app/canais/email', 'canais'),
('Gerenciando Múltiplos Canais', 'Organize seus canais: ative/desative conforme necessidade, configure horário de atendimento por canal, defina filas de atendimento específicas e monitore o status de conexão de cada um.', 'https://docs.omniflow.app/canais/gerenciar', 'canais'),
-- Tickets
('O que são Tickets e como funcionam', 'Tickets são conversas de atendimento. Cada mensagem recebida de um cliente cria um ticket automaticamente. O ticket passa pelos status: Aberto → Em Atendimento → Pendente → Resolvido → Fechado.', 'https://docs.omniflow.app/tickets/conceito', 'tickets'),
('Como Criar um Ticket Manualmente', 'Acesse Atendimentos → botão "Novo Ticket". Selecione o contato, canal, fila e prioridade. Escreva a primeira mensagem. Útil para iniciar atendimentos proativos.', 'https://docs.omniflow.app/tickets/criar-manual', 'tickets'),
('Como Transferir um Ticket', 'Dentro do ticket, clique em "Transferir". Selecione o agente ou fila de destino. O histórico completo será mantido. O novo agente receberá notificação da transferência.', 'https://docs.omniflow.app/tickets/transferir', 'tickets'),
('Como Usar as Filas de Atendimento', 'Filas organizam os atendimentos por tema ou setor. Acesse Filas → Nova Fila. Adicione membros e defina regras de distribuição (round-robin). Vincule filas aos canais.', 'https://docs.omniflow.app/tickets/filas', 'tickets'),
('Como Fechar e Reabrir Tickets', 'Para fechar: clique em "Resolver" ou "Fechar" dentro do ticket. Para reabrir: acesse tickets fechados e clique em "Reabrir". Tickets fechados podem receber avaliação do cliente.', 'https://docs.omniflow.app/tickets/fechar-reabrir', 'tickets'),
('Como Usar Templates de Resposta Rápida', 'Acesse Templates WhatsApp para criar modelos de mensagem. Use variáveis como {{nome}} e {{protocolo}}. Nos atendimentos, clique no ícone de template para inserir rapidamente.', 'https://docs.omniflow.app/tickets/templates', 'tickets'),
-- Pagamentos
('Como Configurar o Asaas', 'Acesse asaas.com, crie sua conta e obtenha a API Key em Configurações → Integrações. No OmniFlow, vá em Pagamentos → Conectar Gateway → Asaas e cole a chave. Suporta Pix, Boleto e Cartão.', 'https://docs.omniflow.app/pagamentos/asaas', 'pagamentos'),
('Como Configurar o Mercado Pago', 'Acesse mercadopago.com.br/developers, crie uma aplicação e obtenha Access Token e Public Key. Configure no OmniFlow em Pagamentos → Mercado Pago. Suporta Pix, Cartão e Boleto.', 'https://docs.omniflow.app/pagamentos/mercadopago', 'pagamentos'),
('Como Configurar a Cakto', 'Acesse o painel da Cakto e obtenha API Key e Secret Key. No OmniFlow, vá em Pagamentos → Cakto e cole as credenciais. Configure o webhook URL fornecido pelo sistema no painel da Cakto.', 'https://docs.omniflow.app/pagamentos/cakto', 'pagamentos'),
('Como Aceitar Pagamentos em Criptomoeda (Cryptomus)', 'Crie uma conta em cryptomus.com, obtenha Merchant ID e API Key. Configure no OmniFlow em Pagamentos → Cryptomus. Aceite Bitcoin, USDT, Ethereum e mais de 20 criptomoedas.', 'https://docs.omniflow.app/pagamentos/cryptomus', 'pagamentos'),
('Como Usar o PDV (Ponto de Venda)', 'Acesse Ordens de Serviço para o PDV. Abra o caixa do dia, adicione produtos ao carrinho, selecione forma de pagamento e finalize a venda. O sistema calcula troco automaticamente.', 'https://docs.omniflow.app/pagamentos/pdv', 'pagamentos'),
('Como Emitir Faturas para Clientes', 'Acesse Faturas → Nova Fatura. Selecione o cliente, defina valor, vencimento e gateway de pagamento. A fatura será enviada automaticamente e o pagamento confirmado via webhook.', 'https://docs.omniflow.app/pagamentos/faturas', 'pagamentos'),
('Como Visualizar Transações e Comprovantes', 'Acesse Transações para ver o histórico completo de pagamentos: valor, data, gateway, status. Filtre por período, status ou gateway. Exporte relatórios em PDF ou Excel.', 'https://docs.omniflow.app/pagamentos/transacoes', 'pagamentos'),
-- Relatórios
('Como Acessar o Analytics Avançado', 'Acesse Analytics Avançado no menu Relatórios. Visualize KPIs: tempo de resposta, CSAT, taxa de resolução. Use as abas Volume, Canais, Agentes e Horários para análises detalhadas.', 'https://docs.omniflow.app/relatorios/analytics', 'relatorios'),
('Como Gerar Relatórios de Agentes', 'Acesse Relatórios de Agentes. Filtre por período, agente ou setor. Veja métricas individuais: tickets atendidos, tempo médio, avaliação. Compare performance entre agentes.', 'https://docs.omniflow.app/relatorios/agentes', 'relatorios'),
('Como Exportar Relatórios em PDF e Excel', 'Em qualquer tela de relatório, clique nos botões PDF ou Excel no topo. O relatório incluirá: logo da empresa, período, dados completos e gráficos. Útil para reuniões e prestação de contas.', 'https://docs.omniflow.app/relatorios/exportar', 'relatorios'),
('Como Interpretar os Relatórios Fiscais', 'Relatórios Fiscais mostram faturamento, ticket médio, impostos estimados e vendas por vendedor. Use filtros de período e loja. Exporte para contabilidade em PDF ou Excel.', 'https://docs.omniflow.app/relatorios/fiscal', 'relatorios'),
('Como Filtrar Relatórios por Período', 'Todos os relatórios possuem filtros de período: Hoje, Esta Semana, Este Mês, Este Ano ou Período Personalizado. Selecione datas de início e fim para análises específicas.', 'https://docs.omniflow.app/relatorios/filtros', 'relatorios'),
-- Configuração
('Como Configurar os Dados Fiscais', 'Acesse Configurações → Fiscal. Preencha CNPJ, Razão Social, Inscrição Estadual e endereço. Configure o provedor de NF-e (se aplicável) e certificado digital.', 'https://docs.omniflow.app/configuracao/fiscal', 'configuracao'),
('Como Gerenciar Usuários e Permissões', 'Acesse Configurações → Usuários. Crie usuários, defina perfis (Admin, Supervisor, Agente) e configure permissões granulares por funcionalidade (CRM, Relatórios, etc).', 'https://docs.omniflow.app/configuracao/usuarios', 'configuracao'),
('Como Criar e Gerenciar Setores', 'Acesse Setores no menu Administração. Crie setores como "Vendas", "Suporte", "Financeiro". Adicione membros, defina supervisor e ative/desative conforme necessidade.', 'https://docs.omniflow.app/configuracao/setores', 'configuracao'),
('Como Configurar o Chatbot com IA', 'Acesse Chatbot com IA. Configure: Intenções (perguntas frequentes), Base de Conhecimento (documentos), tom de voz, modelo de IA e canais onde o bot será ativado.', 'https://docs.omniflow.app/configuracao/chatbot', 'configuracao'),
('Como Integrar com o N8N', 'Acesse Integrações → N8N. Ative a integração, copie o Webhook URL e a API Key. No N8N, crie um workflow com trigger Webhook e cole a URL. Use a chave no header x-n8n-api-key.', 'https://docs.omniflow.app/configuracao/n8n', 'configuracao'),
('Como Configurar Avaliações de Atendimento', 'Acesse Configurações → Avaliações. Ative o envio automático ao fechar ticket. Personalize a mensagem e escala de avaliação. Monitore resultados em Avaliações.', 'https://docs.omniflow.app/configuracao/avaliacoes', 'configuracao'),
-- Geral
('Como Usar o Chat Interno da Equipe', 'O Chat Interno permite comunicação entre agentes em tempo real. Acesse Chat Interno no menu. Envie mensagens diretas ou crie grupos. Compartilhe informações sem sair do sistema.', 'https://docs.omniflow.app/geral/chat-interno', 'geral'),
('Como Usar o CRM / Kanban', 'Acesse CRM/Kanban para gestão de leads. Arraste cards entre colunas (Novo, Qualificado, Proposta, Fechado). Adicione valor, notas e vincule a contatos existentes.', 'https://docs.omniflow.app/geral/crm', 'geral'),
('Como Gerenciar Contatos', 'Acesse Contatos para ver todos os clientes. Importe contatos via CSV, adicione tags para segmentação, registre notas e veja o histórico completo de atendimentos de cada contato.', 'https://docs.omniflow.app/geral/contatos', 'geral'),
('Como Usar as Ordens de Serviço', 'Crie Ordens de Serviço para registrar vendas e serviços. Adicione produtos do catálogo, selecione forma de pagamento e vincule ao cliente. Acompanhe o status de cada ordem.', 'https://docs.omniflow.app/geral/ordens-servico', 'geral'),
('Como Mudar o Tema e Idioma do Sistema', 'Clique no ícone de sol/lua na sidebar para alternar entre modo claro e escuro. Para mudar o idioma, clique no seletor de idioma na parte inferior da sidebar e escolha entre 26 idiomas.', 'https://docs.omniflow.app/geral/tema-idioma', 'geral');
