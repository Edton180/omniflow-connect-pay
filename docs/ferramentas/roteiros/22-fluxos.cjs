/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Roteiros dos fluxos do robô: montar um fluxo de boas-vindas com menu e transferência
 * e conhecer os outros blocos e ações do editor (veja docs/ferramentas/gravar-tutoriais.cjs).
 */
const dialogo = (h) => h.page.locator('[role=dialog]').last();
const bloco = (h, tipo) => h.page.locator(`.react-flow__node-${tipo}`).last();
const painel = (h) => h.page.locator('main aside').last();
const opcao = async (h, campo, valor) => { await h.clicar(campo); await h.clicar(h.page.locator('[role=option]').filter({ hasText: valor }).first()); };

/** Arrasta com o mouse, levando junto o cursor desenhado no vídeo. */
async function arrastar(h, de, para) {
    const p = h.page;
    await p.evaluate((a) => window.__tut.move(a.x, a.y), de);
    await p.mouse.move(de.x, de.y, { steps: 6 });
    await p.waitForTimeout(250);
    await p.mouse.down();
    for (let i = 1; i <= 18; i++) {
        const x = de.x + ((para.x - de.x) * i) / 18, y = de.y + ((para.y - de.y) * i) / 18;
        await p.mouse.move(x, y);
        await p.evaluate((a) => window.__tut.move(a.x, a.y), { x, y });
        await p.waitForTimeout(25);
    }
    await p.mouse.up();
    await p.waitForTimeout(500);
}
const quadro = (h) => h.page.locator('.react-flow').boundingBox();
async function posicionar(h, tipo, x, y) {
    const c = await quadro(h), b = await bloco(h, tipo).boundingBox();
    await arrastar(h, { x: b.x + b.width / 2, y: b.y + 12 }, { x: c.x + x, y: c.y + y });
}
async function ligar(h, saida, tipo) {
    const a = await saida.boundingBox(), t = await bloco(h, tipo).locator('.react-flow__handle.target').boundingBox();
    await arrastar(h, { x: a.x + a.width / 2, y: a.y + a.height / 2 }, { x: t.x + t.width / 2, y: t.y + t.height / 2 });
}
const novo = async (h, nome) => { await h.clicar(`aside button:has-text("${nome}")`, 700); };

