/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Roteiro da separação de pedidos no PDV: mandar a venda para a fila e bipar os itens
 * (veja docs/ferramentas/gravar-tutoriais.cjs). Usa uma venda do banco de demonstração.
 */
const dialogo = (h) => h.page.locator('[role=dialog]').last();
const bipar = (h) => dialogo(h).locator('input[placeholder^="Bipe o código"]');
const fechar = async (h) => { for (let i = 0; i < 3 && await h.page.locator('[role=dialog]').count(); i++) await h.clicar(dialogo(h).locator('button:has(svg.lucide-x)').last(), 800); };

module.exports = [
    {
        video: 'vendas/separacao-de-pedidos',
        login: 'admin',
        inicio: '/service-orders',
        passos: [
            { legenda: 'Para a loja que monta o pedido antes de entregar: a venda vai para uma fila, quem separa bipa cada item e o cliente é avisado.',
                acao: (h) => h.mostrar('main button[aria-haspopup=menu]:has-text("Pedidos")') },
            { legenda: 'Abra a venda e clique em Separar. Só os produtos entram na lista; serviço não se separa.', foto: true,
                acao: async (h) => { await h.clicar('main :text("Venda 1002")', 1800); await h.mostrar(dialogo(h).locator('button:has-text("Separar")')); } },
            { legenda: 'O botão passa a mostrar Na fila de separação.',
                acao: async (h) => { await h.clicar(dialogo(h).locator('button:has-text("Separar")'), 1500); await fechar(h); } },
            { legenda: 'Abra Pedidos › Separação de pedidos. A aba Para separar lista os pedidos na ordem em que chegaram.', foto: true,
                acao: (h) => h.clicar('main button[aria-haspopup=menu]:has-text("Pedidos")').then(() => h.clicar('[role=menuitem]:has-text("Separação de pedidos")', 1500)) },
            { legenda: 'Abra o pedido. Imprimir lista gera a lista com caixinhas para quem prefere o papel.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Pedido nº")').first(), 1500) },
            { legenda: 'Bipe cada peça com o leitor ou a câmera. 3*código soma 3. A coluna Bipado fica verde quando bate e laranja quando falta.', foto: true,
                acao: async (h) => {
                    const linhas = dialogo(h).locator('tbody tr');
                    const n = await linhas.count();
                    for (let i = 0; i < n; i++) {
                        const codigo = (await linhas.nth(i).locator('td').nth(1).innerText()).trim();
                        const qtd = (await linhas.nth(i).locator('td').nth(2).innerText()).trim();
                        await h.digitar(bipar(h), qtd === '1' ? codigo : `${qtd}*${codigo}`, 500);
                        await h.tecla('Enter', 900);
                    }
                } },
            { legenda: 'Com Avisar o cliente no WhatsApp marcado, ele recebe "Seu pedido foi separado e está pronto". Faltou item? Concluir com N em falta registra o que faltou.',
                acao: (h) => h.mostrar(dialogo(h).locator('label:has-text("Avisar o cliente")')) },
            { legenda: 'Clique em Concluir separação.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Concluir separação")'), 1800) },
            { legenda: 'A aba Separados (2 dias) mostra quem separou, quando e se ficou item em falta.', foto: true,
                acao: async (h) => { if (!await dialogo(h).locator('button:has-text("Separados (2 dias)")').count()) await h.clicar('main button[aria-haspopup=menu]:has-text("Pedidos")').then(() => h.clicar('[role=menuitem]:has-text("Separação de pedidos")', 1500)); await h.clicar(dialogo(h).locator('button:has-text("Separados (2 dias)")'), 1500); } },
        ],
    },
];
