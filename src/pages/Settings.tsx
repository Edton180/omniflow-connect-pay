import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useVoltar } from "@/hooks/useVoltar";
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { ArrowLeft, Save, Edit, Copy, CreditCard, Sparkles, Zap, Globe, Check } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { db } from "@/lib/db";
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { MailSettingsTab } from '@/components/settings/MailSettingsTab';
import { WelcomeSettingsTab } from '@/components/settings/WelcomeSettingsTab';
import { useLanguage } from '@/hooks/useLanguage';
import { languages } from '@/i18n/languages';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Checkbox } from '@/components/ui/checkbox';

export default function Settings() {
  const navigate = useNavigate();
  const voltar = useVoltar("/dashboard");
  const { roles } = useAuth();
  const { t, language, setLanguage, availableLanguages } = useLanguage();
  const [loading, setLoading] = useState(false);
  const isSuperAdmin = roles.some(r => r.role === 'super_admin');
  const [settings, setSettings] = useState({
    maintenanceMode: false,
    maintenanceMessage: 'Estamos em manutenção. Voltamos em instantes.',
    allowSignups: true,
    requireEmailVerification: false,
    requireAdminTwoFactor: false,
    sessionTimeout: 0,
    trialDays: 7,
    graceDays: 0,
    renewalNoticeDays: 5,
    webhookUrl: '',
    serverIp: '',
    showSystemReset: true,
  });
  
  const [languageSettings, setLanguageSettings] = useState({
    defaultLanguage: 'pt-BR',
    autoDetect: true,
    availableLanguages: languages.map(l => l.code),
  });

  useEffect(() => {
    if (isSuperAdmin) {
      loadSettings();
      loadLanguageSettings();
    }
  }, [isSuperAdmin]);

  const loadSettings = async () => {
    try {
      // IP público e endereço dos webhooks vêm do próprio servidor
      const { data } = await db.functions.invoke('server-info');
      const webhookUrl = data?.webhook_base_url || `${window.location.origin}/api/webhooks`;
      const serverIp = data?.public_ip || (data ? 'Não identificado (o servidor não acessou a internet)' : '');

      const { data: sys } = await db.functions.invoke('system-settings', { body: { action: 'get' } });
      const v = sys?.settings || {};
      setSettings(prev => ({
        ...prev,
        webhookUrl,
        serverIp,
        maintenanceMode: !!v.maintenance_mode,
        maintenanceMessage: v.maintenance_message ?? prev.maintenanceMessage,
        allowSignups: v.allow_signups !== false,
        requireEmailVerification: !!v.require_email_verification,
        requireAdminTwoFactor: !!v.require_admin_two_factor,
        sessionTimeout: Number(v.session_timeout ?? 0),
        trialDays: Number(v.trial_days ?? 7),
        graceDays: Number(v.grace_days ?? 0),
        renewalNoticeDays: Number(v.renewal_notice_days ?? 5),
        showSystemReset: v.show_system_reset !== false,
      }));
    } catch (error) {
      console.error('Error loading settings:', error);
    }
  };

  const loadLanguageSettings = async () => {
    try {
      const { data, error } = await db
        .from('system_settings')
        .select('key, value')
        .in('key', ['default_language', 'auto_detect_language', 'available_languages']);

      if (error) throw error;

      if (data) {
        const settingsMap: Record<string, any> = {};
        data.forEach(item => {
          settingsMap[item.key] = item.value;
        });

        setLanguageSettings({
          defaultLanguage: settingsMap['default_language'] || 'pt-BR',
          autoDetect: settingsMap['auto_detect_language'] ?? true,
          availableLanguages: settingsMap['available_languages'] || languages.map(l => l.code),
        });
      }
    } catch (error) {
      console.error('Error loading language settings:', error);
    }
  };

  const saveSystem = async (values: Record<string, unknown>) => {
    const { data, error } = await db.functions.invoke('system-settings', { body: { action: 'save', settings: values } });
    if (error || !data?.success) throw new Error(error?.message || 'Erro ao salvar');
    return data.settings;
  };

  const handleSaveSettings = async () => {
    setLoading(true);
    try {
      await saveSystem({
        maintenance_mode: settings.maintenanceMode,
        maintenance_message: settings.maintenanceMessage,
        allow_signups: settings.allowSignups,
        require_email_verification: settings.requireEmailVerification,
        require_admin_two_factor: settings.requireAdminTwoFactor,
        session_timeout: settings.sessionTimeout,
        trial_days: settings.trialDays,
        grace_days: settings.graceDays,
        renewal_notice_days: settings.renewalNoticeDays,
      });
      toast.success(t('settings.saved'));
    } catch (error: any) {
      toast.error(error?.message || t('settings.saveError'));
    } finally {
      setLoading(false);
    }
  };

  const handleSaveLanguageSettings = async () => {
    setLoading(true);
    try {
      const updates = [
        { key: 'default_language', value: languageSettings.defaultLanguage },
        { key: 'auto_detect_language', value: languageSettings.autoDetect },
        { key: 'available_languages', value: languageSettings.availableLanguages },
      ];

      await saveSystem(Object.fromEntries(updates.map((u) => [u.key, u.value])));

      toast.success(t('settings.saved'));
    } catch (error) {
      console.error('Error saving language settings:', error);
      toast.error(t('settings.saveError'));
    } finally {
      setLoading(false);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success(t('common.copied'));
  };

  const toggleLanguageAvailability = (langCode: string) => {
    setLanguageSettings(prev => {
      const isAvailable = prev.availableLanguages.includes(langCode);
      if (isAvailable) {
        // Don't allow removing the last language or default language
        if (prev.availableLanguages.length === 1 || langCode === prev.defaultLanguage) {
          return prev;
        }
        return {
          ...prev,
          availableLanguages: prev.availableLanguages.filter(l => l !== langCode),
        };
      } else {
        return {
          ...prev,
          availableLanguages: [...prev.availableLanguages, langCode],
        };
      }
    });
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b bg-card sticky top-0 z-50">
        <div className="container mx-auto px-4 py-4">
          <Button variant="ghost" onClick={voltar}>
            <ArrowLeft className="mr-2 h-4 w-4" />
            {t('common.back')}
          </Button>
        </div>
      </header>

      <div className="container mx-auto px-4 py-8 max-w-4xl">
        <div className="mb-8">
          <h1 className="text-3xl font-bold mb-2">{t('settings.title')}</h1>
          <p className="text-muted-foreground">
            {t('settings.subtitle')}
          </p>
        </div>

        <Tabs defaultValue={(() => { const tab = new URLSearchParams(window.location.search).get("tab"); return tab && tab !== "integrations" ? tab : "general"; })()} className="space-y-6">
          <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1">
            <TabsTrigger value="general">{t('settings.general')}</TabsTrigger>
            <TabsTrigger value="auth">{t('settings.authentication')}</TabsTrigger>
            <TabsTrigger value="language">
              <Globe className="h-4 w-4 mr-2" />
              {t('settings.language')}
            </TabsTrigger>
            {isSuperAdmin && <TabsTrigger value="mail">E-mail (SMTP)</TabsTrigger>}
            {isSuperAdmin && <TabsTrigger value="welcome">Boas-vindas</TabsTrigger>}
          </TabsList>

          <TabsContent value="general" className="space-y-6">
            {isSuperAdmin && (
              <>
                <Card>
                  <CardHeader>
                    <CardTitle>Webhook URL</CardTitle>
                    <CardDescription>URL para receber notificações de eventos do sistema</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex gap-2">
                      <Input
                        value={settings.webhookUrl}
                        readOnly
                        className="flex-1"
                      />
                      <Button
                        variant="outline"
                        size="icon"
                        onClick={() => copyToClipboard(settings.webhookUrl)}
                      >
                        <Copy className="h-4 w-4" />
                      </Button>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Use esta URL para configurar webhooks nos gateways de pagamento e canais de comunicação
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>IP do Servidor</CardTitle>
                    <CardDescription>IP público para apontamento de domínio</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex gap-2">
                      <Input
                        value={settings.serverIp || 'Carregando...'}
                        readOnly
                        className="flex-1 font-mono"
                      />
                      <Button
                        variant="outline"
                        size="icon"
                        onClick={() => copyToClipboard(settings.serverIp)}
                        disabled={!/^[0-9a-f.:]+$/i.test(settings.serverIp)}
                      >
                        <Copy className="h-4 w-4" />
                      </Button>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Aponte seu domínio para este IP usando um registro A
                    </p>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Domínio e marca</CardTitle>
                    <CardDescription>Endereço do sistema, HTTPS, nome, logo e cores ficam em telas próprias</CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-2 sm:flex-row">
                    <Button variant="outline" className="flex-1" onClick={() => navigate('/admin/dominios')}>
                      <Globe className="mr-2 h-4 w-4" /> Domínios e SSL
                    </Button>
                    <Button variant="outline" className="flex-1" onClick={() => navigate('/branding')}>
                      <Sparkles className="mr-2 h-4 w-4" /> Marca branca
                    </Button>
                  </CardContent>
                </Card>

                {/* A antiga aba "Integrações" guardava chaves de gateway que o sistema não lia; as chaves valem em Pagamentos › Gateways */}
                <Card>
                  <CardHeader>
                    <CardTitle>Gateways de pagamento</CardTitle>
                    <CardDescription>Chaves de API e segredos de webhook (Asaas, Mercado Pago, Stripe e outros) ficam em Pagamentos › Gateways</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Button variant="outline" className="w-full" onClick={() => navigate('/payments')}>
                      <CreditCard className="mr-2 h-4 w-4" /> Abrir gateways de pagamento
                    </Button>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Landing Page</CardTitle>
                    <CardDescription>Edite a página inicial customizável do sistema</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Button
                      variant="outline"
                      onClick={() => navigate('/landing-page-editor')}
                      className="w-full"
                    >
                      <Edit className="mr-2 h-4 w-4" />
                      Editar Landing Page
                    </Button>
                  </CardContent>
                </Card>
              </>
            )}

            <Card>
              <CardHeader>
                <CardTitle>{t('settings.system')}</CardTitle>
                <CardDescription>{t('settings.systemDesc')}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label>{t('settings.maintenanceMode')}</Label>
                    <p className="text-sm text-muted-foreground">
                      {t('settings.maintenanceModeDesc')}
                    </p>
                  </div>
                  <Switch
                    checked={settings.maintenanceMode}
                    onCheckedChange={(checked) =>
                      setSettings({ ...settings, maintenanceMode: checked })
                    }
                  />
                </div>
                {settings.maintenanceMode && (
                  <div className="space-y-2">
                    <Label htmlFor="maintenanceMessage">Mensagem exibida durante a manutenção</Label>
                    <Input
                      id="maintenanceMessage"
                      value={settings.maintenanceMessage}
                      onChange={(e) => setSettings({ ...settings, maintenanceMessage: e.target.value })}
                    />
                    <p className="text-xs text-muted-foreground">Só o Super Admin continua usando o sistema. Mensagens dos canais e webhooks continuam chegando.</p>
                  </div>
                )}
                <div className="space-y-2">
                  <Label htmlFor="trialDays">Dias de teste para empresas novas</Label>
                  <Input
                    id="trialDays"
                    type="number"
                    min={1}
                    value={settings.trialDays}
                    onChange={(e) => setSettings({ ...settings, trialDays: Math.max(1, parseInt(e.target.value) || 7) })}
                  />
                  <p className="text-xs text-muted-foreground">Vale para o cadastro pelo site e para empresas criadas em período de teste sem data de vencimento.</p>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="renewalNoticeDays">Gerar a fatura de renovação (dias antes do vencimento)</Label>
                    <Input
                      id="renewalNoticeDays"
                      type="number"
                      min={0}
                      max={60}
                      value={settings.renewalNoticeDays}
                      onChange={(e) => setSettings({ ...settings, renewalNoticeDays: Math.min(60, Math.max(0, parseInt(e.target.value) || 0)) })}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="graceDays">Tolerância após o vencimento (dias)</Label>
                    <Input
                      id="graceDays"
                      type="number"
                      min={0}
                      max={60}
                      value={settings.graceDays}
                      onChange={(e) => setSettings({ ...settings, graceDays: Math.min(60, Math.max(0, parseInt(e.target.value) || 0)) })}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground sm:col-span-2">
                    Passada a tolerância sem pagamento, o administrador e os funcionários da empresa só veem a tela de pagamento.
                    Os canais continuam conectados e as mensagens continuam chegando.
                  </p>
                </div>
              </CardContent>
            </Card>

            {isSuperAdmin && (
              <Card className="border-destructive">
                <CardHeader>
                  <CardTitle className="text-destructive">{t('settings.dangerZone')}</CardTitle>
                  <CardDescription>{t('settings.dangerZoneDesc')}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="space-y-0.5">
                        <Label>Visibilidade do Reset de Sistema</Label>
                        <p className="text-sm text-muted-foreground">
                          Controla se a página de reset do sistema estará visível para outros Super Admins
                        </p>
                      </div>
                      <Switch
                        checked={settings.showSystemReset !== false}
                        onCheckedChange={async (checked) => {
                          try {
                            await saveSystem({ show_system_reset: checked });
                            setSettings({ ...settings, showSystemReset: checked });
                            toast.success(checked ? 'Reset visível' : 'Reset oculto');
                          } catch {
                            toast.error('Erro ao salvar configuração');
                          }
                        }}
                      />
                    </div>
                  </div>
                  
                  <div className="space-y-2">
                    <Label>{t('settings.systemReset')}</Label>
                    <p className="text-sm text-muted-foreground mb-2">
                      {t('settings.systemResetDesc')}
                    </p>
                    <Button
                      variant="destructive"
                      onClick={() => navigate('/system-reset')}
                      className="w-full"
                    >
                      🔧 {t('settings.systemReset')}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}

            <Button onClick={handleSaveSettings} disabled={loading} className="w-full">
              <Save className="mr-2 h-4 w-4" />
              {loading ? t('common.loading') : t('common.save')}
            </Button>
          </TabsContent>

          <TabsContent value="auth" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>{t('settings.authentication')}</CardTitle>
                <CardDescription>Configurações de acesso e segurança</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label>{t('settings.allowSignups')}</Label>
                    <p className="text-sm text-muted-foreground">
                      {t('settings.allowSignupsDesc')}
                    </p>
                  </div>
                  <Switch
                    checked={settings.allowSignups}
                    onCheckedChange={(checked) =>
                      setSettings({ ...settings, allowSignups: checked })
                    }
                  />
                </div>
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label>{t('settings.emailVerification')}</Label>
                    <p className="text-sm text-muted-foreground">
                      {t('settings.emailVerificationDesc')}
                    </p>
                  </div>
                  <Switch
                    checked={settings.requireEmailVerification}
                    onCheckedChange={(checked) =>
                      setSettings({ ...settings, requireEmailVerification: checked })
                    }
                  />
                </div>
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label>Obrigar verificação em duas etapas para administradores</Label>
                    <p className="text-sm text-muted-foreground">
                      Super admins e administradores de empresa só usam o sistema depois de ligar o código do aplicativo autenticador.
                    </p>
                  </div>
                  <Switch
                    checked={settings.requireAdminTwoFactor}
                    onCheckedChange={(checked) =>
                      setSettings({ ...settings, requireAdminTwoFactor: checked })
                    }
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="sessionTimeout">{t('settings.sessionTimeout')}</Label>
                  <Input
                    id="sessionTimeout"
                    type="number"
                    min={0}
                    value={settings.sessionTimeout}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        sessionTimeout: Math.max(0, parseInt(e.target.value) || 0),
                      })
                    }
                  />
                  <p className="text-xs text-muted-foreground">Minutos sem uso até pedir login de novo. 0 mantém o login lembrado no aparelho. Vale para os próximos logins.</p>
                </div>
              </CardContent>
            </Card>

            <Button onClick={handleSaveSettings} disabled={loading} className="w-full">
              <Save className="mr-2 h-4 w-4" />
              {loading ? t('common.loading') : t('common.save')}
            </Button>
          </TabsContent>

          <TabsContent value="language" className="space-y-6">
            {/* Current User Language */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Globe className="h-5 w-5" />
                  {t('settings.language')}
                </CardTitle>
                <CardDescription>
                  Seu idioma atual
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2">
                  <Label>Idioma do Sistema</Label>
                  <Select
                    value={language.code}
                    onValueChange={(value) => {
                      const lang = availableLanguages.find(l => l.code === value);
                      if (lang) setLanguage(lang);
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {availableLanguages.map((lang) => (
                        <SelectItem key={lang.code} value={lang.code}>
                          <div className="flex items-center gap-2">
                            <span>{lang.flagEmoji}</span>
                            <span>{lang.nativeName}</span>
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    Escolha o idioma que deseja usar na interface
                  </p>
                </div>
              </CardContent>
            </Card>

            {/* Super Admin Language Settings */}
            {isSuperAdmin && (
              <>
                <Card>
                  <CardHeader>
                    <CardTitle>{t('settings.languageSettings')}</CardTitle>
                    <CardDescription>{t('settings.languageSubtitle')}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <div className="space-y-2">
                      <Label>{t('settings.defaultLanguage')}</Label>
                      <Select
                        value={languageSettings.defaultLanguage}
                        onValueChange={(value) => 
                          setLanguageSettings({ ...languageSettings, defaultLanguage: value })
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {languages.filter(l => languageSettings.availableLanguages.includes(l.code)).map((lang) => (
                            <SelectItem key={lang.code} value={lang.code}>
                              <div className="flex items-center gap-2">
                                <span>{lang.flagEmoji}</span>
                                <span>{lang.nativeName}</span>
                              </div>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground">
                        {t('settings.defaultLanguageDesc')}
                      </p>
                    </div>

                    <div className="flex items-center justify-between">
                      <div className="space-y-0.5">
                        <Label>{t('settings.autoDetect')}</Label>
                        <p className="text-sm text-muted-foreground">
                          {t('settings.autoDetectDesc')}
                        </p>
                      </div>
                      <Switch
                        checked={languageSettings.autoDetect}
                        onCheckedChange={(checked) =>
                          setLanguageSettings({ ...languageSettings, autoDetect: checked })
                        }
                      />
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>{t('settings.availableLanguages')}</CardTitle>
                    <CardDescription>{t('settings.availableLanguagesDesc')}</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <ScrollArea className="h-[400px] pr-4">
                      <div className="grid gap-2">
                        {languages.map((lang) => {
                          const isAvailable = languageSettings.availableLanguages.includes(lang.code);
                          const isDefault = languageSettings.defaultLanguage === lang.code;
                          return (
                            <div
                              key={lang.code}
                              className={`flex items-center gap-3 p-3 rounded-lg border transition-colors ${
                                isAvailable ? 'bg-primary/5 border-primary/30' : 'bg-muted/50'
                              }`}
                            >
                              <Checkbox
                                id={lang.code}
                                checked={isAvailable}
                                onCheckedChange={() => toggleLanguageAvailability(lang.code)}
                                disabled={isDefault}
                              />
                              <span className="text-2xl">{lang.flagEmoji}</span>
                              <div className="flex-1 min-w-0">
                                <p className="font-medium">{lang.nativeName}</p>
                                <p className="text-xs text-muted-foreground">{lang.name}</p>
                              </div>
                              {isDefault && (
                                <Badge variant="secondary">Padrão</Badge>
                              )}
                              {isAvailable && (
                                <Check className="h-4 w-4 text-primary" />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </ScrollArea>
                  </CardContent>
                </Card>

                <Button onClick={handleSaveLanguageSettings} disabled={loading} className="w-full">
                  <Save className="mr-2 h-4 w-4" />
                  {loading ? t('common.loading') : t('common.save')}
                </Button>
              </>
            )}
          </TabsContent>

          {isSuperAdmin && (
            <TabsContent value="mail">
              <MailSettingsTab />
            </TabsContent>
          )}

          {isSuperAdmin && (
            <TabsContent value="welcome">
              <WelcomeSettingsTab />
            </TabsContent>
          )}

        </Tabs>
      </div>
    </div>
  );
}