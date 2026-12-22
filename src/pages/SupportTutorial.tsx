/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Página de um tutorial da Central de Suporte (/support/tutorial/<categoria>/<nome>).
 */
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { TutorialView } from "@/components/help/TutorialView";
import { useTutoriais } from "@/components/help/useTutoriais";

export default function SupportTutorial() {
  const { "*": slug } = useParams();
  const { tutoriais, loading } = useTutoriais();
  const i = tutoriais.findIndex((t) => t.slug === slug);
  const t = tutoriais[i];
  const proximo = t ? tutoriais.slice(i + 1).find((x) => x.categoria === t.categoria) : undefined;
  const tela = t?.telas.find((x) => !x.includes(":"));

  return (
    <AppLayout>
      <div className="mx-auto max-w-4xl space-y-6 p-4 md:p-6">
        <Button asChild variant="ghost" size="sm" className="gap-1 px-2">
          <Link to="/support"><ArrowLeft className="h-4 w-4" /> Todos os tutoriais</Link>
        </Button>
        {t ? (
          <>
            <TutorialView tutorial={t} />
            <div className="flex flex-wrap gap-2 border-t pt-4">
              {tela && (
                <Button asChild variant="outline" className="gap-2">
                  <Link to={tela}><ExternalLink className="h-4 w-4" /> Abrir esta tela</Link>
                </Button>
              )}
              {proximo && (
                <Button asChild className="ml-auto">
                  <Link to={`/support/tutorial/${proximo.slug}`}>Próximo: {proximo.titulo}</Link>
                </Button>
              )}
            </div>
          </>
        ) : (
          !loading && <p className="text-muted-foreground">Tutorial não encontrado ou não liberado para o seu acesso.</p>
        )}
      </div>
    </AppLayout>
  );
}
