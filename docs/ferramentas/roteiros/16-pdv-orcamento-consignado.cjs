/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Roteiros do PDV: orçamentos (com faturamento em partes) e consignado
 * (veja docs/ferramentas/gravar-tutoriais.cjs). O banco de demonstração já abre o caixa da Loja Matriz.
 */
const dialogo = (h) => h.page.locator('[role=dialog]').last();
const venda = (h) => h.page.locator('[role=dialog]').first();
const opcao = async (h, campo, valor) => { await h.clicar(campo); await h.clicar(h.page.locator('[role=option]').filter({ hasText: valor }).first()); };
const produto = async (h, busca) => { await h.digitar(venda(h).locator('input[placeholder^="Pesquise"]'), busca, 900); await h.tecla('Enter', 800); await h.tecla('Enter', 800); };
const cliente = async (h, nome) => { await h.clicar(venda(h).locator('[role=tab]:has-text("Cliente")')); await opcao(h, venda(h).locator('[role=combobox]').first(), nome); };
const linha = (h, texto) => dialogo(h).locator('div.rounded-lg, div.border, li').filter({ hasText: texto }).last();
const pagarDinheiro = async (h) => {
    await h.clicar(venda(h).locator('button:has-text("Finalizar (F2)")'), 1200);
    await h.clicar(dialogo(h).locator('button:has-text("Dinheiro")'));
    await h.clicar(dialogo(h).locator('button:has-text("Fechar venda")'), 2000);
    // depois de fechar abre o comprovante ou o resumo da venda, conforme a configuração: fecha o que abrir
    for (let i = 0; i < 3 && await h.page.locator('[role=dialog]').count(); i++) await h.clicar(dialogo(h).locator('button:has(svg.lucide-x)').last(), 900);
};

