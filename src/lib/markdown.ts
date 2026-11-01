/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Markdown simples e seguro para os artigos da central de ajuda: títulos (#, ##, ###),
 * **negrito**, *itálico*, `código`, links [texto](https://...), imagens ![alt](https://...),
 * listas (- e 1.), citações (>) e parágrafos. Todo HTML digitado é escapado.
 */
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const safeUrl = (u: string) => (/^(https?:\/\/|\/|mailto:)/i.test(u) ? u : "#");

function inline(text: string): string {
  return esc(text)
    .replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (_, alt, url) => `<img src="${safeUrl(url)}" alt="${alt}" class="rounded-md my-3 max-w-full" loading="lazy" />`)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, label, url) => `<a href="${safeUrl(url)}" class="text-primary underline" target="_blank" rel="noopener noreferrer">${label}</a>`)
    .replace(/`([^`]+)`/g, '<code class="rounded bg-muted px-1">$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>");
}

export function renderMarkdown(src: string): string {
  const out: string[] = [];
  let list: "ul" | "ol" | null = null;
  let para: string[] = [];
  const flush = () => {
    if (para.length) { out.push(`<p class="my-3 leading-relaxed">${para.map(inline).join("<br />")}</p>`); para = []; }
    if (list) { out.push(`</${list}>`); list = null; }
  };
  for (const raw of (src || "").replace(/\r/g, "").split("\n")) {
    const line = raw.trimEnd();
    const h = line.match(/^(#{1,3})\s+(.*)$/);
    const ul = line.match(/^\s*[-*]\s+(.*)$/);
    const ol = line.match(/^\s*\d+[.)]\s+(.*)$/);
    const quote = line.match(/^>\s?(.*)$/);
    if (!line.trim()) { flush(); continue; }
    if (h) {
      flush();
      const size = ["text-2xl", "text-xl", "text-lg"][h[1].length - 1];
      out.push(`<h${h[1].length + 1} class="${size} font-semibold mt-6 mb-2">${inline(h[2])}</h${h[1].length + 1}>`);
    } else if (ul || ol) {
      if (para.length) { const p = para; para = []; out.push(`<p class="my-3 leading-relaxed">${p.map(inline).join("<br />")}</p>`); }
      const kind = ul ? "ul" : "ol";
      if (list !== kind) { if (list) out.push(`</${list}>`); out.push(`<${kind} class="${kind === "ul" ? "list-disc" : "list-decimal"} pl-6 my-3 space-y-1">`); list = kind; }
      out.push(`<li>${inline((ul || ol)![1])}</li>`);
    } else if (quote) {
      flush();
      out.push(`<blockquote class="border-l-4 pl-4 my-3 text-muted-foreground">${inline(quote[1])}</blockquote>`);
    } else {
      if (list) { out.push(`</${list}>`); list = null; }
      para.push(line);
    }
  }
  flush();
  return out.join("\n");
}

/** "Como trocar a senha?" → "como-trocar-a-senha" */
export const slugify = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 150);
