/*
 * Propriedade de Edton Braz - Todos os direitos reservados.
 * O crédito abaixo é exigido pela licença (LICENSE, cláusula 5) e não pode ser removido ou escondido.
 */
import { cn } from "@/lib/utils";

export const AUTHOR_NAME = "Edton Braz";
export const AUTHOR_URL = "https://www.linkedin.com/in/edton-braz-8b61732a0";

export function AuthorCredit({ className }: { className?: string }) {
  return (
    <p className={cn("text-xs text-muted-foreground", className)}>
      Desenvolvido por{" "}
      <a href={AUTHOR_URL} target="_blank" rel="noopener noreferrer" className="font-medium underline-offset-2 hover:underline">
        {AUTHOR_NAME}
      </a>
    </p>
  );
}
