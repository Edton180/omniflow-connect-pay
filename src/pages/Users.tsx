import { useNavigate } from 'react-router-dom';
import { useVoltar } from "@/hooks/useVoltar";
import { Button } from '@/components/ui/button';
import { ArrowLeft } from 'lucide-react';
import { UserManagement } from '@/components/admin/UserManagement';

export default function Users() {
  const navigate = useNavigate();
  const voltar = useVoltar("/dashboard");

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card sticky top-0 z-50">
        <div className="container mx-auto px-4 py-4">
          <Button variant="ghost" onClick={voltar}>
            <ArrowLeft className="mr-2 h-4 w-4" />
            Voltar
          </Button>
        </div>
      </header>

      <div className="container mx-auto px-4 py-8">
        <UserManagement />
      </div>
    </div>
  );
}
