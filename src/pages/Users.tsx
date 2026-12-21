import { AppLayout } from "@/components/layout/AppLayout";
import { UserManagement } from "@/components/admin/UserManagement";

export default function Users() {
  return (
    <AppLayout>
      <div className="p-6">
        <UserManagement />
      </div>
    </AppLayout>
  );
}
