#!/usr/bin/env node
/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Gera uma cópia de cada vídeo de tutorial com a legenda gravada na imagem, pronta para publicar
 * (YouTube, redes sociais). O nome do arquivo é "Categoria - Título.mp4".
 *
 * Uso: node docs/ferramentas/videos-youtube.cjs [pasta de saída] [prefixo]
 *      (padrão: /tmp/tutoriais-youtube; prefixo filtra, ex.: atendimento/)
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const RAIZ = path.join(__dirname, '..', 'tutoriais');
const MIDIA = path.join(RAIZ, 'midia');
const SAIDA = process.argv[2] || '/tmp/tutoriais-youtube';
const FILTRO = process.argv[3] || '';
const ESTILO = "FontName=Inter,FontSize=14,PrimaryColour=&H00FFFFFF,BackColour=&H99000000,BorderStyle=4,Outline=0,Shadow=0,MarginV=18";

const arquivos = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'midia' ? [] : arquivos(path.join(d, e.name))) : e.name.endsWith('.md') ? [path.join(d, e.name)] : []));
const campo = (txt, nome) => (txt.match(new RegExp(`^${nome}:\\s*(.+)$`, 'm')) || [])[1]?.trim();

fs.mkdirSync(SAIDA, { recursive: true });
let n = 0;
for (const md of arquivos(RAIZ).sort()) {
    const txt = fs.readFileSync(md, 'utf8');
    const video = campo(txt, 'video');
    if (!video || !video.startsWith(FILTRO)) continue;
    const nome = `${campo(txt, 'categoria')} - ${campo(txt, 'titulo')}`.replace(/[\\/:*?"<>|]/g, '-');
    const mp4 = path.join(MIDIA, `${video}.mp4`);
    const vtt = path.join(MIDIA, `${video}.vtt`);
    if (!fs.existsSync(mp4)) { console.log(`sem vídeo: ${video}`); continue; }
    const filtro = fs.existsSync(vtt) ? ['-vf', `subtitles=${vtt.replace(/([:\\'])/g, '\\$1')}:force_style='${ESTILO}'`] : [];
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', mp4, ...filtro, '-c:v', 'libx264', '-crf', '24', '-preset', 'medium', '-tune', 'stillimage', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', path.join(SAIDA, `${nome}.mp4`)]);
    console.log(`✓ ${nome}.mp4`);
    n += 1;
}
console.log(`${n} vídeos em ${SAIDA}`);
