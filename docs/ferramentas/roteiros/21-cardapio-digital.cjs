/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Roteiro do cardápio digital por QR Code: ligar, o cliente pede pelo celular e o garçom confirma
 * (veja docs/ferramentas/gravar-tutoriais.cjs).
 */
const dialogo = (h) => h.page.locator('[role=dialog]').last();
let link = '';

module.exports = [
    {
        video: 'vendas/cardapio-digital',
        login: 'admin',
        inicio: '/pdv/mesas',
        passos: [
            { legenda: 'Com o cardápio digital, o cliente lê o QR Code da mesa, vê os produtos e pede pelo celular, sem baixar aplicativo.',
                acao: (h) => h.mostrar('main button:has-text("Cardápio QR")') },
            { legenda: 'Antes, em Produtos, ligue Mostrar no cardápio digital em cada produto. A categoria vira a seção do cardápio.',
                acao: (h) => h.clicar('main button:has-text("Cardápio QR")', 1200) },
            { legenda: 'O administrador liga a chave Cardápio digital ligado.',
                acao: async (h) => { const s = dialogo(h).locator('[role=switch]').first(); if (await s.getAttribute('aria-checked') !== 'true') await h.clicar(s, 1500); else await h.mostrar(s); } },
            { legenda: 'Escolha as mesas e clique em Imprimir QR Codes. Cole cada QR na mesa certa. Gerar novo código invalida os QR antigos.', foto: true,
                acao: async (h) => { await h.mostrar(dialogo(h).locator('button:has-text("Imprimir QR Codes")')); link = await dialogo(h).locator('a:has-text("Ver como o cliente vê")').getAttribute('href'); } },
            { legenda: 'Assim o cliente vê o cardápio no celular ao ler o QR da mesa 5.', foto: true,
                acao: async (h) => { await h.page.goto(link.replace('mesa=1', 'mesa=5')); await h.esperar(2500); } },
            { legenda: 'Ele toca no + para escolher os itens.',
                acao: async (h) => { await h.clicar('button[aria-label="Adicionar Café expresso"]', 700); await h.clicar('button[aria-label="Adicionar Café expresso"]', 700); await h.clicar('button[aria-label="Adicionar Pão de queijo"]', 900); } },
            { legenda: 'Em Ver pedido, ele confere, escreve observações e o nome (opcional).',
                acao: async (h) => { await h.clicar('button:has-text("Ver pedido")', 1000); await h.digitar(h.page.locator('input[placeholder^="Observação"]').first(), 'Um sem açúcar'); await h.digitar(h.page.locator('input[placeholder^="Seu nome"]'), 'Rafael'); } },
            { legenda: 'Enviar pedido. O cliente acompanha a situação na mesma tela: aguardando o garçom, confirmado ou não aceito.', foto: true,
                acao: async (h) => { await h.clicar('button:has-text("Enviar pedido")', 2500); } },
            { legenda: 'Na tela Mesas, o pedido aparece em amarelo no alto, com a mesa, o nome e as observações.', foto: true,
                acao: async (h) => { await h.ir('/pdv/mesas'); await h.mostrar('main button:has-text("Confirmar")'); } },
            { legenda: 'Confirmar abre a mesa e lança os itens. Os produtos da cozinha seguem para a tela da cozinha. Recusar descarta o pedido.',
                acao: (h) => h.clicar('main button:has-text("Confirmar")', 2500) },
            { legenda: 'A mesa 5 abre com os itens e a observação do cliente, já na fila da cozinha. A conta fecha como qualquer outra mesa.', foto: true,
                acao: (h) => h.mostrar(dialogo(h)) },
        ],
    },
];
