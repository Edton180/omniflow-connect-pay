/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Exportar a conversa em PDF: abre uma página limpa com o histórico e chama a impressão do
 * navegador, onde o atendente escolhe "Salvar como PDF". Notas internas saem marcadas.
 */
import { format } from "date-fns";

interface Msg { created_at: string; content?: string | null; is_from_contact?: boolean | null; is_private?: boolean | null; deleted_at?: string | null; media_type?: string | null }

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

export function conversationHtml(opts: { contact: string; protocol: string; company: string; messages: Msg[] }): string {
  const rows = opts.messages.map((m) => {
    const who = m.is_private ? "Nota interna" : m.is_from_contact ? opts.contact : "Atendente";
    const text = m.deleted_at ? "(mensagem apagada)" : m.content || (m.media_type ? `[${m.media_type}]` : "");
    const cls = m.is_private ? "note" : m.is_from_contact ? "in" : "out";
    return `<div class="m ${cls}"><b>${esc(who)}</b> <small>${format(new Date(m.created_at), "dd/MM/yyyy HH:mm")}</small><p>${esc(text)}</p></div>`;
  }).join("");
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Conversa ${esc(opts.protocol)}</title>
<style>body{font:13px/1.45 system-ui,sans-serif;color:#111;margin:24px}h1{font-size:18px;margin:0}header{border-bottom:1px solid #ccc;padding-bottom:8px;margin-bottom:12px}
.m{padding:6px 10px;margin:6px 0;border-radius:6px;break-inside:avoid}.in{background:#f3f4f6}.out{background:#ede9fe}.note{background:#fef3c7;border:1px solid #f59e0b}
p{margin:2px 0 0;white-space:pre-wrap}small{color:#666}</style></head><body>
<header><h1>${esc(opts.contact)} · ${esc(opts.protocol)}</h1><small>${esc(opts.company)} · exportado em ${format(new Date(), "dd/MM/yyyy HH:mm")}</small></header>
${rows}</body></html>`;
}

/** Abre a página para imprimir/salvar em PDF. Retorna false se o navegador bloqueou a janela. */
export function exportConversationPdf(opts: Parameters<typeof conversationHtml>[0]): boolean {
  const w = window.open("", "_blank");
  if (!w) return false;
  w.document.write(conversationHtml(opts));
  w.document.close();
  w.focus();
  setTimeout(() => { try { w.print(); } catch { /* janela fechada */ } }, 500);
  return true;
}
