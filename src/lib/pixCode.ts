/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Código do Pix "copia e cola" (o mesmo texto do QR Code) para uma chave Pix, no padrão do Banco Central
 * (BR Code, EMV). Sem valor, o QR serve para qualquer compra (o QR fixo impresso no balcão);
 * com valor, o cliente só confirma. Roda no navegador, também com o caixa sem internet.
 */

const field = (id: string, value: string) => id + String(value.length).padStart(2, "0") + value;

/** CRC16-CCITT (polinômio 0x1021, início 0xFFFF), como pede o padrão do Pix. */
export function pixCrc16(text: string): string {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(text)) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/** Tira acentos e o que o QR não aceita no nome e na cidade. */
const plain = (s: string, max: number) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9 .-]/g, "").trim().slice(0, max);

export interface PixInput {
  key: string;
  name: string;
  city: string;
  /** Em reais. Vazio ou 0 = o cliente digita o valor. */
  amount?: number;
  /** Identificador da venda (até 25 letras e números). Vazio = "***". */
  txid?: string;
}

export function pixCode({ key, name, city, amount, txid }: PixInput): string {
  const account = field("00", "br.gov.bcb.pix") + field("01", key.trim());
  const ref = (txid || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 25) || "***";
  const body =
    field("00", "01") +
    field("26", account) +
    field("52", "0000") +
    field("53", "986") +
    (amount && amount > 0 ? field("54", amount.toFixed(2)) : "") +
    field("58", "BR") +
    field("59", plain(name, 25) || "RECEBEDOR") +
    field("60", plain(city, 15) || "BRASIL") +
    field("62", field("05", ref)) +
    "6304";
  return body + pixCrc16(body);
}
