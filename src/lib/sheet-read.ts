/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Leitura de planilhas no navegador, sem biblioteca externa: .xlsx (primeira aba) e .csv
 * (separador ; ou ,). Devolve as linhas como listas de células. O .xlsx é um zip; os arquivos
 * dele são abertos com o DecompressionStream do próprio navegador.
 */
export type Row = (string | number | null)[];

export async function readSheet(file: File): Promise<Row[]> {
  const buf = new Uint8Array(await file.arrayBuffer());
  const isZip = buf[0] === 0x50 && buf[1] === 0x4b;
  return isZip ? readXlsx(buf) : parseCsv(new TextDecoder(guessEncoding(buf)).decode(buf));
}

/** Arquivo salvo pelo Excel em "CSV (separado por vírgulas)" costuma vir em Windows-1252. */
function guessEncoding(buf: Uint8Array): string {
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(buf);
    return "utf-8";
  } catch {
    return "windows-1252";
  }
}

export function parseCsv(text: string): Row[] {
  const clean = text.replace(/^\uFEFF/, "");
  const first = clean.split(/\r?\n/, 1)[0] ?? "";
  const sep = (first.match(/;/g)?.length ?? 0) >= (first.match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows: Row[] = [];
  let row: Row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (quoted) {
      if (ch === '"' && clean[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) { row.push(cell); cell = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => String(c ?? "").trim() !== ""));
}

/** Lista os arquivos do zip pelo diretório central e abre os pedidos. */
async function unzip(buf: Uint8Array, wanted: (name: string) => boolean): Promise<Record<string, string>> {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error("Arquivo .xlsx inválido.");
  const count = view.getUint16(eocd + 10, true);
  let p = view.getUint32(eocd + 16, true);
  const out: Record<string, string> = {};
  for (let n = 0; n < count; n++) {
    const method = view.getUint16(p + 10, true);
    const size = view.getUint32(p + 20, true);
    const nameLen = view.getUint16(p + 28, true);
    const extraLen = view.getUint16(p + 30, true);
    const commentLen = view.getUint16(p + 32, true);
    const local = view.getUint32(p + 42, true);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (!wanted(name)) continue;
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const data = buf.subarray(start, start + size);
    if (method === 0) out[name] = new TextDecoder().decode(data);
    else if (method === 8) {
      const stream = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      out[name] = await new Response(stream).text();
    } else throw new Error("Compactação do .xlsx não suportada. Salve como .csv e tente de novo.");
  }
  return out;
}

const colIndex = (ref: string) => {
  const letters = ref.replace(/\d+/g, "");
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

async function readXlsx(buf: Uint8Array): Promise<Row[]> {
  const files = await unzip(buf, (n) => n === "xl/sharedStrings.xml" || n === "xl/workbook.xml" || n === "xl/_rels/workbook.xml.rels" || /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
  const xml = (s: string) => new DOMParser().parseFromString(s, "application/xml");
  const shared = files["xl/sharedStrings.xml"]
    ? [...xml(files["xl/sharedStrings.xml"]).getElementsByTagName("si")].map((si) => [...si.getElementsByTagName("t")].map((t) => t.textContent ?? "").join(""))
    : [];

  // Primeira aba na ordem do arquivo (o nome sheetN nem sempre acompanha a ordem)
  let sheetPath = Object.keys(files).filter((n) => n.startsWith("xl/worksheets/")).sort()[0];
  if (files["xl/workbook.xml"] && files["xl/_rels/workbook.xml.rels"]) {
    const firstId = xml(files["xl/workbook.xml"]).getElementsByTagName("sheet")[0]?.getAttribute("r:id");
    const rel = [...xml(files["xl/_rels/workbook.xml.rels"]).getElementsByTagName("Relationship")].find((r) => r.getAttribute("Id") === firstId);
    const target = rel?.getAttribute("Target")?.replace(/^\/?(xl\/)?/, "xl/");
    if (target && files[target]) sheetPath = target;
  }
  if (!sheetPath) throw new Error("A planilha não tem abas.");

  const rows: Row[] = [];
  for (const r of xml(files[sheetPath]).getElementsByTagName("row")) {
    const row: Row = [];
    for (const c of r.getElementsByTagName("c")) {
      const i = colIndex(c.getAttribute("r") ?? "A");
      const type = c.getAttribute("t");
      const v = c.getElementsByTagName("v")[0]?.textContent ?? null;
      let value: string | number | null = v;
      if (type === "s") value = v !== null ? shared[Number(v)] ?? "" : "";
      else if (type === "inlineStr") value = [...c.getElementsByTagName("t")].map((t) => t.textContent ?? "").join("");
      else if (type !== "str" && type !== "b" && v !== null && v !== "" && !isNaN(Number(v))) value = Number(v);
      while (row.length < i) row.push(null);
      row[i] = value;
    }
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => String(c ?? "").trim() !== ""));
}
