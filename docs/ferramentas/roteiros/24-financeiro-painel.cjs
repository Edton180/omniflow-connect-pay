/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Roteiros do Financeiro: resumo do negócio, DRE e fluxo de caixa, e conciliação bancária com
 * um extrato OFX de exemplo (veja docs/ferramentas/gravar-tutoriais.cjs).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const aba = (h, nome) => h.clicar(`[role=tab]:has-text("${nome}")`, 1200);

/** Extrato OFX do Banco do Brasil de demonstração, com datas a partir de hoje. */
function extrato() {
    const dia = (d) => { const x = new Date(Date.now() + d * 86400000); return x.toISOString().slice(0, 10).replace(/-/g, ''); };
    const linhas = [
        ['CREDIT', -5, '3870.20', 'A1', 'PIX E CARTOES RECEBIDOS'],
        ['DEBIT', -4, '-189.90', 'A2', 'TARIFA PACOTE SERVICOS'],
        ['DEBIT', -8, '-149.90', 'A3', 'DEB AUTOMATICO FIBRA NET'],
        ['DEBIT', -2, '-412.37', 'A4', 'PAGTO CONTA ENERGIA'],
        ['CREDIT', -1, '18.45', 'A5', 'RENDIMENTO APLICACAO'],
    ];
    const corpo = linhas.map(([t, d, v, id, m]) => `<STMTTRN>\n<TRNTYPE>${t}\n<DTPOSTED>${dia(d)}\n<TRNAMT>${v}\n<FITID>${id}\n<MEMO>${m}\n</STMTTRN>`).join('\n');
    const arq = path.join(os.tmpdir(), 'extrato-banco-do-brasil.ofx');
    fs.writeFileSync(arq, `OFXHEADER:100\nDATA:OFXSGML\nCHARSET:1252\n\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>\n${corpo}\n</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`);
    return arq;
}
const linha = (h, texto) => h.page.locator('main div.rounded-lg, main [class*="card"]').filter({ hasText: texto }).last();

module.exports = [
    {
        video: 'vendas/financeiro-resumo-e-dre',
        login: 'admin',
        inicio: '/financeiro',
        passos: [
            { legenda: 'A aba Resumo mostra o negócio numa tela só e se atualiza sozinha a cada 2 minutos.', foto: true,
                acao: (h) => h.mostrar('main :text("Vendas hoje")') },
            { legenda: 'Vendas de hoje e do mês, com a comparação com o mês passado até o mesmo dia, saldo nas contas e ticket médio.',
                acao: (h) => h.mostrar('main :text("Vendas no mês")') },
            { legenda: 'A receber e a pagar hoje, com o que já venceu, orçamentos em aberto e pedidos para separar.',
                acao: (h) => h.mostrar('main :text("A pagar hoje")') },
            { legenda: 'Embaixo: vendas dos últimos 30 dias, formas de pagamento do mês, os mais vendidos e o estoque baixo.',
                acao: async (h) => { await h.rolar(450); await h.mostrar('main :text("Mais vendidos no mês")'); } },
            { legenda: 'DRE e fluxo de caixa: o DRE mostra mês a mês receita, custo dos produtos vendidos, lucro bruto, despesas por categoria e o resultado.', foto: true,
                acao: async (h) => { await h.rolar(-900, 400); await aba(h, 'DRE e fluxo de caixa'); } },
            { legenda: 'Escolha o período em De e Até. O botão Excel baixa a tabela.',
                acao: async (h) => { await h.mostrar('main button:has-text("Excel")'); await h.rolar(350); } },
            { legenda: 'Fluxo de caixa: o saldo de hoje mais o que entra e menos o que sai, dia a dia, nos próximos 30, 60, 90 ou 180 dias.', foto: true,
                acao: async (h) => { await h.rolar(-900, 400); await h.clicar('main button:text-is("Fluxo de caixa")', 1500); } },
            { legenda: 'Se o saldo previsto ficar negativo, um aviso mostra o dia. Clique num dia para ver o que entra e o que sai.',
                acao: async (h) => { await h.rolar(500); await h.mostrar('main :text("Dia a dia")'); } },
            { legenda: 'Ao lado, o realizado dos últimos meses: o que entrou, o que saiu e o que sobrou.',
                acao: (h) => h.mostrar('main :text("Realizado nos últimos meses")') },
        ],
    },
    {
        video: 'vendas/financeiro-conciliacao',
        login: 'admin',
        inicio: '/financeiro?aba=conciliacao',
        passos: [
            { legenda: 'Conciliação confere se o que está no sistema bate com o extrato do banco. No internet banking, exporte o extrato no formato OFX.',
                acao: (h) => h.mostrar('main :text("Importar extrato (OFX)")') },
            { legenda: 'Escolha a conta e clique em Importar extrato (OFX).',
                acao: async (h) => { await h.mostrar('main :text("Importar extrato (OFX)")'); await h.page.locator('main input[type=file]').setInputFiles(extrato()); await h.esperar(2500); } },
            { legenda: 'Linha com o mesmo valor e a mesma data de um lançamento é conciliada sozinha. As outras ficam pendentes, com o que dá para fazer.', foto: true,
                acao: (h) => h.mostrar('main :text("PIX E CARTOES RECEBIDOS")') },
            { legenda: 'Lançamento sugerido (mesmo valor, até 5 dias de diferença): um clique liga os dois.',
                acao: (h) => h.clicar(linha(h, 'PIX E CARTOES RECEBIDOS').locator('button:has-text("Vendas no Pix")'), 1500) },
            { legenda: 'Pagar: a conta a pagar em aberto com o mesmo valor ganha baixa com a data do banco.', foto: true,
                acao: (h) => h.clicar(linha(h, 'PAGTO CONTA ENERGIA').locator('button:has-text("Pagar:")'), 1500) },
            { legenda: 'Lançar cria o lançamento a partir da linha (rendimento, tarifa, Pix recebido), com a categoria escolhida.',
                acao: async (h) => {
                    const l = linha(h, 'RENDIMENTO APLICACAO');
                    await h.clicar(l.locator('[role=combobox]'));
                    await h.clicar(h.page.locator('[role=option]').filter({ hasText: 'Outras receitas' }).first());
                    await h.clicar(l.locator('button:has-text("Lançar")'), 1500);
                } },
            { legenda: 'Ignorar serve para o que não interessa. O filtro mostra as conciliadas: cada uma diz a que lançamento foi ligada, e Desfazer volta para pendente.', foto: true,
                acao: async (h) => {
                    await h.clicar('main [role=combobox]:has-text("Pendentes")');
                    await h.clicar(h.page.locator('[role=option]').filter({ hasText: 'Conciliadas' }).first(), 1500);
                    await h.mostrar('main button:has-text("Desfazer") >> nth=0');
                } },
            { legenda: 'Embaixo aparecem os lançamentos do sistema que não estão no extrato: pode ser um erro, outra conta ou algo que o banco ainda não compensou.',
                acao: async (h) => { await h.rolar(700); await h.esperar(1500); } },
            { legenda: 'Importar o mesmo período de novo não repete as linhas. Arquivo errado? Apagar as linhas pendentes tira só as não conciliadas.',
                acao: (h) => h.esperar(1500) },
        ],
    },
];
