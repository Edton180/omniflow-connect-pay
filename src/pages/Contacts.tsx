import { Users } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { ContactList } from "@/components/contacts/ContactList";

export default function Contacts() {
  return (
    <AppLayout>
      <div className="container mx-auto space-y-6 p-4 md:p-8">
        <PageHeader icon={Users} title="Contatos" description="Gerencie sua base de contatos" />
        <ContactList />
      </div>
    </AppLayout>
  );
}
