import { useState } from 'react';
import { AppLayout } from "@/components/layout/AppLayout";
import { useAuth } from '@/hooks/useAuth';
import { db } from "@/lib/db";
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Download, Loader2, ShieldCheck, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { AvatarUpload } from '@/components/common/AvatarUpload';
import { TwoFactorCard } from '@/components/profile/TwoFactorCard';

export default function Profile() {
  const { user, profile, refetchProfile } = useAuth();
  const [loading, setLoading] = useState(false);
  const [fullName, setFullName] = useState(profile?.full_name || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [birthDate, setBirthDate] = useState<string>((profile as { birth_date?: string | null } | null)?.birth_date?.slice(0, 10) || '');
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatar_url || '');
  const [email, setEmail] = useState(user?.email || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [passwordCurrent, setPasswordCurrent] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [privacyBusy, setPrivacyBusy] = useState(false);

  const handleUpdateProfile = async () => {
    if (!user) return;
    
    setLoading(true);
    try {
      const { error } = await db
        .from('profiles')
        .update({
          full_name: fullName,
          phone: phone || null,
          birth_date: birthDate || null,
          avatar_url: avatarUrl || null,
        })
        .eq('id', user.id);

      if (error) throw error;

      await refetchProfile();
      toast.success('Perfil atualizado com sucesso!');
    } catch (error: any) {
      toast.error(error.message || 'Erro ao atualizar perfil');
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateEmail = async () => {
    if (!email || !currentPassword) {
      toast.error('Preencha o email e a senha atual');
      return;
    }

    setLoading(true);
    try {
      const { error } = await db.auth.updateUser({
        email: email,
        current_password: currentPassword,
      });

      if (error) throw error;

      toast.success('Email atualizado!');
      setCurrentPassword('');
    } catch (error: any) {
      toast.error(error.message || 'Erro ao atualizar email');
    } finally {
      setLoading(false);
    }
  };

  const handleUpdatePassword = async () => {
    if (!passwordCurrent || !newPassword || !confirmPassword) {
      toast.error('Preencha a senha atual, a nova senha e a confirmação');
      return;
    }

    if (newPassword !== confirmPassword) {
      toast.error('As senhas não coincidem');
      return;
    }

    if (newPassword.length < 8) {
      toast.error('A senha deve ter no mínimo 8 caracteres');
      return;
    }

    setLoading(true);
    try {
      const { error } = await db.auth.updateUser({
        password: newPassword,
        current_password: passwordCurrent,
      });

      if (error) throw error;

      toast.success('Senha atualizada com sucesso! As sessões abertas em outros aparelhos foram encerradas.');
      setPasswordCurrent('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (error: any) {
      toast.error(error.message || 'Erro ao atualizar senha');
    } finally {
      setLoading(false);
    }
  };

  // Privacidade (LGPD art. 18; GDPR art. 15, 17 e 20): o usuário baixa os próprios dados
  // e pede a exclusão da conta sem depender de ninguém.
  const handleDownloadMyData = async () => {
    setPrivacyBusy(true);
    try {
      const { data, error } = await db.functions.invoke('privacy', { body: { action: 'my-data' } });
      if (error || !data?.success) throw new Error(error?.message || data?.error || 'Não foi possível gerar o arquivo');
      const blob = new Blob([JSON.stringify(data.data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = data.filename || 'meus-dados.json';
      link.click();
      URL.revokeObjectURL(url);
      toast.success('Arquivo com os seus dados baixado');
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPrivacyBusy(false);
    }
  };

  const handleRequestDeletion = async () => {
    setPrivacyBusy(true);
    try {
      const { data, error } = await db.functions.invoke('privacy', { body: { action: 'delete-my-account' } });
      if (error || !data?.success) throw new Error(error?.message || data?.error || 'Não foi possível registrar o pedido');
      toast.success(data.message);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setPrivacyBusy(false);
    }
  };

  return (
    <AppLayout>
      <div className="container mx-auto p-4 md:p-8 max-w-4xl">
        <h1 className="text-3xl font-bold mb-8">Meu Perfil</h1>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Informações Pessoais</CardTitle>
              <CardDescription>Atualize suas informações básicas</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <AvatarUpload
                currentUrl={avatarUrl}
                onUpload={setAvatarUrl}
                fallbackText={fullName.charAt(0) || 'U'}
              />
              
              <div className="space-y-2">
                <Label htmlFor="fullName">Nome Completo</Label>
                <Input
                  id="fullName"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Seu nome completo"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="phone">Telefone</Label>
                <Input
                  id="phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="(00) 00000-0000"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="birth_date">Aniversário</Label>
                <Input id="birth_date" type="date" className="max-w-[12rem]" value={birthDate} onChange={(e) => setBirthDate(e.target.value)} />
                <p className="text-xs text-muted-foreground">A equipe recebe um aviso no sino no dia.</p>
              </div>
              <Button onClick={handleUpdateProfile} disabled={loading}>
                {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Salvar Informações
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Email</CardTitle>
              <CardDescription>Altere seu endereço de email</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email">Novo Email</Label>
                <Input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seu@email.com"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="currentPassword">Senha Atual (para confirmar)</Label>
                <Input
                  id="currentPassword"
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </div>
              <Button onClick={handleUpdateEmail} disabled={loading}>
                {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Atualizar Email
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Alterar Senha</CardTitle>
              <CardDescription>Crie uma nova senha para sua conta</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="passwordCurrent">Senha Atual</Label>
                <Input
                  id="passwordCurrent"
                  type="password"
                  autoComplete="current-password"
                  value={passwordCurrent}
                  onChange={(e) => setPasswordCurrent(e.target.value)}
                  placeholder="••••••••"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="newPassword">Nova Senha</Label>
                <Input
                  id="newPassword"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="••••••••"
                  minLength={8}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirmPassword">Confirmar Nova Senha</Label>
                <Input
                  id="confirmPassword"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  minLength={8}
                />
              </div>
              <Button onClick={handleUpdatePassword} disabled={loading}>
                {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Alterar Senha
              </Button>
            </CardContent>
          </Card>

          <TwoFactorCard />

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><ShieldCheck className="h-5 w-5" /> Meus dados</CardTitle>
              <CardDescription>
                Baixe tudo o que o sistema guarda sobre você ou peça a exclusão da sua conta. A empresa tem o prazo da lei para responder.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-2 sm:flex-row">
              <Button variant="outline" onClick={handleDownloadMyData} disabled={privacyBusy}>
                {privacyBusy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}
                Baixar meus dados
              </Button>
              <Button variant="destructive" onClick={handleRequestDeletion} disabled={privacyBusy}>
                <Trash2 className="mr-2 h-4 w-4" /> Pedir exclusão da conta
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </AppLayout>
  );
}
