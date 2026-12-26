/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Portal de SST sem login: /portal/empresa/{link} (empresa cliente) e /portal (funcionário entra com o
 * código de 10 letras e números que recebeu pelo WhatsApp; /portal?codigo=... já entra direto).
 */
import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PortalView, usePortal } from "@/components/sst/PortalView";
import { keyApi } from "@/lib/sst-portal";
import { HardHat, Loader2, LogOut, XCircle } from "lucide-react";

const STORE = "sst-portal-code";

export default function PublicSstPortal() {
  const { key: companyKey = "" } = useParams();
  const [code, setCode] = useState(() => {
    if (companyKey) return "";
    const fromUrl = new URLSearchParams(window.location.search).get("codigo");
    if (fromUrl) {
      // O código não fica na barra de endereço nem no histórico
      window.history.replaceState(null, "", "/portal");
      sessionStorage.setItem(STORE, fromUrl);
      return fromUrl;
    }
    return sessionStorage.getItem(STORE) ?? "";
  });
  const [input, setInput] = useState("");
  const key = companyKey || code;
  const api = useMemo(() => (key ? keyApi(key) : null), [key]);
  const [data, error, reload] = usePortal(api);

  useEffect(() => { document.title = "Portal de saúde e segurança do trabalho"; }, []);
  useEffect(() => { if (error && code) sessionStorage.removeItem(STORE); }, [error, code]);

  const leave = () => { sessionStorage.removeItem(STORE); setCode(""); setInput(""); };
  const company = data?.company ? data.company.trade_name || data.company.name : "";

  if (!key || (error && code && !companyKey)) {
    return (
      <div className="min-h-screen bg-muted/30 flex items-center justify-center p-4">
        <form className="w-full max-w-sm bg-background rounded-xl shadow-sm border p-6 space-y-4"
          onSubmit={(e) => { e.preventDefault(); const c = input.trim(); if (c) { sessionStorage.setItem(STORE, c); setCode(c); } }}>
          <div className="flex items-center gap-2"><HardHat className="h-6 w-6 text-primary" /><h1 className="text-lg font-semibold">Portal do funcionário</h1></div>
          <p className="text-sm text-muted-foreground">Digite o código de acesso que você recebeu pelo WhatsApp. Não precisa de senha.</p>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Input value={input} onChange={(e) => setInput(e.target.value.toUpperCase())} placeholder="XXXXX-XXXXX" maxLength={11} autoComplete="one-time-code" aria-label="Código de acesso" className="text-center font-mono tracking-widest text-lg" />
          <Button type="submit" className="w-full" disabled={input.replace(/-/g, "").length !== 10}>Entrar</Button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-muted/30">
      <header className="bg-background border-b">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center gap-3">
          {data?.clinic.logo_url ? <img src={data.clinic.logo_url} alt="" className="h-9 max-w-[140px] object-contain" /> : <HardHat className="h-7 w-7 text-primary" />}
          <div className="flex-1 min-w-0">
            <div className="font-semibold truncate">{data?.kind === "employee" ? data.employee.name : company || "Portal"}</div>
            <div className="text-xs text-muted-foreground truncate">{data ? `${data.kind === "employee" ? company + " · " : "Portal da empresa · "}${data.clinic.name}` : ""}</div>
          </div>
          {code && !companyKey && <Button variant="ghost" size="sm" onClick={leave}><LogOut className="h-4 w-4 mr-1" />Sair</Button>}
        </div>
      </header>
      <main className="max-w-5xl mx-auto p-4">
        {error ? (
          <div className="flex gap-3 rounded-lg bg-destructive/10 p-4 text-sm"><XCircle className="h-5 w-5 text-destructive shrink-0" /><div><b>Não foi possível abrir o portal.</b><br />{error}</div></div>
        ) : !data ? <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" /></div> : <PortalView api={api!} data={data} reload={reload} />}
      </main>
    </div>
  );
}
