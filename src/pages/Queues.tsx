import { Workflow } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { QueueList } from "@/components/queues/QueueList";

export default function Queues() {
  return (
    <AppLayout>
      <div className="container mx-auto space-y-6 p-4 md:p-8">
        <PageHeader icon={Workflow} title="Filas de Atendimento" description="Organize o fluxo de tickets" />
        <QueueList />
      </div>
    </AppLayout>
  );
}
