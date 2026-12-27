/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 * Desenvolvido por Edton Braz - https://www.linkedin.com/in/edton-braz-8b61732a0
 */

/*
 * Grava os vídeos e as imagens dos tutoriais da Central de Suporte no sistema de verdade.
 *
 * Preparação (banco de demonstração separado, nunca o de produção), igual à das capturas:
 *   php artisan migrate:fresh --seed && php artisan db:seed --class=DemoSeeder
 *   npm run build && PHP_CLI_SERVER_WORKERS=8 php -S 127.0.0.1:8000 -t public server.php
 * Para o QR Code real na conexão do WhatsApp, rode também a API WhatsApp BOB e preencha
 * WHATSAPP_BOB_ENABLED, WHATSAPP_BOB_URL e WHATSAPP_BOB_API_KEY no .env do sistema.
 *
 * Uso:
 *   BANCO_DEMO=1 node docs/ferramentas/gravar-tutoriais.cjs (recria o banco de demonstração e grava tudo)
 *   node docs/ferramentas/gravar-tutoriais.cjs              (todos os roteiros, sem recriar o banco)
 *   node docs/ferramentas/gravar-tutoriais.cjs atendimento  (só os vídeos que começam assim)
 *
 * Cada roteiro (docs/ferramentas/roteiros/*.cjs) é uma lista de passos. Cada passo tem a legenda
 * que aparece no vídeo e o que fazer na tela (clicar, digitar, mostrar). O cursor anda até o alvo
 * antes de clicar e o alvo ganha um contorno, para quem assiste acompanhar. Passos com "foto"
 * também salvam a imagem usada no texto do tutorial.
 *
 * Saída em docs/tutoriais/midia/<video>.mp4 (H.264), <video>.vtt (legenda), <video>.jpg (capa) e
 * <video>-<n>.jpg (imagens dos passos). Precisa do ffmpeg.
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright');

const BASE = (process.env.BASE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
const LOGINS = {
    super: [process.env.ADMIN_LOGIN || 'admin@demo.omniflow', process.env.ADMIN_SENHA || 'demo12345'],
    admin: [process.env.EMPRESA_LOGIN || 'gerente@demo.omniflow', process.env.EMPRESA_SENHA || 'demo12345'],
    agente: [process.env.AGENTE_LOGIN || 'atendente@demo.omniflow', process.env.AGENTE_SENHA || 'demo12345'],
    parceiro: [process.env.PARCEIRO_LOGIN || 'parceiro@demo.omniflow', process.env.PARCEIRO_SENHA || 'demo12345'],
};
// "Entrar como" troca a sessão: o roteiro dele usa um login só dele para não derrubar os outros vídeos do super admin
LOGINS.superProprio = LOGINS.super;
const OUT = path.join(__dirname, '..', 'tutoriais', 'midia');
const VIEW = { width: 1440, height: 900 };
const FPS = 25;
const filtro = process.argv[2] || '';

// Cursor e contorno desenhados por cima da página só durante a gravação
const OVERLAY = () => {
    const css = `#tut-cursor{position:fixed;z-index:2147483647;pointer-events:none;width:22px;height:22px;left:-40px;top:-40px;transition:left .45s cubic-bezier(.4,0,.2,1),top .45s cubic-bezier(.4,0,.2,1)}
#tut-cursor svg{filter:drop-shadow(0 1px 2px rgba(0,0,0,.45))}
#tut-click{position:fixed;z-index:2147483646;pointer-events:none;width:34px;height:34px;margin:-17px 0 0 -17px;border-radius:50%;border:3px solid hsl(217 91% 60%);opacity:0;transform:scale(.4)}
#tut-click.on{animation:tutc .5s ease-out}
@keyframes tutc{0%{opacity:.9;transform:scale(.4)}100%{opacity:0;transform:scale(1.4)}}
#tut-box{position:fixed;z-index:2147483645;pointer-events:none;border:3px solid hsl(217 91% 60%);border-radius:8px;box-shadow:0 0 0 4000px rgba(15,23,42,.08);transition:all .35s ease;opacity:0}`;
    const add = () => {
        if (document.getElementById('tut-cursor')) return;
        const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
        const c = document.createElement('div'); c.id = 'tut-cursor';
        c.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 2l16 10-7 1.5L9.5 21z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
        const k = document.createElement('div'); k.id = 'tut-click';
        const b = document.createElement('div'); b.id = 'tut-box';
        document.body.append(c, k, b);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add); else add();
    window.__tut = {
        move(x, y) { add(); const c = document.getElementById('tut-cursor'); c.style.left = x - 4 + 'px'; c.style.top = y - 2 + 'px'; },
        click(x, y) { const k = document.getElementById('tut-click'); k.style.left = x + 'px'; k.style.top = y + 'px'; k.classList.remove('on'); void k.offsetWidth; k.classList.add('on'); },
        box(r) { add(); const b = document.getElementById('tut-box'); if (!r) { b.style.opacity = 0; return; } Object.assign(b.style, { left: r.x - 6 + 'px', top: r.y - 6 + 'px', width: r.width + 12 + 'px', height: r.height + 12 + 'px', opacity: 1 }); },
    };
};

async function settle(page, ms = 700) {
    await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {});
    await page.waitForTimeout(ms);
}

async function sessao(browser, quem) {
    const ctx = await browser.newContext({ viewport: VIEW, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', colorScheme: 'light' });
    const page = await ctx.newPage();
    const [email, senha] = LOGINS[quem];
    await page.goto(BASE + '/auth');
    await page.fill('input[type=email]', email);
    await page.fill('input[type=password]', senha);
    await page.keyboard.press('Enter');
    await page.waitForURL((u) => !u.pathname.startsWith('/auth'), { timeout: 20000 });
    await settle(page);
    const state = await ctx.storageState();
    await ctx.close();
    return state;
}

/** Ajudantes usados pelos roteiros. */
function ajudantes(page) {
    let pos = { x: VIEW.width / 2, y: VIEW.height / 2 };
    const alvo = (s) => (typeof s === 'string' ? page.locator(s).first() : s.first());
    const h = {
        page,
        alvo,
        async ir(url) { await page.goto(BASE + url); await settle(page, 1200); },
        async mostrar(s, ms = 900) {
            const el = alvo(s);
            await el.scrollIntoViewIfNeeded({ timeout: 8000 }).catch(() => {});
            const r = await el.boundingBox({ timeout: 8000 });
            if (!r) throw new Error('alvo invisível: ' + s);
            pos = { x: r.x + Math.min(r.width / 2, 60), y: r.y + r.height / 2 };
            await page.evaluate(([p, box]) => { window.__tut.move(p.x, p.y); window.__tut.box(box); }, [pos, r]);
            await page.mouse.move(pos.x, pos.y, { steps: 8 });
            await page.waitForTimeout(ms);
        },
        async soltar() { await page.evaluate(() => window.__tut.box(null)); },
        async clicar(s, ms = 900) {
            await h.mostrar(s, 650);
            await page.evaluate((p) => window.__tut.click(p.x, p.y), pos);
            await h.soltar();
            await alvo(s).click({ timeout: 8000 });
            await settle(page, ms);
        },
        async digitar(s, texto, ms = 600) {
            await h.clicar(s, 200);
            await alvo(s).fill('');
            // Campo numérico volta para 0 ao ser esvaziado: seleciona tudo para o texto substituir
            await page.keyboard.press('ControlOrMeta+A');
            await page.keyboard.type(texto, { delay: 45 });
            await page.waitForTimeout(ms);
        },
        async tecla(k, ms = 700) { await page.keyboard.press(k); await settle(page, ms); },
        async rolar(px, ms = 900) { await page.mouse.wheel(0, px); await page.waitForTimeout(ms); },
        esperar: (ms) => page.waitForTimeout(ms),
    };
    return h;
}

