/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Roteiros de ferramentas e relatórios: disparo em massa, sequências, mensagens agendadas, tarefas,
 * agenda, avaliações e relatórios (veja docs/ferramentas/gravar-tutoriais.cjs).
 */
const dialogo = (h) => h.page.locator('[role=dialog]').last();
const aba = (h, nome) => h.clicar(`main [role=tab]:has-text("${nome}")`, 1200);
const opcao = (h, texto) => h.clicar(`[role=option]:has-text("${texto}")`, 700);
const fechar = (h) => h.clicar(dialogo(h).locator('button:has(svg.lucide-x)').last(), 900);

// Amanhã às 9h, no formato do campo de data e hora
function amanha() {
    const d = new Date(Date.now() + 86400000);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T09:00`;
}

module.exports = [
    {
        video: 'ferramentas/disparo-em-massa',
        login: 'admin',
        inicio: '/broadcast',
        passos: [
            { legenda: 'O Disparo em Massa manda a mesma mensagem para muitos contatos, um de cada vez, com intervalo entre os envios.', foto: true,
                acao: (h) => h.mostrar('main :text("Selecionar Contatos")') },
            { legenda: 'Filtre os contatos por canal ou por etiqueta. Aqui vamos escolher só quem tem a etiqueta "cliente".',
                acao: async (h) => { await h.clicar('main button[role=combobox]:has-text("Todas as tags")', 700); await opcao(h, 'cliente'); } },
            { legenda: 'Clique em Selecionar todos (ou marque um a um). O total escolhido aparece logo abaixo do título.',
                acao: (h) => h.clicar('main :text("Selecionar todos")', 900) },
            { legenda: 'Dê um nome à campanha. Ele serve para achar o disparo no histórico.',
                acao: (h) => h.digitar('main input[placeholder="Ex: Promoção Dezembro"]', 'Liquidação de Natal') },
            { legenda: 'Escolha o canal que vai enviar.',
                acao: async (h) => { await h.clicar('main button[role=combobox]:has-text("Selecione o canal")', 700); await opcao(h, 'WhatsApp Vendas'); } },
            { legenda: 'Escreva a mensagem. {{primeiro_nome}} vira o primeiro nome de cada contato.', foto: true,
                acao: (h) => h.digitar('main textarea[placeholder="Digite sua mensagem aqui..."]', 'Oi {{primeiro_nome}}! A liquidação de Natal começou: até 40% de desconto na loja e no site.') },
            { legenda: 'Dá para anexar uma imagem ou um arquivo. Em Agendar, escolha o dia e a hora para o disparo começar sozinho.',
                acao: async (h) => { await h.mostrar('main input[type="datetime-local"]'); await h.page.fill('main input[type="datetime-local"]', amanha()); await h.esperar(600); } },
            { legenda: 'O intervalo entre mensagens protege o número. 5 segundos é o recomendado; intervalos maiores reduzem o risco de bloqueio.',
                acao: (h) => h.mostrar('main :text("Intervalo entre mensagens")') },
            { legenda: 'Clique no botão de envio. Com data marcada, a campanha fica agendada.',
                acao: (h) => h.clicar('main button:has-text("Agendar para")', 2000) },
            { legenda: 'No Histórico ficam as campanhas com a situação, quantos receberam e quantos falharam.', foto: true,
                acao: (h) => aba(h, 'Histórico') },
            { legenda: 'Uma campanha em andamento pode ser pausada e retomada. Cancelar para os envios que ainda não saíram.',
                acao: (h) => h.mostrar('main button:has-text("Pausar"), main button:has-text("Cancelar")') },
        ],
    },
    {
        video: 'ferramentas/sequencias',
        login: 'admin',
        inicio: '/broadcast',
        passos: [
            { legenda: 'Sequências mandam várias mensagens com dias ou horas entre elas, para acompanhar o cliente depois da compra ou do orçamento.',
                acao: (h) => aba(h, 'Sequências') },
            { legenda: 'Clique em Nova sequência.', foto: true,
                acao: (h) => h.clicar('main button:has-text("Nova sequência")', 1200) },
            { legenda: 'Dê um nome e escolha o canal que envia.',
                acao: async (h) => {
                    await h.digitar(dialogo(h).locator('input[placeholder^="Ex.: Pós-venda"]'), 'Pós-venda');
                    await h.clicar(dialogo(h).locator('button[role=combobox]').first(), 700);
                    await opcao(h, 'WhatsApp Vendas');
                } },
            { legenda: 'Escolha o horário e os dias em que a sequência pode enviar. Fora deles, a etapa espera a próxima janela.',
                acao: (h) => h.mostrar(dialogo(h).locator(':text("Envia das")')) },
            { legenda: 'Parar quando o cliente responder tira o contato da sequência assim que ele escreve.',
                acao: (h) => h.mostrar(dialogo(h).locator(':text("Parar quando o cliente responder")')) },
            { legenda: 'Etapa 1: quanto tempo esperar e a mensagem. A etapa também pode chamar um fluxo do robô.', foto: true,
                acao: async (h) => {
                    await h.digitar(dialogo(h).locator('input[aria-label="Intervalo da etapa 1"]'), '1');
                    await h.clicar(dialogo(h).locator('button[role=combobox]:has-text("minutos")').first(), 700);
                    await opcao(h, 'dias');
                    await h.digitar(dialogo(h).locator('textarea').first(), 'Oi {{primeiro_nome}}, tudo certo com o pedido? Qualquer dúvida é só responder aqui.');
                } },
            { legenda: 'Clique em Adicionar etapa para a próxima mensagem.',
                acao: async (h) => {
                    await h.clicar(dialogo(h).locator('button:has-text("Adicionar etapa")'), 900);
                    await h.digitar(dialogo(h).locator('textarea').nth(1), 'Oi {{primeiro_nome}}! Que tal contar como foi a sua experiência? Sua opinião ajuda muito.');
                } },
            { legenda: 'No fim da última etapa, a sequência encerra ou recomeça. Clique em Salvar.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Salvar")'), 1500) },
            { legenda: 'Inscreva os contatos: escolha um a um ou todos de uma etiqueta.', foto: true,
                acao: (h) => h.clicar('main button:has-text("Inscrever contatos")', 1200) },
            { legenda: 'Feche e veja os Inscritos: onde cada contato está e quando sai a próxima etapa. Também entram por fluxo do robô e pelas automações do CRM.',
                acao: async (h) => { await fechar(h); await h.mostrar('main button:has-text("Inscritos")'); } },
        ],
    },
    {
        video: 'ferramentas/mensagens-agendadas',
        login: 'admin',
        inicio: '/scheduled-messages',
        passos: [
            { legenda: 'Mensagens agendadas saem sozinhas no dia e na hora marcados, pelo canal escolhido.', foto: true,
                acao: (h) => h.mostrar('main :text("Nova mensagem agendada")') },
            { legenda: 'Busque o contato pelo nome, telefone ou e-mail. Também dá para agendar direto da conversa e do card do CRM.',
                acao: async (h) => { await h.digitar('main input[placeholder="Nome, telefone ou e-mail"]', 'Camila'); await h.clicar('main button:has-text("Camila Rocha")', 900); } },
            { legenda: 'Clique em Agendar.',
                acao: (h) => h.clicar('main button:has-text("Agendar") >> nth=0', 1200) },
            { legenda: 'Escolha quando: atalhos como Amanhã às 9h ou Próxima segunda, ou uma data e hora.', foto: true,
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Amanhã às 9h")'), 800) },
            { legenda: 'Escolha o canal que vai enviar.',
                acao: async (h) => { await h.clicar(dialogo(h).locator('button[role=combobox]').first(), 700); await opcao(h, 'WhatsApp Vendas'); } },
            { legenda: 'Escreva a mensagem (ou use uma resposta rápida). Em vez de mensagem, dá para iniciar um fluxo do robô.',
                acao: (h) => h.digitar(dialogo(h).locator('textarea'), 'Oi {{primeiro_nome}}! Passando para lembrar da sua prova de roupas amanhã às 15h.') },
            { legenda: 'Clique em Agendar.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Agendar")').last(), 1500) },
            { legenda: 'Em Próximas ficam as que ainda vão sair. Reagendar muda a data; Cancelar desiste do envio.', foto: true,
                acao: (h) => h.mostrar('main button:has-text("Reagendar")') },
            { legenda: 'Marque várias com Selecionar para cancelar de uma vez. As abas Enviadas, Falhas e Canceladas guardam o histórico.',
                acao: (h) => aba(h, 'Enviadas') },
        ],
    },
    {
        video: 'ferramentas/tarefas',
        login: 'admin',
        inicio: '/tasks',
        passos: [
            { legenda: 'Tarefas organizam o que a equipe precisa fazer, com prazo, prioridade e responsável.', foto: true,
                acao: (h) => h.mostrar('main :text("Tarefas")') },
            { legenda: 'Clique em Nova tarefa.',
                acao: (h) => h.clicar('main button:has-text("Nova tarefa")', 1200) },
            { legenda: 'Escreva o título e, se quiser, uma descrição.',
                acao: async (h) => {
                    await h.digitar(dialogo(h).locator('input[placeholder^="Ex.: Ligar"]'), 'Ligar para confirmar a entrega do pedido 4521');
                    await h.digitar(dialogo(h).locator('textarea'), 'Cliente pediu retorno até o fim do dia.');
                } },
            { legenda: 'Marque o prazo. Na hora marcada, o responsável recebe o lembrete.',
                acao: async (h) => { await h.mostrar(dialogo(h).locator('input[type="datetime-local"]')); await h.page.fill('[role=dialog] input[type="datetime-local"]', amanha()); await h.esperar(600); } },
            { legenda: 'Escolha a prioridade e o responsável. A tarefa aparece para ele e no sino de avisos.', foto: true,
                acao: async (h) => { await h.clicar(dialogo(h).locator('button[role=combobox]:has-text("Média")'), 700); await opcao(h, 'Alta'); } },
            { legenda: 'Ligue a tarefa a um contato para abrir a conversa dele com um clique.',
                acao: async (h) => { await h.digitar(dialogo(h).locator('input[placeholder="Buscar por nome ou telefone"]'), 'Bruno'); await h.esperar(900); await h.clicar(dialogo(h).locator('button[role=combobox]:has-text("Sem contato")'), 700); await opcao(h, 'Bruno Henrique Lima'); } },
            { legenda: 'Clique em Salvar.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Salvar")'), 1500) },
            { legenda: 'As abas separam Abertas, Atrasadas e Concluídas. Minhas tarefas mostra só as suas.', foto: true,
                acao: (h) => h.mostrar('main [role=tab]:has-text("Atrasadas")') },
            { legenda: 'Marque a caixa da tarefa para concluir. Ela vai para Concluídas.',
                acao: (h) => aba(h, 'Concluídas') },
        ],
    },
    {
        video: 'ferramentas/agenda',
        login: 'admin',
        inicio: '/calendar',
        passos: [
            { legenda: 'A Agenda mostra os compromissos da equipe por semana ou por mês.', foto: true,
                acao: (h) => h.mostrar('main :text("Agenda")') },
            { legenda: 'Troque para a visão do mês.',
                acao: (h) => h.clicar('main button:has-text("Mês")', 1200) },
            { legenda: 'Clique em Agendar para marcar um compromisso.',
                acao: (h) => h.clicar('main button:has-text("Agendar")', 1200) },
            { legenda: 'Preencha título, início e fim. Ligue ao contato, escolha a situação e o local.', foto: true,
                acao: async (h) => {
                    await h.digitar(dialogo(h).locator('input').first(), 'Prova de roupas - Camila Rocha');
                    for (const [i, hora] of [[0, '15:00'], [1, '16:00']]) { await h.mostrar(dialogo(h).locator('input[type="datetime-local"]').nth(i), 500); await dialogo(h).locator('input[type="datetime-local"]').nth(i).fill(amanha().replace('09:00', hora)); }
                    await h.clicar(dialogo(h).locator('button[role=combobox]:has-text("Selecionar")'), 700);
                    await opcao(h, 'Camila Rocha');
                    await h.digitar(dialogo(h).locator('input[placeholder="Local do compromisso"]'), 'Loja Matriz');
                } },
            { legenda: 'Clique em Salvar. O compromisso aparece na agenda.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Salvar")'), 1500) },
            { legenda: 'Google Calendar liga a agenda à conta Google: os compromissos aparecem nos dois lugares.', foto: true,
                acao: (h) => h.mostrar('main button:has-text("Google Calendar")') },
        ],
    },
    {
        video: 'relatorios/avaliacoes-e-ranking',
        login: 'admin',
        inicio: '/evaluation-ranking',
        passos: [
            { legenda: 'Avaliações reúne as notas que os clientes dão no fim do atendimento.', foto: true,
                acao: (h) => h.mostrar('main :text("Estatísticas Gerais")') },
            { legenda: 'Top 5 agentes e a distribuição das notas mostram quem atende melhor e como as notas se espalham.',
                acao: (h) => h.mostrar('main :text("Distribuição de Notas")') },
            { legenda: 'O Ranking de agentes lista todos, com média, quantidade de avaliações e posição.', foto: true,
                acao: (h) => h.mostrar('main :text-is("Ranking de Agentes")') },
            { legenda: 'A aba Relatório de CSAT mostra a porcentagem de clientes satisfeitos, a média, as respostas e a taxa de resposta.', foto: true,
                acao: (h) => aba(h, 'Relatório de CSAT') },
            { legenda: 'Escolha o período: 7, 30 ou 90 dias, ou os últimos 12 meses.',
                acao: async (h) => { await h.clicar('main button[aria-label="Período"]', 700); await opcao(h, '90'); } },
            { legenda: 'O gráfico CSAT por mês compara os últimos 12 meses.',
                acao: (h) => h.mostrar('main :text("CSAT por mês")', 1500) },
            { legenda: 'Logo abaixo, o CSAT por equipe, por atendente e por canal, com as respostas, a média e os insatisfeitos.', foto: true,
                acao: (h) => h.mostrar('main :text("Por atendente")', 1500) },
            { legenda: 'Em Últimos comentários, leia o que os clientes escreveram, com a nota e o atendente.',
                acao: (h) => h.mostrar('main :text("Últimos comentários")', 1500) },
            { legenda: 'Na aba Painel ficam os gráficos dos últimos 7 dias e as avaliações recentes, com os comentários.', foto: true,
                acao: (h) => aba(h, 'Painel') },
            { legenda: 'Veja as avaliações mais recentes.',
                acao: (h) => h.mostrar('main :text("Avaliações Recentes")') },
        ],
    },
    {
        video: 'relatorios/relatorios-de-atendimento',
        login: 'admin',
        inicio: '/advanced-analytics',
        passos: [
            { legenda: 'Relatórios mostra o volume e o desempenho dos atendimentos. Escolha o período no alto.', foto: true,
                acao: (h) => h.mostrar('main :text("Volume de Tickets por Dia")') },
            { legenda: 'Troque o período para os últimos 30 dias.',
                acao: async (h) => { await h.clicar('main button[role=combobox]:has-text("Últimos 7 dias")', 700); await opcao(h, '30'); } },
            { legenda: 'Canais: quantos atendimentos chegaram por cada canal.',
                acao: (h) => aba(h, 'Canais') },
            { legenda: 'Agentes: desempenho de cada atendente, com a situação dos atendimentos.', foto: true,
                acao: (h) => aba(h, 'Agentes') },
            { legenda: 'Horários: os horários de pico, para montar a escala da equipe.',
                acao: (h) => aba(h, 'Horários') },
            { legenda: 'Desempenho: a 1ª resposta e a duração pela mediana, a capacidade (novos x encerrados) e o CSAT.', foto: true,
                acao: (h) => aba(h, 'Desempenho') },
            { legenda: 'Mais abaixo, a qualidade por equipe e por atendente.',
                acao: (h) => h.rolar(700, 1500) },
            { legenda: 'WhatsApp oficial: as mensagens contadas pela Meta, quantas foram cobradas e o custo estimado, por categoria, número, equipe e autor.', foto: true,
                acao: (h) => aba(h, 'WhatsApp oficial') },
            { legenda: 'Anúncios: investimento, conversas e cards do CRM por campanha, com custo por conversa, CPL e retorno (ROAS).', foto: true,
                acao: (h) => aba(h, 'Anúncios') },
            { legenda: 'Para conectar as contas do Meta Ads e do Google Ads, veja o tutorial Anúncios e origem dos clientes.',
                acao: (h) => h.mostrar('main :text("Campanhas")', 1500) },
        ],
    },
    {
        video: 'relatorios/exportar-e-acoes-em-massa',
        login: 'admin',
        inicio: '/advanced-analytics?aba=exportar',
        passos: [
            { legenda: 'Na aba Exportar, escolha o tipo de relatório e o período.', foto: true,
                acao: (h) => h.mostrar('main :text("Tipo de Relatório")') },
            { legenda: 'Baixe em PDF ou Excel.',
                acao: (h) => h.mostrar('main button:has-text("Exportar Excel")') },
            { legenda: 'Ações em massa nos atendimentos: filtre por situação, fila, conexão e data de abertura.', foto: true,
                acao: (h) => h.mostrar('main :text("Ações em massa nos atendimentos")') },
            { legenda: 'Clique em Contar atendimentos para ver quantos entram no filtro.',
                acao: (h) => h.clicar('main button:has-text("Contar atendimentos")', 1500) },
            { legenda: 'Exportar mensagens gera um .zip com as conversas. Encerrar atendimentos fecha todos de uma vez. As duas pedem um código enviado por e-mail.', foto: true,
                acao: (h) => h.mostrar('main button:has-text("Encerrar atendimentos")') },
        ],
    },
];
