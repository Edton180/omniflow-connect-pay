/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */
import type { LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

/** Botão de documento anual: escolhe o ano (o atual e os dois anteriores) e imprime. */
export function YearReportButton({ icon: Icon, label, onPick }: { icon: LucideIcon; label: string; onPick: (year: number) => void }) {
  const y = new Date().getFullYear();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button size="sm" variant="outline"><Icon className="h-4 w-4 mr-1" />{label}</Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Ano</DropdownMenuLabel>
        {[y, y - 1, y - 2].map((v) => <DropdownMenuItem key={v} onClick={() => onPick(v)}>{v}</DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
