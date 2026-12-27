/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Audiometria tonal: limiares por frequência de cada orelha (digitação ou leitura) e o audiograma
 * (orelha direita em vermelho com círculo, esquerda em azul com X, eixo em dB invertido como no papel).
 */
import { CartesianGrid, Legend, Line, LineChart, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { FREQUENCIES, audiometryResult, pta, type Audiometry } from "@/lib/sst-clinic";

const label = (f: number) => (f >= 1000 ? `${f / 1000}k` : String(f));

export function AudiogramChart({ m, height = 240 }: { m: Audiometry; height?: number }) {
  const data = FREQUENCIES.map((f) => ({ f: label(f), right: m.right?.[f] ?? null, left: m.left?.[f] ?? null }));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
        <ReferenceArea y1={-10} y2={25} fill="#10b981" fillOpacity={0.08} />
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis dataKey="f" />
        <YAxis reversed domain={[-10, 120]} ticks={[-10, 0, 20, 40, 60, 80, 100, 120]} />
        <Tooltip formatter={(v: number) => `${v} dB`} labelFormatter={(l) => `${l} Hz`} labelStyle={{ color: "#000" }} />
        <Legend />
        <Line dataKey="right" name="Orelha direita" stroke="#dc2626" strokeWidth={2} connectNulls dot={{ r: 5, fill: "#fff", stroke: "#dc2626", strokeWidth: 2 }} />
        <Line dataKey="left" name="Orelha esquerda" stroke="#2563eb" strokeWidth={2} strokeDasharray="5 3" connectNulls
          dot={(p: { cx?: number; cy?: number; key?: React.Key | null; value?: number | null }) => p.value == null || p.cx == null || p.cy == null ? <g key={p.key} /> : <path key={p.key} d={`M${p.cx - 5},${p.cy - 5}L${p.cx + 5},${p.cy + 5}M${p.cx + 5},${p.cy - 5}L${p.cx - 5},${p.cy + 5}`} stroke="#2563eb" strokeWidth={2} />} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function AudiogramSummary({ m }: { m: Audiometry }) {
  const r = audiometryResult(m);
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      {r && <Badge className={r === "normal" ? "bg-emerald-600" : "bg-red-600"}>{r === "normal" ? "Dentro dos limites (até 25 dB)" : "Alterado (acima de 25 dB)"}</Badge>}
      <span className="text-muted-foreground">Média tritonal: OD {pta(m.right ?? {}) ?? "—"} dB · OE {pta(m.left ?? {}) ?? "—"} dB</span>
    </div>
  );
}

export function AudiogramInput({ value, onChange }: { value: Audiometry; onChange: (m: Audiometry) => void }) {
  const set = (ear: "right" | "left", f: number, v: string) => {
    const next = { ...(value[ear] ?? {}) };
    if (v === "") delete next[f]; else next[f] = Math.max(-10, Math.min(120, Number(v)));
    onChange({ ...value, [ear]: next });
  };
  return (
    <div className="space-y-3">
      <div className="overflow-x-auto">
        <table className="text-sm">
          <thead><tr><th className="pr-2 text-left font-medium">dB NA</th>{FREQUENCIES.map((f) => <th key={f} className="px-1 font-medium">{label(f)}</th>)}</tr></thead>
          <tbody>{(["right", "left"] as const).map((ear) => (
            <tr key={ear}><td className={`pr-2 font-medium ${ear === "right" ? "text-red-600" : "text-blue-600"}`}>{ear === "right" ? "OD" : "OE"}</td>
              {FREQUENCIES.map((f) => <td key={f} className="px-1"><Input type="number" step={5} min={-10} max={120} className="h-8 w-16 px-2" aria-label={`${ear === "right" ? "Orelha direita" : "Orelha esquerda"} ${f} Hz`}
                value={value[ear]?.[f] ?? ""} onChange={(e) => set(ear, f, e.target.value)} /></td>)}</tr>
          ))}</tbody>
        </table>
      </div>
      <AudiogramChart m={value} height={200} />
      <AudiogramSummary m={value} />
    </div>
  );
}
