/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Descrição do item da venda. No item avulso, o que se digita procura nos produtos
 * do estoque: escolher um da lista troca o item avulso pelo produto (preço,
 * promoção e baixa de estoque). Sem escolher, o texto fica como item avulso.
 */
import { useState } from "react";
import { Box } from "lucide-react";
import { Input } from "@/components/ui/input";
import { semAcento } from "@/lib/utils";
import { brl } from "@/lib/rtc";

interface Props {
  value: string;
  onChange: (text: string) => void;
  /** Só no item avulso (sem produto) a lista aparece. */
  linked: boolean;
  products: any[];
  onPick: (product: any) => void;
  stockLabel?: (p: any) => string;
  autoFocus?: boolean;
  id?: string;
}

export const matchProducts = (products: any[], text: string, limit = 8) => {
  const q = semAcento(text.trim());
  if (!q) return [];
  return products
    .filter((p) => p.product_type !== "variable")
    .filter((p) => semAcento(p.name).includes(q) || [p.sku, p.barcode, p.gtin, p.internal_code].some((v) => v && semAcento(String(v)).includes(q)))
    .slice(0, limit);
};

export function ItemProductPicker({ value, onChange, linked, products, onPick, stockLabel, autoFocus, id }: Props) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const list = linked ? [] : matchProducts(products, value);
  const show = open && list.length > 0;
  const pick = (p: any) => { onPick(p); setOpen(false); };

  return (
    <div className="relative">
      <Input
        id={id}
        autoFocus={autoFocus}
        value={value}
        placeholder={linked ? "" : "Digite o produto ou a descrição do item avulso"}
        title={linked ? "Clique para mudar a descrição do item" : "Digite para procurar no estoque"}
        onChange={(e) => { onChange(e.target.value); setOpen(true); setActive(0); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (!show) return;
          if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, list.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
          else if (e.key === "Enter") { e.preventDefault(); pick(list[active]); }
          else if (e.key === "Escape") { e.stopPropagation(); setOpen(false); }
        }}
        className={`h-8 px-1 ${linked ? "border-transparent bg-transparent hover:border-input" : "bg-background"}`}
        role="combobox"
        aria-expanded={show}
        aria-autocomplete="list"
      />
      {show && (
        <div role="listbox" className="absolute left-0 z-30 mt-1 w-full min-w-[16rem] max-h-64 overflow-auto rounded-md border bg-popover shadow-lg">
          {list.map((p, k) => (
            <button
              key={p.id}
              type="button"
              role="option"
              aria-selected={k === active}
              onMouseDown={(e) => { e.preventDefault(); pick(p); }}
              onMouseEnter={() => setActive(k)}
              className={`flex w-full items-center gap-2 px-2 py-1.5 text-left ${k === active ? "bg-accent" : ""}`}
            >
              <div className="h-7 w-7 shrink-0 overflow-hidden rounded bg-muted flex items-center justify-center">
                {p.image_url ? <img src={p.image_url} alt="" className="h-7 w-7 object-cover" /> : <Box className="h-3.5 w-3.5 text-muted-foreground" />}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{p.name}</p>
                <p className="truncate text-xs text-muted-foreground">{p.sku || p.barcode || "sem código"}{stockLabel?.(p)}</p>
              </div>
              <span className="text-xs font-semibold">{brl(Number(p.unit_price))}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
