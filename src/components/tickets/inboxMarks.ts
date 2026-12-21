/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Marcas pessoais da lista de Atendimentos: conversas fixadas no topo e o que o atendente
 * já viu (para mostrar "não lida" quando chega coisa nova).
 * shortcut: guardado no navegador de cada atendente (localStorage), não acompanha em outro
 * computador; passar para o servidor se pedirem as marcas em todos os aparelhos.
 */
import { useCallback, useEffect, useState } from "react";

type Seen = Record<string, string>; // ticket id -> updated_at visto por último

function read<T>(key: string, fallback: T): T {
  try { return JSON.parse(localStorage.getItem(key) || "") as T; } catch { return fallback; }
}
function write(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* sem storage */ }
}

/** Não lida: mudou depois da última vez que o atendente abriu (ticket nunca aberto conta como não lido). */
export function isUnread(ticket: { id: string; updated_at: string; status?: string }, seen: Seen): boolean {
  if (ticket.status === "closed") return false;
  const at = seen[ticket.id];
  return !at || new Date(ticket.updated_at).getTime() > new Date(at).getTime();
}

export function useInboxMarks(userId: string | undefined) {
  const pinKey = `inbox_pinned_${userId ?? ""}`;
  const seenKey = `inbox_seen_${userId ?? ""}`;
  const [pinned, setPinned] = useState<string[]>([]);
  const [seen, setSeen] = useState<Seen>({});

  useEffect(() => {
    setPinned(read<string[]>(pinKey, []));
    setSeen(read<Seen>(seenKey, {}));
  }, [pinKey, seenKey]);

  const togglePin = useCallback((ids: string[]) => {
    setPinned((prev) => {
      const allPinned = ids.every((id) => prev.includes(id));
      const next = allPinned ? prev.filter((id) => !ids.includes(id)) : [...new Set([...prev, ...ids])];
      write(pinKey, next);
      return next;
    });
  }, [pinKey]);

  const markSeen = useCallback((tickets: { id: string; updated_at: string }[]) => {
    setSeen((prev) => {
      const next = { ...prev };
      for (const t of tickets) next[t.id] = t.updated_at;
      write(seenKey, next);
      return next;
    });
  }, [seenKey]);

  const markUnread = useCallback((ids: string[]) => {
    setSeen((prev) => {
      const next = { ...prev };
      for (const id of ids) delete next[id];
      write(seenKey, next);
      return next;
    });
  }, [seenKey]);

  // Primeira vez neste navegador: o que já está na lista conta como visto (não pinta tudo de não lido).
  // Chamar só depois da primeira carga da lista.
  const seedIfEmpty = useCallback((tickets: { id: string; updated_at: string }[]) => {
    let stored = true;
    try { stored = localStorage.getItem(seenKey) !== null; } catch { /* sem storage */ }
    if (stored || !userId) return;
    markSeen(tickets); // grava mesmo vazia: o que chegar depois já conta como novo
  }, [seenKey, markSeen, userId]);

  return { pinned, seen, togglePin, markSeen, markUnread, seedIfEmpty };
}
