/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Lembrete das tarefas: a cada minuto procura as tarefas do usuário que venceram e
 * ainda não foram lembradas, avisa na tela (e no navegador, se permitido) e marca
 * reminded_at para não repetir.
 */
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { db } from "@/lib/db";
import { useAuth } from "@/hooks/useAuth";

export function TaskReminders() {
  const { user, effectiveTenantId } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (!user?.id || !effectiveTenantId) return;
    let stopped = false;
    const check = async () => {
      if (document.hidden) return;
      const { data } = await db.from("tasks").select("id, title, due_at")
        .eq("tenant_id", effectiveTenantId).eq("assigned_to", user.id).eq("status", "pending")
        .is("reminded_at", null).lte("due_at", new Date().toISOString()).limit(5);
      if (stopped || !data?.length) return;
      for (const t of data) {
        await db.from("tasks").update({ reminded_at: new Date().toISOString() }).eq("id", t.id);
        toast.warning(`Tarefa: ${t.title}`, { description: "Chegou a hora desta tarefa.", action: { label: "Ver", onClick: () => navigate("/tasks") }, duration: 15000 });
        if ("Notification" in window && Notification.permission === "granted") {
          new Notification("Tarefa - OmniFlow", { body: t.title });
        }
      }
    };
    const first = setTimeout(check, 5000);
    const timer = setInterval(check, 60000);
    return () => { stopped = true; clearTimeout(first); clearInterval(timer); };
  }, [user?.id, effectiveTenantId, navigate]);

  return null;
}
