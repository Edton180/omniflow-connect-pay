/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Mensagens especiais na conversa: localização, contato, enquete, botões (resposta,
 * link ou ligação) e lista. Vão pela fila do canal como qualquer mensagem (status,
 * reações e resposta citada funcionam); canais sem o recurso recebem o texto equivalente.
 */
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { db } from "@/lib/db";
import { toast } from "sonner";
import { BarChart3, ListOrdered, Loader2, MapPin, MessageSquare, Plus, QrCode, Trash2, UserSquare } from "lucide-react";

type Kind = "location" | "contact" | "poll" | "buttons" | "list" | "pix";

/** Canais com o recurso nativo; nos demais vai como texto. */
const NATIVE: Record<Kind, string[]> = {
  location: ["whatsapp", "waba", "evolution_go", "whatsapp_bob", "zapi", "telegram"],
  contact: ["whatsapp", "waba", "evolution_go", "whatsapp_bob", "zapi", "telegram"],
  poll: ["telegram", "evolution_go", "whatsapp_bob", "zapi"],
  pix: ["evolution_go", "whatsapp_bob", "zapi"],
  buttons: ["whatsapp", "waba", "evolution_go", "whatsapp_bob", "zapi", "telegram", "facebook", "instagram"],
  list: ["whatsapp", "waba", "evolution_go", "whatsapp_bob", "zapi", "telegram", "facebook", "instagram"],
};
const LIMITS: Record<string, { buttons: number; title: number }> = {
  whatsapp: { buttons: 3, title: 20 }, waba: { buttons: 3, title: 20 }, facebook: { buttons: 3, title: 20 },
  instagram: { buttons: 13, title: 20 }, evolution_go: { buttons: 3, title: 25 }, whatsapp_bob: { buttons: 3, title: 25 }, zapi: { buttons: 3, title: 25 }, telegram: { buttons: 10, title: 64 },
};

type Btn = { kind: "reply" | "url" | "call"; title: string; value: string };
type Row = { title: string; description: string };

interface ChannelActionsProps {
  channel: string;
  ticketId: string;
  contactId?: string | null;
  onMessageSent?: () => void;
  // compatibilidade com chamadas antigas
  chatId?: string;
  phoneNumber?: string;
  channelId?: string;
}

