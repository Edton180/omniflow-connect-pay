import padrao from "./conteudo-padrao.json";

// Conteúdo do site (página inicial) editável no Editor: funções, perguntas, textos fixos e seções.
// Campo vazio no banco = usa o padrão daqui, que acompanha as funções do sistema.
export interface LandingModule { icon: string; title: string; description: string; items: string[] }
export interface LandingFaq { question: string; answer: string }

export const DEFAULT_MODULES: LandingModule[] = padrao.modules;
export const DEFAULT_FAQ: LandingFaq[] = padrao.faq;

export const LANDING_SECTIONS: { key: string; label: string }[] = [
  { key: "banners", label: "Banners" },
  { key: "stats", label: "Números" },
  { key: "features", label: "Recursos (destaques)" },
  { key: "modules", label: "Todas as funções" },
  { key: "benefits", label: "Benefícios" },
  { key: "testimonials", label: "Depoimentos" },
  { key: "plans", label: "Planos" },
  { key: "faq", label: "Perguntas frequentes" },
  { key: "cta", label: "Chamada final" },
];

// Textos fixos do site: vazio = texto padrão no idioma do visitante
export const LANDING_TEXTS: { group: string; keys: { key: string; label: string }[] }[] = [
  { group: "Topo", keys: [
    { key: "nav.features", label: "Menu: Recursos" }, { key: "nav.modules", label: "Menu: Funções" },
    { key: "nav.plans", label: "Menu: Planos" }, { key: "nav.faq", label: "Menu: Dúvidas" },
    { key: "nav.login", label: "Botão Entrar" }, { key: "nav.signup", label: "Botão Criar conta" },
    { key: "nav.dashboard", label: "Botão Ir para o painel" },
  ] },
  { group: "Início", keys: [
    { key: "badge", label: "Selo acima do título" }, { key: "learnMore", label: "Botão Saiba mais" },
    { key: "noCard", label: "Garantia 1" }, { key: "quickSetup", label: "Garantia 2" }, { key: "support247", label: "Garantia 3" },
    { key: "heroCardBadge", label: "Cartão: selo" }, { key: "heroCardKicker", label: "Cartão: linha pequena" }, { key: "heroCardTitle", label: "Cartão: título" },
  ] },
  { group: "Seções", keys: [
    { key: "features", label: "Recursos: selo" }, { key: "featuresTitle", label: "Recursos: título" }, { key: "featuresSubtitle", label: "Recursos: subtítulo" },
    { key: "modulesBadge", label: "Funções: selo" }, { key: "modulesTitle", label: "Funções: título" }, { key: "modulesSubtitle", label: "Funções: subtítulo" },
    { key: "whyChoose", label: "Benefícios: selo" }, { key: "whyChooseExcellence", label: "Benefícios: título" }, { key: "excellenceService", label: "Benefícios: destaque do título" },
    { key: "testimonials", label: "Depoimentos: selo" }, { key: "testimonialsTitle", label: "Depoimentos: título" }, { key: "testimonialsTitleHighlight", label: "Depoimentos: destaque" },
    { key: "pricingChoose", label: "Planos: botão" }, { key: "pricingCustom", label: "Planos: preço do plano sob consulta" }, { key: "pricingContact", label: "Planos: botão do plano sob consulta" },
    { key: "faqBadge", label: "Perguntas: selo" }, { key: "faqTitle", label: "Perguntas: título" },
  ] },
  { group: "Chamada final", keys: [
    { key: "startNow", label: "Selo" }, { key: "viewDemo", label: "Segundo botão" },
    { key: "freeTrial", label: "Garantia 1" }, { key: "cancelAnytime", label: "Garantia 2" }, { key: "noHiddenFees", label: "Garantia 3" },
  ] },
  { group: "Rodapé", keys: [
    { key: "footer.usefulLinks", label: "Título Links úteis" }, { key: "footer.support", label: "Título Suporte" },
    { key: "footer.helpCenter", label: "Central de ajuda" }, { key: "footer.documentation", label: "Documentação" },
    { key: "footer.systemStatus", label: "Status do sistema" }, { key: "footer.contact", label: "Contato" },
    { key: "footer.termsOfUse", label: "Termos de uso" }, { key: "footer.privacy", label: "Privacidade" }, { key: "footer.cookies", label: "Cookies" },
  ] },
];

const list = <T,>(value: unknown, fallback: T[]): T[] => (Array.isArray(value) && value.length > 0 ? (value as T[]) : fallback);

export const landingModules = (s: any): LandingModule[] => list(s?.modules, DEFAULT_MODULES);
export const landingFaq = (s: any): LandingFaq[] => list(s?.faq, DEFAULT_FAQ);
export const sectionOn = (s: any, key: string): boolean => s?.sections?.[key] !== false;
export const landingText = (s: any, t: (k: string) => string) => (key: string): string =>
  (typeof s?.texts?.[key] === "string" && s.texts[key].trim()) || t(`landing.${key}`);
