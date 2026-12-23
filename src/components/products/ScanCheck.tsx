/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */
import { useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CameraScanner } from "@/components/common/CameraScanner";
import { Camera, ScanBarcode, RotateCcw } from "lucide-react";

/** Uma linha a conferir: os códigos que a identificam (código de barras, SKU, código do fornecedor). */
export type ScanLine = { key: string; name: string; codes: string[]; expected: number };
export type ScanCounts = Record<string, number>;

/** Linhas da conferência para guardar na entrada (o que era esperado e o que foi bipado). */
export const conferenceLines = (lines: ScanLine[], counts: ScanCounts, productOf: (key: string) => string | null | undefined) =>
  lines.map((l) => ({ product_id: productOf(l.key) || null, name: l.name, code: l.codes[0] || null, expected: l.expected, counted: counts[l.key] || 0 }));

/** Texto das diferenças para mandar ao fornecedor. */
export function divergenceText(lines: ScanLine[], counts: ScanCounts, title: string) {
  const diffs = lines.filter((l) => Math.abs((counts[l.key] || 0) - l.expected) > 0.0005)
    .map((l) => {
      const d = (counts[l.key] || 0) - l.expected;
      return `• ${l.name}: esperado ${l.expected}, chegou ${counts[l.key] || 0} (${d > 0 ? `sobrou ${d}` : `faltou ${-d}`})`;
    });
  return diffs.length ? [`*${title}*`, "Diferenças na conferência:", ...diffs].join("\n") : "";
}

/**
 * Conferência por bipagem. O leitor de código de barras digita o código e aperta Enter; a câmera
 * também serve. "3*789..." soma 3 de uma vez. Código que não está na lista aparece em vermelho.
 */
export function ScanCheck({ lines, counts, onChange }: { lines: ScanLine[]; counts: ScanCounts; onChange: (c: ScanCounts) => void }) {
  const [code, setCode] = useState("");
  const [last, setLast] = useState<{ ok: boolean; text: string } | null>(null);
  const [unknown, setUnknown] = useState<string[]>([]);
  const [camera, setCamera] = useState(false);
  const countsRef = useRef(counts);
  countsRef.current = counts;

  const scan = (raw: string) => {
    const m = raw.trim().match(/^(\d+(?:[.,]\d+)?)\*(.+)$/);
    const qty = m ? Number(m[1].replace(",", ".")) : 1;
    const c = (m ? m[2] : raw).trim().toLowerCase();
    if (!c) return;
    // O mesmo código pode estar em mais de uma linha (lotes): enche primeiro a que ainda falta
    const matches = lines.filter((l) => l.codes.some((x) => x && x.toLowerCase() === c));
    const line = matches.find((l) => (countsRef.current[l.key] || 0) < l.expected - 0.0005) || matches[0];
    if (!line) {
      setUnknown((u) => (u.includes(c) ? u : [c, ...u].slice(0, 20)));
      setLast({ ok: false, text: `Código ${c} não está nesta entrada` });
      return;
    }
    const next = { ...countsRef.current, [line.key]: Math.round(((countsRef.current[line.key] || 0) + qty) * 1000) / 1000 };
    onChange(next);
    const n = next[line.key];
    setLast({ ok: n <= line.expected + 0.0005, text: `${line.name}: ${n} de ${line.expected}${n > line.expected + 0.0005 ? " (passou do esperado)" : ""}` });
  };

  const ok = lines.filter((l) => Math.abs((counts[l.key] || 0) - l.expected) <= 0.0005).length;
  const missing = lines.filter((l) => (counts[l.key] || 0) < l.expected - 0.0005).length;
  const extra = lines.filter((l) => (counts[l.key] || 0) > l.expected + 0.0005).length;

  return (
    <div className="space-y-2 rounded-md border p-3">
      <div className="flex items-center gap-2">
        <ScanBarcode className="h-4 w-4 text-muted-foreground" />
        <Input autoFocus className="h-9" placeholder="Bipe o código (ou 3*código para somar 3)" value={code}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); scan(code); setCode(""); } }} />
        <Button type="button" variant="outline" size="icon" title="Ler pela câmera" onClick={() => setCamera(true)}><Camera className="h-4 w-4" /></Button>
        <Button type="button" variant="ghost" size="icon" title="Zerar a conferência" onClick={() => { onChange({}); setUnknown([]); setLast(null); }}><RotateCcw className="h-4 w-4" /></Button>
      </div>
      {last && <p className={`text-sm ${last.ok ? "text-green-600" : "text-destructive"}`}>{last.text}</p>}
      <div className="flex flex-wrap gap-2 text-xs">
        <Badge variant="outline" className="border-green-600 text-green-600">{ok} conferidos</Badge>
        {missing > 0 && <Badge variant="outline" className="border-orange-500 text-orange-600">{missing} faltando</Badge>}
        {extra > 0 && <Badge variant="destructive">{extra} sobrando</Badge>}
        {unknown.length > 0 && <Badge variant="destructive" title={unknown.join(", ")}>{unknown.length} código(s) fora da lista</Badge>}
      </div>
      <CameraScanner open={camera} onOpenChange={setCamera} keepOpen onCode={scan} title="Conferir pela câmera" />
    </div>
  );
}

/** Cor da quantidade conferida na tabela. */
export const scanClass = (counted: number | undefined, expected: number) =>
  counted === undefined ? "" : Math.abs(counted - expected) <= 0.0005 ? "text-green-600 font-medium" : counted < expected ? "text-orange-600 font-medium" : "text-destructive font-medium";
