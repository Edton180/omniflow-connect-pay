/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Código de barras Code 128 (o que todo leitor do caixa lê) desenhado em SVG, para
 * as etiquetas de produto. Código só de números usa o conjunto C (pares de dígitos,
 * etiqueta mais curta); o resto usa o conjunto B.
 */

/** Padrões dos 106 símbolos do Code 128 (1 = barra, 0 = espaço), na ordem do valor. */
const PATTERNS = [
  "11011001100", "11001101100", "11001100110", "10010011000", "10010001100", "10001001100", "10011001000", "10011000100", "10001100100", "11001001000",
  "11001000100", "11000100100", "10110011100", "10011011100", "10011001110", "10111001100", "10011101100", "10011100110", "11001110010", "11001011100",
  "11001001110", "11011100100", "11001110100", "11101101110", "11101001100", "11100101100", "11100100110", "11101100100", "11100110100", "11100110010",
  "11011011000", "11011000110", "11000110110", "10100011000", "10001011000", "10001000110", "10110001000", "10001101000", "10001100010", "11010001000",
  "11000101000", "11000100010", "10110111000", "10110001110", "10001101110", "10111011000", "10111000110", "10001110110", "11101110110", "11010001110",
  "11000101110", "11011101000", "11011100010", "11011101110", "11101011000", "11101000110", "11100010110", "11101101000", "11101100010", "11100011010",
  "11101111010", "11001000010", "11110001010", "10100110000", "10100001100", "10010110000", "10010000110", "10000101100", "10000100110", "10110010000",
  "10110000100", "10011010000", "10011000010", "10000110100", "10000110010", "11000010010", "11001010000", "11110111010", "11000010100", "10001111010",
  "10100111100", "10010111100", "10010011110", "10111100100", "10011110100", "10011110010", "11110100100", "11110010100", "11110010010", "11011011110",
  "11011110110", "11110110110", "10101111000", "10100011110", "10001011110", "10111101000", "10111100010", "11110101000", "11110100010", "10111011110",
  "10111101110", "11101011110", "11110101110", "11010000100", "11010010000", "11010011100",
];
const STOP = "1100011101011";
const START_B = 104;
const START_C = 105;
const CODE_C = 99;

/** Módulos (1 barra, 0 espaço) do código. Aceita caracteres ASCII de 32 a 126. */
export function code128(text: string): string {
  const digits = /^\d+$/.test(text) && text.length >= 4;
  const values: number[] = [digits && text.length % 2 === 0 ? START_C : START_B];
  if (digits) {
    // Quantidade ímpar: o primeiro dígito vai no conjunto B e o resto em pares no C
    let rest = text;
    if (text.length % 2 === 1) { values.push(text.charCodeAt(0) - 32, CODE_C); rest = text.slice(1); }
    for (let i = 0; i < rest.length; i += 2) values.push(Number(rest.slice(i, i + 2)));
  } else {
    for (const ch of text) {
      const code = ch.charCodeAt(0);
      if (code < 32 || code > 126) throw new Error("O código de barras aceita só letras sem acento, números e símbolos comuns.");
      values.push(code - 32);
    }
  }
  const check = values.reduce((sum, v, i) => sum + v * (i === 0 ? 1 : i), 0) % 103;
  return values.map((v) => PATTERNS[v]).join("") + PATTERNS[check] + STOP;
}

/** SVG do código de barras, com zona de silêncio de 10 módulos em cada lado. */
export function barcodeSvg(text: string, { height = 40, module = 1.4 }: { height?: number; module?: number } = {}): string {
  const bits = "0".repeat(10) + code128(text) + "0".repeat(10);
  let rects = "";
  for (let i = 0; i < bits.length; ) {
    if (bits[i] === "1") {
      let j = i;
      while (bits[j] === "1") j++;
      rects += `<rect x="${(i * module).toFixed(2)}" y="0" width="${((j - i) * module).toFixed(2)}" height="${height}"/>`;
      i = j;
    } else i++;
  }
  const width = (bits.length * module).toFixed(2);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" preserveAspectRatio="none" shape-rendering="crispEdges">${rects}</svg>`;
}
