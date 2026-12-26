/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Tutoriais que já vêm com o sistema (docs/tutoriais/<categoria>/<tutorial>.md). Cada um tem o
 * passo a passo em texto, com imagens reais, e o mesmo conteúdo em vídeo legendado, gravados no
 * próprio sistema por docs/ferramentas/gravar-tutoriais.cjs. As mídias ficam em docs/tutoriais/midia
 * e são servidas em /manual/tutoriais/. Este módulo é carregado só quando a ajuda é aberta.
 */
import { featureForPath, type ModuleKey } from "@/hooks/useFeatureAccess";

export type Perfil = "todos" | "supervisor" | "admin" | "super";

export interface Tutorial {
  slug: string;
  titulo: string;
  resumo: string;
  categoria: string;
  ordem: number;
  telas: string[];
  perfil: Perfil;
  video: string | null;
  texto: string;
}

/** Endereço sem extensão no caminho: servidores que servem .mp4/.jpg direto do disco não interceptam. */
export const MIDIA = "/manual/midia?f=";

/** Ordem das categorias na Central de Suporte. */
export const CATEGORIAS = [
  "Primeiros passos",
  "Atendimento",
  "Fluxos e robô",
  "Inteligência artificial",
  "Vendas e CRM",
  "Segurança do Trabalho",
  "Ferramentas",
  "Empresa",
  "Integrações",
  "Relatórios",
  "Super admin",
];

const arquivos = import.meta.glob("../../docs/tutoriais/**/*.md", { query: "?raw", import: "default", eager: true }) as Record<string, string>;

/** Lê o cabeçalho "chave: valor" entre as linhas --- do começo do arquivo. */
export function lerTutorial(caminho: string, bruto: string): Tutorial {
  const m = bruto.replace(/\r/g, "").match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  const meta: Record<string, string> = {};
  for (const linha of (m?.[1] ?? "").split("\n")) {
    const i = linha.indexOf(":");
    if (i > 0) meta[linha.slice(0, i).trim()] = linha.slice(i + 1).trim();
  }
  return {
    slug: caminho.replace(/^.*docs\/tutoriais\//, "").replace(/\.md$/, ""),
    titulo: meta.titulo ?? "",
    resumo: meta.resumo ?? "",
    categoria: meta.categoria ?? "Primeiros passos",
    ordem: Number(meta.ordem ?? 100),
    telas: (meta.telas ?? "").split(",").map((t) => t.trim()).filter(Boolean),
    perfil: (meta.perfil as Perfil) || "todos",
    video: meta.video || null,
    // Imagens relativas (midia/...) passam a apontar para o endereço servido pelo sistema
    texto: (m?.[2] ?? bruto).replace(/\]\(midia\//g, `](${MIDIA}`),
  };
}

export const TUTORIAIS: Tutorial[] = Object.entries(arquivos)
  .map(([caminho, bruto]) => lerTutorial(caminho, bruto))
  .sort((a, b) => CATEGORIAS.indexOf(a.categoria) - CATEGORIAS.indexOf(b.categoria) || a.ordem - b.ordem || a.titulo.localeCompare(b.titulo));

export interface Acesso {
  isSuperAdmin: boolean;
  hasRole: (role: any) => boolean;
  hasFeature: (key: ModuleKey) => boolean;
}

/** Mesma regra do menu: perfil do usuário e telas liberadas pelo plano/perfil de acesso. */
export function podeVer(t: Tutorial, a: Acesso): boolean {
  if (a.isSuperAdmin) return true;
  const admin = a.hasRole("tenant_admin");
  if (t.perfil === "super") return false;
  if (t.perfil === "admin" && !admin) return false;
  if (t.perfil === "supervisor" && !admin && !a.hasRole("supervisor")) return false;
  return t.telas.every((tela) => {
    const f = featureForPath(tela.split("?")[0]);
    return f === null || a.hasFeature(f);
  });
}

/** Tutoriais da tela aberta (o "?" da barra superior). "/flows/:id" casa com "/flows/123". */
export function daTela(pathname: string, lista: Tutorial[]): Tutorial[] {
  const casa = (tela: string) => {
    const re = new RegExp("^" + tela.split("?")[0].replace(/:[^/]+/g, "[^/]+") + "/?$");
    return re.test(pathname);
  };
  return lista.filter((t) => t.telas.some(casa));
}

export const legendaDe = (t: Tutorial) => (t.video ? `${MIDIA}${t.video}.vtt` : null);
export const videoDe = (t: Tutorial) => (t.video ? `${MIDIA}${t.video}.mp4` : null);
export const capaDe = (t: Tutorial) => (t.video ? `${MIDIA}${t.video}.jpg` : null);
