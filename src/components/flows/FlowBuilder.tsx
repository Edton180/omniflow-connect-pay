/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Construtor de WhatsApp Flows: telas com títulos, textos e campos (texto, número, e-mail,
 * telefone, parágrafo, lista, escolha única, várias escolhas, data e aceite). O servidor gera
 * o Flow JSON da Meta a partir desta definição (waba-flows › save).
 */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowDown, ArrowUp, Calendar, CheckSquare, ChevronDown, CircleDot, Heading, List, Pilcrow, Plus, Trash2, Type, ToggleLeft, AlignLeft } from "lucide-react";

export type FlowField = {
  type: "heading" | "subheading" | "text" | "input" | "textarea" | "dropdown" | "radio" | "checkbox" | "date" | "optin";
  text?: string;
  label?: string;
  name?: string;
  required?: boolean;
  helper?: string;
  input_type?: "text" | "number" | "email" | "phone";
  options?: (string | { id?: string; title: string })[];
};
export type FlowScreen = { id?: string; title: string; button?: string; fields: FlowField[] };
export type FlowDefinition = { screens: FlowScreen[] };

export const FLOW_CATEGORIES: Record<string, string> = {
  APPOINTMENT_BOOKING: "Agendamento",
  LEAD_GENERATION: "Captação de clientes",
  SIGN_UP: "Cadastro",
  SIGN_IN: "Login",
  CONTACT_US: "Fale conosco",
  CUSTOMER_SUPPORT: "Suporte",
  SURVEY: "Pesquisa",
  OTHER: "Outro",
};

const FIELD_TYPES: { type: FlowField["type"]; label: string; icon: typeof Type }[] = [
  { type: "heading", label: "Título", icon: Heading },
  { type: "text", label: "Texto", icon: Pilcrow },
  { type: "input", label: "Resposta curta", icon: Type },
  { type: "textarea", label: "Parágrafo", icon: AlignLeft },
  { type: "dropdown", label: "Lista", icon: ChevronDown },
  { type: "radio", label: "Escolha única", icon: CircleDot },
  { type: "checkbox", label: "Várias escolhas", icon: CheckSquare },
  { type: "date", label: "Data", icon: Calendar },
  { type: "optin", label: "Aceite", icon: ToggleLeft },
];

const isInput = (t: FlowField["type"]) => !["heading", "subheading", "text"].includes(t);
const hasOptions = (t: FlowField["type"]) => ["dropdown", "radio", "checkbox"].includes(t);
const optionTitle = (o: string | { title: string }) => (typeof o === "string" ? o : o.title);

export const emptyDefinition = (): FlowDefinition => ({
  screens: [{ title: "Seus dados", button: "Enviar", fields: [{ type: "heading", text: "Preencha seus dados" }, { type: "input", label: "Nome", required: true, input_type: "text" }] }],
});

function newField(type: FlowField["type"]): FlowField {
  if (!isInput(type)) return { type, text: type === "heading" ? "Título" : "Texto explicativo" };
  return { type, label: FIELD_TYPES.find((f) => f.type === type)?.label || "Campo", required: false, ...(type === "input" ? { input_type: "text" as const } : {}), ...(hasOptions(type) ? { options: ["Opção 1", "Opção 2"] } : {}) };
}

