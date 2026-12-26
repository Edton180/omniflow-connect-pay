/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Roteiros de inteligência artificial: agentes de IA, assistente de configuração e chatbot
 * com provedores (veja docs/ferramentas/gravar-tutoriais.cjs).
 */
const dialogo = (h) => h.page.locator('[role=dialog]').last();
const campo = (h, rotulo) => dialogo(h).locator(`div:has(> label:text-is("${rotulo}"))`).last();
const opcao = async (h, alvo, valor) => { await h.clicar(alvo); await h.clicar(h.page.locator('[role=option]').filter({ hasText: valor }).first()); };
const habilidade = (h, nome) => dialogo(h).locator(`label:has-text("${nome}")`).first();

module.exports = [
    {
        video: 'ia/agentes-de-ia',
        login: 'admin',
        inicio: '/ai-agents',
        passos: [
            { legenda: 'Um agente de IA conversa com o cliente pelos canais, lê o histórico, usa a base de conhecimento e chama um atendente quando precisa.', foto: true,
                acao: (h) => h.mostrar('main button:has-text("Novo agente")') },
            { legenda: 'Clique em Novo agente.',
                acao: (h) => h.clicar('main button:has-text("Novo agente")', 1200) },
            { legenda: 'Dê um nome (é como o agente se apresenta) e escreva as instruções: o que a empresa faz, o que resolver e como falar.',
                acao: async (h) => {
                    await h.digitar(campo(h, 'Nome do agente').locator('input'), 'Bia');
                    await h.digitar(campo(h, 'Instruções (como atender)').locator('textarea'), 'Você atende a Bella Moda Atacado. Ajude com tamanhos, preços de atacado, pedido mínimo e prazo de entrega. Para fechar pedido, peça CNPJ e endereço.', 300);
                } },
            { legenda: 'Papel: Atendente responde; Supervisor lê a conversa e passa para o agente certo da equipe. Escolha também o tom e o tamanho da resposta.', foto: true,
                acao: async (h) => { await opcao(h, campo(h, 'Tom').locator('[role=combobox]'), 'Simpático'); await opcao(h, campo(h, 'Tamanho da resposta').locator('[role=combobox]'), 'Curta'); } },
            { legenda: 'A descrição diz o que este agente resolve. O supervisor usa esse texto para escolher quem atende.',
                acao: (h) => h.digitar(campo(h, 'Descrição (o que este agente resolve)').locator('textarea, input').first(), 'Vendas no atacado, tamanhos e prazos.') },
            { legenda: 'Quebrar textos longos manda a resposta em partes, como uma pessoa. Modo silencioso só sugere a resposta ao atendente.',
                acao: (h) => h.mostrar(dialogo(h).locator('label:text-is("Modo silencioso")')) },
            { legenda: 'Habilidades: marque o que o agente pode fazer além de responder. Ex.: pôr etiquetas e criar o card no CRM, escolhendo as etapas liberadas.',
                acao: async (h) => { await h.clicar(habilidade(h, 'Pôr e tirar etiquetas')); await h.clicar(habilidade(h, 'Criar e mover card no CRM')); await h.clicar(dialogo(h).locator('div:has(> label:has-text("Criar e mover card no CRM")) label:has-text("Novo")').first()); } },
            { legenda: 'Cada habilidade aceita um Quando usar. Chamar API e servidor MCP consultam sistemas da empresa, como a situação de um pedido.', foto: true,
                acao: (h) => h.mostrar(habilidade(h, 'Chamar API')) },
            { legenda: 'Follow-up manda uma mensagem quando o cliente some no meio da conversa, e pode concluir o atendimento depois.',
                acao: (h) => h.mostrar(dialogo(h).locator('label:text-is("Follow-up quando o cliente some")')) },
            { legenda: 'Escolha os canais onde ele responde (nenhum marcado = todos), a fila para onde a conversa vai ao passar para um atendente e o máximo de respostas.',
                acao: async (h) => { await h.clicar(dialogo(h).locator('label:has-text("WhatsApp Loja")').first()); await opcao(h, campo(h, 'Passar para a fila').locator('[role=combobox]'), 'Vendas'); } },
            { legenda: 'O cliente que escrever uma das palavras de atendente vai direto para uma pessoa, com a mensagem de passagem.', foto: true,
                acao: (h) => h.mostrar(campo(h, 'Palavras que chamam um atendente').locator('input')) },
            { legenda: 'Usar a base de conhecimento faz o agente responder com os textos e arquivos da empresa. Criatividade baixa deixa as respostas mais previsíveis.',
                acao: (h) => h.mostrar(dialogo(h).locator('label:text-is("Usar a base de conhecimento")')) },
            { legenda: 'Ao lado, Testar conversa: escreva como se fosse o cliente. Nada é enviado de verdade. O agente usa o provedor de IA cadastrado no Chatbot.',
                acao: (h) => h.mostrar(dialogo(h).locator('input[placeholder="Mensagem do cliente"]')) },
            { legenda: 'Clique em Salvar agente. A chave na lista liga e desliga o agente.', foto: true,
                acao: async (h) => { await h.clicar(dialogo(h).locator('button:has-text("Salvar agente")'), 1500); await h.mostrar('main :text("Bia")'); } },
            { legenda: 'Histórico da IA mostra o que os agentes responderam, as habilidades usadas e as passagens para atendente.',
                acao: async (h) => { await h.clicar('main button:has-text("Histórico da IA")', 1500); await h.esperar(1200); await h.tecla('Escape'); } },
        ],
    },
    {
        video: 'ia/assistente-de-configuracao',
        login: 'admin',
        inicio: '/ai-setup',
        passos: [
            { legenda: 'O assistente de configuração monta o sistema a partir de um pedido em português. A IA prepara um plano e você confere antes de aplicar.', foto: true,
                acao: (h) => h.mostrar('main h1, main :text("Assistente de configuração")') },
            { legenda: 'Ele usa a chave de IA da própria empresa, cadastrada em Chatbot › Provedores de IA. Sem chave, a tela avisa, como aqui.',
                acao: (h) => h.mostrar('main :text("Nenhuma chave de IA")') },
            { legenda: 'Ele cria filas, etapas e negócios do CRM, respostas rápidas, base de conhecimento, intenções, agentes de IA, campos, contatos, produtos e tarefas.',
                acao: (h) => h.mostrar('main :text("Ele cria filas")') },
            { legenda: 'Escreva o seu pedido ou clique num dos exemplos. Depois, clique em enviar.', foto: true,
                acao: (h) => h.digitar('main textarea', 'Crie as filas Vendas e Trocas, as etapas Novo pedido, Separação e Enviado no CRM e a resposta rápida /pix com a nossa chave.') },
            { legenda: 'A resposta traz o plano: cada ação com uma caixa de marcar. Desmarque o que não quiser e clique em Aplicar.',
                acao: (h) => h.mostrar('main textarea ~ button, main button:has(svg.lucide-send)') },
            { legenda: 'Nada é apagado: o assistente só cria e ajusta. O que já existe é pulado, e cada aplicação fica nos Logs de auditoria.',
                acao: (h) => h.esperar(1500) },
            { legenda: 'Também responde dúvidas e encontra contatos e negócios. Atalho: Ctrl+K e digite "assistente".',
                acao: (h) => h.mostrar('main button:has-text("Encontre o contato")') },
        ],
    },
    {
        video: 'ia/chatbot-e-provedores',
        login: 'admin',
        inicio: '/chatbot-settings',
        passos: [
            { legenda: 'Chatbot reúne a IA da empresa: provedores, intenções, sugestões para o atendente e base de conhecimento. Comece pelos provedores.',
                acao: (h) => h.clicar('[role=tab]:has-text("Provedores de IA")', 1200) },
            { legenda: 'Cole a chave (API Key) de um provedor: OpenAI, Gemini, Grok, Claude, DeepSeek, Mistral, Cohere ou Groq. Ligue Ativar, clique em Testar e Salvar.', foto: true,
                acao: (h) => h.mostrar('main :text("Google Gemini")') },
            { legenda: 'Se o provedor principal falhar, o sistema tenta os outros com chave ativa. Todas as funções de IA usam essas chaves.',
                acao: (h) => h.rolar(400) },
            { legenda: 'Em Configurações, ligue o chatbot, escolha a confiança mínima, os canais, o provedor e as mensagens de boas-vindas, quando não entender e de transferência.', foto: true,
                acao: async (h) => { await h.rolar(-800, 400); await h.clicar('[role=tab]:has-text("Configurações")', 1200); } },
            { legenda: 'Intenções dizem o que fazer com cada assunto: responder com um texto ou transferir. Importar Templates traz intenções prontas.',
                acao: async (h) => { await h.clicar('[role=tab]:has-text("Intenções")', 1000); await h.clicar('main button:has-text("Importar Templates")', 1200); } },
            { legenda: 'Marque as que servem e clique em Importar. Depois edite os exemplos de frase e a resposta de cada uma.', foto: true,
                acao: async (h) => {
                    await h.clicar(dialogo(h).locator('label:has-text("Saudação")').first(), 500);
                    await h.clicar(dialogo(h).locator('label:has-text("Horário de Funcionamento")').first(), 500);
                    await h.clicar(dialogo(h).locator('label:has-text("Falar com Atendente")').first(), 500);
                    await h.clicar(dialogo(h).locator('button:has-text("Importar (")'), 1500);
                } },
            { legenda: 'Assistente de Mensagens dá sugestões de resposta ao atendente, melhora o texto, resume a conversa e traduz.',
                acao: (h) => h.clicar('[role=tab]:has-text("Assistente de Mensagens")', 1200) },
            { legenda: 'Base de Conhecimento: o que a IA usa para responder. Adicione perguntas e respostas, documentos e instruções, ou envie arquivos.',
                acao: async (h) => { await h.clicar('[role=tab]:has-text("Base de Conhecimento")', 1000); await h.clicar('main button:has-text("Adicionar")', 1000); } },
            { legenda: 'Exemplo: pergunta frequente com a resposta, categoria e etiquetas. A categoria permite separar o que cada agente usa.',
                acao: async (h) => {
                    await h.digitar(dialogo(h).locator('input[placeholder^="Ex: Vendas"]'), 'Vendas');
                    await h.digitar(dialogo(h).locator('[placeholder="Qual é a pergunta frequente?"]'), 'Qual é o pedido mínimo no atacado?');
                    await h.digitar(dialogo(h).locator('[placeholder="Qual é a resposta para essa pergunta?"]'), 'O pedido mínimo é de 10 peças, podendo misturar modelos e tamanhos.');
                } },
            { legenda: 'Clique em Adicionar. Quanto mais completa a base, melhores as respostas dos agentes e do chatbot.', foto: true,
                acao: async (h) => { await h.clicar(dialogo(h).locator('button:text-is("Adicionar")'), 1500); await h.mostrar('main :text("pedido mínimo")'); } },
        ],
    },
];
