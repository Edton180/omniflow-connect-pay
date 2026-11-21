// SEO no navegador. O servidor já entrega título, descrição e endereço canônico de cada página
// pública (app/Services/Seo/PublicSeo.php); isto mantém tudo certo quando a pessoa (ou o Google,
// que executa a página) navega entre telas sem recarregar.

type PageSeo = {
  title: string;
  description?: string;
  /** Caminho da página (ex.: "/signup"). Sem ele, a página fica fora da busca. */
  canonicalPath?: string;
};

function upsert(selector: string, create: () => HTMLElement, apply: (el: HTMLElement) => void) {
  let el = document.head.querySelector<HTMLElement>(selector);
  if (!el) {
    el = create();
    document.head.appendChild(el);
  }
  apply(el);
}

function meta(attr: "name" | "property", key: string, content: string) {
  upsert(
    `meta[${attr}="${key}"]`,
    () => {
      const el = document.createElement("meta");
      el.setAttribute(attr, key);
      return el;
    },
    (el) => el.setAttribute("content", content),
  );
}

export function setPageSeo({ title, description, canonicalPath }: PageSeo) {
  document.title = title;
  meta("property", "og:title", title);
  meta("name", "twitter:title", title);
  if (description) {
    meta("name", "description", description);
    meta("property", "og:description", description);
    meta("name", "twitter:description", description);
  }
  const canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (canonicalPath) {
    const href = window.location.origin + canonicalPath;
    meta("name", "robots", "index, follow, max-image-preview:large, max-snippet:-1");
    meta("property", "og:url", href);
    if (canonical) canonical.href = href;
    else {
      const link = document.createElement("link");
      link.rel = "canonical";
      link.href = href;
      document.head.appendChild(link);
    }
  } else {
    meta("name", "robots", "noindex, nofollow");
    canonical?.remove();
  }
}

/** Nome do sistema + frase de apresentação, no mesmo formato que o servidor entrega. */
export function landingTitle(heroTitle?: string | null, heroSubtitle?: string | null) {
  const name = heroTitle && heroTitle.trim().length <= 30 && heroTitle.trim() ? heroTitle.trim() : "OmniFlow";
  const subtitle = heroSubtitle?.trim() || "Atendimento por WhatsApp, Instagram, Facebook e Telegram em um só lugar";
  return `${name} - ${subtitle}`.slice(0, 65);
}

const PUBLIC_PAGES: Record<string, [string, string]> = {
  "/signup": ["Criar conta", "Crie sua conta e comece a atender seus clientes pelo WhatsApp, Instagram, Facebook e Telegram em um só lugar."],
  "/auth": ["Entrar", "Acesse sua conta para atender clientes, acompanhar conversas e gerenciar sua equipe."],
};

/** Chamado a cada troca de tela: telas internas ficam fora da busca; cadastro e entrar têm título próprio. */
export function applyRouteSeo(pathname: string) {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === "/" || path.startsWith("/ajuda/")) return; // a própria página cuida (depende de dados)
  const page = PUBLIC_PAGES[path];
  if (page) {
    setPageSeo({ title: `${page[0]} | OmniFlow`, description: page[1], canonicalPath: path });
    return;
  }
  meta("name", "robots", "noindex, nofollow");
  document.head.querySelector('link[rel="canonical"]')?.remove();
}
