import { Link } from "react-router-dom";
import { Globe } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { ChannelList } from "@/components/channels/ChannelList";

export default function Channels() {
  return (
    <AppLayout>
      <div className="container mx-auto space-y-6 p-4 md:p-8">
        <PageHeader
          icon={Globe}
          title="Canais"
          description="Conecte seus canais de atendimento"
          actions={<>
            <Button variant="outline" size="sm" asChild><Link to="/chatbot-settings">Configurações</Link></Button>
            <Button variant="outline" size="sm" asChild><Link to="/view-tickets">Ver Atendimentos</Link></Button>
          </>}
        />
        <ChannelList />
      </div>
    </AppLayout>
  );
}
