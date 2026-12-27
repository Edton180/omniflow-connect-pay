import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ExternalLink, Zap } from "lucide-react";
import { toast } from "sonner";
import { db } from "@/lib/db";
import { useAuth } from "@/hooks/useAuth";
import type { CustomAction } from "./CustomActionsCard";

/** Abre uma ação personalizada: pede o endereço assinado ao servidor e mostra em painel ou nova aba. */
export async function openCustomAction(action: Pick<CustomAction, "id" | "open_mode">, ticketId: string | null, onPanel: (url: string) => void) {
  // A aba é aberta antes da chamada para o navegador não bloquear o pop-up.
  const win = action.open_mode === "tab" ? window.open("about:blank", "_blank") : null;
  const { data, error } = await db.functions.invoke("custom-actions", { body: { action: "open", id: action.id, ticketId } });
  if (error || !data?.url) {
    win?.close();
    toast.error(error?.message || "Não foi possível abrir a ação");
    return;
  }
  if (win) {
    win.opener = null;
    win.location.href = data.url;
  } else onPanel(data.url);
}

export function useCustomActions(placement: "conversation" | "menu") {
  const { effectiveTenantId, hasRole, isSuperAdmin } = useAuth();
  const [rows, setRows] = useState<CustomAction[]>([]);
  useEffect(() => {
    if (!effectiveTenantId) return;
    db.from("custom_actions").select("id,name,url,placement,open_mode,roles,is_active,position")
      .eq("tenant_id", effectiveTenantId).eq("placement", placement).eq("is_active", true).order("position").order("name")
      .then(({ data }) => setRows((data as CustomAction[]) || []));
  }, [effectiveTenantId, placement]);
  return rows.filter((a) => isSuperAdmin || !a.roles?.length || a.roles.some((r) => hasRole(r as never)));
}

export function CustomActionsMenu({ ticketId }: { ticketId: string }) {
  const actions = useCustomActions("conversation");
  const [panel, setPanel] = useState<{ title: string; url: string } | null>(null);
  if (!actions.length) return null;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="h-9 w-9" title="Ações" aria-label="Ações"><Zap className="h-4 w-4" /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>Ações</DropdownMenuLabel>
          {actions.map((a) => (
            <DropdownMenuItem key={a.id} onSelect={() => openCustomAction(a, ticketId, (url) => setPanel({ title: a.name, url }))}>
              {a.open_mode === "tab" ? <ExternalLink className="mr-2 h-4 w-4" /> : <Zap className="mr-2 h-4 w-4" />}{a.name}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Sheet open={!!panel} onOpenChange={(o) => !o && setPanel(null)}>
        <SheetContent side="right" className="flex w-full flex-col p-0 sm:max-w-2xl">
          <SheetHeader className="border-b px-4 py-3"><SheetTitle>{panel?.title}</SheetTitle></SheetHeader>
          {panel && <iframe title={panel.title} src={panel.url} className="min-h-0 flex-1 border-0" sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads" />}
        </SheetContent>
      </Sheet>
    </>
  );
}