export function ChannelActions({ channel, ticketId, contactId, onMessageSent }: ChannelActionsProps) {
  const [open, setOpen] = useState<Kind | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [loc, setLoc] = useState({ latitude: "", longitude: "", name: "", address: "" });
  const [card, setCard] = useState({ name: "", phone: "" });
  const [pix, setPix] = useState({ key: "", key_type: "EVP", name: "" });
  const [poll, setPoll] = useState({ question: "", options: ["", ""], multi: false });
  const [btns, setBtns] = useState<Btn[]>([{ kind: "reply", title: "", value: "" }]);
  const [listButton, setListButton] = useState("Ver opções");
  const [rows, setRows] = useState<Row[]>([{ title: "", description: "" }]);

  if (channel === "email") return null;
  const limit = LIMITS[channel] || { buttons: 3, title: 20 };
  const native = (k: Kind) => NATIVE[k].includes(channel);

  const reset = () => {
    setOpen(null); setMessage(""); setLoc({ latitude: "", longitude: "", name: "", address: "" }); setCard({ name: "", phone: "" }); setPix({ key: "", key_type: "EVP", name: "" });
    setPoll({ question: "", options: ["", ""], multi: false }); setBtns([{ kind: "reply", title: "", value: "" }]); setRows([{ title: "", description: "" }]);
  };

  const build = (): { rich: Record<string, unknown>; text: string } | string => {
    switch (open) {
      case "location": {
        const lat = parseFloat(loc.latitude.replace(",", ".")), lng = parseFloat(loc.longitude.replace(",", "."));
        if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return "Informe latitude e longitude válidas.";
        return { rich: { type: "location", location: { latitude: lat, longitude: lng, name: loc.name || undefined, address: loc.address || undefined } }, text: `📍 ${loc.name || "Localização"}\nhttps://maps.google.com/?q=${lat},${lng}` };
      }
      case "contact":
        if (!card.name.trim() || card.phone.replace(/\D/g, "").length < 8) return "Informe o nome e o telefone do contato.";
        return { rich: { type: "contact", contact: { name: card.name.trim(), phone: card.phone } }, text: `👤 ${card.name}\n${card.phone}` };
      case "pix":
        if (!pix.key.trim()) return "Informe a chave PIX.";
        return {
          rich: { type: "pix", pix: { key: pix.key.trim(), key_type: pix.key_type, name: pix.name.trim() || undefined }, message: message.trim() || undefined },
          text: `${message.trim() ? message.trim() + "\n\n" : ""}💠 PIX${pix.name.trim() ? " — " + pix.name.trim() : ""}\nChave (${pix.key_type}): ${pix.key.trim()}`,
        };
      case "poll": {
        const opts = poll.options.map((o) => o.trim()).filter(Boolean);
        if (!poll.question.trim() || opts.length < 2) return "Escreva a pergunta e pelo menos duas opções.";
        return { rich: { type: "poll", poll: { question: poll.question.trim(), options: opts, max_answers: poll.multi ? opts.length : 1 } }, text: `📊 ${poll.question}\n${opts.map((o, i) => `${i + 1}. ${o}`).join("\n")}` };
      }
      case "buttons": {
        const valid = btns.filter((b) => b.title.trim());
        if (!message.trim() || !valid.length) return "Escreva a mensagem e pelo menos um botão.";
        if (valid.some((b) => b.kind === "url" && !/^https?:\/\//.test(b.value))) return "O botão de link precisa de um endereço https://";
        if (valid.some((b) => b.kind === "call" && b.value.replace(/\D/g, "").length < 8)) return "O botão de ligar precisa de um telefone.";
        const buttons = valid.map((b, i) => ({ id: `btn_${i + 1}`, title: b.title.trim().slice(0, limit.title), ...(b.kind === "url" ? { url: b.value } : b.kind === "call" ? { phone: b.value } : { payload: b.title.trim() }) }));
        return { rich: { type: "buttons", message, buttons }, text: `${message}\n\n${valid.map((b, i) => `${i + 1}. ${b.title}`).join("\n")}` };
      }
      case "list": {
        const valid = rows.filter((r) => r.title.trim());
        if (!message.trim() || !valid.length) return "Escreva a mensagem e pelo menos uma opção.";
        return {
          rich: { type: "list", message, listButtonText: listButton || "Ver opções", listSections: [{ title: "Opções", rows: valid.map((r, i) => ({ id: String(i + 1), title: r.title.trim().slice(0, 24), description: r.description.trim() || undefined })) }] },
          text: `${message}\n\n${valid.map((r, i) => `${i + 1}. ${r.title}${r.description ? ` — ${r.description}` : ""}`).join("\n")}`,
        };
      }
      default:
        return "Nada para enviar.";
    }
  };

  const send = async () => {
    const out = build();
    if (typeof out === "string") return toast.error(out);
    setBusy(true);
    const { error } = await db.from("messages").insert({
      ticket_id: ticketId, contact_id: contactId || null, content: out.text, is_from_contact: false, status: "sending", payload: { rich: out.rich },
    });
    setBusy(false);
    if (error) return toast.error(error.message);
    await db.from("tickets").update({ last_message: out.text.split("\n")[0] }).eq("id", ticketId);
    toast.success("Enviado para a fila do canal.");
    reset();
    onMessageSent?.();
  };

  const item = (k: Kind, icon: ReactNode, label: string) => (
    <DropdownMenuItem onClick={() => setOpen(k)}>
      {icon}<span className="flex-1">{label}</span>{!native(k) && <Badge variant="outline" className="ml-2 text-[10px]">texto</Badge>}
    </DropdownMenuItem>
  );

  const titles: Record<Kind, string> = { location: "Enviar localização", contact: "Enviar contato", pix: "Enviar chave PIX", poll: "Enviar enquete", buttons: "Mensagem com botões", list: "Mensagem com lista" };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button variant="outline" size="sm"><Plus className="h-4 w-4 mr-1" />Recursos</Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {item("buttons", <MessageSquare className="h-4 w-4 mr-2" />, "Botões")}
          {item("list", <ListOrdered className="h-4 w-4 mr-2" />, "Lista de opções")}
          {item("poll", <BarChart3 className="h-4 w-4 mr-2" />, "Enquete")}
          {item("location", <MapPin className="h-4 w-4 mr-2" />, "Localização")}
          {item("contact", <UserSquare className="h-4 w-4 mr-2" />, "Contato")}
          {item("pix", <QrCode className="h-4 w-4 mr-2" />, "Chave PIX")}
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={!!open} onOpenChange={(o) => !o && reset()}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{open && titles[open]}</DialogTitle>
            {open && !native(open) && <DialogDescription>Este canal não tem esse recurso: o cliente recebe o texto equivalente.</DialogDescription>}
          </DialogHeader>

          {open === "location" && (
            <div className="grid grid-cols-2 gap-3">
              <div><Label>Latitude</Label><Input value={loc.latitude} onChange={(e) => setLoc({ ...loc, latitude: e.target.value })} placeholder="-23.5505" /></div>
              <div><Label>Longitude</Label><Input value={loc.longitude} onChange={(e) => setLoc({ ...loc, longitude: e.target.value })} placeholder="-46.6333" /></div>
              <div className="col-span-2"><Label>Nome do local</Label><Input value={loc.name} onChange={(e) => setLoc({ ...loc, name: e.target.value })} placeholder="Loja Centro" /></div>
              <div className="col-span-2"><Label>Endereço</Label><Input value={loc.address} onChange={(e) => setLoc({ ...loc, address: e.target.value })} /></div>
            </div>
          )}

          {open === "contact" && (
            <div className="space-y-3">
              <div><Label>Nome</Label><Input value={card.name} onChange={(e) => setCard({ ...card, name: e.target.value })} /></div>
              <div><Label>Telefone (com DDI)</Label><Input value={card.phone} onChange={(e) => setCard({ ...card, phone: e.target.value })} placeholder="5511999999999" /></div>
            </div>
          )}

          {open === "pix" && (
            <div className="space-y-3">
              <div><Label>Mensagem (opcional)</Label><Textarea value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Segue a chave para pagamento do pedido." /></div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <Label>Tipo</Label>
                  <Select value={pix.key_type} onValueChange={(v) => setPix({ ...pix, key_type: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {["EVP", "CPF", "CNPJ", "PHONE", "EMAIL"].map((t) => <SelectItem key={t} value={t}>{t === "EVP" ? "Aleatória" : t === "PHONE" ? "Telefone" : t === "EMAIL" ? "E-mail" : t}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="col-span-2"><Label>Chave</Label><Input value={pix.key} onChange={(e) => setPix({ ...pix, key: e.target.value })} /></div>
              </div>
              <div><Label>Nome do recebedor (opcional)</Label><Input value={pix.name} onChange={(e) => setPix({ ...pix, name: e.target.value })} /></div>
            </div>
          )}

          {open === "poll" && (
            <div className="space-y-3">
              <div><Label>Pergunta</Label><Input value={poll.question} onChange={(e) => setPoll({ ...poll, question: e.target.value })} /></div>
              {poll.options.map((o, i) => (
                <div key={i} className="flex gap-2">
                  <Input value={o} placeholder={`Opção ${i + 1}`} onChange={(e) => setPoll({ ...poll, options: poll.options.map((x, j) => (j === i ? e.target.value : x)) })} />
                  {poll.options.length > 2 && <Button size="icon" variant="ghost" onClick={() => setPoll({ ...poll, options: poll.options.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /></Button>}
                </div>
              ))}
              {poll.options.length < 10 && <Button variant="outline" size="sm" onClick={() => setPoll({ ...poll, options: [...poll.options, ""] })}><Plus className="h-4 w-4 mr-1" />Opção</Button>}
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={poll.multi} onChange={(e) => setPoll({ ...poll, multi: e.target.checked })} />Permitir várias respostas</label>
            </div>
          )}

          {(open === "buttons" || open === "list") && (
            <div><Label>Mensagem</Label><Textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={3} /></div>
          )}

          {open === "buttons" && (
            <div className="space-y-2">
              {btns.map((b, i) => (
                <div key={i} className="flex gap-2">
                  <Select value={b.kind} onValueChange={(v) => setBtns(btns.map((x, j) => (j === i ? { ...x, kind: v as Btn["kind"] } : x)))}>
                    <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
                    <SelectContent><SelectItem value="reply">Resposta</SelectItem><SelectItem value="url">Link</SelectItem><SelectItem value="call">Ligar</SelectItem></SelectContent>
                  </Select>
                  <Input value={b.title} maxLength={limit.title} placeholder="Texto do botão" onChange={(e) => setBtns(btns.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} />
                  {b.kind !== "reply" && <Input value={b.value} placeholder={b.kind === "url" ? "https://..." : "5511999999999"} onChange={(e) => setBtns(btns.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />}
                  {btns.length > 1 && <Button size="icon" variant="ghost" onClick={() => setBtns(btns.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>}
                </div>
              ))}
              {btns.length < limit.buttons && <Button variant="outline" size="sm" onClick={() => setBtns([...btns, { kind: "reply", title: "", value: "" }])}><Plus className="h-4 w-4 mr-1" />Botão</Button>}
              <p className="text-xs text-muted-foreground">Até {limit.buttons} botões de {limit.title} caracteres neste canal. No WhatsApp oficial, um botão de link é enviado sozinho.</p>
            </div>
          )}

          {open === "list" && (
            <div className="space-y-2">
              <div><Label>Texto do botão que abre a lista</Label><Input value={listButton} maxLength={20} onChange={(e) => setListButton(e.target.value)} /></div>
              {rows.map((r, i) => (
                <div key={i} className="flex gap-2">
                  <Input value={r.title} maxLength={24} placeholder={`Opção ${i + 1}`} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} />
                  <Input value={r.description} maxLength={72} placeholder="Descrição (opcional)" onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))} />
                  {rows.length > 1 && <Button size="icon" variant="ghost" onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>}
                </div>
              ))}
              {rows.length < 10 && <Button variant="outline" size="sm" onClick={() => setRows([...rows, { title: "", description: "" }])}><Plus className="h-4 w-4 mr-1" />Opção</Button>}
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={reset}>Cancelar</Button>
            <Button onClick={send} disabled={busy}>{busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}Enviar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
