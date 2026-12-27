import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import QRCode from "qrcode";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Check, Copy, Download, ExternalLink } from "lucide-react";
import { setPageSeo } from "@/lib/seo";
import { PublicShell, siteName } from "@/components/public/PublicShell";

/** Só os dígitos; número brasileiro sem o 55 ganha o DDI. */
export function waNumber(raw: string): string {
  const d = raw.replace(/\D/g, "").replace(/^0+/, "");
  return d.length === 10 || d.length === 11 ? `55${d}` : d;
}

export function waLink(phone: string, message: string): string {
  const n = waNumber(phone);
  const text = message.trim();
  return `https://wa.me/${n}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

const FAQ: [string, string][] = [
  ["O que é o link do WhatsApp?", "É um endereço wa.me que abre a conversa com o seu número no WhatsApp, já com a mensagem escrita, sem o cliente salvar o contato."],
  ["O gerador é grátis?", "Sim. Digite o número com DDD, escreva a mensagem e copie o link ou baixe o QR Code. Não precisa de cadastro."],
  ["Onde usar o link?", "Na bio do Instagram, no site, em anúncios, no e-mail, no cartão de visita (pelo QR Code) e em qualquer botão de contato."],
];

/** Página pública: gerador grátis de link e QR Code do WhatsApp (boa para o Google). */
export default function WhatsAppLinkGenerator() {
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState("Olá! Vim pelo site e quero saber mais.");
  const [qr, setQr] = useState("");
  const [copied, setCopied] = useState(false);
  const digits = waNumber(phone);
  const valid = digits.length >= 10 && digits.length <= 15;
  const link = useMemo(() => (valid ? waLink(phone, message) : ""), [valid, phone, message]);

  useEffect(() => {
    setPageSeo({
      title: `Gerador de link do WhatsApp grátis | ${siteName()}`,
      description: "Crie grátis um link wa.me do WhatsApp com mensagem pronta e QR Code para o seu site, Instagram, anúncios e cartão de visita.",
      canonicalPath: "/gerador-de-link-whatsapp",
    });
  }, []);
  useEffect(() => {
    if (!link) return setQr("");
    QRCode.toDataURL(link, { margin: 1, width: 320 }).then(setQr).catch(() => setQr(""));
  }, [link]);

  const copy = async () => {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <PublicShell>
      <h1 className="text-2xl font-bold sm:text-3xl">Gerador de link do WhatsApp grátis</h1>
      <p className="mt-2 text-muted-foreground">Crie o link que abre a conversa no seu WhatsApp com a mensagem pronta, e o QR Code para imprimir.</p>

      <div className="mt-6 grid gap-6 md:grid-cols-[1fr_320px]">
        <Card>
          <CardContent className="space-y-4 pt-6">
            <div className="space-y-1">
              <Label htmlFor="wa-phone">Número do WhatsApp (com DDD)</Label>
              <Input id="wa-phone" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="(11) 99999-8888" />
              <p className="text-xs text-muted-foreground">Número de fora do Brasil: comece pelo código do país (ex.: 351 para Portugal).</p>
            </div>
            <div className="space-y-1">
              <Label htmlFor="wa-msg">Mensagem que o cliente vai mandar (opcional)</Label>
              <Textarea id="wa-msg" rows={4} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="wa-link">Seu link</Label>
              <div className="flex gap-2">
                <Input id="wa-link" readOnly value={link} placeholder="Digite o número para gerar" className="font-mono text-xs" />
                <Button onClick={copy} disabled={!link}>{copied ? <Check className="mr-1 h-4 w-4" /> : <Copy className="mr-1 h-4 w-4" />}{copied ? "Copiado" : "Copiar"}</Button>
              </div>
            </div>
            {link && (
              <Button variant="outline" asChild>
                <a href={link} target="_blank" rel="noopener noreferrer"><ExternalLink className="mr-1 h-4 w-4" />Testar o link</a>
              </Button>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">QR Code</CardTitle></CardHeader>
          <CardContent className="flex flex-col items-center gap-3">
            {qr ? <img src={qr} alt="QR Code do link do WhatsApp" className="h-64 w-64" /> : <div className="flex h-64 w-64 items-center justify-center rounded border border-dashed text-center text-sm text-muted-foreground">O QR Code aparece aqui</div>}
            <Button variant="outline" disabled={!qr} asChild={!!qr}>
              {qr ? <a href={qr} download="whatsapp-qrcode.png"><Download className="mr-1 h-4 w-4" />Baixar QR Code</a> : <span><Download className="mr-1 h-4 w-4" />Baixar QR Code</span>}
            </Button>
          </CardContent>
        </Card>
      </div>

      <section className="mt-10 space-y-4">
        {FAQ.map(([q, a]) => (
          <div key={q}>
            <h2 className="font-semibold">{q}</h2>
            <p className="text-sm text-muted-foreground">{a}</p>
          </div>
        ))}
        <div className="rounded-lg border bg-background p-4 text-sm">
          Recebe muitas mensagens? Com o <b>{siteName()}</b>, toda a equipe atende o mesmo WhatsApp, com robô, IA e CRM.{" "}
          <Link to="/signup" className="font-medium text-primary underline">Criar conta</Link>
        </div>
      </section>
    </PublicShell>
  );
}