module.exports = [
    {
        video: 'vendas/pdv-orcamentos',
        login: 'admin',
        inicio: '/service-orders',
        passos: [
            { legenda: 'O orçamento é uma venda guardada para o cliente aprovar. Não mexe no estoque nem no caixa. Comece com Nova venda (ou Pré-venda, sem caixa aberto).',
                acao: (h) => h.clicar('main button:has-text("Nova venda")', 1200) },
            { legenda: 'Lance os produtos e escolha o cliente, como numa venda.',
                acao: async (h) => { await produto(h, 'vestido'); await produto(h, 'saia'); await cliente(h, 'Ana Carolina Souza'); } },
            { legenda: 'No rodapé, clique em Orçamento.', foto: true,
                acao: (h) => h.clicar(venda(h).locator('button:has-text("Orçamento")'), 1000) },
            { legenda: 'Diga por quantos dias vale e escreva observações para o cliente, como prazo de entrega.', foto: true,
                acao: async (h) => { await h.digitar('#quote-days', '10'); await h.digitar('#quote-notes', 'Entrega em 3 dias úteis. Pagamento no Pix ou cartão.'); } },
            { legenda: 'Clique em Salvar orçamento. Ele ganha um número e vai para a lista de Orçamentos.',
                acao: async (h) => { await h.clicar(dialogo(h).locator('button:has-text("Salvar orçamento")'), 1800); if (await venda(h).isVisible()) await h.tecla('Escape', 800); } },
            { legenda: 'Pedidos › Orçamentos, no topo do PDV, lista tudo. Filtre por Abertos, Enviados, Aprovados, Vencidos, Faturados em parte ou Viraram venda.', foto: true,
                acao: (h) => h.clicar('main button[aria-haspopup=menu]:has-text("Pedidos")').then(() => h.clicar('[role=menuitem]:has-text("Orçamentos")', 1500)) },
            { legenda: 'WhatsApp manda os itens, o total e a validade ao cliente. Imprimir / PDF abre o orçamento para imprimir ou salvar.',
                acao: (h) => h.mostrar(dialogo(h).locator('button:has-text("Imprimir / PDF")').first()) },
            { legenda: 'Quando o cliente responder, marque Aprovado ou Recusado.',
                acao: (h) => h.clicar(dialogo(h).locator('button:text-is("Aprovado")').first(), 1500) },
            { legenda: 'Abrir na venda leva o orçamento para o caixa. Mudar itens e salvar de novo como orçamento cria a versão seguinte.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Abrir na venda")').first(), 2000) },
            { legenda: 'Faturar em partes: tire o que o cliente vai levar depois e finalize só o resto.', foto: true,
                acao: (h) => h.clicar(venda(h).locator('button:has(svg.lucide-trash-2)').last(), 1200) },
            { legenda: 'Finalize e receba como numa venda.',
                acao: (h) => pagarDinheiro(h) },
            { legenda: 'O orçamento fica Faturado em parte, só com o que falta. Abra de novo quando entregar o resto.', foto: true,
                acao: async (h) => { await h.clicar('main button[aria-haspopup=menu]:has-text("Pedidos")').then(() => h.clicar('[role=menuitem]:has-text("Orçamentos")', 1500)); await h.clicar(dialogo(h).locator('button:has-text("Faturados em parte")'), 1500); } },
            { legenda: 'Quando tudo for vendido, ele vira Virou venda. Fazer e mandar orçamentos pede a permissão Criar vendas.',
                acao: (h) => h.tecla('Escape', 800) },
        ],
    },
    {
        video: 'vendas/pdv-consignado',
        login: 'admin',
        inicio: '/service-orders',
        passos: [
            { legenda: 'Consignado é a mercadoria que sai com a revendedora sem ser venda. No acerto, ela devolve o resto e paga o que vendeu.',
                acao: (h) => h.clicar('main button:has-text("Nova venda")', 1200) },
            { legenda: 'Escolha o cliente (obrigatório) e lance os produtos do cadastro com as quantidades.',
                acao: async (h) => { await produto(h, 'blusa'); await produto(h, 'camisa'); await cliente(h, 'Bruno Henrique Lima'); } },
            { legenda: 'No rodapé, clique em Consignado.', foto: true,
                acao: (h) => h.clicar(venda(h).locator('button:has-text("Consignado")'), 1000) },
            { legenda: 'Escolha a data do acerto (padrão: 15 dias) e escreva a comissão ou a condição de troca.', foto: true,
                acao: (h) => h.digitar('#cons-notes', 'Comissão de 20% sobre o que vender. Troca até o acerto.') },
            { legenda: 'Clique em Mandar em consignado. Os produtos saem do estoque na hora e nada entra no caixa.',
                acao: async (h) => { await h.clicar(dialogo(h).locator('button:has-text("Mandar em consignado")'), 1800); if (await venda(h).isVisible()) await h.tecla('Escape', 800); } },
            { legenda: 'Pedidos › Consignados, no topo do PDV, lista o que está com cada cliente, os atrasados e os já acertados.', foto: true,
                acao: (h) => h.clicar('main button[aria-haspopup=menu]:has-text("Pedidos")').then(() => h.clicar('[role=menuitem]:has-text("Consignados")', 1500)) },
            { legenda: 'Imprimir romaneio gera a lista dos produtos com preço, data do acerto e linha para assinar.',
                acao: (h) => h.mostrar(dialogo(h).locator('button:has-text("Imprimir romaneio")').first()) },
            { legenda: 'No dia do acerto, clique em Acertar no caixa.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Acertar no caixa")').first(), 2000) },
            { legenda: 'Tire ou diminua o que voltou. Só o que ficou na venda é cobrado; o resto volta ao estoque.', foto: true,
                acao: (h) => h.clicar(venda(h).locator('button:has(svg.lucide-trash-2)').last(), 1200) },
            { legenda: 'Finalize com a forma de pagamento. O consignado fica Acertado, com o valor vendido.',
                acao: (h) => pagarDinheiro(h) },
            { legenda: 'Se nada foi vendido, Tudo voltou encerra sem venda e devolve tudo ao estoque.',
                acao: async (h) => { await h.clicar('main button[aria-haspopup=menu]:has-text("Pedidos")').then(() => h.clicar('[role=menuitem]:has-text("Consignados")', 1500)); await h.clicar(dialogo(h).locator('button:has-text("Acertados")'), 1500); } },
        ],
    },
];
