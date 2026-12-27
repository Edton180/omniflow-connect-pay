import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { AppLayout } from "@/components/layout/AppLayout";
import { Button } from "@/components/ui/button";
import { ExternalLink, Loader2 } from "lucide-react";
import { db } from "@/lib/db";
import { openCustomAction } from "@/components/integrations/CustomActionsMenu";
import type { CustomAction } from "@/components/integrations/CustomActionsCard";

/** Item de menu personalizado: abre o sistema da empresa (com token assinado) dentro do Omniflow. */
export default function CustomActionPage() {
  const { id } = useParams();
  const [action, setAction] = useState<CustomAction | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    setUrl(null); setAction(null); setError(false);
    db.from("custom_actions").select("id,name,url,placement,open_mode,roles,is_active,position").eq("id", id).maybeSingle()
      .then(({ data }) => {
        if (!data) return setError(true);
        setAction(data as CustomAction);
        if ((data as CustomAction).open_mode === "panel") openCustomAction({ id: data.id, open_mode: "panel" }, null, setUrl);
      });
  }, [id]);

  return (
    <AppLayout>
      <div className="flex h-[calc(100vh-4rem)] flex-col">
        <div className="flex items-center justify-between border-b px-4 py-2">
          <h1 className="text-lg font-semibold">{action?.name || "Ação"}</h1>
          {action && <Button size="sm" variant="outline" onClick={() => openCustomAction({ id: action.id, open_mode: "tab" }, null, () => {})}><ExternalLink className="mr-1 h-4 w-4" />Abrir em nova aba</Button>}
        </div>
        {error ? <p className="p-6 text-sm text-muted-foreground">Esta ação não existe mais ou você não tem acesso.</p>
          : action?.open_mode === "tab" ? <p className="p-6 text-sm text-muted-foreground">Esta tela abre em uma nova aba. Use o botão acima.</p>
          : url ? <iframe title={action?.name} src={url} className="min-h-0 flex-1 border-0" sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads" />
          : <Loader2 className="m-6 h-5 w-5 animate-spin text-muted-foreground" />}
      </div>
    </AppLayout>
  );
}
