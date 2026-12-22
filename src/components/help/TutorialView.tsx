/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Um tutorial: vídeo gravado no sistema com legenda em português (ligada por padrão) e o mesmo
 * passo a passo em texto, com as imagens de cada passo.
 */
import { useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { renderMarkdown } from "@/lib/markdown";
import { capaDe, legendaDe, videoDe, type Tutorial } from "@/lib/tutoriais";

export function TutorialView({ tutorial }: { tutorial: Tutorial }) {
  const html = useMemo(() => renderMarkdown(tutorial.texto), [tutorial.texto]);
  const video = videoDe(tutorial);
  const legenda = legendaDe(tutorial);
  return (
    <article className="space-y-5">
      <header className="space-y-2">
        <Badge variant="secondary">{tutorial.categoria}</Badge>
        <h1 className="text-2xl font-bold">{tutorial.titulo}</h1>
        {tutorial.resumo && <p className="text-muted-foreground">{tutorial.resumo}</p>}
      </header>
      {video && (
        <video
          key={video}
          controls
          playsInline
          preload="metadata"
          poster={capaDe(tutorial) ?? undefined}
          className="w-full rounded-lg border bg-black shadow-sm"
          aria-label={`Vídeo: ${tutorial.titulo}`}
        >
          <source src={video} type="video/mp4" />
          {legenda && <track kind="subtitles" src={legenda} srcLang="pt-BR" label="Português" default />}
        </video>
      )}
      <div className="tutorial-texto max-w-none [&_img]:border [&_img]:shadow-sm" dangerouslySetInnerHTML={{ __html: html }} />
    </article>
  );
}
