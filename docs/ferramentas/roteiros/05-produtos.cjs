/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Roteiros de Produtos e estoque (veja docs/ferramentas/gravar-tutoriais.cjs).
 */
const path = require('path');
const dialogo = (h) => h.page.locator('[role=dialog]').last();
const opcao = async (h, campo, valor) => { await h.clicar(campo); await h.clicar(h.page.locator('[role=option]').filter({ hasText: valor }).first()); };
const aba = (h, nome) => h.clicar(`main [role=tab]:has-text("${nome}")`, 1000);
const cartao = (h, nome) => h.page.locator('main div').filter({ has: h.page.getByText(nome, { exact: true }) }).filter({ has: h.page.locator('button:has-text("Ajustar")') }).last();
const XML = path.join(__dirname, 'amostras', 'nfe-compra-exemplo.xml');

module.exports = [
    {
        video: 'vendas/produtos-cadastro',
        login: 'admin',
        inicio: '/products',
        passos: [
            { legenda: 'Em Vendas e CRM › Produtos fica o catálogo: cada cartão mostra preço, estoque e situação.', foto: true,
                acao: (h) => h.mostrar('aside a[href="/products"]') },
            { legenda: 'Busque pelo nome ou filtre por categoria.',
                acao: async (h) => { await h.digitar('main input[placeholder^="Buscar produto"]', 'vestido'); await h.digitar('main input[placeholder^="Buscar produto"]', ''); } },
            { legenda: 'Clique em Novo Produto.',
                acao: (h) => h.clicar('main button:has-text("Novo Produto")', 1000) },
            { legenda: 'Identificação: nome, SKU, código interno, código de barras, categoria, tipo, imagem e descrição.', foto: true,
                acao: async (h) => { await h.digitar(dialogo(h).locator('input').first(), 'Cardigan de tricô'); await h.digitar(dialogo(h).locator(':text("SKU") >> xpath=following::input[1]'), 'BM-2001'); await h.digitar(dialogo(h).locator(':text("Categoria") >> xpath=following::input[1]'), 'Blusas'); } },
            { legenda: 'As chaves marcam o produto como favorito no PDV, se vai para a cozinha e se aparece no cardápio digital.',
                acao: (h) => h.mostrar(dialogo(h).locator(':text("Favorito")')) },
            { legenda: 'Estoque: saldo inicial, estoque mínimo (para o aviso de reposição), localização e lote.',
                acao: async (h) => { await h.clicar(dialogo(h).locator('[role=tab]:has-text("Estoque")')); await h.digitar(dialogo(h).locator(':text("Saldo inicial") >> xpath=following::input[1]'), '15'); await h.digitar(dialogo(h).locator(':text("Estoque Mínimo") >> xpath=following::input[1]'), '4'); } },
            { legenda: 'Fiscal: classificação tributária, NCM, CFOP, CST, CEST e origem, usados na nota fiscal.', foto: true,
                acao: (h) => h.clicar(dialogo(h).locator('[role=tab]:has-text("Fiscal")')) },
            { legenda: 'Financeiro: custo e preço de venda (a margem é calculada), preço de oferta com datas, atacado e leve X pague Y.',
                acao: async (h) => { await h.clicar(dialogo(h).locator('[role=tab]:has-text("Financeiro")')); await h.digitar(dialogo(h).locator(':text("Preço de Custo") >> xpath=following::input[1]'), '55'); await h.digitar(dialogo(h).locator(':text("Preço Unitário") >> xpath=following::input[1]'), '139.9'); } },
            { legenda: 'Clique em Criar Produto.', foto: true,
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Criar Produto")'), 1500) },
            { legenda: 'Os três pontinhos do cartão abrem etiquetas, kit, variações e reservas do produto.',
                acao: (h) => h.clicar(cartao(h, 'Cardigan de tricô').locator('button[title="Mais opções"]')) },
            { legenda: 'Variações cria tamanhos e cores, cada um com código, preço e estoque próprios.',
                acao: (h) => h.clicar('[role=menuitem]:has-text("Variações")', 1000) },
            { legenda: 'Dê o nome da característica (Tamanho, Cor) e as opções separadas por vírgula. Criar variações gera cada combinação.', foto: true,
                acao: async (h) => { await h.digitar(dialogo(h).locator('input').first(), 'Tamanho'); await h.digitar(dialogo(h).locator('input[placeholder^="Ex.: P"]').first(), 'P, M, G'); } },
            { legenda: 'Feche sem criar. Transformar em kit junta vários produtos num só: a venda do kit baixa cada componente.',
                acao: (h) => h.tecla('Escape') },
            { legenda: 'Exportar baixa o catálogo em planilha.',
                acao: (h) => h.mostrar('main button:has-text("Exportar")') },
        ],
    },
    {
        video: 'vendas/estoque-ajuste-inventario-e-etiquetas',
        login: 'admin',
        inicio: '/products',
        passos: [
            { legenda: 'O saldo não se edita no cadastro: use Ajustar, para o histórico explicar cada número.',
                acao: (h) => h.clicar(cartao(h, 'Saia plissada').locator('button:has-text("Ajustar")'), 1000) },
            { legenda: 'Escolha o movimento (entrada, saída ou acerto), a quantidade, a loja, o lote e o motivo.', foto: true,
                acao: async (h) => { await h.digitar(dialogo(h).locator(':text("Quantidade") >> xpath=following::input[1]'), '5'); await h.digitar(dialogo(h).locator(':text("Motivo") >> xpath=following::input[1]'), 'Reposição da vitrine'); } },
            { legenda: 'Salvar grava. Embaixo fica o histórico de movimentações do produto.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Salvar")'), 1500) },
            { legenda: 'Inventário acerta vários produtos de uma vez, depois de contar a prateleira.',
                acao: (h) => h.clicar('main button:has-text("Inventário")', 1000) },
            { legenda: 'Escolha onde foi contado e busque o produto.',
                acao: (h) => h.digitar(dialogo(h).locator(':text("Buscar (nome") >> xpath=following::input[1]'), 'blusa') },
            { legenda: 'Digite a quantidade contada. A diferença aparece em unidades e em reais. Acertar estoque grava tudo.', foto: true,
                acao: (h) => h.esperar(1500) },
            { legenda: 'Feche sem acertar.',
                acao: (h) => h.tecla('Escape') },
            { legenda: 'Etiquetas imprime nome, preço e código de barras em rolo térmico ou folha A4.',
                acao: (h) => h.clicar('main button:has-text("Etiquetas")', 1000) },
            { legenda: 'Busque o produto e diga quantas etiquetas quer. O leitor do PDV lê o código impresso.', foto: true,
                acao: async (h) => { await h.digitar(dialogo(h).locator('input[placeholder^="Buscar"]'), 'vestido'); await h.digitar(dialogo(h).locator('tbody input').first(), '3'); } },
            { legenda: 'Imprimir abre a impressão. Feche a janela.',
                acao: async (h) => { await h.mostrar(dialogo(h).locator('button:has-text("Imprimir")')); await h.tecla('Escape'); } },
        ],
    },
    {
        video: 'vendas/entrada-de-nota-xml',
        login: 'admin',
        inicio: '/products',
        passos: [
            { legenda: 'Chegou mercadoria com nota? Entrada de nota (XML) lança tudo no estoque de uma vez.',
                acao: (h) => h.clicar('main button:has-text("Entrada de nota")', 1000) },
            { legenda: 'Envie o arquivo XML da NF-e que o fornecedor mandou.', foto: true,
                acao: async (h) => { await h.mostrar(dialogo(h).locator('input[type=file]')); await dialogo(h).locator('input[type=file]').setInputFiles(XML); await h.esperar(1200); } },
            { legenda: 'O sistema liga cada item ao produto cadastrado pelo código de barras ou pelo código do fornecedor.', foto: true,
                acao: (h) => h.mostrar(dialogo(h).locator('tbody tr').first()) },
            { legenda: 'Item novo vira produto novo, ou escolha o produto certo na lista.',
                acao: (h) => h.mostrar(dialogo(h).locator('tbody tr').nth(1)) },
            { legenda: 'Novo preço de venda é opcional. Em branco, o preço fica como está.',
                acao: (h) => h.digitar(dialogo(h).locator('tbody tr').nth(1).locator('input').last(), '159.90') },
            { legenda: 'Clique em Dar entrada no estoque. O custo médio é recalculado e a mesma nota não entra duas vezes.', foto: true,
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Dar entrada")'), 1800) },
        ],
    },
    {
        video: 'vendas/lojas-e-transferencia',
        login: 'admin',
        inicio: '/products',
        passos: [
            { legenda: 'Na aba Lojas você cadastra as lojas da empresa. Cada uma tem estoque e caixa próprios.', foto: true,
                acao: (h) => aba(h, 'Lojas') },
            { legenda: 'Nova Loja: dê o nome e confirme.',
                acao: async (h) => { await h.clicar('main button:has-text("Nova Loja")'); await h.digitar(dialogo(h).locator('input'), 'Loja Shopping'); await h.clicar(dialogo(h).locator('button:has-text("Criar loja")'), 1500); } },
            { legenda: 'Editar muda o nome; a lixeira exclui a loja.', foto: true,
                acao: (h) => h.mostrar('main button:has-text("Editar") >> nth=0') },
            { legenda: 'Estoque por Loja mostra o saldo de cada produto em cada loja.',
                acao: (h) => aba(h, 'Estoque por Loja') },
            { legenda: 'Transferir entre Lojas move mercadoria de uma loja para outra.',
                acao: (h) => h.clicar('main button:has-text("Transferir")', 1000) },
            { legenda: 'Escolha o produto, a loja de origem, a de destino e a quantidade, e clique em Transferir.', foto: true,
                acao: async (h) => { await opcao(h, dialogo(h).locator('[role=combobox]').nth(0), 'Vestido midi azul'); await opcao(h, dialogo(h).locator('[role=combobox]').nth(1), 'Loja Matriz'); await opcao(h, dialogo(h).locator('[role=combobox]').nth(2), 'Loja Shopping'); await h.digitar(dialogo(h).locator('input').last(), '5'); } },
            { legenda: 'O saldo das duas lojas muda na hora.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Transferir")'), 1800) },
        ],
    },
    {
        video: 'vendas/reposicao-e-pedidos-de-compra',
        login: 'admin',
        inicio: '/products',
        passos: [
            { legenda: 'Repor e validade lista o que chegou no estoque mínimo, com sugestão de compra, e o que vence nos próximos 30 dias.', foto: true,
                acao: (h) => aba(h, 'Repor e validade') },
            { legenda: 'Lista de compras baixa a sugestão em planilha.',
                acao: (h) => h.mostrar('main button:has-text("Lista de compras")') },
            { legenda: 'Em Pedidos de compra, Gerar pela reposição cria os rascunhos de pedido, um por fornecedor.',
                acao: async (h) => { await aba(h, 'Pedidos de compra'); await h.clicar('main button:has-text("Gerar pela reposição")', 1500); } },
            { legenda: 'Cada pedido pode ser editado, impresso, enviado ao fornecedor pelo WhatsApp e recebido.', foto: true,
                acao: (h) => h.mostrar('main tbody tr >> nth=0') },
            { legenda: 'O avião marca como enviado e copia o texto do pedido para mandar ao fornecedor.',
                acao: (h) => h.mostrar('main button[title^="Marcar como enviado"]') },
            { legenda: 'Quando a mercadoria chegar, clique na caixa verde: Receber mercadoria.',
                acao: (h) => h.clicar('main button[title="Receber mercadoria"]', 1000) },
            { legenda: 'Informe o que chegou agora. O que faltar fica em aberto para receber depois.', foto: true,
                acao: (h) => h.digitar(dialogo(h).locator('tbody input').first(), '6') },
            { legenda: 'Dar entrada no estoque lança o recebimento.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Dar entrada")'), 1800) },
            { legenda: 'Novo pedido monta um pedido à mão: fornecedor, contato, entrega desejada, loja e produtos.',
                acao: (h) => h.clicar('main button:has-text("Novo pedido")', 1000) },
            { legenda: 'Salvar rascunho guarda o pedido.', foto: true,
                acao: async (h) => { await h.digitar(dialogo(h).locator(':text("Fornecedor") >> xpath=following::input[1]'), 'Tecelagem Exemplo'); await h.esperar(800); } },
            { legenda: 'Feche sem salvar.',
                acao: (h) => h.tecla('Escape') },
        ],
    },
    {
        video: 'vendas/reservas-e-devolucao-de-compra',
        login: 'admin',
        inicio: '/products',
        passos: [
            { legenda: 'Reservas separa produto para um cliente até uma data. O saldo reservado não é vendido para outro.',
                acao: (h) => aba(h, 'Reservas') },
            { legenda: 'Clique em Nova reserva.',
                acao: (h) => h.clicar('main button:has-text("Nova reserva")', 1000) },
            { legenda: 'Escolha o produto, o cliente, a quantidade e até quando fica reservado.', foto: true,
                acao: async (h) => { await opcao(h, dialogo(h).locator('[role=combobox]').nth(0), 'Conjunto de linho'); await opcao(h, dialogo(h).locator('[role=combobox]').nth(1), 'Camila Rocha'); await h.digitar(dialogo(h).locator('textarea[placeholder^="Ex.: paga"]'), 'Paga no Pix e retira sábado'); } },
            { legenda: 'Clique em Reservar. No PDV, as reservas do cliente entram na venda com um clique.', foto: true,
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Reservar")'), 1500) },
            { legenda: 'Devolução de compra devolve mercadoria ao fornecedor.',
                acao: (h) => aba(h, 'Devolução de compra') },
            { legenda: 'Escolha a nota de compra (os itens dela aparecem) ou, sem nota, informe o fornecedor e adicione os produtos. Escreva o motivo.', foto: true,
                acao: async (h) => {
                    await h.clicar('main button:has-text("Nova devolução")', 1000);
                    await h.digitar(dialogo(h).locator(':text("Fornecedor") >> xpath=following::input[1]'), 'Tecelagem Silva');
                    await opcao(h, dialogo(h).locator('[role=combobox]:has-text("Adicionar produto")'), 'Camisa social slim');
                    await h.digitar(dialogo(h).locator('textarea[placeholder^="Ex.: 3 latas"]'), 'Peças com defeito de costura');
                } },
            { legenda: 'Registrar devolução baixa o estoque e abre o espelho da devolução para imprimir.',
                acao: async (h) => {
                    h.page.context().once('page', (p) => setTimeout(() => p.close().catch(() => {}), 1500));
                    await h.clicar(dialogo(h).locator('button:has-text("Registrar devolução")'), 2500);
                    await h.page.bringToFront();
                } },
            { legenda: 'NF-e de devolução monta o rascunho da nota com o fornecedor, os itens e a chave da compra, em Relatórios fiscais › Notas avulsas.', foto: true,
                acao: async (h) => { await h.clicar('main button:has-text("NF-e de devolução") >> nth=0', 2500); await h.mostrar(dialogo(h).locator(':text("Natureza da operação")')); } },
            { legenda: 'Complete o endereço do fornecedor, confira e salve. Depois é só clicar em Emitir.',
                acao: (h) => h.esperar(1500) },
        ],
    },
];
