import { AppLayout } from "@/components/layout/AppLayout";
import { UserManagement } from "@/components/admin/UserManagement";

export default function Users() {
  return (
    <AppLayout>
      <div className="container mx-auto p-4 md:p-8">
        <UserManagement />
      </div>
    </AppLayout>
  );
}
