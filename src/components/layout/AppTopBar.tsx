/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Barra superior única de todas as telas internas: busca (Ctrl+K), avisos do que está
 * esperando o usuário (tickets aguardando e tarefas vencidas), tema e menu da conta.
 * Antes cada tela tinha o próprio cabeçalho com Voltar/Tema/Sair repetidos.
 */
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Bell, Building2, Cake, Check, CheckSquare, Coffee, HelpCircle, Lightbulb, Loader2, LogOut, MessageSquare, Plus, Search, User, Zap } from "lucide-react";
import { SuggestDialog } from "@/components/feedback/SuggestDialog";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { ThemeToggle } from "@/components/ThemeToggle";
import { ImpersonationChip } from "@/components/admin/Impersonation";
import { useAuth } from "@/hooks/useAuth";
import { useBranding } from "@/hooks/useBranding";
import { db } from "@/lib/db";
import { getPresenceStatus, setPresenceStatus, PRESENCE_EVENT, type PresenceStatus } from "@/hooks/usePresence";

/** Abre a paleta de comandos (a mesma do Ctrl+K) de qualquer lugar. */
export const OPEN_COMMAND_PALETTE = "omniflow:command-palette";
export const openCommandPalette = () => window.dispatchEvent(new Event(OPEN_COMMAND_PALETTE));

// Tutoriais da tela aberta: textos carregados só quando o "?" é clicado
const HelpPanel = lazy(() => import("@/components/help/HelpPanel"));

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") || "?";
}