module.exports = [
    {
        video: 'fluxos/fluxos-do-robo',
        login: 'admin',
        inicio: '/flows',
        passos: [
            { legenda: 'Um fluxo é uma conversa desenhada em blocos ligados por setas. O robô segue o desenho em cada atendimento. Fica em Fluxos do robô (só administrador).',
                acao: (h) => h.mostrar('aside a[href="/flows"]') },
            { legenda: 'Clique em Novo fluxo.',
                acao: (h) => h.clicar('main button:has-text("Novo fluxo")', 1500) },
            { legenda: 'À esquerda ficam os blocos; no meio, o quadro; à direita, as opções do bloco escolhido. Dê um nome ao fluxo.', foto: true,
                acao: (h) => h.digitar('main input[aria-label="Nome do fluxo"]', 'Boas-vindas da loja') },
            { legenda: 'Todo fluxo começa no bloco Início. Arraste os blocos para organizar o quadro.',
                acao: (h) => posicionar(h, 'start', 200, 60) },
            { legenda: 'Clique em Mensagem para pôr um bloco de mensagem no quadro.',
                acao: async (h) => { await novo(h, 'Mensagem'); await posicionar(h, 'message', 200, 190); } },
            { legenda: 'Escreva o texto à direita. {name} vira o nome do cliente.',
                acao: (h) => h.digitar(painel(h).locator('textarea').first(), 'Olá, {name}! Bem-vindo à Bella Moda.') },
            { legenda: 'Ligue os blocos: arraste da bolinha de baixo do Início até o bloco Mensagem.',
                acao: (h) => ligar(h, bloco(h, 'start').locator('.react-flow__handle.source'), 'message') },
            { legenda: 'Agora um Menu de opções. Cada opção tem a sua saída, à direita do bloco.',
                acao: async (h) => { await novo(h, 'Menu de opções'); await posicionar(h, 'menu', 190, 330); await ligar(h, bloco(h, 'message').locator('.react-flow__handle.source'), 'menu'); } },
            { legenda: 'Escreva a pergunta e as opções. + Opção acrescenta mais. Em Como mostrar, escolha texto numerado, botões ou lista.', foto: true,
                acao: async (h) => {
                    await h.digitar(painel(h).locator('textarea').first(), 'Como podemos ajudar?');
                    await h.digitar(painel(h).locator('input').nth(1), 'Comprar');
                    await h.digitar(painel(h).locator('input').nth(2), 'Trocar ou devolver');
                } },
            { legenda: 'Transferir para fila passa o atendimento para a equipe certa. Escolha a fila à direita.',
                acao: async (h) => {
                    await novo(h, 'Transferir para fila'); await posicionar(h, 'queue', 470, 340);
                    await opcao(h, painel(h).locator('[role=combobox]').first(), 'Vendas');
                } },
            { legenda: 'Ligue a saída Comprar à fila Vendas.',
                acao: (h) => ligar(h, bloco(h, 'menu').locator('.react-flow__handle.source').nth(0), 'queue') },
            { legenda: 'Faça o mesmo para Trocar ou devolver, com a fila Suporte.',
                acao: async (h) => {
                    await novo(h, 'Transferir para fila'); await posicionar(h, 'queue', 470, 480);
                    await opcao(h, painel(h).locator('[role=combobox]').first(), 'Suporte');
                    await ligar(h, bloco(h, 'menu').locator('.react-flow__handle.source').nth(1), 'queue');
                } },
            { legenda: 'Clique numa área vazia do quadro: à direita aparecem as opções do fluxo. Avisos aponta blocos soltos ou incompletos; aqui está tudo ligado.', foto: true,
                acao: async (h) => { const c = await quadro(h); await h.page.mouse.click(c.x + 40, c.y + c.height - 120); await h.esperar(600); await h.mostrar(painel(h).locator(':text("Avisos")')); } },
            { legenda: 'Quando o fluxo começa: todo atendimento novo, quando o cliente escreve uma palavra, atendimento vindo de anúncio ou fora do horário.',
                acao: async (h) => { await h.clicar(painel(h).locator('[role=combobox]').first()); await h.esperar(1500); await h.tecla('Escape'); } },
            { legenda: 'Conexões: marque em quais números o fluxo vale. Nenhuma marcada vale para todas.',
                acao: (h) => h.clicar(painel(h).locator('label:has-text("WhatsApp Loja"), :text("WhatsApp Loja")').first()) },
            { legenda: 'Ligue a chave Ativo e clique em Salvar.',
                acao: async (h) => { await h.clicar('main [role=switch]'); await h.clicar('main button:has-text("Salvar")', 1500); } },
            { legenda: 'Pronto: a próxima conversa nova no WhatsApp Loja recebe as boas-vindas e o menu.', foto: true,
                acao: (h) => h.mostrar('.react-flow') },
        ],
    },
    {
        video: 'fluxos/fluxos-blocos-e-acoes',
        login: 'admin',
        inicio: '/flows',
        passos: [
            { legenda: 'A lista mostra cada fluxo, se está ativo ou em rascunho, e o gatilho. Duplicar cria uma cópia desligada; a lixeira apaga.', foto: true,
                acao: (h) => h.mostrar('main button[aria-label="Duplicar"]') },
            { legenda: 'Abra o fluxo para editar.',
                acao: (h) => h.clicar('main :text("Boas-vindas da loja")', 1800) },
            { legenda: 'Clique num bloco para editar. Na Mensagem, + Variação guarda outros jeitos de dizer o mesmo texto: a cada envio sai um sorteado.',
                acao: async (h) => { await h.clicar(bloco(h, 'message').locator(':text("Olá")')); await h.clicar(painel(h).locator('button:has-text("Variação")')); } },
            { legenda: 'Gerar 5 com IA escreve cinco variações usando o provedor de IA da empresa. Revise antes de salvar.', foto: true,
                acao: async (h) => { await h.digitar(painel(h).locator('textarea').nth(1), 'Oi, {name}! Que bom te ver na Bella Moda.'); await h.mostrar(painel(h).locator('button:has-text("Gerar")')); } },
            { legenda: 'Pergunta guarda a resposta numa variável, pode salvar no contato e validar e-mail, telefone, CPF, CNPJ ou número.',
                acao: async (h) => { await novo(h, 'Pergunta'); await posicionar(h, 'question', 120, 600); await h.mostrar(painel(h).locator(':text("Validar a resposta")')); } },
            { legenda: 'Exemplo: pedir o e-mail, guardar como email, salvar no contato e só aceitar e-mail válido.', foto: true,
                acao: async (h) => {
                    await h.digitar(painel(h).locator('textarea').first(), 'Qual é o seu e-mail?');
                    await h.digitar(painel(h).locator('input').first(), 'email');
                    await opcao(h, painel(h).locator('[role=combobox]').nth(0), 'E-mail');
                    await opcao(h, painel(h).locator('[role=combobox]').nth(1), 'E-mail');
                } },
            { legenda: 'Condição (se) separa o caminho: variável igual, contém, preenchida, ou se o contato tem uma etiqueta. Horário separa dentro e fora do horário.',
                acao: async (h) => { await novo(h, 'Condição (se)'); await posicionar(h, 'condition', 420, 600); await h.mostrar(painel(h)); } },
            { legenda: 'Há blocos para mídia, localização, Pix, esperar, transferir para atendente ou IA, tarefa, etiqueta, CRM, sequência, webhook e encerrar.',
                acao: async (h) => { await h.page.locator('main aside').first().evaluate((e) => e.scrollTo({ top: e.scrollHeight, behavior: 'smooth' })); await h.esperar(1800); } },
            { legenda: 'Selecione um bloco (Ctrl + clique para vários) e use Copiar e Colar, ou Ctrl+C e Ctrl+V. Dá para colar em outro fluxo.',
                acao: async (h) => { await h.clicar(bloco(h, 'message').locator(':text("Olá")')); await h.clicar('main button:has-text("Copiar")'); await h.clicar('main button:has-text("Colar")', 1200); } },
            { legenda: 'Organizar arruma os blocos em colunas. Desfazer volta a última mudança.', foto: true,
                acao: async (h) => { await h.clicar('main button:has-text("Organizar")', 1500); } },
            { legenda: 'No bloco Início, Número de teste faz o fluxo rodar só para esse número enquanto você testa.',
                acao: async (h) => { await h.clicar(bloco(h, 'start').locator(':text("Início")')); await h.digitar(painel(h).locator('input').first(), '5511999990000'); } },
            { legenda: 'Clique numa área vazia e troque o gatilho para Quando o cliente escreve uma palavra: informe as palavras separadas por vírgula.', foto: true,
                acao: async (h) => {
                    const c = await quadro(h); await h.page.mouse.click(c.x + c.width - 30, c.y + 30); await h.esperar(600);
                    await opcao(h, painel(h).locator('[role=combobox]').first(), 'palavra');
                    await h.digitar(painel(h).locator('input[placeholder^="Palavras"]'), 'promoção, cupom');
                } },
            { legenda: 'Marque Vale também com a palavra no meio da frase para pegar "cupom" em "vocês têm cupom hoje?".',
                acao: (h) => h.clicar(painel(h).locator('button[role=checkbox]').first()) },
            { legenda: 'Exportar baixa o fluxo em arquivo; Importar traz de volta, até em outra empresa. Clique em Salvar para gravar.',
                acao: async (h) => { await h.mostrar('main button:has-text("Exportar")'); await h.clicar('main button:has-text("Salvar")', 1500); } },
        ],
    },
];
