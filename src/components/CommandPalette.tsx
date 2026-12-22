import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import {
  Ticket,
  LogOut,
  Plus,
  BarChart3,
  FileText,
} from "lucide-react";
import { db } from "@/lib/db";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/useAuth";
import { OPEN_COMMAND_PALETTE } from "@/components/layout/AppTopBar";
import { useMenuSections } from "@/components/layout/AppSidebar";
import { useLanguage } from "@/hooks/useLanguage";

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const { toast } = useToast();
  const { isSuperAdmin, hasRole } = useAuth();
  const { t } = useLanguage();
  const { filteredNavItems, filteredAdminSections, filteredSuperAdminSections } = useMenuSections();
  // Todas as telas do menu da pessoa, uma vez cada (a busca acha qualquer uma pelo nome)
  const screens = [...filteredNavItems, ...filteredAdminSections.flatMap((g) => g.items), ...filteredSuperAdminSections.flatMap((g) => g.items)]
    .filter((item, i, all) => all.findIndex((o) => o.href === item.href) === i);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.key === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((open) => !open);
      }
    };

    const openFromButton = () => setOpen(true);
    document.addEventListener("keydown", down);
    window.addEventListener(OPEN_COMMAND_PALETTE, openFromButton);
    return () => {
      document.removeEventListener("keydown", down);
      window.removeEventListener(OPEN_COMMAND_PALETTE, openFromButton);
    };
  }, []);

  const handleLogout = async () => {
    await db.auth.signOut();
    navigate("/auth");
    toast({
      title: "Logout realizado",
      description: "Você foi desconectado com sucesso",
    });
  };

  const runCommand = (command: () => void) => {
    setOpen(false);
    command();
  };

  return (
    <CommandDialog open={open} onOpenChange={setOpen}>
      <CommandInput placeholder="Digite um comando ou busque..." />
      <CommandList>
        <CommandEmpty>Nenhum resultado encontrado.</CommandEmpty>
        
        <CommandGroup heading="Telas">
          {screens.map((item) => (
            <CommandItem key={item.href} value={`${t(item.titleKey)} ${item.href}`} onSelect={() => runCommand(() => navigate(item.href))}>
              <item.icon className="mr-2 h-4 w-4" />
              <span>{t(item.titleKey)}</span>
            </CommandItem>
          ))}
        </CommandGroup>

        <CommandSeparator />

        <CommandGroup heading="Relatórios">
          {(isSuperAdmin || hasRole("tenant_admin")) && (
            <CommandItem onSelect={() => runCommand(() => navigate("/advanced-analytics?aba=agentes"))}>
              <BarChart3 className="mr-2 h-4 w-4" />
              <span>Relatórios de Agentes</span>
            </CommandItem>
          )}
          {/* Relatórios Financeiros apenas para Super Admin */}
          {isSuperAdmin && (
            <CommandItem onSelect={() => runCommand(() => navigate("/admin/revenue?aba=relatorios"))}>
              <FileText className="mr-2 h-4 w-4" />
              <span>Relatórios Financeiros</span>
            </CommandItem>
          )}
        </CommandGroup>

        <CommandSeparator />

        <CommandGroup heading="Ações Rápidas">
          <CommandItem onSelect={() => runCommand(() => navigate("/view-tickets?new=true"))}>
            <Plus className="mr-2 h-4 w-4" />
            <span>Novo Ticket</span>
          </CommandItem>
          <CommandItem onSelect={() => runCommand(() => navigate("/contacts?new=true"))}>
            <Plus className="mr-2 h-4 w-4" />
            <span>Novo Contato</span>
          </CommandItem>
        </CommandGroup>

        <CommandSeparator />

        <CommandGroup heading="Sistema">
          <CommandItem onSelect={() => runCommand(handleLogout)}>
            <LogOut className="mr-2 h-4 w-4" />
            <span>Sair</span>
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  );
}