const vtt = (s) => {
    const t = Math.max(0, s);
    const h = String(Math.floor(t / 3600)).padStart(2, '0');
    const m = String(Math.floor((t % 3600) / 60)).padStart(2, '0');
    return `${h}:${m}:${(t % 60).toFixed(3).padStart(6, '0')}`;
};

async function gravar(browser, roteiro, estados) {
    console.log(`▶ ${roteiro.video}`);
    const ctx = await browser.newContext({ viewport: VIEW, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', colorScheme: 'light', storageState: estados[roteiro.login] });
    await ctx.addInitScript(OVERLAY);
    const page = await ctx.newPage();
    const h = ajudantes(page);
    await h.ir(roteiro.inicio);
    if (roteiro.preparar) await roteiro.preparar(h);

    // Quadros do próprio navegador (sem perda de nitidez) com a hora de cada um
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tut-'));
    const quadros = [];
    const cdp = await ctx.newCDPSession(page);
    cdp.on('Page.screencastFrame', async (f) => {
        const file = path.join(tmp, `${String(quadros.length).padStart(6, '0')}.jpg`);
        fs.writeFileSync(file, Buffer.from(f.data, 'base64'));
        quadros.push({ file, t: f.metadata.timestamp });
        cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
    });
    await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, maxWidth: VIEW.width, maxHeight: VIEW.height, everyNthFrame: 1 });
    await page.waitForTimeout(400);
    const t0 = Date.now() / 1000;

    const cues = [];
    let foto = 0;
    fs.mkdirSync(path.join(OUT, path.dirname(roteiro.video)), { recursive: true });
    for (const passo of roteiro.passos) {
        const ini = Date.now() / 1000 - t0;
        try { await passo.acao(h); } catch (e) {
            await page.screenshot({ path: path.join(os.tmpdir(), `falha-${roteiro.video.replace(/\//g, '-')}.png`) }).catch(() => {});
            throw new Error(`passo ${cues.length + 1} ("${passo.legenda.slice(0, 40)}…"): ${e.message.split('\n')[0]}`); }
        if (passo.foto) {
            foto += 1;
            // 1280 px de largura: nítido na tela e leve no repositório
            const png = path.join(tmp, `foto-${foto}.png`);
            await page.screenshot({ path: png });
            execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', png, '-vf', 'scale=1280:-2:flags=lanczos', '-q:v', '4', path.join(OUT, `${roteiro.video}-${foto}.jpg`)]);
        }
        // tempo para ler a legenda com calma (cerca de 16 letras por segundo)
        await page.waitForTimeout(passo.pausa ?? Math.max(2200, passo.legenda.length * 60));
        await h.soltar();
        cues.push({ ini, fim: Date.now() / 1000 - t0, texto: passo.legenda });
    }
    await page.waitForTimeout(800);
    await cdp.send('Page.stopScreencast').catch(() => {});
    await page.waitForTimeout(300);
    await ctx.close();

    // Quadros com tempo variável → vídeo de 25 quadros por segundo
    const lista = [];
    const tFim = quadros.length ? quadros[quadros.length - 1].t + 1 : 0;
    const inicio = t0 - 0.05;
    const validos = quadros.filter((q, i) => i === quadros.length - 1 || quadros[i + 1].t > inicio);
    validos.forEach((q, i) => {
        const de = Math.max(q.t, inicio);
        const ate = i + 1 < validos.length ? validos[i + 1].t : tFim;
        lista.push(`file '${q.file}'`, `duration ${Math.max(ate - de, 1 / FPS).toFixed(3)}`);
    });
    lista.push(`file '${validos[validos.length - 1].file}'`);
    fs.writeFileSync(path.join(tmp, 'lista.txt'), lista.join('\n'));
    const mp4 = path.join(OUT, `${roteiro.video}.mp4`);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', path.join(tmp, 'lista.txt'),
        '-vf', `fps=${FPS},scale=1280:800:flags=lanczos,format=yuv420p`, '-c:v', 'libx264', '-preset', 'medium', '-crf', '31', '-tune', 'stillimage',
        '-movflags', '+faststart', '-an', mp4]);
    // Capa: o primeiro passo com foto, ou o meio do vídeo
    const capa = path.join(OUT, `${roteiro.video}.jpg`);
    const primeira = path.join(OUT, `${roteiro.video}-1.jpg`);
    const deOnde = fs.existsSync(primeira) ? ['-i', primeira] : ['-ss', String(cues[0].fim / 2), '-i', mp4];
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...deOnde, '-frames:v', '1', '-vf', 'scale=720:-2', '-q:v', '5', capa]);

    const texto = ['WEBVTT', '', ...cues.flatMap((c, i) => [String(i + 1), `${vtt(c.ini)} --> ${vtt(c.fim)}`, c.texto, ''])].join('\n');
    fs.writeFileSync(path.join(OUT, `${roteiro.video}.vtt`), texto);
    fs.rmSync(tmp, { recursive: true, force: true });
    const seg = cues.length ? cues[cues.length - 1].fim : 0;
    console.log(`  ${Math.round(seg)} s, ${foto} imagens, ${(fs.statSync(mp4).size / 1024).toFixed(0)} KB`);
}

