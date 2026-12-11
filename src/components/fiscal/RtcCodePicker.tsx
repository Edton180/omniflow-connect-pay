// OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
// Campo com busca nas tabelas oficiais da Receita: classificação tributária de
// CBS/IBS (cClassTrib) ou código NBS de serviço. Sem a calculadora instalada,
// continua sendo um campo de texto comum.
import { useEffect, useState } from "react";
import { Check, ChevronsUpDown, Loader2, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { searchRtcCodes, useRtcStatus, type RtcCode } from "@/lib/rtc";
import { cn } from "@/lib/utils";

type Props = {
  kind: "classifications" | "nbs";
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
};

export function RtcCodePicker({ kind, value, onChange, placeholder }: Props) {
  const { data: status } = useRtcStatus();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<RtcCode[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const maxLength = kind === "nbs" ? 9 : 6;

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setLoading(true);
    const timer = setTimeout(() => {
      searchRtcCodes(kind, search)
        .then((r) => { if (alive) { setRows(r); setError(null); } })
        .catch((e) => { if (alive) setError(e.message); })
        .finally(() => { if (alive) setLoading(false); });
    }, 250);
    return () => { alive = false; clearTimeout(timer); };
  }, [open, search, kind]);

  const digits = (v: string) => v.replace(/\D+/g, "").slice(0, maxLength);

  if (!status?.available) {
    return <Input value={value} inputMode="numeric" maxLength={maxLength} onChange={(e) => onChange(digits(e.target.value))} placeholder={placeholder} />;
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" role="combobox" className="w-full justify-between font-normal">
          <span className={cn("truncate", !value && "text-muted-foreground")}>{value || placeholder || "Buscar"}</span>
          <ChevronsUpDown className="h-4 w-4 opacity-50 shrink-0" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(32rem,90vw)] p-0" align="start">
        <div className="flex items-center gap-2 border-b px-3">
          <Search className="h-4 w-4 opacity-50" />
          <input
            autoFocus
            className="h-10 w-full bg-transparent text-sm outline-none"
            placeholder={kind === "nbs" ? "Código ou descrição do serviço" : "Código ou descrição (ex.: 000001, alimentação, saúde)"}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {loading && <Loader2 className="h-4 w-4 animate-spin opacity-50" />}
        </div>
        <div className="max-h-72 overflow-y-auto p-1">
          {error && <p className="p-3 text-sm text-destructive">{error}</p>}
          {!error && !loading && rows.length === 0 && <p className="p-3 text-sm text-muted-foreground">Nada encontrado.</p>}
          {rows.map((r) => (
            <button
              key={r.codigo}
              type="button"
              className="flex w-full items-start gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-accent"
              onClick={() => { onChange(r.codigo); setOpen(false); }}
            >
              <Check className={cn("mt-0.5 h-4 w-4 shrink-0", value === r.codigo ? "opacity-100" : "opacity-0")} />
              <span>
                <span className="font-mono font-medium">{r.codigo}</span>
                {r.tratamento && <span className="ml-2 text-xs text-primary">{r.tratamento}</span>}
                <span className="block text-xs text-muted-foreground">{r.descricao}</span>
              </span>
            </button>
          ))}
        </div>
        {value && (
          <div className="border-t p-1">
            <button type="button" className="w-full rounded px-2 py-1.5 text-left text-sm text-muted-foreground hover:bg-accent" onClick={() => { onChange(""); setOpen(false); }}>
              Limpar
            </button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
