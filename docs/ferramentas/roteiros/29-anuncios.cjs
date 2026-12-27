/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Roteiro de anúncios: relatório por campanha e anúncio, contas do Meta Ads e do Google Ads e o selo
 * Origem na conversa, nos contatos e no card do CRM (veja docs/ferramentas/gravar-tutoriais.cjs).
 * Usa as contas, o investimento e as origens que o banco de demonstração cria.
 */
const dialogo = (h) => h.page.locator('[role=dialog]').last();
const opcao = (h, texto) => h.clicar(`[role=option]:has-text("${texto}")`, 900);
const card = (h, nome) => h.page.locator('main .cursor-grab').filter({ hasText: nome }).first();

module.exports = [
    {
        video: 'relatorios/anuncios-e-origem',
        login: 'admin',
        inicio: '/advanced-analytics?aba=anuncios',
        passos: [
            { legenda: 'Em Relatórios › Anúncios você vê de onde vieram as conversas e os cards do CRM, e quanto custou cada um.', foto: true,
                acao: (h) => h.mostrar('main :text("Investimento")', 1500) },
            { legenda: 'No alto: investimento, conversas de anúncio, custo por conversa, cards no CRM, custo por card (CPL) e retorno (ROAS).',
                acao: (h) => h.mostrar('main :text("Retorno (ROAS)")', 1500) },
            { legenda: 'Campanhas soma os anúncios de cada campanha. Vendas é o valor dos cards ganhos que vieram dela.',
                acao: (h) => h.mostrar('main :text("Soma dos anúncios de cada campanha")', 1800) },
            { legenda: 'Anúncios mostra cada anúncio com as conversas que ele abriu.', foto: true,
                acao: (h) => h.mostrar('main :text("Cada anúncio com as conversas que abriu")', 1800) },
            { legenda: 'Filtre por plataforma: Meta Ads, Google Ads ou outras origens.',
                acao: async (h) => { await h.clicar('main button[aria-label="Plataforma"]', 800); await opcao(h, 'Meta Ads'); await h.esperar(1200); } },
            { legenda: 'Volte para todas as plataformas.',
                acao: async (h) => { await h.clicar('main button[aria-label="Plataforma"]', 800); await opcao(h, 'Todas as plataformas'); } },
            { legenda: 'Em Contas de anúncio ficam as contas conectadas. O investimento é atualizado a cada 3 horas.', foto: true,
                acao: (h) => h.mostrar('main :text-is("Contas de anúncio")', 1800) },
            { legenda: 'Clique em Conectar conta.',
                acao: (h) => h.clicar('main button:has-text("Conectar conta")', 1200) },
            { legenda: 'No Meta Ads, informe o ID da conta de anúncios (act_...) e um token de acesso com permissão de leitura dos anúncios.', foto: true,
                acao: async (h) => { await h.digitar('#ad-name', 'Loja Centro'); await h.digitar('#ad-act', 'act_1234567890'); } },
            { legenda: 'No Google Ads, informe o ID do cliente, o token de desenvolvedor e os dados do OAuth (Client ID, Client secret e Refresh token).', foto: true,
                acao: async (h) => { await h.clicar(dialogo(h).locator('button[aria-label="Plataforma"]'), 800); await opcao(h, 'Google Ads'); await h.esperar(1500); } },
            { legenda: 'Os dados ficam guardados criptografados. Clique em Conectar para salvar. Aqui vamos cancelar.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Cancelar")'), 1200) },
            { legenda: 'A origem chega sozinha: anúncio clique para WhatsApp (Facebook e Instagram) e link com UTM no chat do site.',
                acao: (h) => h.ir('/contacts') },
            { legenda: 'Em Contatos, o selo mostra o primeiro anúncio de onde o cliente veio. Passe o mouse para ver campanha, conjunto e anúncio.', foto: true,
                acao: async (h) => { const selo = h.page.locator('main :text("Coleção de verão")').first(); await h.mostrar(selo, 900); await selo.hover(); await h.esperar(1800); } },
            { legenda: 'Na conversa, a origem fica nos dados do contato. Conversa nova do mesmo cliente, em até 30 dias, herda a origem.',
                acao: async (h) => {
                    const id = require('child_process').execFileSync('php', ['artisan', 'tinker', '--execute', "echo DB::table('tickets')->join('contacts', 'contacts.id', '=', 'tickets.contact_id')->where('contacts.name', 'Henrique Duarte')->whereNotNull('tickets.origin')->value('tickets.id');"], { encoding: 'utf8' }).trim();
                    await h.ir(`/view-tickets?ticket=${id}`);
                    await h.clicar('button[title="Dados do contato"]', 1500);
                } },
            { legenda: 'Passe o mouse no selo para ver a plataforma, a campanha, o conjunto e o anúncio.', foto: true,
                acao: async (h) => { const selo = h.page.locator('[role=dialog] :text-is("Origem") >> xpath=following-sibling::span').last(); await h.mostrar(selo, 900); await selo.hover(); await h.esperar(2000); } },
            { legenda: 'No CRM, o card também mostra a origem. O filtro de origem separa Meta Ads, Google Ads, outras origens e sem origem.',
                acao: (h) => h.ir('/crm') },
            { legenda: 'Filtre só os cards que vieram do Meta Ads.', foto: true,
                acao: async (h) => { await h.clicar('main button[aria-label="Filtrar por origem"]', 800); await opcao(h, 'Meta Ads'); await h.esperar(1500); } },
            { legenda: 'Para indicar a origem à mão (indicação, evento, campanha), edite o card.',
                acao: async (h) => {
                    await h.clicar('main button[aria-label="Filtrar por origem"]', 800); await opcao(h, 'Todas as origens');
                    await card(h, 'Gabriela Pires').hover(); await h.clicar(card(h, 'Gabriela Pires').locator('button:has(svg.lucide-pencil)'), 1500);
                } },
            { legenda: 'Em Origem, use Alterar ou Informar e escolha de onde veio, a campanha, o conjunto e o anúncio.', foto: true,
                acao: async (h) => { await h.mostrar(dialogo(h).locator('label:has-text("Origem")'), 900); await h.clicar(dialogo(h).locator('button:has-text("Alterar"), button:has-text("Informar")').first(), 1200); } },
            { legenda: 'Clique em Usar esta origem e salve o card. A venda ganha entra no retorno (ROAS) da campanha.',
                acao: async (h) => { await h.digitar('#origin-campaign', 'Indicação de cliente'); await h.clicar(dialogo(h).locator('button:has-text("Usar esta origem")'), 1200); } },
        ],
    },
];