function useAvisos() {
  const { user, effectiveTenantId } = useAuth();
  const [counts, setCounts] = useState({ waiting: 0, lateTasks: 0, birthdays: [] as string[] });

  const load = useCallback(async () => {
    if (!user?.id || !effectiveTenantId) return;
    const today = new Date();
    const md = `-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    const [waiting, late, team] = await Promise.all([
      db.from("tickets").select("*", { count: "exact", head: true })
        .eq("tenant_id", effectiveTenantId).eq("status", "pending"),
      db.from("tasks").select("*", { count: "exact", head: true })
        .eq("tenant_id", effectiveTenantId).eq("assigned_to", user.id).eq("status", "pending")
        .lt("due_at", new Date().toISOString()),
      // Aniversário da equipe: compara mês e dia no navegador (poucas linhas por empresa)
      db.from("profiles").select("full_name, birth_date").eq("tenant_id", effectiveTenantId).not("birth_date", "is", null),
    ]);
    const birthdays = ((team.data || []) as { full_name: string | null; birth_date: string | null }[])
      .filter((p) => String(p.birth_date || "").slice(4, 10) === md).map((p) => p.full_name || "Alguém da equipe");
    setCounts({ waiting: waiting.count ?? 0, lateTasks: late.count ?? 0, birthdays });
  }, [user?.id, effectiveTenantId]);

  useEffect(() => {
    load().catch(() => undefined);
    const id = setInterval(() => load().catch(() => undefined), 60_000);
    return () => clearInterval(id);
  }, [load]);

  return { ...counts, reload: load };
}

let companiesCache: { user: string; p: Promise<{ id: string; name: string; current: boolean }[]> } | null = null;

export function AppTopBar() {
  const navigate = useNavigate();
  const { user, profile, signOut, isSuperAdmin } = useAuth();
  // Quem trabalha em mais de uma empresa troca a empresa ativa pelo menu da conta
  const [companies, setCompanies] = useState<{ id: string; name: string; current: boolean }[]>([]);
  useEffect(() => {
    if (!user?.id || isSuperAdmin) return;
    // Uma consulta por sessão (a barra é montada de novo a cada tela)
    if (companiesCache?.user !== user.id) companiesCache = { user: user.id, p: db.functions.invoke("companies", { body: { action: "list" } }).then(({ data }) => data?.companies || []).catch(() => []) };
    companiesCache.p.then(setCompanies);
  }, [user?.id, isSuperAdmin]);
  const switchCompany = async (id: string) => {
    const { error } = await db.functions.invoke("companies", { body: { action: "switch", tenantId: id } });
    if (error) return;
    window.location.assign("/dashboard");
  };
  const [sugerir, setSugerir] = useState(false);
  const { branding } = useBranding();
  const { waiting, lateTasks, birthdays, reload } = useAvisos();
  const total = waiting + lateTasks + birthdays.length;
  const name = profile?.full_name || user?.email || "";
  // Abre a janela de novo atendimento da tela Atendimentos (a mesma do Painel e do Ctrl+K)
  const novaConversa = () => navigate("/view-tickets?new=true");
  const [presence, setPresence] = useState<PresenceStatus>(getPresenceStatus);
  useEffect(() => {
    const on = (e: Event) => setPresence((e as CustomEvent<PresenceStatus>).detail);
    window.addEventListener(PRESENCE_EVENT, on);
    return () => window.removeEventListener(PRESENCE_EVENT, on);
  }, []);
  const paused = presence === "paused";
  const [ajuda, setAjuda] = useState(false);

  const sair = async () => {
    try { await signOut(); } finally { navigate("/auth"); }
  };

  return (
    <header className="sticky top-0 z-40 flex h-14 shrink-0 items-center gap-2 border-b bg-background/95 pl-16 pr-3 backdrop-blur md:px-4">
      <span className="hidden truncate text-sm font-medium text-muted-foreground lg:block lg:max-w-[16rem]">{branding.name}</span>

      <button
        type="button"
        onClick={openCommandPalette}
        className="flex h-9 min-w-0 flex-1 items-center gap-2 rounded-md border bg-muted/40 px-3 text-sm text-muted-foreground transition-colors hover:bg-muted md:max-w-md lg:mx-auto"
        aria-label="Buscar telas e ações"
      >
        <Search className="h-4 w-4 shrink-0" />
        <span className="truncate">Buscar telas e ações…</span>
        <kbd className="ml-auto hidden rounded border bg-background px-1.5 font-mono text-[10px] sm:inline">{isMac ? "⌘" : "Ctrl"} K</kbd>
      </button>

      <div className="ml-auto flex items-center gap-1">
        <ImpersonationChip />
        <Button size="sm" className="hidden gap-1 sm:inline-flex" onClick={novaConversa}>
          <Plus className="h-4 w-4" />Nova conversa
        </Button>
        <Button size="icon" variant="ghost" className="sm:hidden" onClick={novaConversa} aria-label="Nova conversa">
          <Plus className="h-5 w-5" />
        </Button>
        <Popover onOpenChange={(open) => { if (open) reload().catch(() => undefined); }}>
          <PopoverTrigger asChild>
            <Button variant="ghost" size="icon" className="relative" aria-label={total ? `Avisos: ${total}` : "Avisos"}>
              <Bell className="h-5 w-5" />
              {total > 0 && (
                <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-destructive-foreground">
                  {total > 99 ? "99+" : total}
                </span>
              )}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-72 p-2">
            <p className="px-2 pb-2 pt-1 text-sm font-semibold">Avisos</p>
            <Link to="/view-tickets" className="flex items-center gap-3 rounded-md px-2 py-2 text-sm hover:bg-muted">
              <MessageSquare className="h-4 w-4 text-amber-600" />
              <span className="flex-1">Atendimentos aguardando</span>
              <span className="font-semibold">{waiting}</span>
            </Link>
            <Link to="/tasks" className="flex items-center gap-3 rounded-md px-2 py-2 text-sm hover:bg-muted">
              <CheckSquare className="h-4 w-4 text-destructive" />
              <span className="flex-1">Minhas tarefas atrasadas</span>
              <span className="font-semibold">{lateTasks}</span>
            </Link>
            {birthdays.map((n) => (
              <div key={n} className="flex items-center gap-3 rounded-md px-2 py-2 text-sm">
                <Cake className="h-4 w-4 text-pink-500" />
                <span className="flex-1">Hoje é aniversário de {n} 🎉</span>
              </div>
            ))}
          </PopoverContent>
        </Popover>

        <Button variant="ghost" size="icon" onClick={() => setAjuda(true)} aria-label="Ajuda desta tela" title="Ajuda desta tela">
          <HelpCircle className="h-5 w-5" />
        </Button>
        <Sheet open={ajuda} onOpenChange={setAjuda}>
          <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
            <SheetTitle className="sr-only">Ajuda desta tela</SheetTitle>
            {ajuda && (
              <Suspense fallback={<Loader2 className="mx-auto mt-10 h-6 w-6 animate-spin" />}>
                <HelpPanel onClose={() => setAjuda(false)} />
              </Suspense>
            )}
          </SheetContent>
        </Sheet>

        <ThemeToggle />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" className="h-9 gap-2 px-1.5" aria-label="Minha conta">
              <span className="relative">
                <Avatar className="h-7 w-7">
                  {profile?.avatar_url && <AvatarImage src={profile.avatar_url} alt={name} />}
                  <AvatarFallback className="text-xs">{initials(name)}</AvatarFallback>
                </Avatar>
                <span className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-background ${paused ? "bg-amber-500" : "bg-emerald-500"}`} title={paused ? "Em pausa" : "Online"} />
              </span>
              <span className="hidden max-w-[10rem] truncate text-sm xl:block">{name}</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel className="truncate font-normal">
              <span className="block truncate font-medium">{name}</span>
              <span className={`text-xs ${paused ? "text-amber-600" : "text-emerald-600"}`}>● {paused ? "Em pausa" : "Online"}</span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {paused ? (
              <DropdownMenuItem onSelect={() => setPresenceStatus("online")}><Zap className="mr-2 h-4 w-4 text-emerald-600" />Ficar online</DropdownMenuItem>
            ) : (
              <DropdownMenuItem onSelect={() => setPresenceStatus("paused")}><Coffee className="mr-2 h-4 w-4 text-amber-600" />Pausar (não receber novos)</DropdownMenuItem>
            )}
            {companies.length > 1 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Trocar de empresa</DropdownMenuLabel>
                {companies.map((c) => (
                  <DropdownMenuItem key={c.id} disabled={c.current} onSelect={() => switchCompany(c.id)}>
                    {c.current ? <Check className="mr-2 h-4 w-4 text-primary" /> : <Building2 className="mr-2 h-4 w-4" />}
                    <span className="truncate">{c.name}</span>
                  </DropdownMenuItem>
                ))}
              </>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => navigate("/profile")}><User className="mr-2 h-4 w-4" />Meu perfil</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setSugerir(true)}><Lightbulb className="mr-2 h-4 w-4" />Sugerir melhoria</DropdownMenuItem>
            <DropdownMenuItem onSelect={sair}><LogOut className="mr-2 h-4 w-4" />Sair</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <SuggestDialog open={sugerir} onOpenChange={setSugerir} />
      </div>
    </header>
  );
}
