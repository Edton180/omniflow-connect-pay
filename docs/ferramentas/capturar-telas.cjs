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
 * ganha captura sem mudar este arquivo. Telas que falham são puladas e listadas no fim.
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

/** Itens da barra lateral, na ordem em que aparecem (grupos recolhidos são abertos antes). */
async function sidebarItems(page) {
    const closed = page.locator('aside [aria-expanded="false"]');
    for (let i = (await closed.count()) - 1; i >= 0; i--) {
        await closed.nth(i).click({ timeout: 1000 }).catch(() => {});
        await page.waitForTimeout(150);
    }
    const items = await page.$$eval('aside a[href^="/"]', (links) => links.map((a) => ({ href: a.getAttribute('href'), label: a.innerText.trim() })));
    const seen = new Set();
    return items.filter((i) => i.label && !seen.has(i.href) && seen.add(i.href));
}

async function publicPages(browser) {
    console.log('Páginas públicas');
    const page = await browser.newPage(CONTEXT);
    await open(page, '/', '02-pagina-inicial.png', { fullPage: true });
    await open(page, '/auth', '01-login.png');
    await open(page, '/signup', '03-cadastro.png');
    await page.close();
}

async function system(browser) {
    console.log('Sistema (super admin)');
    const page = await browser.newPage(CONTEXT);
    await login(page, ADMIN);

    // Não apaga a pasta: capturas feitas à mão (PDV, chamadas, BOB conectando) ficam lá e só as da barra são refeitas.
    fs.mkdirSync(SIDEBAR, { recursive: true });
    for (const item of await sidebarItems(page)) {
        await open(page, item.href, `barra-lateral/${slug(item.label)}.png`);
    }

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
    for (const [url, file] of [['/tenant/settings', 'configuracoes-da-empresa'], ['/departments', 'departamentos'], ['/tenant/invoices', 'faturas-da-empresa'], ['/whatsapp-templates', 'modelos-de-mensagem']]) {
        await open(page, url, `empresa/${file}.png`);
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

async function agent(browser) {
    console.log('Atendente');
    const page = await browser.newPage(CONTEXT);
    await login(page, AGENT);
    await open(page, '/view-tickets', '15-atendente.png');
    await page.close();
}

(async () => {
    const browser = await chromium.launch();
    try {
        await publicPages(browser);
        await system(browser);
        await agent(browser);
    } finally {
        await browser.close();
    }
    if (skipped.length) {
        console.log('\nPuladas:');
        skipped.forEach((s) => console.log('  - ' + s));
    }
})();
