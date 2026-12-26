/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Campo numérico do PDV (quantidade, preço, valor pago): aceita vírgula ou ponto
 * e deixa apagar e digitar à vontade ("1," ou vazio) sem o número pular para 0.
 */
import { forwardRef, useEffect, useState } from "react";
import { Input } from "@/components/ui/input";

interface Props extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> {
  value: number;
  onValueChange: (value: number) => void;
  /** Casas decimais mostradas quando o campo não está em edição. */
  decimals?: number;
}

export const toNumber = (raw: string) => {
  const s = raw.trim().replace(/\s/g, "");
  // "1.234,56" → 1234.56; "12,5" → 12.5; "12.5" → 12.5
  const norm = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
  const n = Number(norm);
  return Number.isFinite(n) ? n : 0;
};

const show = (v: number, decimals?: number) => {
  if (!v) return "";
  return decimals == null ? String(v).replace(".", ",") : v.toFixed(decimals).replace(".", ",");
};

export const NumberField = forwardRef<HTMLInputElement, Props>(({ value, onValueChange, decimals, onBlur, onFocus, ...rest }, ref) => {
  const [text, setText] = useState(() => show(value, decimals));
  const [editing, setEditing] = useState(false);
  // Valor mudou por fora (promoção, divisão do pagamento): mostra o novo
  useEffect(() => {
    if (!editing || Math.abs(toNumber(text) - value) > 0.0001) setText(show(value, editing ? undefined : decimals));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <Input
      ref={ref}
      inputMode="decimal"
      placeholder="0"
      {...rest}
      value={text}
      onFocus={(e) => { setEditing(true); e.currentTarget.select(); onFocus?.(e); }}
      onBlur={(e) => { setEditing(false); setText(show(value, decimals)); onBlur?.(e); }}
      onChange={(e) => {
        const raw = e.target.value.replace(/[^\d.,-]/g, "");
        setText(raw);
        onValueChange(toNumber(raw));
      }}
    />
  );
});
NumberField.displayName = "NumberField";
