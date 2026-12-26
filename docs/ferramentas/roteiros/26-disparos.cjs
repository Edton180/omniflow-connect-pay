/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Roteiros do Disparo em massa: público por planilha, horários e prazo, rascunho, aprovação,
 * funil da campanha e modelos de mensagem (veja docs/ferramentas/gravar-tutoriais.cjs).
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const dialogo = (h) => h.page.locator('[role=dialog]').last();
const aba = (h, nome) => h.clicar(`main [role=tab]:has-text("${nome}")`, 1200);
const opcao = (h, texto) => h.clicar(h.page.locator('[role=option]').filter({ hasText: texto }).first(), 700);

/** Planilha de exemplo com telefone, nome e duas colunas que viram variáveis. */
function planilha() {
    const arq = path.join(os.tmpdir(), 'pedidos-para-entrega.csv');
    fs.writeFileSync(arq, 'Telefone;Nome;Número do pedido;Valor\n(11) 98765-0000;Ana Carolina Souza;10234;289,90\n(11) 98765-0137;Bruno Henrique Lima;10235;149,90\n(11) 98765-0548;Eduarda Nunes;10236;412,00\n');
    return arq;
}

module.exports = [
    {
        video: 'ferramentas/disparo-planilha-e-horarios',
        login: 'admin',
        inicio: '/broadcast',
        passos: [
            { legenda: 'Em Disparo em massa, o público pode vir dos Contatos ou de uma Planilha (.xlsx ou .csv, até 50 mil linhas).',
                acao: (h) => h.clicar('main [role=tab]:has-text("Planilha")', 1200) },
            { legenda: 'Baixar planilha modelo traz as colunas prontas. Escolha o arquivo da sua planilha.',
                acao: async (h) => { await h.mostrar('main button:has-text("Baixar planilha modelo"), main button:has-text("planilha modelo")'); await h.page.locator('#sheet-audience').setInputFiles(planilha()); await h.esperar(2000); } },
            { legenda: 'Diga o que é cada coluna: Telefone e Nome. As outras viram variáveis da mensagem, como {{numero_do_pedido}} e {{valor}}.', foto: true,
                acao: (h) => h.mostrar('main :text("Diga o que é cada coluna")') },
            { legenda: 'Quem ainda não é contato é cadastrado. Quem pediu para não receber divulgação fica de fora.',
                acao: (h) => h.mostrar('main :text("telefones prontos")') },
            { legenda: 'Dê o nome, escolha o canal e escreva a mensagem com as variáveis da planilha.',
                acao: async (h) => {
                    await h.digitar('main input[placeholder="Ex: Promoção Dezembro"]', 'Pedidos saindo para entrega');
                    await h.clicar('main button[role=combobox]:has-text("Selecione o canal")', 700); await opcao(h, 'WhatsApp Vendas');
                    await h.digitar('main textarea[placeholder="Digite sua mensagem aqui..."]', 'Oi {{nome}}! Seu pedido {{numero_do_pedido}} de R$ {{valor}} já saiu para entrega.');
                } },
            { legenda: 'Dias e horários de envio: marque os dias e a faixa de horário. Fora da faixa a campanha espera e continua sozinha.', foto: true,
                acao: async (h) => {
                    for (const d of ['Seg', 'Ter', 'Qua', 'Qui', 'Sex']) await h.clicar(`main button:text-is("${d}")`, 250);
                    const horas = h.page.locator('main input[type=time]');
                    await horas.nth(0).fill('09:00'); await horas.nth(1).fill('18:00'); await h.mostrar(horas.nth(1));
                } },
            { legenda: 'Prazo final encerra a campanha: quem não recebeu até lá fica sem receber.',
                acao: (h) => h.mostrar('main :text("Prazo final")') },
            { legenda: 'Rascunho guarda a campanha sem enviar. Ela fica no Histórico com o botão Disparar.',
                acao: (h) => h.clicar('main button:has-text("Rascunho")', 2000) },
            { legenda: 'No Histórico, Disparar manda o rascunho quando você quiser. O envio continua mesmo com a página fechada.', foto: true,
                acao: async (h) => { await aba(h, 'Histórico'); await h.mostrar('main button:has-text("Disparar") >> nth=0'); } },
        ],
    },
    {
        video: 'ferramentas/disparo-aprovacao-e-funil',
        login: 'admin',
        inicio: '/broadcast',
        passos: [
            { legenda: 'O botão Permissões define quem pode disparar: Gestão completa, Criador de campanhas ou Sem acesso. Administradores sempre têm gestão completa.', foto: true,
                acao: async (h) => { await h.clicar('main button:has-text("Permissões")', 1200); await h.mostrar(dialogo(h).locator(':text("Aprovar antes de enviar")')); } },
            { legenda: 'Com Aprovar antes de enviar ligado, as campanhas de quem é criador esperam um gestor aprovar. Cada pessoa também tem o acesso aos modelos.',
                acao: async (h) => { await h.esperar(1500); await h.clicar(dialogo(h).locator('button:has-text("Cancelar")'), 900); } },
            { legenda: 'No Histórico, a campanha Aguardando aprovação mostra Aprovar e Recusar. Ao recusar, escreva o motivo: quem criou vê.', foto: true,
                acao: async (h) => { await aba(h, 'Histórico'); await h.mostrar('main button:has-text("Aprovar") >> nth=0'); } },
            { legenda: 'Clique em Aprovar: a campanha entra na fila de envio.',
                acao: (h) => h.clicar('main button:has-text("Aprovar") >> nth=0', 1800) },
            { legenda: 'Detalhes mostra o funil: enviadas, entregues, lidas e respondidas, e cada envio com a situação.', foto: true,
                acao: async (h) => { await h.clicar(h.page.locator('main :text("Coleção de verão")').first().locator('xpath=ancestor::div[.//button[contains(., "Detalhes")]][1]').locator('button:has-text("Detalhes")'), 1500); await h.mostrar(dialogo(h).locator(':text("Respondidas")').first()); } },
            { legenda: 'Busque pelo nome ou telefone e filtre pela situação. A falha mostra o motivo. Exportar baixa a lista em planilha.',
                acao: async (h) => { await h.clicar(dialogo(h).locator('button[role=combobox]'), 700); await opcao(h, 'Com falha'); await h.mostrar(dialogo(h).locator('button:has-text("Exportar")')); } },
            { legenda: 'Entregue e lida vêm do recibo do canal. Respondida conta quem escreveu até 3 dias depois do envio.',
                acao: (h) => h.tecla('Escape', 900) },
            { legenda: 'Arquivar tira a campanha da lista. As arquivadas ficam no botão Arquivadas.',
                acao: (h) => h.mostrar('main button:has-text("Arquivar") >> nth=0') },
        ],
    },
    {
        video: 'ferramentas/modelos-de-mensagem',
        login: 'admin',
        inicio: '/broadcast',
        passos: [
            { legenda: 'Modelos são textos prontos com variáveis e mídia, para usar no atendimento, nas campanhas, nas sequências e nas agendadas.', foto: true,
                acao: (h) => aba(h, 'Modelos') },
            { legenda: 'Clique em Novo modelo. Dê o título, o atalho e o texto. {{nome}} e {{primeiro_nome}} viram os dados do cliente.',
                acao: async (h) => {
                    await h.clicar('main button:has-text("Novo modelo")', 1000);
                    await h.digitar('#tpl-title', 'Pedido enviado');
                    await h.digitar('#tpl-shortcut', 'enviado');
                    await h.digitar('#tpl-message', 'Oi {{primeiro_nome}}! Seu pedido já foi enviado. Qualquer dúvida, é só chamar.');
                } },
            { legenda: 'Marque onde pode ser usado. Para o atendimento, escolha as filas em que ele aparece. Nada marcado vale em todo lugar.', foto: true,
                acao: async (h) => {
                    await h.clicar(dialogo(h).locator('label:has-text("Atendimento")').first(), 400);
                    await h.clicar(dialogo(h).locator('label:has-text("Campanhas")').first(), 400);
                    await h.clicar(dialogo(h).locator('label:has-text("Vendas")').last(), 600);
                } },
            { legenda: 'Salve. A busca acha pelo título, pelo atalho ou pelo texto, e o filtro mostra os modelos de cada uso.',
                acao: (h) => h.clicar(dialogo(h).locator('button:has-text("Salvar")'), 1500) },
            { legenda: 'Ao compor a campanha, Usar modelo traz o texto (e a mídia) de um modelo marcado para campanhas.', foto: true,
                acao: async (h) => { await aba(h, 'Novo Disparo'); await h.clicar('main button:has-text("Usar modelo")', 1000); await h.mostrar(dialogo(h).locator(':text("Lançamento da coleção")').first()); } },
            { legenda: 'Escolha o modelo e ajuste o texto se precisar.',
                acao: async (h) => { await h.clicar(dialogo(h).locator(':text("Lançamento da coleção")').first(), 1200); await h.mostrar('main textarea[placeholder="Digite sua mensagem aqui..."]'); } },
            { legenda: 'No atendimento, o botão de modelos ao lado da mensagem mostra só os modelos da fila da conversa e já troca o nome do cliente.', foto: true,
                acao: async (h) => {
                    await h.ir('/view-tickets');
                    await h.clicar(h.page.locator('main :text("Ana Carolina Souza")').first(), 1500);
                    await h.clicar('button[aria-label="Modelos de mensagem"]', 1200);
                    await h.mostrar(dialogo(h).locator(':text("Modelos de mensagem")').first());
                } },
            { legenda: 'Em Permissões, cada pessoa tem Modelos: todos, os seus ou só usar.',
                acao: (h) => h.tecla('Escape', 900) },
        ],
    },
];
