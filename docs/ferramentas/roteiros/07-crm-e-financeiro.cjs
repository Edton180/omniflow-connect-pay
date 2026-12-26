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
            { legenda: 'CRM / Kanban é o funil de vendas. No topo: leads, valor em aberto, ganhos, taxa de ganho, ticket médio e valor ganho.', foto: true,
                acao: (h) => h.mostrar('aside a[href="/crm"]') },
            { legenda: 'A barra colorida mostra quantos leads há em cada etapa e a conversão de uma etapa para a outra.',
                acao: (h) => h.mostrar('main [title*="leads ("] >> nth=0') },
            { legenda: 'Cada painel é um funil separado (vendas, pós-venda, recrutamento). Painéis cria, renomeia, duplica e liga a perda automática por dias parado.', foto: true,
                acao: (h) => h.clicar('main button:has-text("Painéis")', 1500) },
            { legenda: 'Feche a janela. Busque pelo nome, e-mail ou telefone, ou filtre uma etapa.',
                acao: async (h) => { await h.clicar(dialogo(h).locator('button:has(svg.lucide-x)').last(), 600); await h.digitar('main input[placeholder^="Buscar leads"]', 'camila', 900); await h.digitar('main input[placeholder^="Buscar leads"]', ''); } },
            { legenda: 'Clique em Novo Lead.',
                acao: (h) => h.clicar('main button:has-text("Novo Lead")', 1000) },
            { legenda: 'Vincule a um contato (nome, e-mail e telefone vêm dele) ou preencha à mão. Informe o valor, a etapa e uma observação.', foto: true,
                acao: async (h) => {
                    await opcao(h, dialogo(h).locator('[role=combobox]').nth(0), 'Marcelo Vieira');
                    await h.digitar(dialogo(h).locator('input[type=number]'), '1850');
                    await h.digitar(dialogo(h).locator('textarea').first(), 'Quer 30 peças da coleção de verão');
                } },
            { legenda: 'Clique em Criar Lead. O cartão entra na etapa escolhida.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Criar Lead")'), 1500) },
            { legenda: 'Arraste o cartão para a próxima etapa quando a negociação avançar.',
                acao: async (h) => { await h.mostrar(lead(h, 'Marcelo Vieira')); await lead(h, 'Marcelo Vieira').dragTo(etapa(h, 'Em negociação')); await h.esperar(1500); } },
            { legenda: 'Passe o mouse no cartão: agendar mensagem, Ganhar, Perder e mandar para a lixeira. Clicar no cartão abre a edição com os lembretes.', foto: true,
                acao: async (h) => { await lead(h, 'Marcelo Vieira').hover(); await h.mostrar(lead(h, 'Marcelo Vieira').locator('button[aria-label="Ganhar"]')); } },
            { legenda: 'Ganhar fecha o negócio com uma comemoração. O cartão sai de Em aberto e entra em Ganhos.',
                acao: async (h) => { await lead(h, 'Marcelo Vieira').hover(); await h.clicar(lead(h, 'Marcelo Vieira').locator('button[aria-label="Ganhar"]'), 2500); } },
            { legenda: 'Perder pede o motivo (preço, sem resposta…). O motivo vai para o relatório de vendas.', foto: true,
                acao: async (h) => {
                    await lead(h, 'Bruno Henrique Lima').hover(); await h.clicar(lead(h, 'Bruno Henrique Lima').locator('button[aria-label="Perder"]'), 1000);
                    await opcao(h, dialogo(h).locator('[role=combobox]').first(), 'Preço');
                    await h.digitar(dialogo(h).locator('textarea'), 'Achou caro o frete');
                } },
            { legenda: 'Clique em Marcar como perdido.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Marcar como perdido")'), 1500) },
            { legenda: 'As abas Em aberto, Ganhos, Perdidos e Todos separam os negócios. Num ganho ou perdido, Reabrir devolve ao funil.',
                acao: async (h) => { await h.clicar('main [role=tab]:has-text("Ganhos")', 1500); await h.clicar('main [role=tab]:has-text("Perdidos")', 1500); await h.clicar('main [role=tab]:has-text("Em aberto")', 800); } },
            { legenda: 'O botão vermelho de atrasados mostra só os cartões com prazo vencido.',
                acao: (h) => h.mostrar('main button:has-text("atrasado")') },
            { legenda: 'Lista mostra tudo numa tabela: mude etapa, valor e prazo direto na linha.', foto: true,
                acao: (h) => h.clicar('main button:has-text("Lista")', 1500) },
            { legenda: 'Calendário mostra os cartões pelo prazo, mês a mês.',
                acao: async (h) => { await h.clicar('main button:has-text("Calendário")', 1500); await h.clicar('main button:has-text("Quadro")', 800); } },
            { legenda: 'A lixeira guarda por 30 dias os cartões apagados. Restaurar devolve o cartão ao funil.',
                acao: async (h) => { await h.clicar('main button[aria-label="Lixeira do CRM"]', 1500); await h.clicar(dialogo(h).locator('button:has(svg.lucide-x)').last(), 600); } },
        ],
    },
    {
        video: 'vendas/crm-automacoes-e-relatorio',
        login: 'admin',
        inicio: '/crm',
        passos: [
            { legenda: 'Etapas cria, colore e reordena as etapas do painel. Cada etapa mostra a conversão em relação à anterior.', foto: true,
                acao: (h) => h.clicar('main button:has-text("Etapas")', 1500) },
            { legenda: 'Automações da etapa: o que acontece quando um cartão entra nela.',
                acao: (h) => h.clicar(dialogo(h).locator('button[title="Automações da etapa"]').nth(2), 1500) },
            { legenda: 'Adicione uma mensagem automática. Use {{primeiro_nome}} para o nome do cliente.', foto: true,
                acao: async (h) => {
                    await opcao(h, dialogo(h).locator('[aria-label="Adicionar automação"]'), 'Mandar mensagem');
                    await h.digitar(dialogo(h).locator('textarea[aria-label="Mensagem"]'), 'Oi {{primeiro_nome}}, acabei de enviar sua proposta! Qualquer dúvida, me chame.');
                } },
            { legenda: 'Também dá para pôr o cliente numa sequência, criar uma tarefa com prazo e pôr uma etiqueta.',
                acao: async (h) => {
                    await opcao(h, dialogo(h).locator('[aria-label="Adicionar automação"]'), 'Criar tarefa');
                    await h.digitar(dialogo(h).locator('input[aria-label="Título da tarefa"]'), 'Ligar para confirmar a proposta');
                    await h.digitar(dialogo(h).locator('input[aria-label="Prazo da tarefa em dias"]'), '2');
                } },
            { legenda: 'Follow-up automático: se o cartão ficar parado e o cliente não responder, manda esta mensagem uma vez.', foto: true,
                acao: async (h) => {
                    await h.digitar(dialogo(h).locator('input[aria-label="Dias para o follow-up"]'), '3');
                    await h.digitar(dialogo(h).locator('textarea[aria-label="Mensagem de follow-up"]'), 'Oi {{primeiro_nome}}, conseguiu ver a proposta? Fico à disposição.');
                } },
            { legenda: 'Clique em Salvar. As mensagens aparecem em Mensagens agendadas e saem pelo canal da última conversa.',
                acao: async (h) => { await h.clicar(dialogo(h).locator('button:has-text("Salvar")'), 1500); await h.clicar(dialogo(h).locator('button:has(svg.lucide-x)').last(), 800); } },
            { legenda: 'Campos cria informações extras nos cartões: texto, número, data, lista ou caixa de marcar.', foto: true,
                acao: async (h) => { await h.clicar('main button:has-text("Campos")', 1500); await h.digitar(dialogo(h).locator('input[placeholder^="Nome do campo"]'), 'Origem'); } },
            { legenda: 'Escolha se o campo vale só neste painel ou em todos e clique em Adicionar campo.',
                acao: async (h) => { await h.clicar(dialogo(h).locator('button:has-text("Adicionar campo")'), 1500); await h.clicar(dialogo(h).locator('button:has(svg.lucide-x)').last(), 800); } },
            { legenda: 'Os campos aparecem ao editar o lead e como colunas na Lista.',
                acao: (h) => h.clicar('main button:has-text("Lista")', 1800) },
            { legenda: 'Relatório mostra o funil do período, os motivos de perda e o que está em aberto em cada etapa.', foto: true,
                acao: async (h) => { await h.clicar('main button:has-text("Quadro")', 600); await h.clicar('main button:has-text("Relatório")', 2000); } },
            { legenda: 'Troque o período para comparar meses.',
                acao: async (h) => { await opcao(h, dialogo(h).locator('[aria-label="Período"]'), '90'); await h.esperar(1500); } },
        ],
    },
    {
        video: 'vendas/contas-a-receber',
        login: 'admin',
        inicio: '/financeiro?aba=receber',
        passos: [
            { legenda: 'Financeiro › A receber mostra as parcelas do crediário e do carnê: pendentes, vencidas, pagas e quantos clientes devem.', foto: true,
                acao: (h) => h.mostrar('aside a[href="/financeiro"]') },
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
