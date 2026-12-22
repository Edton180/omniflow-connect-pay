/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 * Desenvolvido por Edton Braz - https://www.linkedin.com/in/edton-braz-8b61732a0
 */

/*
 * Confere os tutoriais da Central de Suporte (docs/tutoriais). Roda no CI.
 *
 *   node docs/ferramentas/verificar-tutoriais.cjs
 *
 * Falha quando:
 *   - uma tela do sistema (rota com login em src/App.tsx) não tem tutorial e não está em
 *     docs/tutoriais/pendentes.txt (ou está lá mas já ganhou tutorial);
 *   - um tutorial não tem título, resumo, categoria conhecida, tela ou perfil válido;
 *   - um tutorial não tem as duas versões: texto com imagens E vídeo com legenda e capa;
 *   - uma imagem ou vídeo citado não existe;
 *   - o perfil do tutorial libera mais gente do que a própria tela libera.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const DIR = path.join(ROOT, 'docs', 'tutoriais');
const MIDIA = path.join(DIR, 'midia');
const erros = [];

const categorias = [...fs.readFileSync(path.join(ROOT, 'src/lib/tutoriais.ts'), 'utf8').matchAll(/^\s+"([^"]+)",$/gm)].map((m) => m[1]);

// Telas com login no App.tsx (redirecionamentos e páginas públicas ficam de fora)
const app = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
const telas = new Map();
for (const m of app.matchAll(/<Route path="([^"]+)" element=\{(.*)\} \/>/g)) {
    const [, rota, el] = m;
    if (!el.includes('AuthGuard') || el.includes('Navigate') || el.includes('Redirect') || rota.startsWith('/support/tutorial')) continue;
    const roles = (el.match(/requiredRoles=\{\[([^\]]*)\]\}/) || [, ''])[1].split(',').map((r) => r.trim().replace(/'/g, '')).filter(Boolean);
    telas.set(rota, roles);
}

// Perfil do tutorial → quem pode ver. A tela não pode ser mais restrita do que isso.
const ALCANCE = { todos: 3, supervisor: 2, admin: 1, super: 0 };
const alcanceDaTela = (roles) => {
    if (!roles.length) return 3;
    if (roles.includes('supervisor') || roles.includes('agent')) return 2;
    if (roles.includes('tenant_admin')) return 1;
    return 0;
};

function lista(dir) {
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const p = path.join(dir, e.name);
        if (e.isDirectory()) return p === MIDIA ? [] : lista(p);
        return e.name.endsWith('.md') ? [p] : [];
    });
}

const cobertas = new Set();
const arquivos = fs.existsSync(DIR) ? lista(DIR) : [];
for (const arq of arquivos) {
    const nome = path.relative(DIR, arq);
    const bruto = fs.readFileSync(arq, 'utf8').replace(/\r/g, '');
    const m = bruto.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
    if (!m) { erros.push(`${nome}: sem cabeçalho entre linhas ---`); continue; }
    const meta = Object.fromEntries(m[1].split('\n').map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]));
    const texto = m[2];
    for (const campo of ['titulo', 'resumo', 'categoria', 'telas', 'perfil', 'video']) {
        if (!meta[campo]) erros.push(`${nome}: falta "${campo}"`);
    }
    if (meta.categoria && !categorias.includes(meta.categoria)) erros.push(`${nome}: categoria desconhecida "${meta.categoria}"`);
    if (meta.perfil && !(meta.perfil in ALCANCE)) erros.push(`${nome}: perfil deve ser todos, supervisor, admin ou super`);
    for (const tela of (meta.telas || '').split(',').map((t) => t.trim().split('?')[0]).filter(Boolean)) {
        if (!telas.has(tela)) { erros.push(`${nome}: tela ${tela} não existe no App.tsx`); continue; }
        cobertas.add(tela);
        if (meta.perfil in ALCANCE && ALCANCE[meta.perfil] > alcanceDaTela(telas.get(tela))) {
            erros.push(`${nome}: perfil "${meta.perfil}" mostraria o tutorial a quem não abre ${tela}`);
        }
    }
    if (meta.video) {
        for (const ext of ['mp4', 'vtt', 'jpg']) {
            if (!fs.existsSync(path.join(MIDIA, `${meta.video}.${ext}`))) erros.push(`${nome}: falta midia/${meta.video}.${ext}`);
        }
    }
    const imagens = [...texto.matchAll(/!\[[^\]]*\]\(midia\/([^)\s]+)\)/g)].map((i) => i[1]);
    if (!imagens.length) erros.push(`${nome}: o texto precisa de pelo menos uma imagem real (midia/...)`);
    for (const img of imagens) if (!fs.existsSync(path.join(MIDIA, img))) erros.push(`${nome}: imagem midia/${img} não existe`);
    if (texto.split(/\s+/).length < 120) erros.push(`${nome}: texto curto demais (menos de 120 palavras)`);
}

const pendFile = path.join(DIR, 'pendentes.txt');
const pendentes = fs.existsSync(pendFile) ? fs.readFileSync(pendFile, 'utf8').split('\n').map((l) => l.replace(/#.*/, '').trim()).filter(Boolean) : [];
for (const [tela] of telas) {
    if (!cobertas.has(tela) && !pendentes.includes(tela)) erros.push(`tela ${tela} sem tutorial`);
    if (cobertas.has(tela) && pendentes.includes(tela)) erros.push(`tela ${tela} já tem tutorial: tire de pendentes.txt`);
}

console.log(`${arquivos.length} tutoriais, ${cobertas.size} de ${telas.size} telas cobertas, ${pendentes.length} pendentes.`);
if (erros.length) {
    console.error(erros.map((e) => '✗ ' + e).join('\n'));
    process.exit(1);
}
console.log('Tutoriais OK.');
