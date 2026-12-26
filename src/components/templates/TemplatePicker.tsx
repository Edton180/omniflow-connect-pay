/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Botão "Usar modelo": lista os modelos que valem para aquele lugar (e fila) e devolve o escolhido.
 */
import { useEffect, useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Button } from "@/components/ui/button";
import { FileText, Paperclip } from "lucide-react";
import { fits, loadTemplates, templateName, type MessageTemplate, type TemplateUse } from "@/lib/message-templates";

export function TemplatePicker({ tenantId, use, queueId, onPick, label = "Usar modelo" }: {
  tenantId: string | null | undefined; use: TemplateUse; queueId?: string | null; onPick: (t: MessageTemplate) => void; label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<MessageTemplate[]>([]);

  useEffect(() => {
    if (open && tenantId) loadTemplates(tenantId).then((all) => setList(all.filter((t) => fits(t, use, queueId))));
  }, [open, tenantId, use, queueId]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="h-8"><FileText className="h-4 w-4 mr-1.5" />{label}</Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0" align="start">
        <Command>
          <CommandInput placeholder="Buscar modelo" />
          <CommandList>
            <CommandEmpty>Nenhum modelo para aqui.</CommandEmpty>
            {list.map((t) => (
              <CommandItem key={t.id} value={`${templateName(t)} ${t.shortcut} ${t.message}`} onSelect={() => { onPick(t); setOpen(false); }}>
                <div className="min-w-0">
                  <p className="text-sm font-medium flex items-center gap-1">{templateName(t)}{t.media_url && <Paperclip className="h-3 w-3" />}</p>
                  <p className="text-xs text-muted-foreground line-clamp-2">{t.message}</p>
                </div>
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
