/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Roteiro dos fluxos do robô: botão Testar, menu com opções de outro sistema e bloco
 * Modelo do WhatsApp (veja docs/ferramentas/gravar-tutoriais.cjs).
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

const teste = (h) => h.page.locator('[role=dialog]').last();
const falar = async (h, texto) => { await h.digitar(teste(h).locator('input').last(), texto); await h.clicar(teste(h).locator('button[aria-label="Enviar"]'), 1500); };

module.exports = [
    {
        video: 'fluxos/fluxos-testar-e-integracoes',
        login: 'admin',
        inicio: '/flows',
        passos: [
            { legenda: 'Vamos montar um fluxo curto para agendar visita e testar antes de ligar.',
                acao: async (h) => { await h.clicar('main button:has-text("Novo fluxo")', 1500); await h.digitar('main input[aria-label="Nome do fluxo"]', 'Agendar visita'); await posicionar(h, 'start', 200, 50); } },
            { legenda: 'Uma Mensagem de boas-vindas ligada ao Início.',
                acao: async (h) => {
                    await novo(h, 'Mensagem'); await posicionar(h, 'message', 200, 170);
                    await h.digitar(painel(h).locator('textarea').first(), 'Olá, {name}! Vamos agendar sua visita à loja.');
                    await ligar(h, bloco(h, 'start').locator('.react-flow__handle.source'), 'message');
                } },
            { legenda: 'Um Menu de opções com os dias.',
                acao: async (h) => {
                    await novo(h, 'Menu de opções'); await posicionar(h, 'menu', 190, 300);
                    await ligar(h, bloco(h, 'message').locator('.react-flow__handle.source'), 'menu');
                    await h.digitar(painel(h).locator('textarea').first(), 'Qual dia fica melhor?');
                    await h.digitar(painel(h).locator('input').nth(1), 'Sábado');
                    await h.digitar(painel(h).locator('input').nth(2), 'Domingo');
                } },
            { legenda: 'Testar abre uma conversa com o fluxo como se você fosse o cliente. Usa o desenho atual, mesmo sem salvar, e nada é enviado.', foto: true,
                acao: async (h) => { await h.clicar('main button:has-text("Testar")', 1200); await falar(h, 'oi'); } },
            { legenda: 'Responda como o cliente. Ações como transferir e etiquetar só aparecem descritas. Recomeçar volta ao início.', foto: true,
                acao: async (h) => { await falar(h, '1'); await h.mostrar(teste(h).locator('button[aria-label="Recomeçar"]')); } },
            { legenda: 'Feche o teste. Agora as opções do menu vindas de outro sistema.',
                acao: (h) => h.tecla('Escape', 900) },
            { legenda: 'No Menu, marque Opções de outro sistema e informe o endereço (GET). Variáveis como {cidade} entram no endereço.',
                acao: async (h) => {
                    await h.clicar(bloco(h, 'menu').locator(':text("Qual dia")').first(), 800);
                    await h.clicar(painel(h).locator('label:has-text("Opções de outro sistema")'), 900);
                    const url = painel(h).locator('input[placeholder^="https://api.suaempresa.com"]');
                    await url.fill(''); await h.digitar(url, 'https://api.suaempresa.com/horarios?loja={cidade}');
                } },
            { legenda: 'Diga onde está a lista no JSON e quais campos são o texto e o valor de cada opção. A escolhida fica guardada na variável.', foto: true,
                acao: async (h) => {
                    await h.digitar(painel(h).locator('input[placeholder^="Onde está a lista"]'), 'data.slots');
                    await h.mostrar(painel(h).locator(':text("Opções de outro sistema")'));
                } },
            { legenda: 'Se o outro sistema não responder, o fluxo segue pela saída Sem opções.',
                acao: (h) => h.esperar(1500) },
            { legenda: 'Modelo do WhatsApp manda um modelo aprovado pela Meta. Serve para falar com quem não escreveu nas últimas 24 horas.', foto: true,
                acao: async (h) => { await novo(h, 'Modelo do WhatsApp'); await posicionar(h, 'template', 470, 420); await h.mostrar(painel(h).locator(':text("Modelo aprovado"), :text("Conexão")').first()); } },
            { legenda: 'Escolha a conexão oficial e o modelo aprovado (Novo modelo cria um ali mesmo) e preencha as variáveis. Nas outras conexões vai o texto alternativo.',
                acao: async (h) => {
                    await h.clicar(painel(h).locator('[role=combobox]').first(), 800);
                    const op = h.page.locator('[role=option]').first();
                    if (await op.count()) { await h.clicar(op, 1500); const m = painel(h).locator('[role=combobox]').nth(1); if (await m.count()) { await h.clicar(m, 800); const o = h.page.locator('[role=option]').first(); if (await o.count()) await h.clicar(o, 1200); else await h.tecla('Escape'); } }
                    else await h.tecla('Escape');
                    await h.esperar(1200);
                } },
        ],
    },
];