/** Prévia aproximada de como o cliente vê a tela no WhatsApp. */
function PhonePreview({ screen, index, total }: { screen: FlowScreen; index: number; total: number }) {
  return (
    <div className="mx-auto w-full max-w-[300px] rounded-[2rem] border-8 border-foreground/80 bg-background shadow-xl">
      <div className="flex items-center justify-between border-b px-4 py-3 text-sm font-semibold">
        <span className="truncate">{screen.title || "Tela"}</span>
        <span className="text-xs text-muted-foreground">{index + 1}/{total}</span>
      </div>
      <div className="max-h-[420px] min-h-[300px] space-y-3 overflow-y-auto p-4 text-sm">
        {screen.fields.map((f, i) => {
          if (f.type === "heading") return <p key={i} className="text-lg font-bold">{f.text}</p>;
          if (f.type === "subheading") return <p key={i} className="font-semibold">{f.text}</p>;
          if (f.type === "text") return <p key={i} className="whitespace-pre-wrap text-muted-foreground">{f.text}</p>;
          const label = <span className="text-xs text-muted-foreground">{f.label}{f.required ? "" : " (opcional)"}</span>;
          if (f.type === "optin") return <label key={i} className="flex items-start gap-2"><span className="mt-0.5 h-4 w-4 shrink-0 rounded border" />{f.label}</label>;
          if (f.type === "radio" || f.type === "checkbox") {
            return (
              <div key={i} className="space-y-1">{label}
                {(f.options || []).map((o, j) => <div key={j} className="flex items-center gap-2"><span className={`h-4 w-4 border ${f.type === "radio" ? "rounded-full" : "rounded"}`} />{optionTitle(o)}</div>)}
              </div>
            );
          }
          return (
            <div key={i} className="space-y-1">{label}
              <div className="flex h-9 items-center justify-between rounded-md border px-3 text-muted-foreground">
                <span>{f.type === "date" ? "dd/mm/aaaa" : f.type === "dropdown" ? "Selecione" : f.helper || ""}</span>
                {f.type === "dropdown" && <ChevronDown className="h-4 w-4" />}
                {f.type === "date" && <Calendar className="h-4 w-4" />}
              </div>
            </div>
          );
        })}
      </div>
      <div className="border-t p-3">
        <div className="rounded-full bg-[#25D366] py-2 text-center text-sm font-semibold text-white">{screen.button || (index === total - 1 ? "Enviar" : "Continuar")}</div>
      </div>
    </div>
  );
}

function FieldEditor({ field, onChange }: { field: FlowField; onChange: (f: FlowField) => void }) {
  if (!isInput(field.type)) {
    return field.type === "text"
      ? <Textarea rows={2} value={field.text || ""} onChange={(e) => onChange({ ...field, text: e.target.value })} placeholder="Texto que o cliente lê" />
      : <Input value={field.text || ""} maxLength={80} onChange={(e) => onChange({ ...field, text: e.target.value })} placeholder="Título" />;
  }
  return (
    <div className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-center">
        <Input value={field.label || ""} maxLength={field.type === "optin" ? 120 : 30} onChange={(e) => onChange({ ...field, label: e.target.value })} placeholder="Pergunta (até 30 letras)" />
        <label className="flex items-center gap-2 text-xs"><Switch checked={!!field.required} onCheckedChange={(v) => onChange({ ...field, required: v })} />Obrigatório</label>
      </div>
      {field.type === "input" && (
        <Select value={field.input_type || "text"} onValueChange={(v) => onChange({ ...field, input_type: v as FlowField["input_type"] })}>
          <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="text">Texto</SelectItem>
            <SelectItem value="number">Número</SelectItem>
            <SelectItem value="email">E-mail</SelectItem>
            <SelectItem value="phone">Telefone</SelectItem>
          </SelectContent>
        </Select>
      )}
      {["input", "textarea", "date"].includes(field.type) && (
        <Input className="h-8" value={field.helper || ""} maxLength={80} onChange={(e) => onChange({ ...field, helper: e.target.value })} placeholder="Dica abaixo do campo (opcional)" />
      )}
      {hasOptions(field.type) && (
        <div className="space-y-1">
          <Label className="text-xs">Opções (uma por linha, até 20)</Label>
          <Textarea rows={3} value={(field.options || []).map(optionTitle).join("\n")} onChange={(e) => onChange({ ...field, options: e.target.value.split("\n").slice(0, 20) })} />
        </div>
      )}
    </div>
  );
}

