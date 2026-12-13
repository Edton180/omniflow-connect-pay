import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { db } from "@/lib/db";
import { Loader2 } from "lucide-react";
import { AvatarUpload } from "@/components/common/AvatarUpload";

interface UserEditDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user: any;
  onSuccess: () => void;
}

export const UserEditDialog = ({ open, onOpenChange, user, onSuccess }: UserEditDialogProps) => {
  const { toast } = useToast();
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    full_name: "",
    phone: "",
    email: "",
    avatar_url: "",
    new_password: "",
  });

  const resetTwoFactor = async () => {
    if (!window.confirm("Desligar a verificação em duas etapas deste usuário?")) return;
    setLoading(true);
    const { data, error } = await db.functions.invoke("create-user", { body: { action: "reset_two_factor", userId: user.id } });
    setLoading(false);
    if (error || data?.success === false) {
      toast({ title: "Não foi possível desligar", description: error?.message || data?.error, variant: "destructive" });
      return;
    }
    toast({ title: "Verificação desligada", description: data?.message });
  };

  useEffect(() => {
    if (user) {
      setFormData({
        full_name: user.full_name || "",
        phone: user.phone || "",
        email: user.email || "",
        avatar_url: user.avatar_url || "",
        new_password: "",
      });
    }
  }, [user, open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      // Update profile
      const { error: profileError } = await db
        .from("profiles")
        .update({
          full_name: formData.full_name,
          phone: formData.phone || null,
          avatar_url: formData.avatar_url || null,
        })
        .eq("id", user.id);

      if (profileError) throw profileError;

      // Update email if changed
      if (formData.email !== user.email) {
        const { error: emailError } = await db.functions.invoke('create-user', {
          body: {
            action: 'update_email',
            userId: user.id,
            email: formData.email,
          },
        });

        if (emailError) throw emailError;
      }

      // Update password if provided
      if (formData.new_password) {
        const { error: passwordError } = await db.functions.invoke('create-user', {
          body: {
            action: 'update_password',
            userId: user.id,
            password: formData.new_password,
          },
        });

        if (passwordError) throw passwordError;
      }

      toast({
        title: "Usuário atualizado",
        description: "As informações do usuário foram atualizadas com sucesso.",
      });

      onSuccess();
      onOpenChange(false);
    } catch (error: any) {
      console.error("Error updating user:", error);
      toast({
        title: "Erro",
        description: error.message || "Erro ao atualizar usuário",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Editar Usuário</DialogTitle>
          <DialogDescription>
            Altere as informações do usuário, incluindo email e senha
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-6">
          <AvatarUpload
            currentUrl={formData.avatar_url}
            onUpload={(url) => setFormData({ ...formData, avatar_url: url })}
            fallbackText={formData.full_name.charAt(0) || 'U'}
          />

          <div className="space-y-2">
            <Label htmlFor="full_name">Nome Completo</Label>
            <Input
              id="full_name"
              value={formData.full_name}
              onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
              placeholder="Nome completo"
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="phone">Telefone</Label>
            <Input
              id="phone"
              value={formData.phone}
              onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
              placeholder="(00) 00000-0000"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              value={formData.email}
              onChange={(e) => setFormData({ ...formData, email: e.target.value })}
              placeholder="email@exemplo.com"
              required
            />
            <p className="text-xs text-muted-foreground">
              O novo e-mail passa a valer no próximo login do usuário
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="new_password">Nova Senha (opcional)</Label>
            <Input
              id="new_password"
              type="password"
              value={formData.new_password}
              onChange={(e) => setFormData({ ...formData, new_password: e.target.value })}
              placeholder="Deixe em branco para não alterar"
              minLength={8}
            />
            <p className="text-xs text-muted-foreground">
              Mínimo de 8 caracteres. O usuário sai de todos os aparelhos e entra com a senha nova.
            </p>
          </div>

          <div className="space-y-2 rounded-md border p-3">
            <p className="text-sm font-medium">Verificação em duas etapas</p>
            <p className="text-xs text-muted-foreground">
              Se o usuário perdeu o celular e os códigos de recuperação, desligue aqui. Ele entra só com a senha e pode ligar de novo no Perfil.
            </p>
            <Button type="button" variant="outline" size="sm" disabled={loading} onClick={resetTwoFactor}>
              Desligar a verificação deste usuário
            </Button>
          </div>

          <div className="flex justify-end gap-2 pt-4 border-t">
            <Button 
              type="button" 
              variant="outline" 
              onClick={() => onOpenChange(false)}
              disabled={loading}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={loading}>
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Salvar Alterações
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};
