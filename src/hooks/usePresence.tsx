import { useEffect, useCallback } from "react";
import { db } from "@/lib/db";
import { useAuth } from "./useAuth";

/** "online" ou "paused" (em pausa não recebe atendimentos novos da distribuição). Fica no navegador. */
export type PresenceStatus = "online" | "paused";
const KEY = "presence_status";
export const PRESENCE_EVENT = "presence-status";
export function getPresenceStatus(): PresenceStatus {
  try { return localStorage.getItem(KEY) === "paused" ? "paused" : "online"; } catch { return "online"; }
}
export function setPresenceStatus(status: PresenceStatus) {
  try { localStorage.setItem(KEY, status); } catch { /* sem storage */ }
  window.dispatchEvent(new CustomEvent(PRESENCE_EVENT, { detail: status }));
}

export function usePresence(tenantId: string | null) {
  const { user } = useAuth();

  const updatePresence = useCallback(async (isOnline: boolean) => {
    if (!user?.id || !tenantId) return;

    try {
      await db
        .from("user_presence")
        .upsert({
          user_id: user.id,
          tenant_id: tenantId,
          is_online: isOnline,
          status: getPresenceStatus(),
          last_seen: new Date().toISOString(),
        });
    } catch (error) {
      console.error("Error updating presence:", error);
    }
  }, [user?.id, tenantId]);

  useEffect(() => {
    if (!user?.id || !tenantId) return;

    // Set online on mount
    updatePresence(true);

    // Update presence every 30 seconds
    const interval = setInterval(() => {
      updatePresence(true);
    }, 30000);

    // Set offline on unmount
    const handleBeforeUnload = () => {
      updatePresence(false);
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    const onStatus = () => updatePresence(true);
    window.addEventListener(PRESENCE_EVENT, onStatus);

    return () => {
      window.removeEventListener(PRESENCE_EVENT, onStatus);
      clearInterval(interval);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      updatePresence(false);
    };
  }, [user?.id, tenantId, updatePresence]);

  return { updatePresence };
}
