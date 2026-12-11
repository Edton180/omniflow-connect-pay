import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";

/**
 * Atalhos de teclado do sistema (os mesmos da janela "Atalhos" do menu lateral):
 * G+D painel, G+T atendimentos, G+C contatos, G+S configurações, / busca, ? ajuda.
 * Ctrl/⌘+K (paleta de comandos) fica no CommandPalette.
 */
export const GO_TO: Record<string, string> = {
  d: "/dashboard",
  t: "/view-tickets",
  c: "/contacts",
  s: "/tenant/settings",
};

/** Digitando em campo de texto, editor ou lista de opções: os atalhos não disparam. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === "TEXTAREA" || tag === "SELECT") return true;
  if (tag === "INPUT") {
    const type = (target as HTMLInputElement).type;
    return !["checkbox", "radio", "button", "submit", "reset", "range", "color", "file"].includes(type);
  }
  return !!target.closest('[role="combobox"], [role="textbox"], [cmdk-input]');
}

function focusSearch(): boolean {
  const input = document.querySelector<HTMLInputElement>(
    'input[type="search"], input[placeholder*="Pesquisar" i], input[placeholder*="Buscar" i], input[placeholder*="Procurar" i]',
  );
  if (!input) return false;
  input.focus();
  input.select?.();
  return true;
}

interface Options {
  /** Configurações só para quem administra a empresa (os demais cairiam numa tela bloqueada). */
  canOpenSettings?: boolean;
  onHelp: () => void;
}

export const useKeyboardShortcuts = ({ canOpenSettings = true, onHelp }: Options) => {
  const navigate = useNavigate();
  const pendingG = useRef(0);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      if (isTypingTarget(e.target)) return;
      // Com uma janela aberta, só o Esc (tratado pela própria janela) vale
      if (document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]')) return;

      const key = e.key.toLowerCase();
      if (e.key === "?") {
        e.preventDefault();
        pendingG.current = 0;
        onHelp();
        return;
      }
      if (e.key === "/") {
        pendingG.current = 0;
        if (focusSearch()) e.preventDefault();
        return;
      }
      if (pendingG.current && Date.now() - pendingG.current < 1000 && GO_TO[key]) {
        e.preventDefault();
        pendingG.current = 0;
        if (key === "s" && !canOpenSettings) return;
        navigate(GO_TO[key]);
        return;
      }
      pendingG.current = key === "g" && !e.shiftKey ? Date.now() : 0;
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [navigate, canOpenSettings, onHelp]);
};
