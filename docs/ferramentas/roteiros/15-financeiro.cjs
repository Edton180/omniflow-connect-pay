/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Roteiros do Financeiro: contas a pagar e contas fixas, caixa e bancos com as taxas da maquininha,
 * ajustes (aviso, multa e juros) e ficha financeira do cliente (veja docs/ferramentas/gravar-tutoriais.cjs).
 * Usa as contas, as despesas e o crediário do banco de demonstração.
 */
const dialogo = (h) => h.page.locator('[role=dialog]').last();
const fechar = (h) => h.clicar(dialogo(h).locator('button:has(svg.lucide-x)').last(), 700);
const opcao = async (h, campo, valor) => { await h.clicar(campo); await h.clicar(h.page.locator('[role=option]').filter({ hasText: valor }).first()); };
const aba = (h, nome) => h.clicar(`main [role=tab]:has-text("${nome}")`, 1500);

module.exports = [
    {
        video: 'vendas/financeiro-contas-a-pagar',
        login: 'admin',
        inicio: '/financeiro?aba=pagar',
        passos: [
            { legenda: 'Financeiro junta o que entra e o que sai. A pagar lista boletos, notas de fornecedor e outras despesas.', foto: true,
                acao: (h) => h.mostrar('aside a[href="/financeiro"]') },
            { legenda: 'No topo: total vencido, o que vence hoje, nos próximos 7 dias e o que já foi pago no mês. Conta vencida fica em vermelho.',
                acao: (h) => h.mostrar('main :text("Energia elétrica")') },
            { legenda: 'Filtre pela situação ou pela categoria, ou busque pela conta, pelo fornecedor ou pelo documento.',
                acao: async (h) => { await h.digitar('main input[placeholder^="Buscar por conta"]', 'silva', 900); await h.digitar('main input[placeholder^="Buscar por conta"]', ''); } },
            { legenda: 'Clique em Nova conta a pagar.',
                acao: (h) => h.clicar('main button:has-text("Nova conta a pagar")', 1000) },
            { legenda: 'Informe o que é, o fornecedor, o valor total, o 1º vencimento e a categoria. Em Parcelas, o sistema divide em uma conta por mês.', foto: true,
                acao: async (h) => {
                    await h.digitar('#fp-desc', 'Máquina de costura reta');
                    await h.digitar('#fp-sup', 'Casa das Máquinas');
                    await h.digitar('#fp-amount', '4800');
                    await h.page.fill('#fp-due', new Date(Date.now() + 10 * 864e5).toISOString().slice(0, 10));
                    await opcao(h, dialogo(h).locator('[role=combobox]').first(), 'Fornecedores');
                    await h.digitar('#fp-inst', '4');
                    await h.digitar('#fp-doc', 'NF 8890');
                } },
            { legenda: 'Clique em Salvar. As 4 parcelas entram na lista, uma em cada mês.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Salvar")'), 1800) },
            { legenda: 'Para pagar, clique em Pagar na conta.',
                acao: (h) => h.clicar(h.page.locator('main tr, main [class*="border"]').filter({ hasText: 'Energia elétrica' }).locator('button:has-text("Pagar")').first(), 1000) },
            { legenda: 'Confira o valor pago (com juros ou desconto), a data, a forma e de qual conta saiu o dinheiro. A saída entra no extrato dessa conta.', foto: true,
                acao: (h) => h.mostrar(dialogo(h).locator(':text("Saiu de qual conta")')) },
            { legenda: 'Confirme. A conta vira Paga; Desfazer pagamento volta a conta para em aberto e tira o lançamento do extrato.',
                acao: async (h) => { await h.clicar(dialogo(h).locator('button:has-text("Confirmar pagamento")'), 1800); } },
            { legenda: 'Contas fixas: o que se repete todo mês. O sistema lança sozinho a conta de cada mês em A pagar.', foto: true,
                acao: (h) => aba(h, 'Contas fixas') },
            { legenda: 'Nova conta fixa pede o que é, o valor, o dia do vencimento e a categoria. A chave desliga sem apagar.',
                acao: async (h) => {
                    await h.clicar('main button:has-text("Nova conta fixa")', 1000);
                    await h.digitar('#fr-desc', 'Contador');
                    await h.digitar('#fr-amount', '650');
                    await h.digitar('#fr-day', '5');
                    await h.clicar(dialogo(h).locator('button:has-text("Salvar")'), 1500);
                } },
            { legenda: 'Categorias separa receitas e despesas. Escreva o nome e clique em Pôr para criar uma nova.', foto: true,
                acao: async (h) => { await aba(h, 'Categorias'); await h.digitar('main input[aria-label="Nova categoria de despesa"]', 'Manutenção'); await h.clicar(h.page.locator('main input[aria-label="Nova categoria de despesa"]').locator('xpath=following::button[1]'), 1500); } },
        ],
    },
    {
        video: 'vendas/financeiro-caixa-e-bancos',
        login: 'admin',
        inicio: '/financeiro?aba=bancos',
        passos: [
            { legenda: 'Caixa e bancos: a gaveta do caixa e as contas do banco, cada uma com o saldo atual.', foto: true,
                acao: (h) => h.mostrar('aside a[href="/financeiro"]') },
            { legenda: 'Clique numa conta para ver o extrato do período, com o saldo depois de cada lançamento.',
                acao: async (h) => { await h.clicar('main :text("Gaveta do caixa") >> nth=0', 1500); await h.mostrar('main :text("Extrato")'); } },
            { legenda: 'Transferir passa dinheiro de uma conta para outra, como o depósito da gaveta no banco.', foto: true,
                acao: async (h) => {
                    await h.clicar('main button:has-text("Transferir")', 1000);
                    await opcao(h, dialogo(h).locator('[role=combobox]').nth(0), 'Gaveta do caixa');
                    await opcao(h, dialogo(h).locator('[role=combobox]').nth(1), 'Banco do Brasil');
                    await h.digitar('#fm-amount', '1000');
                    await h.digitar('#fm-desc', 'Depósito da gaveta');
                } },
            { legenda: 'Clique em Transferir. Sai de uma conta e entra na outra no mesmo dia.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Transferir")').last(), 1800) },
            { legenda: 'Lançamento registra entrada ou saída fora das vendas e das contas a pagar, como a tarifa do banco.',
                acao: async (h) => {
                    await h.clicar('main button:has-text("Lançamento")', 1000);
                    await h.digitar('#ft-desc', 'Aporte do sócio');
                    await h.digitar('#ft-amount', '2000');
                    await h.clicar(dialogo(h).locator('button').filter({ hasText: /Lançar$/ }).last(), 1500);
                } },
            { legenda: 'Nova conta cadastra outra gaveta ou banco, com o saldo inicial. A conta padrão é a sugerida ao pagar.',
                acao: async (h) => { await h.clicar('main button:has-text("Nova conta")', 1000); await h.digitar('#fa-name', 'Banco Inter'); await h.digitar('#fa-open', '1500'); await fechar(h); } },
            { legenda: 'Fechamento do caixa do PDV: o dinheiro vai para a gaveta e Pix e cartões vão para o banco quando o operador fecha o caixa.', foto: true,
                acao: async (h) => {
                    await opcao(h, h.page.locator('main :text("Dinheiro vai para")').locator('xpath=following::button[@role="combobox"][1]'), 'Gaveta do caixa');
                    await opcao(h, h.page.locator('main :text("Pix, cartões e transferências vão para")').locator('xpath=following::button[@role="combobox"][1]'), 'Banco do Brasil');
                } },
            { legenda: 'Taxas da maquininha: Pôr taxa cria uma linha por forma, bandeira e faixa de parcelas.',
                acao: async (h) => {
                    await h.clicar('main button:has-text("Pôr taxa")', 800);
                    await h.digitar('#fee-pct-0', '1.99');
                    await h.clicar('main button:has-text("Pôr taxa")', 800);
                    await opcao(h, 'main [aria-label="Forma da linha 2"]', 'Crédito');
                    await h.digitar('#fee-from-1', '2'); await h.digitar('#fee-to-1', '6'); await h.digitar('#fee-pct-1', '3.49');
                } },
            { legenda: 'Clique em Salvar taxas. No fechamento do caixa, a taxa sai do banco num lançamento à parte.', foto: true,
                acao: (h) => h.clicar('main button:has-text("Salvar taxas")', 1500) },
        ],
    },
    {
        video: 'vendas/financeiro-ajustes-e-ficha',
        login: 'admin',
        inicio: '/financeiro?aba=aviso',
        passos: [
            { legenda: 'Ajustes: todo dia, às 8h, o sistema avisa no WhatsApp dos administradores as contas vencidas e as que vencem.', foto: true,
                acao: (h) => h.mostrar('main :text("Como o aviso fica hoje")') },
            { legenda: 'Escolha com quantos dias de antecedência avisar. O quadro mostra como a mensagem fica hoje.',
                acao: (h) => h.digitar('#fa-days', '3') },
            { legenda: 'Multa e juros no atraso: multa em % (uma vez) e juros ao mês, contados por dia de atraso.', foto: true,
                acao: async (h) => { await h.digitar('#fa-fee', '2'); await h.digitar('#fa-interest', '1'); await h.clicar('main :text("Multa e juros no atraso")', 1200); } },
            { legenda: 'Assistente do dono: do telefone do seu perfil, mande #resumo, #hoje, #mes, #saldo, #contas, #top ou #estoque ao WhatsApp da empresa e receba os números na hora.', foto: true,
                acao: (h) => h.mostrar('#fa-assist') },
            { legenda: 'Ligue Mandar o resumo do dia e escolha o horário: o resumo das vendas, do saldo e das contas chega todo dia.',
                acao: async (h) => { await h.clicar('#fa-summary', 1200); await h.mostrar('main :text("Horário do resumo")'); } },
            { legenda: 'Em A receber, a parcela vencida mostra o valor com multa e juros, sem mudar o valor gravado.',
                acao: async (h) => { await aba(h, 'A receber'); await h.mostrar('main :text("Com multa e juros") >> nth=0'); } },
            { legenda: 'Clique no nome do cliente para abrir a ficha financeira.',
                acao: (h) => h.clicar('main button[title="Abrir a ficha financeira"] >> nth=0', 1800) },
            { legenda: 'A ficha junta o que o cliente deve, as vencidas com multa e juros, o limite do crediário, o crédito na loja e as últimas compras.', foto: true,
                acao: (h) => h.esperar(1500) },
            { legenda: 'A ficha também abre no cadastro do contato (Ficha financeira) e no PDV (Ver ficha financeira).',
                acao: (h) => fechar(h) },
        ],
    },
];
