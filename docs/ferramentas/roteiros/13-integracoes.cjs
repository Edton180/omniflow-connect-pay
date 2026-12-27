/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Roteiros de integrações: API e tokens, modelos, custos e Flows do WhatsApp oficial, N8N, Typebot,
 * chat do site, Central de ajuda pública, Central de Suporte e revenda (veja docs/ferramentas/gravar-tutoriais.cjs).
 */
const dialogo = (h) => h.page.locator('[role=dialog]').last();
const aba = (h, nome) => h.clicar(`main [role=tab]:has-text("${nome}")`, 1200);
const opcao = (h, texto) => h.clicar(`[role=option]:has-text("${texto}")`, 700);
const fechar = (h) => h.clicar(dialogo(h).locator('button:has(svg.lucide-x)').last(), 900);

module.exports = [
    {
        video: 'integracoes/api-e-tokens',
        login: 'admin',
        inicio: '/api-tokens',
        // Página de exemplo que faz o papel do sistema da empresa, aberta pela ação personalizada
        preparar: async (h) => {
            const fs = require('fs'), path = require('path');
            fs.copyFileSync(path.join(__dirname, 'amostras', 'sistema-pedidos.html'), path.join(process.cwd(), 'public', 'demo-sistema-pedidos.html'));
            await h.ir('/api-tokens');
        },
        passos: [
            { legenda: 'API e tokens liga o sistema ao seu site, ERP, N8N ou Make: enviar mensagens, cadastrar contatos e consultar tickets.', foto: true,
                acao: (h) => h.mostrar('main :text("Tokens ativos")') },
            { legenda: 'Dê um nome ao token, de acordo com quem vai usá-lo.',
                acao: (h) => h.digitar('main input[placeholder="Ex.: N8N, site, ERP"]', 'Loja virtual') },
            { legenda: 'Em IPs autorizados (opcional), informe de onde o seu sistema chama a API, um por linha. De outros endereços, o token não funciona.',
                acao: (h) => h.digitar('#token-ips', '200.150.10.5') },
            { legenda: 'Ligue Login integrado para o seu sistema gerar um link que entra no Omniflow sem digitar a senha.',
                acao: (h) => h.clicar('main button[aria-label="Login integrado"]', 900) },
            { legenda: 'Clique em Criar token.',
                acao: (h) => h.clicar('main button:has-text("Criar token")', 1500) },
            { legenda: 'Copie o token agora: por segurança ele não aparece de novo. Guarde-o no sistema que vai usar a API.', foto: true,
                acao: (h) => h.mostrar('main :text("Token criado")') },
            { legenda: 'Clique em Já copiei. O token fica na lista. Ajustar muda os IPs e o login integrado; o token pode ser revogado a qualquer momento.',
                acao: async (h) => { await h.clicar('main button:has-text("Já copiei")', 1200); await h.mostrar('main button:has-text("Ajustar")', 1200); } },
            { legenda: 'Como usar: o endereço base, o cabeçalho Authorization: Bearer e todas as rotas, com o que cada uma faz.', foto: true,
                acao: (h) => h.mostrar('main :text("Como usar")') },
            { legenda: 'Em Testar a API, cole um token para conferir os canais e enviar uma mensagem de teste sem programar nada.',
                acao: (h) => h.mostrar('main :text("Testar a API")') },
            { legenda: 'Ações e menus personalizados criam botões que abrem telas do seu sistema dentro do Omniflow. Clique em Nova ação.', foto: true,
                acao: async (h) => { await h.mostrar('main :text("Ações e menus personalizados")', 900); await h.clicar('main button:has-text("Nova ação")', 1200); } },
            { legenda: 'Dê o nome do botão e cole o endereço da tela do seu sistema.',
                acao: async (h) => { await h.digitar('#act-name', 'Pedidos do cliente'); await h.digitar('#act-url', 'http://127.0.0.1:8000/demo-sistema-pedidos.html'); } },
            { legenda: 'Onde aparece: na conversa (botão Ações) ou no menu lateral. Como abre: dentro do Omniflow ou em nova aba. Marque quem vê e salve.', foto: true,
                acao: async (h) => { await h.mostrar(dialogo(h).locator('button[aria-label="Como abre"]'), 1500); await h.clicar(dialogo(h).locator('button:has-text("Salvar")'), 1500); } },
            { legenda: 'O endereço recebe o omniflow_token, assinado com este segredo. Com ele, o seu sistema sabe quem clicou e de qual conversa.',
                acao: (h) => h.clicar('main button:has-text("Mostrar")', 1500) },
            { legenda: 'Veja o botão funcionando: abra uma conversa.',
                acao: async (h) => {
                    const id = require('child_process').execFileSync('php', ['artisan', 'tinker', '--execute', "echo DB::table('tickets')->join('contacts', 'contacts.id', '=', 'tickets.contact_id')->where('contacts.name', 'Henrique Duarte')->where('tickets.status', 'open')->value('tickets.id');"], { encoding: 'utf8' }).trim();
                    await h.ir(`/view-tickets?ticket=${id}`);
                } },
            { legenda: 'No topo da conversa, o raio Ações mostra os botões criados.',
                acao: (h) => h.clicar('button[aria-label="Ações"]', 1000) },
            { legenda: 'A tela do seu sistema abre ao lado da conversa, já sabendo quem é o cliente.', foto: true,
                acao: async (h) => { await h.clicar('[role=menuitem]:has-text("Pedidos do cliente")', 2500); } },
        ],
    },
    {
        video: 'integracoes/webhooks',
        login: 'admin',
        inicio: '/webhook-config',
        passos: [
            { legenda: 'Webhooks de saída avisam outro sistema (ERP, N8N, Make) na hora em que algo acontece no Omniflow.', foto: true,
                acao: (h) => h.mostrar('main :text("Como funciona")', 1500) },
            { legenda: 'Clique em Novo webhook.',
                acao: (h) => h.clicar('main button:has-text("Novo webhook")', 1200) },
            { legenda: 'Dê um nome e informe o endereço que vai receber os avisos.', foto: true,
                acao: async (h) => {
                    await h.digitar(dialogo(h).locator('input[placeholder="Ex.: ERP da loja"]'), 'ERP da loja');
                    await h.digitar(dialogo(h).locator('input[placeholder^="https://seu-sistema.com"]'), 'https://erp.bellamoda.com.br/webhooks/omniflow');
                } },
            { legenda: 'O token de assinatura já vem gerado. Com ele o seu sistema confere que o aviso veio mesmo do Omniflow.',
                acao: (h) => h.mostrar(dialogo(h).locator('button:has-text("Gerar")')) },
            { legenda: 'Marque os eventos: conversas, mensagens, contatos, cards do CRM e modelos de mensagem.', foto: true,
                acao: async (h) => {
                    await h.clicar(dialogo(h).locator('label:has-text("Card ganho")'), 700);
                    await h.clicar(dialogo(h).locator('label:has-text("Card mudou de etapa")'), 700);
                } },
            { legenda: 'Para receber só parte das conversas, marque os canais e as filas. Sem nenhum marcado, chegam todos.', foto: true,
                acao: async (h) => { await h.mostrar(dialogo(h).locator(':text("Só destas filas")'), 900); await h.clicar(dialogo(h).locator('label:has-text("Vendas")').last(), 900); } },
            { legenda: 'Clique em Salvar.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Salvar")'), 1500) },
            { legenda: 'Cada webhook mostra os eventos e o último envio. Testar manda um aviso de teste; o botão liga e desliga.', foto: true,
                acao: (h) => h.mostrar('main button:has-text("Testar")', 1500) },
            { legenda: 'Para conferir a origem, o seu sistema calcula a assinatura do corpo com o token e compara com o cabeçalho X-OmniFlow-Signature.',
                acao: (h) => h.mostrar('main :text("X-OmniFlow-Signature")', 1800) },
        ],
    },
    {
        video: 'integracoes/modelos-do-whatsapp',
        login: 'admin',
        inicio: '/whatsapp-templates',
        passos: [
            { legenda: 'Modelos (templates) são mensagens aprovadas pela Meta. Eles iniciam conversa fora da janela de 24 horas no WhatsApp oficial.', foto: true,
                acao: (h) => h.mostrar('main :text("O que são Templates")') },
            { legenda: 'Escolha o número do WhatsApp oficial.',
                acao: async (h) => { await h.clicar('main button[role=combobox]', 700); await opcao(h, 'WhatsApp oficial'); } },
            { legenda: 'Cada modelo mostra a situação (aprovado, pendente ou rejeitado), a categoria e o idioma. Sincronizar com Meta traz os modelos criados lá.', foto: true,
                acao: (h) => h.mostrar('main button:has-text("Sincronizar com Meta")') },
            { legenda: 'Clique em Criar Template.',
                acao: (h) => h.clicar('main button:has-text("Criar Template")', 1200) },
            { legenda: 'Nome em letras minúsculas e sem espaço, categoria (utilidade, marketing ou autenticação) e idioma.',
                acao: (h) => h.digitar(dialogo(h).locator('input[placeholder="ex: confirmacao_pedido"]'), 'retirada_pronta') },
            { legenda: 'Escreva o corpo. {{1}} e {{2}} são as variáveis preenchidas no envio.',
                acao: (h) => h.digitar(dialogo(h).locator('textarea').first(), 'Oi {{1}}! Seu pedido {{2}} está pronto para retirada na loja.') },
            { legenda: 'As abas Header e Botões adicionam imagem, título e botões. Preview mostra como o cliente vai ver.', foto: true,
                acao: (h) => h.clicar(dialogo(h).locator('[role=tab]:has-text("Preview")'), 1200) },
            { legenda: 'Criar e Enviar para Aprovação manda o modelo para a Meta. A resposta costuma sair em minutos.',
                acao: async (h) => { await h.mostrar(dialogo(h).locator('button:has-text("Criar e Enviar")')); await fechar(h); } },
            { legenda: 'Usar em Disparo leva o modelo aprovado direto para o Disparo em Massa.',
                acao: (h) => h.mostrar('main button:has-text("Usar em Disparo")') },
        ],
    },
    {
        video: 'integracoes/custos-do-whatsapp',
        login: 'admin',
        inicio: '/whatsapp-costs',
        passos: [
            { legenda: 'Custos do WhatsApp oficial: quanto a Meta cobra por número no mês, as respostas grátis que restam e o limite de gastos.', foto: true,
                acao: (h) => h.mostrar('main :text("Como a Meta cobra em 2026")') },
            { legenda: 'Respostas grátis no mês, mensagens cobradas, gasto estimado e o limite de gastos usado.',
                acao: (h) => h.mostrar('main :text("Respostas grátis no mês")') },
            { legenda: 'Por categoria: mensagens, cobradas, preço e valor estimado de atendimento, marketing, utilidade e autenticação.', foto: true,
                acao: (h) => h.mostrar('main :text("Por categoria")') },
            { legenda: 'Buscar custo real na Meta troca a estimativa pelo valor que a Meta informou.',
                acao: (h) => h.mostrar('main button:has-text("Buscar custo real na Meta")') },
            { legenda: 'Em Preços, limite e avisos, defina a moeda, o limite de gastos no mês e os preços de cada categoria.', foto: true,
                acao: (h) => h.mostrar('main :text("Preços, limite e avisos")') },
            { legenda: 'O sistema avisa em 80% e 100% do limite. Pode também pausar os disparos com modelo quando o limite for atingido.',
                acao: (h) => h.mostrar('main :text("Pausar disparos com modelo")') },
        ],
    },
    {
        video: 'integracoes/whatsapp-flows',
        login: 'admin',
        inicio: '/whatsapp-flows',
        passos: [
            { legenda: 'WhatsApp Flows são formulários que o cliente preenche dentro do WhatsApp: agendamento, cadastro, pesquisa e orçamento.', foto: true,
                acao: (h) => h.mostrar('main :text("Como funciona")') },
            { legenda: 'Cada Flow pertence a um número oficial. Rascunho pode ser editado e enviado para teste; publicado vai para os clientes.',
                acao: (h) => h.mostrar('main :text("Flows do número")') },
            { legenda: 'Clique em Novo Flow.',
                acao: (h) => h.clicar('main button:has-text("Novo Flow")', 1200) },
            { legenda: 'Dê o nome, o texto do botão na conversa e a mensagem que acompanha o botão. Escolha as categorias.',
                acao: async (h) => {
                    await h.digitar(dialogo(h).locator('input[placeholder="Agendamento de horário"]'), 'Orçamento de uniformes');
                    await h.clicar(dialogo(h).locator('label:has-text("Fale conosco"), :text-is("Fale conosco")').first(), 600);
                } },
            { legenda: 'Monte as telas com os campos: resposta curta, parágrafo, lista, escolha única, várias escolhas, data e aceite.', foto: true,
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Resposta curta")').last(), 900) },
            { legenda: 'Salvar na Meta cria o Flow e mostra os avisos de validação. Depois, publique.',
                acao: async (h) => { await h.mostrar(dialogo(h).locator('button:has-text("Salvar na Meta")')); await h.clicar(dialogo(h).locator('button:has-text("Fechar")'), 900); } },
            { legenda: 'Na lista: editar, atualizar com a Meta, publicar, duplicar, baixar as respostas em CSV e apagar.', foto: true,
                acao: (h) => h.mostrar('main tr:has-text("Agendar prova de roupa")') },
            { legenda: 'O ícone de megafone cria um modelo com o botão do Flow, para usar em disparos e fora da janela de 24 horas.',
                acao: (h) => h.esperar(1500) },
        ],
    },
    {
        video: 'integracoes/n8n',
        login: 'admin',
        inicio: '/n8n-integration',
        passos: [
            { legenda: 'Integração N8N: o sistema avisa o seu N8N a cada evento, e o N8N pode mandar ações de volta.', foto: true,
                acao: (h) => h.mostrar('main :text("Webhook do N8N")') },
            { legenda: 'Cole a URL do Webhook do N8N e, se usar, a chave de autenticação.',
                acao: async (h) => {
                    await h.digitar('main input[placeholder="https://seu-n8n.com/webhook/..."]', 'https://n8n.bellamoda.com.br/webhook/omniflow');
                    await h.digitar('main input[placeholder="Chave de autenticação"]', 'chave-secreta-123');
                } },
            { legenda: 'Escolha os gatilhos: novo ticket, nova mensagem, mudança de status, ticket fechado, avaliação recebida, fatura paga e outros.', foto: true,
                acao: (h) => h.mostrar('main :text("Triggers (Gatilhos)")') },
            { legenda: 'Em Canais Vinculados, escolha de quais canais os eventos saem.',
                acao: (h) => h.mostrar('main :text("Canais Vinculados")') },
            { legenda: 'Clique em Salvar Configuração. Testar Conexão manda um evento de teste para o N8N.',
                acao: (h) => h.clicar('main button:has-text("Salvar Configuração")', 1500) },
            { legenda: 'A aba Documentação explica como receber eventos, como enviar ações e traz exemplos de cada evento.', foto: true,
                acao: (h) => aba(h, 'Documentação') },
        ],
    },
    {
        video: 'integracoes/typebot',
        login: 'admin',
        inicio: '/typebot-integration',
        passos: [
            { legenda: 'Integração Typebot: um bot do Typebot atende nos canais escolhidos e pode aparecer no seu site.', foto: true,
                acao: (h) => h.mostrar('main :text("Conexão com Typebot")') },
            { legenda: 'Informe a URL do servidor Typebot, o ID do bot (slug) e, se precisar, o token da API.',
                acao: async (h) => {
                    await h.digitar('main input[placeholder="https://typebot.io ou https://seu-typebot.com"]', 'https://typebot.io');
                    await h.digitar('main input[placeholder="meu-chatbot-abc123"]', 'bella-moda-atendimento');
                } },
            { legenda: 'Clique em Salvar Configuração.',
                acao: (h) => h.clicar('main button:has-text("Salvar Configuração")', 1500) },
            { legenda: 'Canais: escolha em quais canais o Typebot responde.',
                acao: (h) => aba(h, 'Canais') },
            { legenda: 'Aparência: posição e cor do botão, texto de boas-vindas, abrir sozinho e esconder no celular.', foto: true,
                acao: (h) => aba(h, 'Aparência') },
            { legenda: 'Embed: o código para colar no seu site. Documentação traz o passo a passo.', foto: true,
                acao: (h) => aba(h, 'Embed') },
        ],
    },
    {
        video: 'integracoes/chat-do-site',
        login: 'admin',
        inicio: '/webchat-setup',
        passos: [
            { legenda: 'O chat do site coloca uma janela de conversa no seu site. As conversas chegam em Atendimentos como as do WhatsApp.', foto: true,
                acao: (h) => h.mostrar('main :text("Personalização")') },
            { legenda: 'Escreva a mensagem de boas-vindas e a mensagem para quando não houver atendentes.',
                acao: (h) => h.digitar('main textarea >> nth=0', 'Olá! Bem-vindo à Bella Moda. Como podemos ajudar?') },
            { legenda: 'Escolha a cor do tema, mostre o nome do atendente e ligue o formulário pré-chat para pedir nome, e-mail e WhatsApp.',
                acao: (h) => h.mostrar('main :text("Formulário Pré-Chat")') },
            { legenda: 'O preview ao lado mostra o chat como o cliente vai ver.', foto: true,
                acao: (h) => h.mostrar('main :text("Preview do Widget")') },
            { legenda: 'Clique em Salvar Configurações.',
                acao: (h) => h.clicar('main button:has-text("Salvar Configurações")', 1500) },
            { legenda: 'Copie o código de instalação e cole no HTML do seu site, antes de </body>. O chat aparece no canto da página.', foto: true,
                acao: (h) => h.mostrar('main :text("Código de Instalação")') },
            { legenda: 'Abrir Teste em Nova Janela mostra o chat real funcionando com as configurações atuais.',
                acao: (h) => h.mostrar('main button:has-text("Abrir Teste em Nova Janela")') },
        ],
    },
    {
        video: 'integracoes/central-de-ajuda-publica',
        login: 'admin',
        inicio: '/help-center',
        passos: [
            { legenda: 'A Central de ajuda é a página de perguntas frequentes que a sua empresa monta para os seus clientes.', foto: true,
                acao: (h) => h.mostrar('main :text("Página pública")') },
            { legenda: 'Clique em Novo artigo.',
                acao: (h) => h.clicar('main button:has-text("Novo artigo")', 1200) },
            { legenda: 'Escreva o título, a categoria e um resumo. O endereço do artigo é criado a partir do título.',
                acao: async (h) => {
                    await h.digitar(dialogo(h).locator('input[placeholder="Como acompanhar meu pedido?"]'), 'Como trocar um produto?');
                    await h.digitar(dialogo(h).locator('input[placeholder="Pedidos, Pagamentos, Conta..."]'), 'Pedidos');
                    await h.digitar(dialogo(h).locator('input[placeholder="Uma frase que aparece na lista"]'), 'Prazo e passo a passo para trocar uma peça.');
                } },
            { legenda: 'Escreva o texto do artigo. Visualizar mostra como fica. Deixe Publicado ligado e clique em Salvar.', foto: true,
                acao: async (h) => {
                    await h.digitar(dialogo(h).locator('textarea').last(), 'Você tem 30 dias para trocar. Leve a peça com a etiqueta e o comprovante a qualquer loja, ou fale com a gente pelo WhatsApp.');
                    await h.clicar(dialogo(h).locator('button:has-text("Salvar")'), 1500);
                } },
            { legenda: 'Ligue Central de ajuda pública ativa. Copie o link e divulgue no site, no WhatsApp e nas redes.', foto: true,
                acao: (h) => h.clicar('main button[role=switch]', 1200) },
        ],
    },
    {
        video: 'primeiros-passos/central-de-suporte',
        login: 'admin',
        inicio: '/support',
        passos: [
            { legenda: 'A Central de Suporte reúne os tutoriais do sistema, em texto e vídeo, e o chat com o suporte.', foto: true,
                acao: (h) => h.mostrar('main :text("Precisa de ajuda?")') },
            { legenda: 'Busque pelo que quer fazer, por exemplo "etiqueta".',
                acao: (h) => h.digitar('main input[placeholder^="Buscar nos tutoriais"]', 'etiqueta') },
            { legenda: 'Ou filtre por categoria. Cada pessoa só vê os tutoriais das telas a que tem acesso.',
                acao: async (h) => { await h.page.fill('main input[placeholder^="Buscar nos tutoriais"]', ''); await h.clicar('main button:has-text("Empresa (")', 1000); } },
            { legenda: 'Abra um tutorial: o vídeo tem legendas, e o texto traz o passo a passo com imagens.', foto: true,
                acao: (h) => h.clicar('main a:has-text("Dados da empresa e sua marca"), main button:has-text("Dados da empresa e sua marca")', 2000) },
            { legenda: 'Em qualquer tela, o botão ? (Ajuda desta tela), no alto, abre o tutorial daquela tela.',
                acao: (h) => h.mostrar('header button[aria-label="Ajuda desta tela"], header button[title="Ajuda desta tela"]') },
        ],
    },
    {
        video: 'empresa/revenda-meus-clientes',
        login: 'parceiro',
        inicio: '/partner/clients',
        passos: [
            { legenda: 'Meus clientes é a tela da revenda: a empresa parceira cria e cuida das empresas clientes dela.', foto: true,
                acao: (h) => h.mostrar('main :text("Meus clientes")') },
            { legenda: 'Em cada cliente: Entrar (configura a conta dele como administrador), Suspender, trocar o Plano e o ícone de paleta, que aplica a sua marca.',
                acao: (h) => h.mostrar('main button:has-text("Entrar")') },
            { legenda: 'Clique em Novo cliente.',
                acao: (h) => h.clicar('main button:has-text("Novo cliente")', 1200) },
            { legenda: 'Nome da empresa, administrador, e-mail, senha inicial, WhatsApp, plano e dias de teste grátis.', foto: true,
                acao: async (h) => {
                    await h.digitar(dialogo(h).locator('input').first(), 'Ótica Visão');
                    await h.digitar(dialogo(h).locator('input').nth(1), 'Sandra Melo');
                    await fechar(h);
                } },
            { legenda: 'Planos e preços: crie os seus planos e escolha como recebe (pelo seu gateway ou pela plataforma).', foto: true,
                acao: (h) => aba(h, 'Planos e preços') },
            { legenda: 'Faturas: as cobranças dos seus clientes.',
                acao: (h) => aba(h, 'Faturas') },
            { legenda: 'Carteira: o saldo usado para pagar a taxa da plataforma. Recarregar adiciona saldo; Extrato mostra o histórico.', foto: true,
                acao: (h) => aba(h, 'Carteira') },
        ],
    },
    {
        video: 'integracoes/clinica-sst',
        login: 'parceiro',
        inicio: '/clinica-sst?convite=CLIN-ICAD-EMO1',
        passos: [
            { legenda: 'Sua empresa é atendida por uma clínica de segurança do trabalho que usa o sistema? Em Clínica de SST você liga as duas contas.', foto: true,
                acao: (h) => h.mostrar(h.page.locator('main input[aria-label="Código do convite"]')) },
            { legenda: 'Cole o código do convite que a clínica mandou e clique em Ligar conta. Só administradores e gerentes ligam.',
                acao: (h) => h.clicar(h.page.getByRole('button', { name: 'Ligar conta' }), 2500) },
            { legenda: 'Pronto: exames vencidos, agenda, plano de ação e treinamentos aparecem aqui, sem outro login.', foto: true,
                acao: (h) => h.mostrar(h.page.locator('main [role=tablist]')) },
            { legenda: 'Em Documentos ficam os ASO, os programas e laudos emitidos e os arquivos que a clínica liberou.', foto: true,
                acao: (h) => h.clicar(h.page.getByRole('tab', { name: 'Documentos' }), 1200) },
            { legenda: 'Em Pedidos, peça o cadastro de setor, cargo ou funcionário e o agendamento de exame, até de quem ainda não foi cadastrado.', foto: true,
                acao: async (h) => {
                    await h.clicar(h.page.getByRole('tab', { name: 'Pedidos' }), 800);
                    await h.clicar(h.page.getByRole('combobox', { name: 'Tipo de pedido' }), 600);
                    await h.clicar(h.page.locator('[role=option]').filter({ hasText: 'Agendar exame' }).first(), 800);
                } },
            { legenda: 'Em Conversa, fale com a clínica. Para desligar as contas, use Desligar no alto da tela.', foto: true,
                acao: (h) => h.clicar(h.page.getByRole('tab', { name: 'Conversa' }), 1200) },
        ],
    },
];
