/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Teclas de atalho do caixa (PDV): as ações, as teclas padrão e o painel de ajuda (abre com a tecla de "help").
 * A empresa troca as teclas em Configurações do caixa (pdv_settings.shortcuts); o tratamento fica em ServiceOrders.tsx.
 */
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Keyboard } from "lucide-react";

export type ShortcutAction = "help" | "finish" | "customer" | "discount" | "product" | "hold" | "held" | "payment" | "remove_last" | "details";
export type ShortcutMap = Partial<Record<ShortcutAction, string>>;

/** Mesma lista de ações que LoyaltyService::SHORTCUT_ACTIONS. */
export const SHORTCUT_ACTIONS: { id: ShortcutAction; key: string; label: string }[] = [
  { id: "help", key: "F1", label: "Mostrar esta ajuda" },
  { id: "finish", key: "F2", label: "Finalizar a venda / confirmar o pagamento" },
  { id: "customer", key: "F3", label: "Escolher o cliente" },
  { id: "discount", key: "F4", label: "Desconto na venda" },
  { id: "product", key: "F5", label: "Buscar produto" },
  { id: "hold", key: "F6", label: "Pôr a venda em espera · fora da venda: sangria" },
  { id: "held", key: "F7", label: "Vendas em espera · fora da venda: suprimento" },
  { id: "payment", key: "F8", label: "Ir para o pagamento" },
  { id: "remove_last", key: "F9", label: "Tirar o último item da lista" },
  { id: "details", key: "F10", label: "Observações e detalhes da venda" },
];

/** Tecla de cada ação: a escolhida pela empresa ou a padrão. */
export function shortcutKeys(custom?: ShortcutMap | null): Record<ShortcutAction, string> {
  return Object.fromEntries(SHORTCUT_ACTIONS.map((a) => [a.id, custom?.[a.id] || a.key])) as Record<ShortcutAction, string>;
}

/** Ação da tecla apertada (só F1 a F12). */
export function shortcutAction(key: string, custom?: ShortcutMap | null): ShortcutAction | null {
  const keys = shortcutKeys(custom);
  return (Object.keys(keys) as ShortcutAction[]).find((a) => keys[a] === key) ?? null;
}

export function Kbd({ children }: { children: string }) {
  return (
    <kbd className="inline-flex min-w-[2.25rem] items-center justify-center rounded border border-b-2 bg-muted px-1.5 py-0.5 font-mono text-xs font-semibold text-foreground">
      {children}
    </kbd>
  );
}

export function PdvShortcutsDialog({ open, onOpenChange, custom }: { open: boolean; onOpenChange: (o: boolean) => void; custom?: ShortcutMap | null }) {
  const keys = shortcutKeys(custom);
  const fixed = [
    { keys: "Alt+P", label: "Buscar produto" },
    { keys: "Alt+N", label: "Nova venda" },
    { keys: "Esc", label: "Fechar a janela aberta" },
  ];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Keyboard className="h-5 w-5" /> Teclas de atalho do caixa</DialogTitle>
          <DialogDescription>Venda sem tirar a mão do teclado. O administrador troca as teclas em Configurações do caixa.</DialogDescription>
        </DialogHeader>
        <ul className="divide-y rounded-md border">
          {[...SHORTCUT_ACTIONS.map((a) => ({ keys: keys[a.id], label: a.label })), ...fixed].map((s) => (
            <li key={s.keys + s.label} className="flex items-center justify-between gap-3 px-3 py-1.5 text-sm">
              <span>{s.label}</span>
              <Kbd>{s.keys}</Kbd>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
