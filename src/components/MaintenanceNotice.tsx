/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Aviso de manutenção (Configurações do sistema): aparece quando o servidor responde que o
 * sistema está em manutenção. O Super Admin continua usando normalmente.
 */
import { useEffect, useState } from "react";
import { Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";

export function MaintenanceNotice() {
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const on = (e: Event) => setMessage(String((e as CustomEvent).detail || "Sistema em manutenção."));
    window.addEventListener("omniflow:maintenance", on);
    return () => window.removeEventListener("omniflow:maintenance", on);
  }, []);

  if (!message) return null;
  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-background/95 p-6 backdrop-blur">
      <div className="max-w-md space-y-4 text-center">
        <Wrench className="mx-auto h-12 w-12 text-primary" />
        <h1 className="text-2xl font-bold">Sistema em manutenção</h1>
        <p className="text-muted-foreground">{message}</p>
        <Button onClick={() => window.location.reload()}>Tentar de novo</Button>
      </div>
    </div>
  );
}
