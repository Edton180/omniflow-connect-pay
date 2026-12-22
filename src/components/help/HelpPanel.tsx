/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Painel do botão "?" da barra superior: os tutoriais da tela aberta, já filtrados pelo acesso
 * da pessoa. Carregado sob demanda (os textos dos tutoriais não entram no carregamento inicial).
 */
import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ArrowLeft, BookOpen, PlayCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { daTela, type Tutorial } from "@/lib/tutoriais";
import { TutorialView } from "./TutorialView";
import { useTutoriais } from "./useTutoriais";

export default function HelpPanel({ onClose }: { onClose: () => void }) {
  const { pathname } = useLocation();
  const { tutoriais } = useTutoriais();
  const daqui = daTela(pathname, tutoriais);
  const [escolhido, setAberto] = useState<Tutorial | null>(null);
  // O acesso carrega depois do primeiro desenho: com um só tutorial na tela, ele abre direto.
  const aberto = escolhido ?? (daqui.length === 1 ? daqui[0] : null);

  if (aberto) {
    return (
      <div className="space-y-4">
        {daqui.length > 1 && (
          <Button variant="ghost" size="sm" className="gap-1 px-2" onClick={() => setAberto(null)}>
            <ArrowLeft className="h-4 w-4" /> Tutoriais desta tela
          </Button>
        )}
        <TutorialView tutorial={aberto} />
        <Button asChild variant="outline" className="w-full" onClick={onClose}>
          <Link to="/support">Ver todos os tutoriais</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <h2 className="text-lg font-semibold">Ajuda desta tela</h2>
      {daqui.length === 0 && <p className="text-sm text-muted-foreground">Esta tela ainda não tem tutorial próprio. Veja todos na Central de Suporte.</p>}
      {daqui.map((t) => (
        <button key={t.slug} onClick={() => setAberto(t)} className="flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors hover:border-primary/50 hover:bg-muted/50">
          <PlayCircle className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <span>
            <span className="block text-sm font-medium">{t.titulo}</span>
            <span className="block text-xs text-muted-foreground">{t.resumo}</span>
          </span>
        </button>
      ))}
      <Button asChild variant="outline" className="w-full gap-2" onClick={onClose}>
        <Link to="/support"><BookOpen className="h-4 w-4" /> Ver todos os tutoriais</Link>
      </Button>
    </div>
  );
}
