import { ptBR } from './pt-BR';

export type TranslationKeys = typeof ptBR;

// Só o português (idioma padrão e reserva) entra no pacote inicial; os outros são baixados quando escolhidos.
const loaders = import.meta.glob<Record<string, unknown>>(['./*.ts', '!./index.ts', '!./pt-BR.ts']);

/** Baixa as traduções de um idioma (arquivo ./<código>.ts). Chaves que faltam usam o português. */
export async function loadTranslation(code: string): Promise<TranslationKeys | null> {
  if (code === 'pt-BR') return ptBR;
  const load = loaders[`./${code}.ts`];
  if (!load) return null;
  const mod = await load();
  return (Object.values(mod)[0] as TranslationKeys) ?? null;
}

export { ptBR };
