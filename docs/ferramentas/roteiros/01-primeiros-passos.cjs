/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Roteiros de Primeiros passos (veja docs/ferramentas/gravar-tutoriais.cjs).
 */
const dialogo = (h) => h.page.locator('[role=dialog]').last();

module.exports = [
    {
        video: 'primeiros-passos/conhecendo-o-sistema',
        login: 'admin',
        inicio: '/dashboard',
        passos: [
            { legenda: 'Depois de entrar, você chega ao Painel: o resumo do dia com atendimentos, mensagens, tempo de resposta e canais.', foto: true,
                acao: (h) => h.mostrar('main') },
            { legenda: 'Os cartões e gráficos mostram mensagens da semana, atendimentos por canal e por fila. Atualizar recarrega os números.',
                acao: (h) => h.mostrar('main button:has-text("Atualizar")') },
            { legenda: 'Ações Rápidas levam direto às telas mais usadas.',
                acao: async (h) => { await h.rolar(900); await h.mostrar('main :text("Ações Rápidas")'); await h.rolar(-2000, 400); } },
            { legenda: 'À esquerda fica o menu, separado em grupos por assunto: Atendimento, Campanhas, Automação e IA, Vendas e CRM, Relatórios, Administração e Integrações.', foto: true,
                acao: (h) => h.mostrar('aside nav, aside') },
            { legenda: 'A setinha do grupo recolhe ou abre os itens dele.',
                acao: async (h) => { const g = h.page.locator('aside button[aria-expanded]').nth(1); await h.clicar(g); await h.clicar(g); } },
            { legenda: 'Passe o mouse num item e clique na estrela para fixá-lo no topo do menu.',
                acao: async (h) => { await h.mostrar('aside a[href="/contacts"]'); await h.esperar(600); } },
            { legenda: 'A seta no alto do menu recolhe a barra para ganhar espaço; clique de novo para abrir.',
                acao: async (h) => { const b = h.page.locator('aside button').first(); await h.clicar(b); await h.clicar(h.page.locator('aside button').first()); } },
            { legenda: 'Buscar telas e ações (Ctrl + K) leva a qualquer tela digitando o nome.', foto: true,
                acao: async (h) => { await h.clicar('header button[aria-label="Buscar telas e ações"]'); await h.page.keyboard.type('contatos', { delay: 70 }); await h.esperar(900); } },
            { legenda: 'Enter abre a tela escolhida; Esc fecha a busca.',
                acao: (h) => h.tecla('Escape') },
            { legenda: 'Nova conversa começa um atendimento de qualquer lugar.',
                acao: (h) => h.mostrar('header button:has-text("Nova conversa")') },
            { legenda: 'O sino mostra os avisos: atendimentos aguardando, suas tarefas atrasadas e aniversários da equipe.', foto: true,
                acao: (h) => h.clicar('header button[aria-label^="Avisos"]') },
            { legenda: 'O ponto de interrogação abre a ajuda da tela em que você está, com o tutorial em texto e vídeo.',
                acao: async (h) => { await h.tecla('Escape'); await h.clicar('header button[aria-label="Ajuda desta tela"]', 1500); } },
            { legenda: 'Feche a ajuda no X. Ver todos os tutoriais leva à Central de Suporte.',
                acao: (h) => h.tecla('Escape') },
            { legenda: 'A lua abre o tema: Modo Escuro (ou Claro) e os efeitos visuais dos temas de datas especiais.',
                acao: async (h) => { await h.clicar('header button[aria-label="Tema e efeitos"]'); await h.clicar('[role=menuitem]:has-text("Modo Escuro")', 1500); } },
            { legenda: 'O tema escuro descansa a vista à noite. Para voltar, escolha Modo Claro.',
                acao: async (h) => { await h.clicar('header button[aria-label="Tema e efeitos"]'); await h.clicar('[role=menuitem]:has-text("Modo Claro")', 1200); } },
            { legenda: 'No seu nome: Pausar (deixa de receber atendimentos novos), Meu perfil e Sair. A bolinha verde indica online.', foto: true,
                acao: (h) => h.clicar('header button[aria-label="Minha conta"]') },
            { legenda: 'No pé do menu: idioma do sistema e atalhos de teclado.',
                acao: async (h) => { await h.tecla('Escape'); await h.clicar('aside button:has-text("Atalhos")'); } },
            { legenda: 'Atalhos: G e depois D vai ao Painel, G e T aos Atendimentos, G e C aos Contatos, / vai para a busca da tela e ? mostra esta lista.', foto: true,
                acao: (h) => h.mostrar(dialogo(h)) },
            { legenda: 'Pronto: agora você conhece a estrutura do sistema.',
                acao: (h) => h.tecla('Escape') },
        ],
    },
    {
        video: 'primeiros-passos/meu-perfil',
        login: 'agente',
        inicio: '/dashboard',
        // A atendente passa a trabalhar também na Loja do Centro, para o menu da conta mostrar Trocar de empresa
        preparar: async (h) => {
            require('child_process').execFileSync('php', ['artisan', 'tinker', '--execute', "DB::table('user_roles')->insert(['id' => (string) Str::uuid(), 'user_id' => DB::table('users')->where('email', 'atendente@demo.omniflow')->value('id'), 'tenant_id' => DB::table('tenants')->where('name', 'Loja do Centro')->value('id'), 'role' => 'agent', 'created_at' => now()]);"], { stdio: 'pipe' });
            await h.ir('/dashboard');
        },
        passos: [
            { legenda: 'Clique no seu nome, no canto de cima, e em Meu perfil.',
                acao: async (h) => { await h.clicar('header button[aria-label="Minha conta"]'); await h.clicar('[role=menuitem]:has-text("Meu perfil")', 1500); } },
            { legenda: 'Em Informações Pessoais: foto, nome, telefone e aniversário. O aniversário aparece nos avisos da equipe.', foto: true,
                acao: (h) => h.mostrar('main :text("Informações Pessoais") >> xpath=ancestor::div[contains(@class,"rounded")][1]') },
            { legenda: 'Upload Foto troca a sua foto. Altere o telefone e clique em Salvar Informações.',
                acao: async (h) => { await h.mostrar('main button:has-text("Upload Foto"), main label:has-text("Upload Foto")'); await h.digitar('#phone', '5511955554444'); await h.clicar('main button:has-text("Salvar Informações")', 1200); } },
            { legenda: 'Para trocar o e-mail de acesso, digite o novo e-mail e a senha atual, e clique em Atualizar Email.', foto: true,
                acao: async (h) => { await h.rolar(500); await h.mostrar('main button:has-text("Atualizar Email")'); } },
            { legenda: 'Alterar Senha: senha atual, a nova e a confirmação. Use pelo menos 8 caracteres, misturando letras e números.',
                acao: async (h) => { await h.rolar(500); await h.mostrar('main :text("Alterar Senha") >> xpath=ancestor::div[contains(@class,"rounded")][1]'); } },
            { legenda: 'Verificação em duas etapas: além da senha, pede um código do aplicativo autenticador do celular. Recomendado para todos.', foto: true,
                acao: async (h) => { await h.rolar(600); await h.clicar('main button:has-text("Ligar a verificação em duas etapas")', 1000); } },
            { legenda: 'Para começar, confirme a sua senha atual e clique em Continuar.',
                acao: async (h) => { await h.digitar('main input[type=password] >> nth=-1', 'demo12345'); await h.clicar('main button:has-text("Continuar")', 2000); } },
            { legenda: 'Leia o QR Code com o aplicativo autenticador (Google Authenticator, Microsoft Authenticator ou outro). Sem câmera, digite a chave mostrada embaixo.', foto: true,
                acao: async (h) => { await h.rolar(250); await h.mostrar('main :text("No aplicativo autenticador")'); } },
            { legenda: 'Digite o código de 6 números que aparece no aplicativo e confirme. A partir daí, o login pede o código depois da senha.',
                acao: async (h) => { await h.rolar(300); await h.mostrar('main :text("Digite o código de 6")'); } },
            { legenda: 'Meus dados: baixe tudo o que o sistema guarda sobre você, ou peça a exclusão da conta (LGPD).',
                acao: async (h) => { await h.tecla('Escape'); await h.rolar(900); await h.mostrar('main button:has-text("Baixar meus dados")'); } },
            { legenda: 'No menu da conta ficam também Sugerir melhoria e, para quem trabalha em mais de uma empresa, Trocar de empresa.', foto: true,
                acao: async (h) => { await h.clicar('header button[aria-label="Minha conta"]', 1200); await h.mostrar('[role=menu] :text("Trocar de empresa")', 1500); } },
            { legenda: 'Clique numa empresa da lista para abrir o painel dela. A empresa atual aparece marcada.',
                acao: (h) => h.mostrar('[role=menuitem]:has-text("Loja do Centro")', 1500) },
            { legenda: 'Clique em Sugerir melhoria para mandar uma ideia, um problema ou um elogio à equipe do sistema.',
                acao: (h) => h.clicar('[role=menuitem]:has-text("Sugerir melhoria")', 1200) },
            { legenda: 'Escolha o tipo, escreva e clique em Enviar. A tela em que você está vai junto.', foto: true,
                acao: async (h) => { await h.clicar(dialogo(h).locator('[role=radio]:has-text("Ideia de melhoria")'), 600); await h.digitar('#suggest-msg', 'Queria ver o aniversário do cliente no painel da conversa.'); } },
            { legenda: 'Em Minhas sugestões você acompanha a situação e a resposta da equipe.', foto: true,
                acao: async (h) => {
                    await h.clicar(dialogo(h).locator('button:has-text("Enviar")'), 1500);
                    if (!(await h.page.locator('[role=dialog] [role=tab]:has-text("Minhas sugestões")').isVisible())) {
                        await h.clicar('header button[aria-label="Minha conta"]', 900); await h.clicar('[role=menuitem]:has-text("Sugerir melhoria")', 1200);
                    }
                    await h.clicar(dialogo(h).locator('[role=tab]:has-text("Minhas sugestões")'), 1500);
                } },
        ],
    },
];
