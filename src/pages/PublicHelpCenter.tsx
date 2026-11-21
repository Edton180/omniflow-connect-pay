/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Central de ajuda pública da empresa: /ajuda/{empresa} e /ajuda/{empresa}/{artigo}.
 */
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { renderMarkdown } from "@/lib/markdown";
import { setPageSeo } from "@/lib/seo";
import { ArrowLeft, BookOpen, Loader2, MessageCircle, Search } from "lucide-react";

type Center = { name: string; slug: string; title: string; logo_url: string | null; color: string | null; whatsapp: string | null };
type Item = { title: string; slug: string; category: string | null; summary: string | null; body?: string; updated_at?: string };

export default function PublicHelpCenter() {
  const { tenant = "", article } = useParams();
  const [center, setCenter] = useState<Center | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [current, setCurrent] = useState<Item | null>(null);
  const [related, setRelated] = useState<Item[]>([]);
  const [q, setQ] = useState("");
  const [state, setState] = useState<"loading" | "ok" | "missing">("loading");

  useEffect(() => {
    setState("loading");
    const url = article ? `/api/ajuda/${encodeURIComponent(tenant)}/${encodeURIComponent(article)}` : `/api/ajuda/${encodeURIComponent(tenant)}`;
    fetch(url, { headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => {
        setCenter(d.center);
        if (article) { setCurrent(d.article); setRelated(d.related || []); } else { setItems(d.articles || []); setCurrent(null); }
        setPageSeo({
          title: article ? `${d.article.title} | ${d.center.name}` : d.center.title,
          description: article ? d.article.summary || undefined : `Tire suas dúvidas na central de ajuda de ${d.center.name}: tutoriais e respostas para as perguntas mais comuns.`,
          canonicalPath: article ? `/ajuda/${encodeURIComponent(tenant)}/${encodeURIComponent(article)}` : `/ajuda/${encodeURIComponent(tenant)}`,
        });
        setState("ok");
      })
      .catch(() => setState("missing"));
  }, [tenant, article]);

  const groups = useMemo(() => {
    const term = q.trim().toLowerCase();
    const list = items.filter((i) => !term || [i.title, i.summary, i.category].some((v) => v?.toLowerCase().includes(term)));
    const map = new Map<string, Item[]>();
    for (const i of list) { const k = i.category || "Geral"; map.set(k, [...(map.get(k) || []), i]); }
    return Array.from(map.entries());
  }, [items, q]);

  const accent = center?.color || undefined;
  const wa = center?.whatsapp?.replace(/\D/g, "");

  if (state === "loading") return <div className="min-h-screen flex items-center justify-center bg-background"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  if (state === "missing") {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-background px-4 text-center">
        <BookOpen className="h-10 w-10 text-muted-foreground" />
        <h1 className="text-xl font-semibold">Página não encontrada</h1>
        <p className="text-muted-foreground">{article ? "Este artigo não existe ou não está mais publicado." : "Esta central de ajuda não existe ou está desativada."}</p>
        {article && <Link to={`/ajuda/${tenant}`} className="underline">Ver todos os artigos</Link>}
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b" style={accent ? { borderTop: `4px solid ${accent}` } : undefined}>
        <div className="mx-auto max-w-3xl px-4 py-6 flex items-center gap-3">
          {center?.logo_url && <img src={center.logo_url} alt="" className="h-10 w-10 rounded object-contain" />}
          <Link to={`/ajuda/${tenant}`} className="text-xl font-bold">{center?.title}</Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-8 space-y-6">
        {current ? (
          <article>
            <Link to={`/ajuda/${tenant}`} className="inline-flex items-center text-sm text-muted-foreground hover:underline"><ArrowLeft className="h-4 w-4 mr-1" />Todos os artigos</Link>
            {current.category && <p className="mt-4 text-sm font-medium" style={{ color: accent }}>{current.category}</p>}
            <h1 className="text-3xl font-bold mt-1">{current.title}</h1>
            {current.summary && <p className="text-lg text-muted-foreground mt-2">{current.summary}</p>}
            <div className="mt-6" dangerouslySetInnerHTML={{ __html: renderMarkdown(current.body || "") }} />
            {current.updated_at && <p className="mt-8 text-xs text-muted-foreground">Atualizado em {new Date(current.updated_at).toLocaleDateString("pt-BR")}</p>}
            {related.length > 0 && (
              <div className="mt-8 border-t pt-6">
                <h2 className="font-semibold mb-2">Veja também</h2>
                <ul className="space-y-1">{related.map((r) => <li key={r.slug}><Link className="underline" to={`/ajuda/${tenant}/${r.slug}`}>{r.title}</Link></li>)}</ul>
              </div>
            )}
          </article>
        ) : (
          <>
            <div className="relative">
              <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
              <Input className="pl-9 h-11" placeholder="Como podemos ajudar?" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            {groups.length === 0 && <p className="text-muted-foreground text-center py-8">Nenhum artigo encontrado.</p>}
            {groups.map(([cat, list]) => (
              <section key={cat}>
                <h2 className="font-semibold mb-2">{cat}</h2>
                <Card><CardContent className="p-0 divide-y">
                  {list.map((i) => (
                    <Link key={i.slug} to={`/ajuda/${tenant}/${i.slug}`} className="block px-4 py-3 hover:bg-muted">
                      <p className="font-medium">{i.title}</p>
                      {i.summary && <p className="text-sm text-muted-foreground">{i.summary}</p>}
                    </Link>
                  ))}
                </CardContent></Card>
              </section>
            ))}
          </>
        )}
        {wa && (
          <div className="border-t pt-6 text-center text-sm text-muted-foreground">
            Não encontrou o que procurava?{" "}
            <a className="inline-flex items-center underline" href={`https://wa.me/${wa}`} target="_blank" rel="noreferrer"><MessageCircle className="h-4 w-4 mx-1" />Fale com a {center?.name}</a>
          </div>
        )}
      </main>
    </div>
  );
}
