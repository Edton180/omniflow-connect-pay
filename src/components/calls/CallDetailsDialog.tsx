/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 *
 * Gravação e transcrição de uma ligação (histórico de Chamadas).
 */
import { FileAudio } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useLanguage } from "@/hooks/useLanguage";

export interface TranscriptLine {
  speaker: "agent" | "contact" | string | null;
  text: string;
  start: number | null;
}

const clock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function CallDetailsDialog({ title, recordingUrl, transcript }: { title: string; recordingUrl?: string | null; transcript?: TranscriptLine[] | null }) {
  const { t } = useLanguage();
  const tr = (k: string) => t(`calls.${k}`);
  const lines = Array.isArray(transcript) ? transcript : [];
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button size="icon" variant="ghost" aria-label={tr("recordingTitle")} title={tr("recordingTitle")} data-testid="call-recording">
          <FileAudio className="h-4 w-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-xl">
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        {recordingUrl && (
          <div className="space-y-1">
            <p className="text-sm font-medium">{tr("recording")}</p>
            <audio controls preload="none" src={recordingUrl} className="w-full" />
          </div>
        )}
        <div className="space-y-2">
          <p className="text-sm font-medium">{tr("transcript")}</p>
          {lines.length === 0 ? (
            <p className="text-sm text-muted-foreground">{tr("noTranscript")}</p>
          ) : (
            <ul className="max-h-80 space-y-2 overflow-y-auto pr-1">
              {lines.map((l, i) => (
                <li key={i} className={`rounded-md px-3 py-2 text-sm ${l.speaker === "agent" ? "ml-8 bg-primary/10" : "mr-8 bg-muted"}`}>
                  <span className="mr-2 text-xs font-medium text-muted-foreground">
                    {l.speaker === "agent" ? tr("speakerAgent") : l.speaker === "contact" ? tr("speakerContact") : l.speaker || ""}
                    {typeof l.start === "number" ? ` · ${clock(l.start)}` : ""}
                  </span>
                  {l.text}
                </li>
              ))}
            </ul>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
