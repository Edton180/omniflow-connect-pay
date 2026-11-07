/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Campo de desconto do PDV: aceita valor em reais ou percentual (botão R$/%).
 * Guarda sempre o valor em reais.
 */
import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface Props {
  value: number;
  /** Valor sobre o qual o percentual é calculado. */
  base: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  className?: string;
  title?: string;
}

export function DiscountInput({ value, base, onChange, disabled, className, title = "Desconto" }: Props) {
  const [percent, setPercent] = useState(false);
  const [text, setText] = useState("");

  useEffect(() => {
    if (percent) setText(base > 0 && value > 0 ? String(Math.round((value / base) * 10000) / 100) : "");
    else setText(value > 0 ? String(value) : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [percent, value]);

  const apply = (raw: string) => {
    setText(raw);
    const n = Math.max(0, Number(raw.replace(",", ".")) || 0);
    const v = percent ? Math.round(base * Math.min(n, 100)) / 100 : Math.min(n, base > 0 ? base : n);
    if (Math.abs(v - value) > 0.0001) onChange(Math.round(v * 100) / 100);
  };

  return (
    <div className={cn("flex h-8 items-stretch rounded-md border bg-background", disabled && "opacity-50", className)} title={title}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setPercent(!percent)}
        className="w-8 shrink-0 rounded-l-md border-r text-xs font-semibold text-muted-foreground hover:bg-muted"
        aria-label={percent ? "Desconto em percentual. Trocar para reais" : "Desconto em reais. Trocar para percentual"}
      >
        {percent ? "%" : "R$"}
      </button>
      <Input
        inputMode="decimal"
        disabled={disabled}
        value={text}
        placeholder="0"
        onChange={(e) => apply(e.target.value)}
        className="h-full min-w-0 border-0 px-2 text-right text-sm shadow-none focus-visible:ring-0"
        aria-label={title}
      />
    </div>
  );
}
