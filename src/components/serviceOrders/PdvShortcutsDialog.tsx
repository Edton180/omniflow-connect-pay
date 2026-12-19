/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Painel de ajuda com as teclas de atalho do caixa (PDV). Abre com F1.
 * A lista é a mesma usada pelo tratamento das teclas em ServiceOrders.tsx.
 */
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Keyboard } from "lucide-react";

export const PDV_SHORTCUTS: { keys: string; label: string; group: "Venda" | "Caixa" }[] = [
  { keys: "F1", label: "Mostrar esta ajuda", group: "Venda" },
  { keys: "F2", label: "Finalizar a venda / confirmar o pagamento", group: "Venda" },
  { keys: "F3", label: "Escolher o cliente", group: "Venda" },
  { keys: "F4", label: "Desconto na venda", group: "Venda" },
  { keys: "F5", label: "Buscar produto (também Alt+P)", group: "Venda" },
  { keys: "F8", label: "Ir para o pagamento", group: "Venda" },
  { keys: "F9", label: "Tirar o último item da lista", group: "Venda" },
  { keys: "F10", label: "Observações e detalhes da venda", group: "Venda" },
  { keys: "F6", label: "Pôr a venda em espera (atender o próximo)", group: "Venda" },
  { keys: "F7", label: "Vendas em espera (retomar)", group: "Venda" },
  { keys: "Esc", label: "Fechar a janela aberta", group: "Venda" },
  { keys: "Alt+N", label: "Nova venda", group: "Caixa" },
  { keys: "F6", label: "Sangria (retirada de dinheiro), fora da venda", group: "Caixa" },
  { keys: "F7", label: "Suprimento (entrada de dinheiro), fora da venda", group: "Caixa" },
];

export function Kbd({ children }: { children: string }) {
  return (
    <kbd className="inline-flex min-w-[2.25rem] items-center justify-center rounded border border-b-2 bg-muted px-1.5 py-0.5 font-mono text-xs font-semibold text-foreground">
      {children}
    </kbd>
  );
}

export function PdvShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const groups: ("Venda" | "Caixa")[] = ["Venda", "Caixa"];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Keyboard className="h-5 w-5" /> Teclas de atalho do caixa</DialogTitle>
          <DialogDescription>Venda sem tirar a mão do teclado. O leitor de código de barras funciona a qualquer momento.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {groups.map((g) => (
            <div key={g}>
              <p className="mb-1 text-xs font-semibold uppercase text-muted-foreground">{g}</p>
              <ul className="divide-y rounded-md border">
                {PDV_SHORTCUTS.filter((s) => s.group === g).map((s) => (
                  <li key={s.keys} className="flex items-center justify-between gap-3 px-3 py-1.5 text-sm">
                    <span>{s.label}</span>
                    <Kbd>{s.keys}</Kbd>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
