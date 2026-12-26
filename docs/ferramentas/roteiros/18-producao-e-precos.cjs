/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Roteiro de Produtos › Produção (ficha técnica e ordem de produção) e Preços (formação de preço
 * e reajuste em lote). Usa o pão de queijo e os insumos da cozinha do banco de demonstração.
 */
const dialogo = (h) => h.page.locator('[role=dialog]').last();
const opcao = async (h, campo, valor) => { await h.clicar(campo); await h.clicar(h.page.locator('[role=option]').filter({ hasText: valor }).first()); };
const campo = (h, rotulo) => h.page.locator(`main label:has-text("${rotulo}")`).first().locator('xpath=following::input[1]');

module.exports = [
    {
        video: 'vendas/producao-e-precos',
        login: 'admin',
        inicio: '/products',
        passos: [
            { legenda: 'Para quem fabrica o que vende: em Produtos, a aba Produção guarda a ficha técnica e as ordens de produção.', foto: true,
                acao: (h) => h.clicar('main [role=tab]:has-text("Produção")', 1500) },
            { legenda: 'Ficha técnica: escolha o produto fabricado.',
                acao: async (h) => { await h.clicar('main button:has-text("Ficha técnica")', 1200); await opcao(h, dialogo(h).locator('[role=combobox]').first(), 'Pão de queijo'); } },
            { legenda: 'Adicione os insumos com a quantidade usada em UMA unidade. A tela mostra o custo de uma unidade.', foto: true,
                acao: async (h) => {
                    for (const [nome, qtd] of [['Polvilho azedo', '0.03'], ['Queijo minas', '0.015'], ['Ovos', '0.1']]) {
                        await opcao(h, dialogo(h).locator('[role=combobox]').last(), nome);
                        await h.digitar(dialogo(h).locator('tbody tr').filter({ hasText: nome }).locator('input'), qtd);
                    }
                } },
            { legenda: 'Clique em Salvar ficha técnica.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Salvar ficha técnica")'), 1500) },
            { legenda: 'Nova ordem de produção: escolha o produto e a quantidade a produzir.', foto: true,
                acao: async (h) => {
                    await h.clicar('main button:has-text("Nova ordem de produção")', 1200);
                    await opcao(h, dialogo(h).locator('[role=combobox]').first(), 'Pão de queijo');
                    await h.digitar(dialogo(h).locator('input').first(), '100');
                } },
            { legenda: 'Clique em Criar ordem. Ela fica Planejada e pode ser cancelada sem mexer no estoque.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Criar ordem")'), 1500) },
            { legenda: 'Quando terminar, clique em Concluir: os insumos saem do estoque, o produto pronto entra e o custo médio é recalculado.', foto: true,
                acao: (h) => h.clicar('main button:has-text("Concluir")', 1800) },
            { legenda: 'Na aba Preços fica a formação de preço: frete sobre o custo; impostos, cartão, comissão, despesas e lucro sobre o preço.',
                acao: (h) => h.clicar('main [role=tab]:has-text("Preços")', 1500) },
            { legenda: 'Informe os percentuais da empresa e clique em Salvar formação de preço. O cadastro do produto mostra o Preço sugerido.', foto: true,
                acao: async (h) => {
                    for (const [r, v] of [['Frete', '5'], ['Impostos', '6'], ['Taxa do cartão', '3'], ['Comissão', '5'], ['Despesas fixas', '15'], ['Lucro desejado', '20']]) await h.digitar(campo(h, r), v);
                    await h.clicar('main button:has-text("Salvar formação de preço")', 1500);
                } },
            { legenda: 'Reajuste em lote: escolha como reajustar, o percentual, o arredondamento e a categoria.',
                acao: async (h) => {
                    await h.digitar(campo(h, 'Percentual'), '8');
                    await opcao(h, h.page.locator('main label:has-text("Arredondar")').locator('xpath=following::button[@role="combobox"][1]'), ',90');
                    await opcao(h, h.page.locator('main label:has-text("Categoria")').locator('xpath=following::button[@role="combobox"][1]'), 'Cafeteria');
                } },
            { legenda: 'Ver prévia mostra o preço atual e o novo; em vermelho, o que ficaria abaixo do custo. Aplicar grava só o preço de venda.', foto: true,
                acao: (h) => h.clicar('main button:has-text("Ver prévia")', 1800) },
        ],
    },
];