export function FlowBuilder({ value, onChange, readOnly }: { value: FlowDefinition; onChange: (d: FlowDefinition) => void; readOnly?: boolean }) {
  const [current, setCurrent] = useState(0);
  const screens = value.screens.length ? value.screens : emptyDefinition().screens;
  const idx = Math.min(current, screens.length - 1);
  const screen = screens[idx];

  const setScreens = (next: FlowScreen[]) => onChange({ screens: next });
  const setScreen = (s: FlowScreen) => setScreens(screens.map((x, i) => (i === idx ? s : x)));
  const setField = (i: number, f: FlowField) => setScreen({ ...screen, fields: screen.fields.map((x, j) => (j === i ? f : x)) });
  const moveField = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= screen.fields.length) return;
    const fields = [...screen.fields];
    [fields[i], fields[j]] = [fields[j], fields[i]];
    setScreen({ ...screen, fields });
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <fieldset disabled={readOnly} className="min-w-0 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          {screens.map((s, i) => (
            <Button key={i} type="button" size="sm" variant={i === idx ? "default" : "outline"} onClick={() => setCurrent(i)}>
              {i + 1}. {s.title || "Tela"}
            </Button>
          ))}
          {screens.length < 10 && (
            <Button type="button" size="sm" variant="ghost" onClick={() => { setScreens([...screens, { title: `Tela ${screens.length + 1}`, fields: [] }]); setCurrent(screens.length); }}>
              <Plus className="mr-1 h-4 w-4" />Tela
            </Button>
          )}
        </div>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center justify-between text-base">
              Tela {idx + 1}{idx === screens.length - 1 && <Badge variant="secondary" className="ml-2">envia as respostas</Badge>}
              {screens.length > 1 && (
                <Button type="button" size="sm" variant="ghost" className="text-destructive" onClick={() => { setScreens(screens.filter((_, i) => i !== idx)); setCurrent(Math.max(0, idx - 1)); }}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Título da tela</Label>
                <Input value={screen.title} maxLength={30} onChange={(e) => setScreen({ ...screen, title: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label>Texto do botão</Label>
                <Input value={screen.button || ""} maxLength={30} placeholder={idx === screens.length - 1 ? "Enviar" : "Continuar"} onChange={(e) => setScreen({ ...screen, button: e.target.value })} />
              </div>
            </div>

            {screen.fields.map((f, i) => {
              const meta = FIELD_TYPES.find((t) => t.type === f.type);
              const Icon = meta?.icon || List;
              return (
                <div key={i} className="space-y-2 rounded-lg border p-3">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 text-sm font-medium"><Icon className="h-4 w-4" />{meta?.label}</span>
                    <div className="flex">
                      <Button type="button" size="icon" variant="ghost" className="h-7 w-7" onClick={() => moveField(i, -1)}><ArrowUp className="h-3.5 w-3.5" /></Button>
                      <Button type="button" size="icon" variant="ghost" className="h-7 w-7" onClick={() => moveField(i, 1)}><ArrowDown className="h-3.5 w-3.5" /></Button>
                      <Button type="button" size="icon" variant="ghost" className="h-7 w-7 text-destructive" onClick={() => setScreen({ ...screen, fields: screen.fields.filter((_, j) => j !== i) })}><Trash2 className="h-3.5 w-3.5" /></Button>
                    </div>
                  </div>
                  <FieldEditor field={f} onChange={(nf) => setField(i, nf)} />
                </div>
              );
            })}

            <div className="flex flex-wrap gap-2 border-t pt-3">
              {FIELD_TYPES.map((t) => (
                <Button key={t.type} type="button" size="sm" variant="outline" onClick={() => setScreen({ ...screen, fields: [...screen.fields, newField(t.type)] })}>
                  <t.icon className="mr-1 h-3.5 w-3.5" />{t.label}
                </Button>
              ))}
            </div>
          </CardContent>
        </Card>
      </fieldset>

      <div className="space-y-2">
        <p className="text-center text-xs text-muted-foreground">Prévia aproximada. A prévia oficial da Meta abre depois de salvar.</p>
        <PhonePreview screen={screen} index={idx} total={screens.length} />
      </div>
    </div>
  );
}

export function CategoryPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="flex flex-wrap gap-3">
      {Object.entries(FLOW_CATEGORIES).map(([k, label]) => (
        <label key={k} className="flex items-center gap-2 text-sm">
          <Checkbox checked={value.includes(k)} onCheckedChange={(c) => onChange(c ? [...value, k] : value.filter((x) => x !== k))} />
          {label}
        </label>
      ))}
    </div>
  );
}
