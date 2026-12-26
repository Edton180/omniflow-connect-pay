/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Roteiro do caixa sem internet: a conexão cai, a venda fica guardada no computador
 * e é enviada quando a internet volta (veja docs/ferramentas/gravar-tutoriais.cjs).
 */
const dialogo = (h) => h.page.locator('[role=dialog]').last();
const venda = (h) => h.page.locator('[role=dialog]').first();
const rede = (h, ligada) => h.page.context().setOffline(!ligada);

module.exports = [
    {
        video: 'vendas/caixa-sem-internet',
        login: 'admin',
        inicio: '/service-orders',
        passos: [
            { legenda: 'Se a internet ou o servidor cair no meio do expediente, o caixa continua vendendo. Deixe a tela do PDV aberta.',
                acao: (h) => h.mostrar('main :text("Caixa Aberto")') },
            { legenda: 'Quando a conexão cai, a faixa vermelha avisa: o caixa continua vendendo em dinheiro, cartão na maquininha e Pix conferido.', foto: true,
                acao: async (h) => { await rede(h, false); await h.mostrar('main :text("Sem internet")'); } },
            { legenda: 'Abra uma Nova venda e lance os produtos como sempre. Os produtos já carregados ficam na memória da tela.',
                acao: async (h) => {
                    await h.clicar('main button:has-text("Nova venda")', 1200);
                    await h.digitar(venda(h).locator('input[placeholder^="Pesquise"]'), 'vestido', 900);
                    await h.tecla('Enter', 800); await h.tecla('Enter', 900);
                } },
            { legenda: 'Finalize com F2 e receba em Dinheiro.',
                acao: async (h) => { await h.clicar(venda(h).locator('button:has-text("Finalizar (F2)")'), 1200); await h.clicar(dialogo(h).locator('button:has-text("Dinheiro")')); await h.digitar(dialogo(h).locator(':text("Recebido:") + input, :text("Recebido:") ~ input').first(), '200'); } },
            { legenda: 'Crediário, boleto, Pix pelo gateway e maquininha integrada precisam do servidor e ficam bloqueados até a internet voltar.', foto: true,
                acao: (h) => h.mostrar(dialogo(h)) },
            { legenda: 'Clique em Fechar venda. Aparece "Sem internet: venda guardada". Ela fica neste computador.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Fechar venda")'), 2500) },
            { legenda: 'A faixa mostra quantas vendas estão guardadas e o total. Ver abre a lista. Não feche nem recarregue a aba enquanto estiver sem internet.', foto: true,
                acao: (h) => h.clicar('main button:text-is("Ver")', 1500) },
            { legenda: 'A internet voltou: as vendas guardadas são enviadas sozinhas (ou no botão Enviar agora) e a faixa some.',
                acao: async (h) => { await rede(h, true); await h.page.evaluate(() => window.dispatchEvent(new Event('online'))); await h.esperar(1500); const b = h.page.locator('main button:has-text("Enviar agora")'); if (await b.count()) await h.clicar(b.first(), 3000); else await h.esperar(3000); } },
            { legenda: 'A venda entra no caixa aberto com a observação "Venda feita sem internet". Mesmo se o envio se repetir, ela entra uma vez só.', foto: true,
                acao: async (h) => { await h.esperar(1500); await h.mostrar('main :text("Venda 1004")'); } },
            { legenda: 'A nota fiscal não sai sem internet: emita depois, pela venda, quando ela já tiver entrado.',
                acao: (h) => h.esperar(1500) },
        ],
    },
];
