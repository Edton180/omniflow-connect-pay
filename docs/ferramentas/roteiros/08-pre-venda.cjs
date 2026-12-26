/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Roteiros da pré-venda e da aprovação de desconto (veja docs/ferramentas/gravar-tutoriais.cjs).
 * O primeiro vídeo (vendedora, até 5% de desconto no banco de demonstração) manda a pré-venda e pede a
 * aprovação; o segundo (gerente) aprova e recebe a pré-venda. Gravar os dois juntos, nessa ordem.
 */
const dialogo = (h) => h.page.locator('[role=dialog]').last();
const venda = (h) => h.page.locator('[role=dialog]').first();
// Fecha o que sobrou aberto (comprovante, venda finalizada) pelo X: o Esc pode ir para o aviso
const fecharJanelas = async (h) => { for (let i = 0; i < 3 && await h.page.locator('[role=dialog]').count(); i++) await h.clicar(dialogo(h).locator('button:has(svg.lucide-x)').last(), 900); };
const produto = async (h, busca) => { await h.digitar(venda(h).locator('input[placeholder^="Pesquise"]'), busca, 900); await h.tecla('Enter', 900); await h.tecla('Enter', 900); };

module.exports = [
    {
        video: 'vendas/pdv-pre-venda-e-desconto',
        login: 'agente',
        inicio: '/service-orders',
        passos: [
            { legenda: 'Pré-venda: o vendedor monta a venda no salão e manda ao caixa, que só recebe o pagamento. Não precisa de caixa aberto.', foto: true,
                acao: (h) => h.mostrar('main button:has-text("Pré-venda")') },
            { legenda: 'Clique em Pré-venda.',
                acao: (h) => h.clicar('main button:has-text("Pré-venda")', 1200) },
            { legenda: 'Lance os produtos como numa venda comum: pesquise e aperte Enter duas vezes.',
                acao: (h) => produto(h, 'vestido') },
            { legenda: 'O selo no alto lembra que esta venda vai para o caixa. O botão de fechar virou Enviar ao caixa.', foto: true,
                acao: (h) => h.mostrar(venda(h).locator(':text("Pré-venda: vai para o caixa")')) },
            { legenda: 'Clique em Enviar ao caixa (F2). O caixa recebe um aviso e encontra a pré-venda em Vendas em espera.', foto: true,
                acao: (h) => h.clicar(venda(h).locator('button:has-text("Enviar ao caixa")'), 1800) },
            { legenda: 'Agora o desconto: cada operador tem um limite, definido pelo gerente. Abra uma Nova venda.',
                acao: (h) => h.clicar('main button:has-text("Nova venda")', 1200) },
            { legenda: 'Lance o produto.',
                acao: (h) => produto(h, 'saia') },
            { legenda: 'Dê um desconto maior que o seu limite. Aqui, R$ 20 numa saia de R$ 119,90 (mais de 16%).',
                acao: (h) => h.digitar(venda(h).locator('[aria-label="Desconto"]').last(), '20') },
            { legenda: 'Finalize e escolha a forma de pagamento.',
                acao: async (h) => { await h.clicar(venda(h).locator('button:has-text("Finalizar (F2)")'), 1200); await h.clicar(dialogo(h).locator('button:has-text("Dinheiro")')); } },
            { legenda: 'Clique em Fechar venda.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Fechar venda")'), 2000) },
            { legenda: 'O desconto passou do limite: abre a Aprovação do gerente. Escreva o motivo, se quiser.', foto: true,
                acao: (h) => h.digitar(dialogo(h).locator('input[placeholder^="Ex.: cliente antigo"]'), 'Cliente antigo') },
            { legenda: 'Clique em Pedir aprovação. Os gerentes recebem o pedido no PDV e, com o WhatsApp ligado, um link no celular.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Pedir aprovação")'), 1500) },
            { legenda: 'Espere na tela: quando o gerente aprova, a venda fecha sozinha. Se ele recusar, você pode pedir de novo.', foto: true,
                acao: (h) => h.mostrar(dialogo(h).locator('[data-testid="discount-waiting"]')) },
        ],
    },
    {
        video: 'vendas/pdv-receber-pre-venda-e-aprovar-desconto',
        login: 'admin',
        inicio: '/service-orders',
        passos: [
            { legenda: 'Pedido de desconto esperando? Aparece o botão vermelho Descontos para aprovar, com quantos são.', foto: true,
                acao: (h) => h.mostrar('main button:has-text("Descontos para aprovar")') },
            { legenda: 'Clique nele para ver quem pediu, o valor, a porcentagem e o motivo.',
                acao: (h) => h.clicar('main button:has-text("Descontos para aprovar")', 1200) },
            { legenda: 'Aprovar libera o desconto uma vez, por 30 minutos. O X recusa.', foto: true,
                acao: (h) => h.mostrar(dialogo(h)) },
            { legenda: 'Clique em Aprovar: a venda da vendedora fecha sozinha.',
                acao: async (h) => { await h.clicar(dialogo(h).locator('button:has-text("Aprovar")').first(), 1500); await h.clicar(dialogo(h).locator('button:has(svg.lucide-x)').last(), 900); } },
            { legenda: 'Agora a pré-venda. Abra uma Nova venda: as pré-vendas ficam junto das vendas em espera (F7).',
                acao: (h) => h.clicar('main button:has-text("Nova venda")', 1200) },
            { legenda: 'Abra as vendas em espera.',
                acao: (h) => h.clicar(venda(h).locator('button:has-text("F7 em espera")').first(), 1200) },
            { legenda: 'Em Pré-vendas dos vendedores aparece quem mandou, a hora e o valor. Clique em Receber.', foto: true,
                acao: (h) => h.mostrar(dialogo(h).locator('[data-testid="presales"]')) },
            { legenda: 'Receber traz os itens, o cliente e o desconto que o vendedor lançou.',
                acao: (h) => h.clicar(dialogo(h).locator('[data-testid="presales"] button:has-text("Receber")').first(), 1500) },
            { legenda: 'Confira e finalize como uma venda comum.', foto: true,
                acao: (h) => h.clicar(venda(h).locator('button:has-text("Finalizar (F2)")'), 1200) },
            { legenda: 'Escolha a forma de pagamento e feche a venda. A pré-venda sai da lista.',
                acao: async (h) => { await h.clicar(dialogo(h).locator('button:has-text("Dinheiro")')); await h.clicar(dialogo(h).locator('button:has-text("Fechar venda")'), 2000); await fecharJanelas(h); } },
            { legenda: 'O limite de desconto de cada operador fica em Configurar › Permissões dos operadores, coluna % máximo de desconto. Vazio é sem limite.', foto: true,
                acao: async (h) => { await h.clicar('main button[aria-haspopup=menu]:has-text("Configurar")'); await h.clicar('[role=menuitem]:has-text("Permissões")', 1200); await h.mostrar(dialogo(h).locator('input[placeholder="sem limite"]').first()); } },
            { legenda: 'Feche. Gerente e administrador não têm limite.',
                acao: (h) => h.tecla('Escape') },
        ],
    },
];
