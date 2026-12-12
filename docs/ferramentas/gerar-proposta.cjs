/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 * Desenvolvido por Edton Braz - https://www.linkedin.com/in/edton-braz-8b61732a0
 */

/*
 * Gera docs/comercial/proposta-comercial.pdf a partir de docs/comercial/proposta-comercial.html
 * (uma página por slide, 16:9). Rode depois de refazer as capturas:
 *
 *   node docs/ferramentas/gerar-proposta.cjs
 */
const path = require('path');
const { chromium } = require('playwright');

const DIR = path.join(__dirname, '..', 'comercial');

(async () => {
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
        await page.goto('file://' + path.join(DIR, 'proposta-comercial.html'));
        await page.waitForLoadState('networkidle');
        await page.pdf({ path: path.join(DIR, 'proposta-comercial.pdf'), width: '1280px', height: '720px', printBackground: true, preferCSSPageSize: true });
        for (const [i, el] of (await page.$$('.slide')).entries()) {
            if (i === 0) await el.screenshot({ path: path.join(DIR, 'capa.png') });
        }
        console.log('docs/comercial/proposta-comercial.pdf');
    } finally {
        await browser.close();
    }
})();
