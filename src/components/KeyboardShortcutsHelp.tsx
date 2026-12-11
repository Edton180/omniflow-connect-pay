import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Keyboard } from "lucide-react";

interface KeyboardShortcutsHelpProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function KeyboardShortcutsHelp({ open, onOpenChange }: KeyboardShortcutsHelpProps) {
  // Mantida em dia com src/hooks/useKeyboardShortcuts.ts e src/components/CommandPalette.tsx
  const shortcuts = [
    { keys: ["⌘/Ctrl", "K"], description: "Abrir a paleta de comandos (ir a qualquer tela)" },
    { keys: ["G", "D"], description: "Ir para o Painel" },
    { keys: ["G", "T"], description: "Ir para os Atendimentos" },
    { keys: ["G", "C"], description: "Ir para os Contatos" },
    { keys: ["G", "S"], description: "Ir para as Configurações (administradores)" },
    { keys: ["/"], description: "Ir para o campo de busca da tela" },
    { keys: ["?"], description: "Mostrar esta ajuda" },
    { keys: ["Esc"], description: "Fechar janelas" },
    { keys: ["Enter"], description: "Enviar a mensagem no atendimento" },
    { keys: ["Shift", "Enter"], description: "Nova linha na mensagem" },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Keyboard className="h-5 w-5" />
            Atalhos de Teclado
          </DialogTitle>
          <DialogDescription>
            Aperte uma tecla depois da outra (ex.: G e depois D). Os atalhos não valem enquanto você digita num campo.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {shortcuts.map((shortcut, index) => (
            <div key={index} className="flex items-center justify-between">
              <span className="text-sm text-muted-foreground">{shortcut.description}</span>
              <div className="flex gap-1">
                {shortcut.keys.map((key, keyIndex) => (
                  <kbd
                    key={keyIndex}
                    className="px-2 py-1 text-xs font-semibold bg-muted rounded border"
                  >
                    {key}
                  </kbd>
                ))}
              </div>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
