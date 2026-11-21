/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Aviso de cookies do site (LGPD art. 8º e GDPR art. 7º): aparece na primeira visita, deixa
 * aceitar ou recusar o que não é essencial e guarda a escolha no navegador.
 */
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Cookie } from "lucide-react";

const KEY = "omniflow_cookie_consent";

export type CookieChoice = "accepted" | "essential";

export const cookieConsent = (): CookieChoice | null => {
  try {
    const value = localStorage.getItem(KEY);
    return value === "accepted" || value === "essential" ? value : null;
  } catch {
    return null;
  }
};

export function CookieNotice({ privacyUrl, cookiesUrl, text }: { privacyUrl?: string | null; cookiesUrl?: string | null; text?: string | null }) {
  // Começa escondido: só aparece depois de conferir a escolha guardada no navegador
  const [choice, setChoice] = useState<CookieChoice | null>("accepted");

  useEffect(() => setChoice(cookieConsent()), []);

  const decide = (value: CookieChoice) => {
    try {
      localStorage.setItem(KEY, value);
      localStorage.setItem(`${KEY}_at`, new Date().toISOString());
    } catch {
      /* navegador sem armazenamento: a escolha vale só nesta visita */
    }
    setChoice(value);
  };

  if (choice) return null;

  const link = (href: string | null | undefined, label: string) =>
    href && href !== "#" ? (
      <a href={href} target="_blank" rel="noopener noreferrer" className="underline hover:text-primary">{label}</a>
    ) : null;

  return (
    <div role="dialog" aria-label="Aviso de cookies"
      className="fixed inset-x-0 bottom-0 z-[100] border-t bg-card/95 px-4 py-4 shadow-lg backdrop-blur">
      <div className="container mx-auto flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <Cookie className="h-5 w-5 shrink-0 text-primary" />
          <span>
            {text || "Usamos cookies essenciais para o site funcionar e, com a sua permissão, cookies de medição para melhorá-lo. Você escolhe."}{" "}
            {link(privacyUrl, "Política de privacidade")}
            {privacyUrl && cookiesUrl ? " · " : ""}
            {link(cookiesUrl, "Política de cookies")}
          </span>
        </p>
        <div className="flex shrink-0 gap-2">
          <Button variant="outline" size="sm" onClick={() => decide("essential")}>Só os essenciais</Button>
          <Button size="sm" onClick={() => decide("accepted")}>Aceitar todos</Button>
        </div>
      </div>
    </div>
  );
}
