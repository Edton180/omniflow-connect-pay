import type { ReactNode } from "react";
import { Link } from "react-router-dom";

/** Nome do site que o servidor pôs na página (marca da instalação). */
export const siteName = () =>
  document.querySelector<HTMLMetaElement>('meta[property="og:site_name"]')?.content || "OmniFlow";

/** Moldura das páginas públicas (sem login): topo com o nome do site e rodapé. */
export function PublicShell({ children }: { children: ReactNode }) {
  const site = siteName();
  return (
    <div className="flex min-h-screen flex-col bg-muted/30">
      <header className="border-b bg-background">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-4">
          <Link to="/" className="font-semibold">{site}</Link>
          <nav className="flex gap-4 text-sm text-muted-foreground">
            <Link to="/gerador-de-link-whatsapp" className="hover:text-foreground">Gerador de link</Link>
            <Link to="/status" className="hover:text-foreground">Status</Link>
            <Link to="/auth" className="hover:text-foreground">Entrar</Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">{children}</main>
      <footer className="border-t bg-background py-4 text-center text-xs text-muted-foreground">
        {site} · Desenvolvido por <b>Edton Braz</b>
      </footer>
    </div>
  );
}
