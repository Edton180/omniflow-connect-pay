/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Roteiros do CRM, Contas a Receber, nota fiscal da venda e Relatórios Fiscais
 * (veja docs/ferramentas/gravar-tutoriais.cjs). Usa os leads, o crediário e as vendas do banco de demonstração.
 */
const dialogo = (h) => h.page.locator('[role=dialog]').last();
const opcao = async (h, campo, valor) => { await h.clicar(campo); await h.clicar(h.page.locator('[role=option]').filter({ hasText: valor }).first()); };
const lead = (h, nome) => h.page.locator('main .cursor-grab').filter({ hasText: nome }).first();
const etapa = (h, nome) => h.page.locator('main div.shrink-0.w-72').filter({ has: h.page.locator(`span:text-is("${nome}")`) }).first();

module.exports = [
    {
        video: 'vendas/crm-funil',
        login: 'admin',
        inicio: '/crm',
        passos: [
            { legenda: 'CRM / Kanban é o funil de vendas. No topo: leads, valor no funil, fechamentos, conversão, ticket médio e valor ganho.', foto: true,
                acao: (h) => h.mostrar('aside a[href="/crm"]') },
            { legenda: 'A barra colorida mostra quantos leads há em cada etapa e a conversão de uma etapa para a outra.',
                acao: (h) => h.mostrar('main [title*="leads ("] >> nth=0') },
            { legenda: 'Busque pelo nome, e-mail ou telefone, ou filtre uma etapa.',
                acao: async (h) => { await h.digitar('main input[placeholder^="Buscar leads"]', 'camila', 900); await h.digitar('main input[placeholder^="Buscar leads"]', ''); } },
            { legenda: 'Clique em Novo Lead.',
                acao: (h) => h.clicar('main button:has-text("Novo Lead")', 1000) },
            { legenda: 'Vincule a um contato (nome, e-mail e telefone vêm dele) ou preencha à mão. Informe o valor, a etapa e uma observação.', foto: true,
                acao: async (h) => {
                    await opcao(h, dialogo(h).locator('[role=combobox]').nth(0), 'Marcelo Vieira');
                    await h.digitar(dialogo(h).locator('input[type=number]'), '1850');
                    await h.digitar(dialogo(h).locator('textarea'), 'Quer 30 peças da coleção de verão');
                } },
            { legenda: 'Clique em Criar Lead. O cartão entra na etapa escolhida.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Criar Lead")'), 1500) },
            { legenda: 'Arraste o cartão para a próxima etapa quando a negociação avançar.',
                acao: async (h) => { await h.mostrar(lead(h, 'Marcelo Vieira')); await lead(h, 'Marcelo Vieira').dragTo(etapa(h, 'Em negociação')); await h.esperar(1500); } },
            { legenda: 'Passe o mouse no cartão: o lápis edita, o balão abre a conversa do contato e o X exclui o lead.', foto: true,
                acao: async (h) => { await lead(h, 'Marcelo Vieira').hover(); await h.mostrar(lead(h, 'Marcelo Vieira').locator('button').first()); } },
            { legenda: 'O lápis abre o lead. Em Lembretes, Nova cria uma tarefa com data para você não esquecer o retorno.', foto: true,
                acao: async (h) => { await lead(h, 'Marcelo Vieira').hover(); await h.clicar(lead(h, 'Marcelo Vieira').locator('button').first(), 1000); await h.mostrar(dialogo(h).locator('button:has-text("Nova")')); } },
            { legenda: 'O lembrete aparece no cartão, em vermelho quando atrasado. Feche sem salvar.',
                acao: (h) => h.tecla('Escape') },
            { legenda: 'Etapas cria, colore e remove as etapas do funil. Cada uma mostra a conversão.', foto: true,
                acao: async (h) => { await h.clicar('main button:has-text("Etapas")', 1000); await h.digitar(dialogo(h).locator('input[placeholder^="Nome da nova etapa"]'), 'Pós-venda'); } },
            { legenda: 'Adicionar cria a etapa. Feche sem adicionar.',
                acao: (h) => h.tecla('Escape') },
        ],
    },
    {
        video: 'vendas/contas-a-receber',
        login: 'admin',
        inicio: '/accounts-receivable',
        passos: [
            { legenda: 'Contas a Receber mostra as parcelas do crediário e do carnê: pendentes, vencidas, pagas e quantos clientes devem.', foto: true,
                acao: (h) => h.mostrar('aside a[href="/accounts-receivable"]') },
            { legenda: 'Os gráficos mostram o valor por mês, a situação das parcelas e os clientes que mais devem.',
                acao: (h) => h.mostrar('main :text("Top Clientes")') },
            { legenda: 'Busque pelo cliente ou filtre por situação.',
                acao: async (h) => { await opcao(h, 'main [role=combobox] >> nth=0', 'Vencidas'); await h.esperar(1200); await opcao(h, 'main [role=combobox] >> nth=0', 'Todos'); } },
            { legenda: 'Cada parcela mostra o cliente, o número da parcela, o vencimento e o valor. Vencida fica em vermelho.', foto: true,
                acao: (h) => h.mostrar('main :text("Vencida") >> nth=0') },
            { legenda: 'Cobrar gera Pix, boleto ou link de pagamento pelo meio de pagamento ativo e manda ao cliente pelo WhatsApp.',
                acao: (h) => h.clicar('main button:has-text("Cobrar") >> nth=0', 1000) },
            { legenda: 'Depois de cobrar, o mesmo menu reenvia, confere o pagamento e copia o código Pix ou a linha do boleto.', foto: true,
                acao: (h) => h.esperar(1200) },
            { legenda: 'Recebeu no balcão? Clique em Baixar.',
                acao: async (h) => { await h.tecla('Escape'); await h.clicar('main button:has-text("Baixar") >> nth=0', 1000); } },
            { legenda: 'Escolha como o cliente pagou e clique em Confirmar Pagamento.', foto: true,
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("PIX")')) },
            { legenda: 'A parcela vira Paga, com a data do pagamento.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Confirmar Pagamento")'), 1800) },
        ],
    },
    {
        video: 'vendas/nota-fiscal-da-venda',
        login: 'admin',
        inicio: '/service-orders',
        passos: [
            { legenda: 'A nota fiscal de cada venda fica dentro da venda. Abra uma venda da lista.',
                acao: (h) => h.clicar('main :text("Venda 1001")', 1500) },
            { legenda: 'O quadro Nota fiscal mostra a situação, o número, a série e a chave de acesso. Imprimir DANFE aparece quando o provedor manda o arquivo.', foto: true,
                acao: (h) => h.mostrar(dialogo(h).locator(':text("Nota fiscal (")').first()) },
            { legenda: 'Cancelar pede a justificativa (mínimo 15 letras). A SEFAZ só aceita o cancelamento dentro do prazo.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Cancelar NFC-e")'), 1000) },
            { legenda: 'Escreva o motivo e confirme. Aqui fechamos sem cancelar.', foto: true,
                acao: (h) => h.digitar(dialogo(h).locator('textarea'), 'Venda registrada em duplicidade pelo caixa') },
            { legenda: 'Na NF-e autorizada aparece também Carta de correção, para corrigir dados que não mudam valor nem imposto.',
                acao: async (h) => { await h.tecla('Escape'); await h.tecla('Escape', 1000); } },
            { legenda: 'Venda sem nota mostra onde emitir. Abra outra venda.',
                acao: (h) => h.clicar('main :text("Venda 1003")', 1500) },
            { legenda: 'Escolha o modelo (NFC-e, NF-e), informe o CPF ou CNPJ do cliente se ele quiser e clique em Emitir.', foto: true,
                acao: (h) => h.mostrar(dialogo(h).locator(':text("Nota fiscal (")').first()) },
            { legenda: 'Consultar atualiza a situação na SEFAZ. A emissão é ligada em Configurações › Fiscal.',
                acao: (h) => h.tecla('Escape') },
        ],
    },
    {
        video: 'vendas/relatorios-fiscais',
        login: 'admin',
        inicio: '/fiscal-reports',
        passos: [
            { legenda: 'Relatórios Fiscais mostra vendas, impostos e faturamento do período. Fica no menu do administrador.', foto: true,
                acao: (h) => h.mostrar('aside a[href="/fiscal-reports"]') },
            { legenda: 'Escolha as datas ou use Hoje, 7 dias e Mês. Filtre por loja e vendedor.',
                acao: async (h) => { await h.clicar('main button:has-text("7 dias")', 1000); await h.clicar('main button:has-text("Mês")', 1000); } },
            { legenda: 'Os quadros mostram total vendido, ticket médio, número de vendas, imposto estimado e vendedores.',
                acao: (h) => h.mostrar('main :text("Vendas por Dia")') },
            { legenda: 'Gráficos de vendas por dia, formas de pagamento, vendas por vendedor e itens mais vendidos.', foto: true,
                acao: (h) => h.mostrar('main :text("Itens Mais Vendidos")') },
            { legenda: 'Detalhamento lista cada venda do período.',
                acao: (h) => h.mostrar('main :text("Detalhamento")') },
            { legenda: 'Exportar CSV baixa tudo em planilha para o contador.', foto: true,
                acao: (h) => h.mostrar('main button:has-text("Exportar CSV")') },
        ],
    },
];
