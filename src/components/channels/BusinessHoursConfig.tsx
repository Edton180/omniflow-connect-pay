import { useState, useEffect } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/db";
import { Clock, Calendar } from "lucide-react";

interface DayHours {
  enabled: boolean;
  start: string;
  end: string;
}

/** Dias da semana e, em "enabled", se o horário vale (fora dele o contato recebe o aviso de fora do horário). */
type BusinessHours = Record<string, DayHours> & { enabled?: boolean };

const DAYS_OF_WEEK = [
  { key: "monday", label: "Segunda-feira" },
  { key: "tuesday", label: "Terça-feira" },
  { key: "wednesday", label: "Quarta-feira" },
  { key: "thursday", label: "Quinta-feira" },
  { key: "friday", label: "Sexta-feira" },
  { key: "saturday", label: "Sábado" },
  { key: "sunday", label: "Domingo" },
];

/** Horário do canal (padrão) ou da fila (table="queues"): mesmo formato, guardado em business_hours. */
export function BusinessHoursConfig({ channelId, table = "channels" }: { channelId: string; table?: "channels" | "queues" }) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  // Antes não havia esta chave: os dias eram salvos, mas o servidor só aplica o horário com
  // "enabled" ligado, então o horário nunca valia.
  const [active, setActive] = useState(false);
  const [hours, setHours] = useState<BusinessHours>(() => {
    const defaultHours: BusinessHours = {};
    DAYS_OF_WEEK.forEach((day) => {
      defaultHours[day.key] = {
        enabled: day.key !== "saturday" && day.key !== "sunday",
        start: "08:00",
        end: "18:00",
      };
    });
    return defaultHours;
  });

  useEffect(() => {
    loadBusinessHours();
  }, [channelId, table]);

  const loadBusinessHours = async () => {
    try {
      const { data, error } = await db
        .from(table)
        .select("business_hours")
        .eq("id", channelId)
        .single();

      if (error) throw error;
      if (data?.business_hours && Object.keys(data.business_hours).length > 0) {
        const saved = data.business_hours as BusinessHours;
        setActive(saved.enabled === true);
        setHours((prev) => ({ ...prev, ...saved }));
      }
    } catch (error: any) {
      console.error("Error loading business hours:", error);
    }
  };

  const saveBusinessHours = async () => {
    setLoading(true);
    try {
      const { data, error } = await db
        .from(table)
        .update({ business_hours: { ...hours, enabled: active } })
        .eq("id", channelId)
        .select("id");

      if (error) throw error;
      if (!data?.length) throw new Error(table === "queues" ? "a fila não foi alterada (sem permissão)" : "o canal não foi alterado (sem permissão para editar este canal)");
      toast({ title: "Horários salvos com sucesso!" });
    } catch (error: any) {
      toast({
        title: "Erro ao salvar horários",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const updateDay = (day: string, field: string, value: any) => {
    setHours((prev) => ({
      ...prev,
      [day]: {
        ...prev[day],
        [field]: value,
      },
    }));
  };

  const copyToAll = (sourceDay: string) => {
    const sourceDayData = hours[sourceDay] as DayHours;
    const newHours = { ...hours };
    DAYS_OF_WEEK.forEach((day) => {
      if (day.key !== sourceDay) {
        newHours[day.key] = { ...sourceDayData };
      }
    });
    setHours(newHours);
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2">
          <Clock className="h-5 w-5" />
          <div>
            <CardTitle>Horário de Atendimento</CardTitle>
            <CardDescription>
              {table === "queues" ? "Horários em que esta fila (setor) atende" : "Configure os horários em que o canal estará disponível para atendimento"}
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-start gap-3 rounded-lg border p-4" data-testid="business-hours-active">
          <Switch id="business-hours-active" checked={active} onCheckedChange={setActive} />
          <div className="space-y-1">
            <Label htmlFor="business-hours-active" className="cursor-pointer">Usar horário de atendimento</Label>
            <p className="text-xs text-muted-foreground">
              {table === "queues"
                ? "Ligado, quem for direcionado para esta fila fora destes horários fica sabendo que o setor está fechado e que a resposta vem quando abrir."
                : "Ligado, quem escrever fora destes horários recebe a mensagem de fora do horário (aba Comportamento). Desligado, o canal atende a qualquer hora."}
            </p>
          </div>
        </div>
        {DAYS_OF_WEEK.map((day) => (
          <div key={day.key} className="flex items-center gap-4 p-4 border rounded-lg">
            <div className="flex items-center space-x-2 w-40">
              <Switch
                checked={hours[day.key]?.enabled}
                onCheckedChange={(checked) => updateDay(day.key, "enabled", checked)}
              />
              <Label className="cursor-pointer">{day.label}</Label>
            </div>

            <div className="flex items-center gap-4 flex-1">
              <div className="space-y-1 flex-1">
                <Label className="text-xs">Início</Label>
                <Input
                  type="time"
                  value={hours[day.key]?.start || "08:00"}
                  onChange={(e) => updateDay(day.key, "start", e.target.value)}
                  disabled={!hours[day.key]?.enabled}
                />
              </div>

              <div className="space-y-1 flex-1">
                <Label className="text-xs">Fim</Label>
                <Input
                  type="time"
                  value={hours[day.key]?.end || "18:00"}
                  onChange={(e) => updateDay(day.key, "end", e.target.value)}
                  disabled={!hours[day.key]?.enabled}
                />
              </div>

              <Button
                variant="outline"
                size="sm"
                onClick={() => copyToAll(day.key)}
                disabled={!hours[day.key]?.enabled}
              >
                Copiar para todos
              </Button>
            </div>
          </div>
        ))}

        <Button onClick={saveBusinessHours} disabled={loading} className="w-full">
          {loading ? "Salvando..." : "Salvar Horários"}
        </Button>
      </CardContent>
    </Card>
  );
}
