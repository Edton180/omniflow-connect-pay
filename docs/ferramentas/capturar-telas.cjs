/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 * Desenvolvido por Edton Braz - https://www.linkedin.com/in/edton-braz-8b61732a0
 */

/*
 * Refaz as capturas de tela da documentação (docs/screenshots) com o Playwright.
 *
 * Preparação (banco de demonstração separado, nunca o de produção):
 *   php artisan migrate:fresh --seed && php artisan db:seed --class=DemoSeeder
 *   npm run build && php -S 127.0.0.1:8000 -t public server.php
 *
 * Uso:
 *   node docs/ferramentas/capturar-telas.cjs
 *
 * Variáveis opcionais: BASE_URL (padrão http://127.0.0.1:8000), ADMIN_LOGIN, ADMIN_SENHA,
 * AGENTE_LOGIN, AGENTE_SENHA. A barra lateral é lida da própria tela, então um item novo
 * ganha captura sem mudar este arquivo. As abas de cada tela também são capturadas (pasta
 * abas/), e o PDV é percorrido do começo ao fim (venda, pagamento, maquininhas, caixa).
 * Telas que falham são puladas e listadas no fim.
 */
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');

const BASE = (process.env.BASE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
const ADMIN = [process.env.ADMIN_LOGIN || 'admin@demo.omniflow', process.env.ADMIN_SENHA || 'demo12345'];
const AGENT = [process.env.AGENTE_LOGIN || 'atendente@demo.omniflow', process.env.AGENTE_SENHA || 'demo12345'];
const OUT = path.join(__dirname, '..', 'screenshots');
const SIDEBAR = path.join(OUT, 'barra-lateral');
const DESKTOP = { width: 1440, height: 900 };
const CONTEXT = { viewport: DESKTOP, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', colorScheme: 'light' };
const skipped = [];

const slug = (text) => text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function settle(page) {
    await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {});
    await page.evaluate(() => document.fonts && document.fonts.ready).catch(() => {});
    await page.waitForTimeout(900);
}

async function shot(page, file, options = {}) {
    await settle(page);
    const target = path.join(OUT, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    if (options.element) {
        await page.locator(options.element).first().screenshot({ path: target });
    } else {
        await page.screenshot({ path: target, fullPage: !!options.fullPage });
    }
    console.log('  ' + file);
}

async function open(page, url, file, options = {}) {
    try {
        await page.goto(BASE + url);
        await settle(page);
        let now = page.url().replace(BASE, '');
        // Sessão caiu no meio (ex.: limite de requisições): entra de novo e tenta outra vez
        if (now.startsWith('/auth') && !url.startsWith('/auth') && page.__login) {
            console.log('  (sessão caiu em ' + url + ', entrando de novo)');
            await login(page, page.__login);
            await page.goto(BASE + url);
            await settle(page);
            now = page.url().replace(BASE, '');
        }
        if (!options.allowRedirect && now.split('?')[0] !== url.split('?')[0]) {
            skipped.push(`${file} (${url} foi para ${now})`);
            return false;
        }
        await shot(page, file, options);
        return true;
    } catch (e) {
        skipped.push(`${file} (${e.message.split('\n')[0]})`);
        return false;
    }
}

async function login(page, [email, password]) {
    page.__login = [email, password];
    await page.goto(BASE + '/auth');
    await page.fill('input[type=email]', email);
    await page.fill('input[type=password]', password);
    await page.keyboard.press('Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/auth'), { timeout: 15000 });
    await settle(page);
}

/** Clica em cada aba da tela aberta (as que não estavam abertas) e captura. Ignora a barra lateral e janelas. */
async function tabs(page, base) {
    const all = page.locator('[role=tab]:not(aside [role=tab]):not([role=dialog] [role=tab])');
    const labels = [];
    for (let i = 0; i < (await all.count().catch(() => 0)); i++) {
        const tab = all.nth(i);
        if ((await tab.getAttribute('aria-selected')) === 'true' || !(await tab.isVisible().catch(() => false))) continue;
        // só a primeira linha: abas com contador ("Abertos\n7") mudam de número a cada atualização
        const label = (await tab.innerText().catch(() => '')).split('\n')[0].trim();
        if (label && !labels.includes(label)) labels.push(label);
    }
    for (const label of labels) {
        const file = `abas/${base}--${slug(label)}.png`;
        try {
            await all.filter({ hasText: label }).first().click({ timeout: 3000 });
            await shot(page, file);
        } catch (e) {
            skipped.push(`${file} (${e.message.split('\n')[0]})`);
        }
    }
}

/** Itens da barra lateral, na ordem em que aparecem (grupos recolhidos são abertos antes). */
async function sidebarItems(page) {
    const closed = page.locator('aside [aria-expanded="false"]');
    for (let i = (await closed.count()) - 1; i >= 0; i--) {
        await closed.nth(i).click({ timeout: 1000 }).catch(() => {});
        await page.waitForTimeout(150);
    }
    const items = await page.$$eval('aside a[href^="/"]', (links) => links.map((a) => ({ href: a.getAttribute('href'), label: a.innerText.split('\n')[0].trim() })));
    const seen = new Set();
    return items.filter((i) => i.label && !seen.has(i.href) && seen.add(i.href));
}

async function publicPages(browser) {
    console.log('Páginas públicas');
    const page = await browser.newPage(CONTEXT);
    await open(page, '/', '02-pagina-inicial.png', { fullPage: true });
    await open(page, '/auth', '01-login.png');
    await open(page, '/signup', '03-cadastro.png');
    // Login com a marca da empresa (só aparece a logo quando a empresa pôs a dela em Sua marca)
    await open(page, '/entrar/' + (process.env.EMPRESA_SLUG || 'bella-moda'), 'empresa/login-da-empresa.png');
    await page.close();
}

async function system(browser) {
    console.log('Sistema (super admin)');
    const page = await browser.newPage(CONTEXT);
    await login(page, ADMIN);

    // Não apaga a pasta: capturas feitas à mão (PDV, chamadas, BOB conectando) ficam lá e só as da barra são refeitas.
    fs.mkdirSync(SIDEBAR, { recursive: true });
    for (const item of await sidebarItems(page)) {
        if (await open(page, item.href, `barra-lateral/${slug(item.label)}.png`)) await tabs(page, slug(item.label));
    }
    await open(page, '/help-center', 'empresa/central-de-ajuda.png');

    // Atendimentos: quadro de tickets (lista e kanban), chat e uma conversa aberta pelo quadro
    await open(page, '/view-tickets?visao=quadro&modo=lista', '04-tickets-lista.png');
    await open(page, '/view-tickets', '05-tickets-chat.png');
    await page.goto(BASE + '/view-tickets?visao=quadro&modo=lista');
    await settle(page);
    const row = page.locator('tbody tr').first();
    const hasTicket = (await row.count()) > 0;
    if (hasTicket) {
        await row.click().catch(() => {});
        await page.waitForURL((u) => !u.search.includes('visao=quadro'), { timeout: 8000 }).catch(() => {});
    }
    if (hasTicket && !page.url().includes('visao=quadro')) await shot(page, '06-conversa.png');
    else skipped.push('06-conversa.png (nenhum ticket na lista)');

    await open(page, '/view-tickets?visao=quadro&modo=kanban', '07-kanban.png');
    // Telas da empresa (administrador da empresa)
    for (const [url, file] of [['/tenant/settings', 'configuracoes-da-empresa'], ['/tenant/invoices', 'faturas-da-empresa'], ['/whatsapp-templates', 'modelos-de-mensagem']]) {
        if (await open(page, url, `empresa/${file}.png`)) await tabs(page, file);
    }
    // Sua marca (logo da empresa e da nota fiscal), no meio da aba Empresa
    await page.goto(BASE + '/tenant/settings');
    await settle(page);
    const brand = page.getByText('Sua marca', { exact: true });
    if (await brand.count()) {
        await brand.first().scrollIntoViewIfNeeded();
        await page.evaluate(() => window.scrollBy(0, -100));
        await shot(page, 'empresa/sua-marca.png');
    } else skipped.push('empresa/sua-marca.png (quadro não encontrado)');
    // Nota fiscal direto na SEFAZ: provedor e certificado A1, na aba Fiscal
    const fiscalTab = page.locator('[role=tab]', { hasText: /^Fiscal$/ });
    if (await fiscalTab.count()) {
        await fiscalTab.first().click();
        await page.waitForTimeout(800);
        const cert = page.getByText('Certificado digital A1', { exact: true });
        if (await cert.count()) {
            await cert.first().scrollIntoViewIfNeeded();
            await page.evaluate(() => window.scrollBy(0, -360));
            await shot(page, 'empresa/sefaz-direto.png');
        } else skipped.push('empresa/sefaz-direto.png (empresa sem o provedor SEFAZ direto)');
        const nfse = page.getByText('NFS-e (nota de serviço) pelo emissor nacional', { exact: true });
        if (await nfse.count()) {
            await nfse.first().scrollIntoViewIfNeeded();
            await page.evaluate(() => window.scrollBy(0, -260));
            await shot(page, 'empresa/nfse-nacional.png');
        } else skipped.push('empresa/nfse-nacional.png (empresa sem o provedor SEFAZ direto)');
    }
    await open(page, '/sales-funnel', '08-funil-de-vendas.png');
    await open(page, '/profile', '09-perfil.png');
    await open(page, '/scheduled-messages', '16-mensagens-agendadas.png');
    await open(page, '/api-tokens', '17-api-e-tokens.png');
    await open(page, '/webchat-setup', '10-chat-do-site.png');

    // Disparos: histórico de campanhas
    await page.goto(BASE + '/broadcast');
    await settle(page);
    const history = page.locator('[role=tab]', { hasText: /Histórico/ });
    if (await history.count()) {
        await history.first().click();
        await shot(page, '11-disparos-historico.png');
    }

    // Tema escuro
    const dark = await browser.newPage({ ...CONTEXT, colorScheme: 'dark' });
    await dark.context().addCookies(await page.context().cookies());
    await dark.addInitScript(() => { try { localStorage.setItem('theme', 'dark'); localStorage.setItem('vite-ui-theme', 'dark'); } catch (e) {} });
    await open(dark, '/dashboard', '12-tema-escuro.png');
    await dark.close();

    // Celular e tablet
    for (const [viewport, file] of [[{ width: 390, height: 844 }, '13-celular.png'], [{ width: 820, height: 1180 }, '14-tablet.png']]) {
        const small = await browser.newPage({ ...CONTEXT, viewport });
        await small.context().addCookies(await page.context().cookies());
        await open(small, '/dashboard', file);
        await small.close();
    }
    await page.close();
}

/** PDV: tela de venda, pagamento, venda finalizada, caixa, maquininhas e conciliação. */
async function pdv(browser) {
    console.log('PDV');
    const page = await browser.newPage(CONTEXT);
    await login(page, ADMIN);
    const dialog = () => page.locator('[role=dialog]').last();
    const step = async (file, action) => {
        try {
            await action();
            await shot(page, `barra-lateral/${file}.png`);
        } catch (e) {
            skipped.push(`barra-lateral/${file}.png (${e.message.split('\n')[0]})`);
        }
    };
    const home = async () => {
        await page.goto(BASE + '/service-orders');
        await settle(page);
    };
    const add = async (term) => {
        const search = page.locator('[role=dialog] input').first();
        await search.fill(term);
        await page.waitForTimeout(900);
        await page.keyboard.press('Enter');
        await page.waitForTimeout(500);
        await page.keyboard.press('Enter');
        await page.waitForTimeout(500);
    };

    // Menus do cabeçalho do PDV (Pedidos, Relatórios, Configurar, Caixa)
    const menu = async (group, item) => {
        await (group === 'Ações do caixa' ? page.locator('button[aria-label="Ações do caixa"]') : page.locator('button[aria-haspopup=menu]').filter({ hasText: group })).first().click();
        await page.getByRole('menuitem', { name: item }).click();
    };
    await home();
    await shot(page, 'barra-lateral/pdv-vendas-do-caixa.png');
    await step('pdv-configuracoes-do-caixa', async () => {
        await menu(/Configurar/, /Configurações do caixa/);
        await page.waitForTimeout(800);
        await dialog().locator('input[maxlength="77"]').fill('financeiro@bellamoda.com.br');
        await dialog().locator('input[maxlength="25"]').fill('Bella Moda');
        await dialog().locator('input[maxlength="15"]').fill('Sao Paulo');
    });
    await step('pdv-tabelas-de-preco', async () => {
        await page.getByRole('button', { name: 'Abrir tabelas de preço' }).click();
        await page.waitForTimeout(800);
        await dialog().getByRole('button', { name: 'Nova tabela' }).click();
        await dialog().locator('#pt-name').fill('Revenda');
        await dialog().locator('#pt-adj').fill('-10');
        await dialog().getByPlaceholder(/Buscar produto/).fill('Vestido');
        await page.waitForTimeout(1200);
        await dialog().getByRole('button', { name: /^\+ Vestido/ }).first().click();
        await dialog().getByPlaceholder(/Buscar cliente/).fill('Ana');
        await page.waitForTimeout(1200);
        await dialog().getByRole('button', { name: /^\+ Ana/ }).first().click();
    });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    await step('pdv-pix-qr-fixo', () => page.getByRole('button', { name: /QR Code fixo/ }).click());
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    await step('pdv-avisos-por-situacao', async () => {
        await dialog().getByRole('switch', { name: 'Avisar sozinho: Pronta' }).click();
        await dialog().getByRole('switch', { name: 'Avisar sozinho: Entregue' }).click();
        await dialog().locator('textarea').first().fill('Oi {nome}! Seu pedido nº {numero} ficou pronto. Valor: {valor}. Pode buscar das 9h às 18h.');
        await dialog().getByText('Avisos de cada situação do pedido').scrollIntoViewIfNeeded();
        await page.waitForTimeout(400);
    });
    await dialog().getByRole('button', { name: 'Salvar' }).click().catch(() => {});
    await page.waitForTimeout(800);
    await home();
    await step('pdv-tela-de-venda', async () => {
        await page.getByRole('button', { name: 'Nova venda' }).click();
        await page.waitForTimeout(800);
        await add('Vestido midi');
        await add('Camisa');
    });
    await step('pdv-atalhos', async () => {
        await page.keyboard.press('F1');
    });
    await page.keyboard.press('Escape');
    await step('pdv-finalizar-venda', async () => {
        await page.keyboard.press('F2');
        await page.waitForTimeout(600);
        const cash = dialog().getByText(/^Dinheiro$/).first();
        if (await cash.count()) await cash.click().catch(() => {});
    });
    await step('pdv-comprovante', async () => {
        await dialog().getByRole('button', { name: /Fechar venda/ }).click();
        await page.waitForTimeout(1500);
    });
    await home();
    await step('pdv-pix-qr-code', async () => {
        await page.getByRole('button', { name: 'Nova venda' }).click();
        await page.waitForTimeout(800);
        await add('Camisa');
        await page.keyboard.press('F2');
        await page.waitForTimeout(600);
        await dialog().getByText('PIX (Manual)').first().click();
        await page.waitForTimeout(400);
        await page.getByRole('button', { name: 'Mostrar QR Code do Pix' }).click();
        await page.waitForTimeout(600);
    });
    await home();
    await step('pdv-salvar-orcamento', async () => {
        await page.getByRole('button', { name: 'Nova venda' }).click();
        await page.waitForTimeout(800);
        await add('Vestido midi');
        await add('Camisa');
        await page.getByRole('button', { name: /^Orçamento$/ }).click();
        await page.waitForTimeout(500);
        await dialog().locator('textarea').fill('Entrega em 3 dias úteis. Pagamento no Pix ou cartão em até 3x.');
    });
    await dialog().getByRole('button', { name: 'Salvar orçamento' }).click().catch(() => {});
    await page.waitForTimeout(1000);
    await home();
    await step('pdv-orcamentos', async () => {
        await menu(/Pedidos/, 'Orçamentos');
        await page.waitForTimeout(1000);
    });
    await home();
    await step('pdv-mandar-consignado', async () => {
        await page.getByRole('button', { name: 'Nova venda' }).click();
        await page.waitForTimeout(800);
        await add('Vestido midi');
        await add('Camisa');
        await page.getByRole('tab', { name: /Cliente/ }).click();
        await page.locator('[role=dialog] button[role=combobox]').first().click();
        await page.getByRole('option').nth(1).click();
        await page.getByRole('button', { name: /^Consignado$/ }).click();
        await page.waitForTimeout(500);
        await dialog().locator('textarea').fill('Comissão de 30% sobre o vendido. Troca só com etiqueta.');
    });
    await dialog().getByRole('button', { name: 'Mandar em consignado' }).click().catch(() => {});
    await page.waitForTimeout(1000);
    await home();
    await step('pdv-consignados', async () => {
        await menu(/Pedidos/, 'Consignados');
        await page.waitForTimeout(1000);
    });
    await home();
    await step('pdv-resumo-do-caixa', () => menu('Ações do caixa', /Resumo do caixa/));
    await page.keyboard.press('Escape');
    await step('pdv-acoes-do-caixa', () => page.getByRole('button', { name: 'Ações do caixa' }).first().click());
    await page.keyboard.press('Escape');
    await home();
    await step('pdv-caixas-das-lojas', () => menu('Ações do caixa', /Caixas das lojas/));
    await home();
    await step('pdv-maquininhas', () => menu(/Configurar/, /Maquininhas/));
    await home();
    await step('pdv-conciliacao', () => menu(/Relatórios/, /Conciliação/));
    await home();
    await step('pdv-venda-com-nota', () => page.getByText('Venda 1002').first().click({ force: true }));
    await page.close();
}

async function agent(browser) {
    console.log('Atendente');
    const page = await browser.newPage(CONTEXT);
    await login(page, AGENT);
    await open(page, '/view-tickets', '15-atendente.png');
    await page.close();
}

/** Refaz docs/manual/galeria.md com todas as capturas, por pasta, duas por linha. */
function gallery() {
    const groups = [['', 'Telas principais'], ['barra-lateral', 'Barra lateral e PDV'], ['abas', 'Abas de cada tela'], ['empresa', 'Empresa'], ['publico', 'Páginas públicas']];
    const title = (f) => f.replace(/\.png$/, '').replace(/^\d+-/, '').replace(/--/g, ' › ').replace(/-/g, ' ');
    let md = '# Galeria de telas\n\nTodas as capturas da documentação, refeitas pelo script ' +
        '[`capturar-telas.cjs`](../ferramentas/capturar-telas.cjs) com dados fictícios. ' +
        'O [manual](README.md) explica cada tela.\n';
    for (const [dir, name] of groups) {
        const full = path.join(OUT, dir);
        if (!fs.existsSync(full)) continue;
        const files = fs.readdirSync(full).filter((f) => f.endsWith('.png')).sort();
        if (!files.length) continue;
        md += `\n## ${name}\n\n| | |\n|---|---|\n`;
        for (let i = 0; i < files.length; i += 2) {
            const cell = (f) => (f ? `![${title(f)}](../screenshots/${dir ? dir + '/' : ''}${f})<br>${title(f)}` : '');
            md += `| ${cell(files[i])} | ${cell(files[i + 1])} |\n`;
        }
    }
    fs.writeFileSync(path.join(__dirname, '..', 'manual', 'galeria.md'), md);
    console.log('Galeria: docs/manual/galeria.md');
}

(async () => {
    const browser = await chromium.launch();
    try {
        // SOMENTE=pdv refaz só as capturas do PDV
        if (process.env.SOMENTE !== 'pdv') await publicPages(browser);
        if (process.env.SOMENTE !== 'pdv') await system(browser);
        await pdv(browser);
        if (process.env.SOMENTE !== 'pdv') await agent(browser);
    } finally {
        await browser.close();
    }
    gallery();
    if (skipped.length) {
        console.log('\nPuladas:');
        skipped.forEach((s) => console.log('  - ' + s));
    }
})();
