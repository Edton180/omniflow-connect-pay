/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Lista dos tutoriais do sistema na Central de Suporte: busca no título, no resumo e no texto,
 * filtro por categoria e só o que a pessoa pode acessar.
 */
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { BookOpen, PlayCircle, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { CATEGORIAS, capaDe } from "@/lib/tutoriais";
import { useTutoriais } from "./useTutoriais";

const sem = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export default function TutorialList() {
  const { tutoriais } = useTutoriais();
  const [busca, setBusca] = useState("");
  const [categoria, setCategoria] = useState("todas");

  const achados = useMemo(() => {
    const q = sem(busca.trim());
    return tutoriais.filter((t) => (categoria === "todas" || t.categoria === categoria) && (!q || sem(`${t.titulo} ${t.resumo} ${t.texto}`).includes(q)));
  }, [tutoriais, busca, categoria]);
  const categorias = CATEGORIAS.filter((c) => tutoriais.some((t) => t.categoria === c));

  return (
    <div className="space-y-4">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input placeholder="Buscar nos tutoriais (ex.: transferir, etiqueta, horário)…" value={busca} onChange={(e) => setBusca(e.target.value)} className="pl-9" />
      </div>
      <div className="flex flex-wrap gap-2">
        {["todas", ...categorias].map((c) => (
          <button
            key={c}
            onClick={() => setCategoria(c)}
            className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-all ${categoria === c ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary/50"}`}
          >
            {c === "todas" ? `Todos (${tutoriais.length})` : `${c} (${tutoriais.filter((t) => t.categoria === c).length})`}
          </button>
        ))}
      </div>

      {achados.length === 0 ? (
        <Card className="p-12 text-center text-muted-foreground">
          <BookOpen className="mx-auto mb-3 h-12 w-12 text-muted-foreground/50" />
          <p className="font-medium">Nenhum tutorial encontrado.</p>
          <p className="mt-1 text-sm">Tente outra palavra ou categoria.</p>
        </Card>
      ) : (
        categorias.filter((c) => achados.some((t) => t.categoria === c)).map((c) => (
          <section key={c} className="space-y-3">
            <h2 className="text-lg font-semibold">{c}</h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {achados.filter((t) => t.categoria === c).map((t) => (
                <Link key={t.slug} to={`/support/tutorial/${t.slug}`} className="group">
                  <Card className="h-full overflow-hidden border-border/50 transition-all hover:border-primary/40 hover:shadow-lg">
                    <div className="relative aspect-video overflow-hidden bg-muted">
                      {capaDe(t) && <img src={capaDe(t)!} alt="" loading="lazy" className="h-full w-full object-cover object-top transition-transform duration-300 group-hover:scale-105" />}
                      <div className="absolute inset-0 flex items-center justify-center bg-black/0 transition-colors group-hover:bg-black/30">
                        <PlayCircle className="h-12 w-12 text-white opacity-0 drop-shadow transition-opacity group-hover:opacity-100" />
                      </div>
                    </div>
                    <div className="space-y-1 p-4">
                      <h3 className="text-sm font-semibold">{t.titulo}</h3>
                      <p className="line-clamp-2 text-xs text-muted-foreground">{t.resumo}</p>
                    </div>
                  </Card>
                </Link>
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
