/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Empresa cliente que também usa o sistema: liga a conta dela à clínica ou consultoria de SST (pelo
 * convite) e vê o portal da empresa aqui dentro, sem usuário na conta da clínica. /clinica-sst
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PortalView, usePortal } from "@/components/sst/PortalView";
import { db } from "@/lib/db";
import { linkApi } from "@/lib/sst-portal";
import { toast } from "sonner";
import { Link2, Loader2, Unlink } from "lucide-react";

type Link = { id: string; company: string; trade_name: string | null; clinic: string; linked_at: string };

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.functions.invoke("sst-portal", { body });
  if (error) throw error;
  return data as T;
}
const msg = (e: unknown) => (e as Error)?.message || "Não foi possível concluir.";

export default function SstLinkedClinicPage() {
  const [links, setLinks] = useState<Link[] | null>(null);
  const [denied, setDenied] = useState("");
  const [current, setCurrent] = useState("");
  const [code, setCode] = useState(() => new URLSearchParams(window.location.search).get("convite") ?? "");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await call<{ links: Link[] }>({ action: "client_links" });
      setLinks(r.links);
      setCurrent((c) => (r.links.some((l) => l.id === c) ? c : r.links[0]?.id ?? ""));
    } catch (e) { setDenied(msg(e)); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const accept = async () => {
    setBusy(true);
    try {
      const r = await call<{ id: string }>({ action: "client_accept", code });
      toast.success("Conta ligada à clínica.");
      setCode(""); window.history.replaceState(null, "", "/clinica-sst");
      await load(); setCurrent(r.id);
    } catch (e) { toast.error(msg(e)); } finally { setBusy(false); }
  };
  const unlink = async () => {
    if (!current || !window.confirm("Desligar a conta desta clínica? Para ligar de novo, a clínica precisa mandar outro convite.")) return;
    try { await call({ action: "link_revoke", id: current }); toast.success("Conta desligada."); setCurrent(""); await load(); } catch (e) { toast.error(msg(e)); }
  };

  const api = useMemo(() => (current ? linkApi(current) : null), [current]);
  const [data, error, reload] = usePortal(api);

  return (
    <AppLayout>
      <div className="p-4 md:p-8 space-y-6 max-w-6xl mx-auto">
        <PageHeader icon={Link2} title="Clínica de SST" description="Exames, ASO, laudos, plano de ação e pedidos da sua clínica ou consultoria de segurança do trabalho, sem precisar de outro login."
          actions={links && links.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {links.length > 1 && <Select value={current} onValueChange={setCurrent}><SelectTrigger className="w-72" aria-label="Clínica"><SelectValue /></SelectTrigger>
                <SelectContent>{links.map((l) => <SelectItem key={l.id} value={l.id}>{l.clinic} · {l.trade_name || l.company}</SelectItem>)}</SelectContent></Select>}
              <Button variant="outline" onClick={unlink}><Unlink className="h-4 w-4 mr-2" />Desligar</Button>
            </div>
          ) : undefined} />
        {denied ? <Card><CardContent className="py-10 text-center text-muted-foreground">{denied}</CardContent></Card> : !links ? (
          <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" /></div>
        ) : <>
          {(links.length === 0 || code) && (
            <Card><CardHeader><CardTitle className="text-base">Ligar a uma clínica</CardTitle>
              <CardDescription>Cole o código do convite que a clínica ou consultoria mandou. Só administradores e gerentes ligam a conta.</CardDescription></CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="XXXX-XXXX-XXXX" maxLength={14} className="w-56 font-mono" aria-label="Código do convite" />
                <Button onClick={accept} disabled={busy || code.replace(/-/g, "").length !== 12}>{busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Ligar conta</Button>
              </CardContent></Card>
          )}
          {current && (error ? <Card><CardContent className="py-10 text-center text-muted-foreground">{error}</CardContent></Card>
            : !data ? <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" /></div> : <PortalView api={api!} data={data} reload={reload} />)}
        </>}
      </div>
    </AppLayout>
  );
}