/** Volta o banco de demonstração ao estado inicial (só com BANCO_DEMO=1 e nunca em produção). */
function reiniciarDemo() {
    const raiz = path.join(__dirname, '..', '..');
    const env = execFileSync('php', ['artisan', 'env'], { cwd: raiz }).toString();
    if (/production/.test(env)) throw new Error('BANCO_DEMO=1 recusado: este .env é de produção.');
    console.log('Reiniciando o banco de demonstração…');
    execFileSync('php', ['artisan', 'migrate:fresh', '--seed', '--force', '-q'], { cwd: raiz });
    execFileSync('php', ['artisan', 'db:seed', '--class=DemoSeeder', '--force', '-q'], { cwd: raiz });
}

(async () => {
    if (process.env.BANCO_DEMO === '1') reiniciarDemo();
    const dir = path.join(__dirname, 'roteiros');
    const roteiros = fs.readdirSync(dir).filter((f) => f.endsWith('.cjs')).sort()
        .flatMap((f) => require(path.join(dir, f)))
        .filter((r) => r.video.startsWith(filtro));
    const browser = await chromium.launch({ args: ['--lang=pt-BR'] });
    const estados = {};
    for (const quem of new Set(roteiros.map((r) => r.login))) estados[quem] = await sessao(browser, quem);
    const falhas = [];
    for (const r of roteiros) {
        try { await gravar(browser, r, estados); } catch (e) { falhas.push(`${r.video}: ${e.message.split('\n')[0]}`); console.log('  ✗ ' + e.message.split('\n')[0]); }
    }
    await browser.close();
    if (falhas.length) { console.error('\nFalharam:\n' + falhas.join('\n')); process.exit(1); }
})();
