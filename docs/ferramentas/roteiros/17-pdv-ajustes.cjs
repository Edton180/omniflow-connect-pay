/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Roteiros do PDV: avisos automáticos por situação do pedido e tabelas de preço
 * (veja docs/ferramentas/gravar-tutoriais.cjs). O banco de demonstração já abre o caixa da Loja Matriz.
 */
const dialogo = (h) => h.page.locator('[role=dialog]').last();
const venda = (h) => h.page.locator('[role=dialog]').first();
const opcao = async (h, campo, valor) => { await h.clicar(campo); await h.clicar(h.page.locator('[role=option]').filter({ hasText: valor }).first()); };
const configuracoes = async (h) => { await h.clicar('main button[aria-haspopup=menu]:has-text("Configurar")'); await h.clicar('[role=menuitem]:has-text("Configurações do caixa")', 1500); };

module.exports = [
    {
        video: 'vendas/pdv-avisos-por-situacao',
        login: 'admin',
        inicio: '/service-orders',
        passos: [
            { legenda: 'A ordem de serviço passa por Aberta, Em andamento, Aguardando peças, Pronta e Entregue. O cliente pode ser avisado sozinho a cada mudança.',
                acao: (h) => configuracoes(h) },
            { legenda: 'Em Configurar › Configurações do caixa, desça até Avisos de cada situação do pedido.', foto: true,
                acao: (h) => h.mostrar(dialogo(h).locator(':text("Avisos de cada situação do pedido")')) },
            { legenda: 'Ligue a chave das situações que devem avisar o cliente no WhatsApp, como Pronta.',
                acao: (h) => h.clicar(dialogo(h).locator('[aria-label="Avisar sozinho: Pronta"]'), 900) },
            { legenda: 'Escreva a mensagem. Use {nome}, {numero}, {equipamento}, {valor} e {situacao}. Vazia, vale a mensagem padrão.', foto: true,
                acao: (h) => h.digitar(dialogo(h).locator('textarea[placeholder="Mensagem padrão"]').first(), 'Oi {nome}! Seu {equipamento} ficou pronto. Valor: {valor}. Pode buscar das 8h às 18h.') },
            { legenda: 'Ligue também Entregue, se quiser agradecer na entrega.',
                acao: (h) => h.clicar(dialogo(h).locator('[aria-label="Avisar sozinho: Entregue"]'), 900) },
            { legenda: 'Clique em Salvar. Quando alguém mudar a situação da OS, o cliente recebe a mensagem pela conversa mais recente.',
                acao: (h) => h.clicar(dialogo(h).locator('button:text-is("Salvar")'), 1800) },
            { legenda: 'A mudança de situação também gera o evento order.status_changed para webhooks e n8n.',
                acao: (h) => h.esperar(1200) },
        ],
    },
    {
        video: 'vendas/pdv-tabelas-de-preco',
        login: 'admin',
        inicio: '/service-orders',
        passos: [
            { legenda: 'Tabela de preço dá um preço diferente para um grupo de clientes, como revenda ou atacado. Abra Configurar › Configurações do caixa.',
                acao: (h) => configuracoes(h) },
            { legenda: 'Em Tabelas de preço, clique em Abrir tabelas de preço.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Abrir tabelas de preço")'), 1500) },
            { legenda: 'Clique em Nova tabela.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Nova tabela")'), 1200) },
            { legenda: 'Dê um nome e o ajuste no preço para todos os produtos: -10 deixa tudo 10% mais barato.', foto: true,
                acao: async (h) => { await h.digitar('#pt-name', 'Revenda'); await h.digitar('#pt-adj', '-10'); } },
            { legenda: 'Preço próprio por produto: busque o produto e digite o preço dele nesta tabela.',
                acao: async (h) => {
                    await h.digitar(dialogo(h).locator('input[placeholder^="Buscar produto"]'), 'vestido', 1200);
                    await h.clicar(dialogo(h).locator('button:has-text("Vestido")').first(), 900);
                    await h.digitar(dialogo(h).locator('input[aria-label^="Preço de"]').first(), '149.90');
                } },
            { legenda: 'Em Clientes desta tabela, adicione quem paga esse preço. Cada cliente fica numa tabela só.', foto: true,
                acao: async (h) => {
                    await h.digitar(dialogo(h).locator('input[placeholder^="Buscar cliente"]'), 'camila', 1200);
                    await h.clicar(dialogo(h).locator('button:has-text("Camila Rocha")').first(), 900);
                } },
            { legenda: 'Clique em Salvar tabela. Desligar Tabela ligada para de usar sem apagar.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Salvar tabela")'), 1800) },
            { legenda: 'No caixa, escolha o cliente da tabela.',
                acao: async (h) => {
                    for (let i = 0; i < 3 && await h.page.locator('[role=dialog]').count(); i++) await h.clicar(dialogo(h).locator('button:has(svg.lucide-x)').last(), 800);
                    await h.clicar('main button:has-text("Nova venda")', 1200);
                    await h.clicar(venda(h).locator('[role=tab]:has-text("Cliente")'));
                    await opcao(h, venda(h).locator('[role=combobox]').first(), 'Camila Rocha');
                } },
            { legenda: 'A etiqueta Tabela: Revenda aparece e os produtos entram com o preço da tabela. Promoção mais barata ainda vale.', foto: true,
                acao: async (h) => {
                    await h.clicar(venda(h).locator('[role=tab]:has-text("Produto")'));
                    for (const p of ['vestido', 'saia']) { await h.digitar(venda(h).locator('input[placeholder^="Pesquise"]'), p, 900); await h.tecla('Enter', 800); await h.tecla('Enter', 900); }
                } },
            { legenda: 'Comissão por produto: em Produtos › editar › Financeiro, a comissão do produto vale no lugar da comissão do vendedor.',
                acao: (h) => h.esperar(1500) },
        ],
    },
];
