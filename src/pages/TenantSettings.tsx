import { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Loader2, Save, Bot, ArrowRight, Palette } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import { db } from "@/lib/db";
import { toast } from 'sonner';
import { UserManagement } from '@/components/admin/UserManagement';
import { CloseReasonsEditor } from '@/components/settings/CloseReasonsEditor';
import { HolidaysEditor } from '@/components/settings/HolidaysEditor';
import { AccessProfilesEditor } from '@/components/settings/AccessProfilesEditor';
import { PlatformTeamEditor } from '@/components/settings/PlatformTeamEditor';
import { CompanyBrandCard } from '@/components/settings/CompanyBrandCard';
import { BRANDING_CHANGED } from '@/hooks/useBranding';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AppLayout } from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import { EvaluationSettingsTab } from '@/components/settings/EvaluationSettingsTab';
import { FiscalConfigTab } from '@/components/settings/FiscalConfigTab';
import { TenantPaymentConnections } from '@/components/settings/TenantPaymentConnections';
import { Switch } from '@/components/ui/switch';
import { Link, Navigate, useSearchParams } from 'react-router-dom';

// Faturas ficam só no menu Faturas (/tenant/invoices); ?tab=invoices leva para lá.
const ALLOWED_TABS = ['company', 'users', 'evaluations', 'fiscal', 'payments'] as const;
type TenantSettingsTab = (typeof ALLOWED_TABS)[number];

const isValidTab = (tab: string | null): tab is TenantSettingsTab => {
  return !!tab && ALLOWED_TABS.includes(tab as TenantSettingsTab);
};

export default function TenantSettings() {
  const { user, roles, loading: authLoading, effectiveTenantId, isSuperAdmin } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabFromQuery = searchParams.get('tab');
  const initialTab: TenantSettingsTab = isValidTab(tabFromQuery) ? tabFromQuery : 'company';
  const [activeTab, setActiveTab] = useState<TenantSettingsTab>(initialTab);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [tenant, setTenant] = useState<any>(null);
  const [formData, setFormData] = useState({
    name: '',
    logo_url: '',
    primary_color: '#8B5CF6',
    secondary_color: '#3B82F6',
    cnpj_cpf: '',
    address: '',
    city: '',
    state: '',
    zip_code: '',
    allow_agent_signature: true,
    force_agent_signature: false,
    ticket_visibility: 'all',
    require_close_reason: false,
    hide_contact_data: false,
    wallet_mode: 'single',
    wallet_auto: 'none',
    wallet_months: 0,
    wallet_restrict: false,
    send_delay_seconds: 0,
    send_delay_group: false,
    auto_transcribe: false,
    reopen_grace_minutes: null as number | null,
  });

  useEffect(() => {
    fetchTenant();
  }, [user, authLoading, effectiveTenantId]);

  useEffect(() => {
    const tabFromUrl = searchParams.get('tab');
    const normalizedTab: TenantSettingsTab = isValidTab(tabFromUrl) ? tabFromUrl : 'company';

    if (normalizedTab !== activeTab) {
      setActiveTab(normalizedTab);
    }
  }, [searchParams, activeTab]);

  const fetchTenant = async () => {
    if (!user || authLoading) return;

    setLoading(true);
    try {
      const tid = effectiveTenantId;

      if (!tid) {
        // Still loading or no tenant - don't show error yet
        setLoading(false);
        return;
      }

      const { data, error } = await db
        .from('tenants')
        .select('*')
        .eq('id', tid)
        .maybeSingle();

      if (error) throw error;
      if (!data) { setTenant(null); return; }

      setTenant(data);
      setFormData({
        name: data.name,
        logo_url: data.logo_url || '',
        primary_color: data.primary_color,
        secondary_color: data.secondary_color,
        cnpj_cpf: data.cnpj_cpf || '',
        address: data.address || '',
        city: data.city || '',
        state: data.state || '',
        zip_code: data.zip_code || '',
        allow_agent_signature: data.allow_agent_signature ?? true,
        force_agent_signature: data.force_agent_signature ?? false,
        ticket_visibility: data.ticket_visibility || 'all',
        require_close_reason: data.require_close_reason ?? false,
        hide_contact_data: data.hide_contact_data ?? false,
        wallet_mode: data.wallet_mode || 'single',
        wallet_auto: data.wallet_auto || 'none',
        wallet_months: data.wallet_months ?? 0,
        wallet_restrict: data.wallet_restrict ?? false,
        send_delay_seconds: data.send_delay_seconds ?? 0,
        send_delay_group: data.send_delay_group ?? false,
        auto_transcribe: data.auto_transcribe ?? false,
        reopen_grace_minutes: data.reopen_grace_minutes ?? null,
      });
    } catch (error: any) {
      toast.error('Erro ao carregar dados da empresa: ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenant) return;

    setSaving(true);
    try {
      const { error } = await db
        .from('tenants')
        .update({
          name: formData.name,
          cnpj_cpf: formData.cnpj_cpf || null,
          address: formData.address || null,
          city: formData.city || null,
          state: formData.state || null,
          zip_code: formData.zip_code || null,
          allow_agent_signature: formData.allow_agent_signature,
          force_agent_signature: formData.force_agent_signature,
          ticket_visibility: formData.ticket_visibility,
          require_close_reason: formData.require_close_reason,
          hide_contact_data: formData.hide_contact_data,
          wallet_mode: formData.wallet_mode,
          wallet_auto: formData.wallet_auto,
          wallet_months: formData.wallet_months,
          wallet_restrict: formData.wallet_restrict,
          send_delay_seconds: formData.send_delay_seconds,
          send_delay_group: formData.send_delay_group,
          auto_transcribe: formData.auto_transcribe,
          reopen_grace_minutes: formData.reopen_grace_minutes,
        })
        .eq('id', tenant.id);

      if (error) throw error;

      toast.success('Configurações atualizadas com sucesso!');
      window.dispatchEvent(new Event(BRANDING_CHANGED));
      fetchTenant();
    } catch (error: any) {
      toast.error('Erro ao salvar: ' + error.message);
    } finally {
      setSaving(false);
    }
  };

  if (searchParams.get('tab') === 'invoices') {
    return <Navigate to="/tenant/invoices" replace />;
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!tenant) {
    return (
      <AppLayout>
        <div className="p-8 max-w-xl">
          <Card>
            <CardHeader>
              <CardTitle>Nenhuma empresa selecionada</CardTitle>
              <CardDescription>
                {isSuperAdmin
                  ? 'Escolha a empresa no seletor do topo da tela (ou crie uma em Empresas) para abrir as configurações dela.'
                  : 'Seu usuário não está ligado a nenhuma empresa ativa. Peça ao administrador para conferir o seu acesso.'}
              </CardDescription>
            </CardHeader>
            {isSuperAdmin && (
              <CardContent>
                <Button asChild><Link to="/admin/tenants">Ir para Empresas</Link></Button>
              </CardContent>
            )}
          </Card>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="p-8">
        <div className="mb-8">
          <h1 className="text-3xl font-bold mb-2">Configurações da Empresa</h1>
          <p className="text-muted-foreground">Gerencie as configurações e usuários da sua empresa</p>
        </div>

        <Tabs value={activeTab} onValueChange={(value) => {
          if (!isValidTab(value)) return;

          setActiveTab(value);
          const next = new URLSearchParams(searchParams);

          if (value === 'company') {
            next.delete('tab');
          } else {
            next.set('tab', value);
          }

          setSearchParams(next, { replace: true });
        }} className="space-y-6">
          <TabsList className="flex-wrap">
            <TabsTrigger value="company">Empresa</TabsTrigger>
            <TabsTrigger value="users">Usuários</TabsTrigger>
            <TabsTrigger value="evaluations">Avaliações</TabsTrigger>
            <TabsTrigger value="fiscal">Fiscal</TabsTrigger>
            <TabsTrigger value="payments">Pagamentos PDV</TabsTrigger>
          </TabsList>

          <TabsContent value="company">
            <Card>
              <CardHeader>
                <CardTitle>Informações da Empresa</CardTitle>
                <CardDescription>Atualize as informações básicas da sua empresa</CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSubmit} className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="name">Nome da Empresa *</Label>
                      <Input
                        id="name"
                        value={formData.name}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                        required
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="cnpj_cpf">CNPJ / CPF *</Label>
                      <Input
                        id="cnpj_cpf"
                        value={formData.cnpj_cpf}
                        onChange={(e) => setFormData({ ...formData, cnpj_cpf: e.target.value })}
                        placeholder="00.000.000/0000-00"
                        required
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="address">Endereço Completo *</Label>
                    <Input
                      id="address"
                      value={formData.address}
                      onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                      placeholder="Rua, número, complemento"
                      required
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="city">Cidade *</Label>
                      <Input
                        id="city"
                        value={formData.city}
                        onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                        required
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="state">Estado *</Label>
                      <Input
                        id="state"
                        value={formData.state}
                        onChange={(e) => setFormData({ ...formData, state: e.target.value })}
                        placeholder="UF"
                        maxLength={2}
                        required
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="zip_code">CEP *</Label>
                      <Input
                        id="zip_code"
                        value={formData.zip_code}
                        onChange={(e) => setFormData({ ...formData, zip_code: e.target.value })}
                        placeholder="00000-000"
                        required
                      />
                    </div>
                  </div>

                  <CompanyBrandCard tenantId={tenant.id} slug={tenant.slug ?? null} name={formData.name} logoUrl={formData.logo_url}
                    fiscalLogoUrl={tenant.fiscal_logo_url ?? ''} onChange={(patch) => {
                      if (patch.logo_url !== undefined) setFormData((f) => ({ ...f, logo_url: patch.logo_url ?? '' }));
                      setTenant((t: any) => ({ ...t, ...patch }));
                    }} />

                  {/* Cores, domínio, fonte e tela de login geral ficam em Marca Branca (Super Admin e revenda) */}
                  {isSuperAdmin && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4">
                    <div className="flex items-center gap-3">
                      <Palette className="h-5 w-5 text-primary" />
                      <div>
                        <p className="font-medium">Cores, domínio e login geral</p>
                        <p className="text-sm text-muted-foreground">Ficam em Marca Branca, com a fonte e o favicon.</p>
                      </div>
                    </div>
                    <Button type="button" variant="outline" asChild>
                      <Link to="/branding">Abrir Marca Branca <ArrowRight className="ml-2 h-4 w-4" /></Link>
                    </Button>
                  </div>
                  )}

                  <div className="border-t pt-6">
                    <h3 className="text-lg font-semibold mb-4">Configurações de Atendimento</h3>
                    <div className="space-y-4">
                      <div className="flex items-center justify-between space-x-2">
                        <div className="space-y-0.5">
                          <Label htmlFor="allow_agent_signature" className="text-base">
                            Permitir assinatura do agente
                          </Label>
                          <p className="text-sm text-muted-foreground">
                            Permite que agentes adicionem suas assinaturas automaticamente nas mensagens
                          </p>
                        </div>
                        <Switch
                          id="allow_agent_signature"
                          checked={formData.allow_agent_signature}
                          onCheckedChange={(checked) =>
                            setFormData({ ...formData, allow_agent_signature: checked })
                          }
                        />
                      </div>

                      {formData.allow_agent_signature && (
                        <div className="flex items-center justify-between space-x-2 pl-4 border-l-2 border-muted">
                          <div className="space-y-0.5">
                            <Label htmlFor="force_agent_signature" className="text-base">
                              Forçar assinatura sempre ativa
                            </Label>
                            <p className="text-sm text-muted-foreground">
                              Quando ativado, agentes não podem desativar a assinatura - ela sempre será incluída
                            </p>
                          </div>
                          <Switch
                            id="force_agent_signature"
                            checked={formData.force_agent_signature}
                            onCheckedChange={(checked) =>
                              setFormData({ ...formData, force_agent_signature: checked })
                            }
                          />
                        </div>
                      )}

                      <div className="space-y-2">
                        <Label className="text-base">Quem vê os atendimentos</Label>
                        <Select value={formData.ticket_visibility} onValueChange={(v) => setFormData({ ...formData, ticket_visibility: v })}>
                          <SelectTrigger aria-label="Quem vê os atendimentos" className="max-w-md"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">Todos veem todos os atendimentos</SelectItem>
                            <SelectItem value="queues">Atendente vê os seus, os das filas dele e os sem fila</SelectItem>
                            <SelectItem value="own">Atendente vê só os seus e os que esperam nas filas dele</SelectItem>
                          </SelectContent>
                        </Select>
                        <p className="text-sm text-muted-foreground">
                          Vale na lista, no link, nas notificações e nas mensagens, e é conferido no servidor. Administrador e supervisor sempre veem todos. As conexões de cada pessoa ficam em Usuários.
                        </p>
                      </div>

                      <div className="flex items-center justify-between space-x-2">
                        <div className="space-y-0.5">
                          <Label htmlFor="require_close_reason" className="text-base">Exigir motivo ao resolver</Label>
                          <p className="text-sm text-muted-foreground">O atendente só encerra depois de escolher ou escrever o motivo.</p>
                        </div>
                        <Switch id="require_close_reason" checked={formData.require_close_reason}
                          onCheckedChange={(checked) => setFormData({ ...formData, require_close_reason: checked })} />
                      </div>

                      <CloseReasonsEditor tenantId={tenant?.id} />

                      <div className="flex items-center justify-between space-x-2">
                        <div className="space-y-0.5">
                          <Label htmlFor="hide_contact_data" className="text-base">Esconder telefone e e-mail dos atendentes (LGPD)</Label>
                          <p className="text-sm text-muted-foreground">Atendentes veem só os 4 últimos números e a primeira letra do e-mail, e não conseguem trocá-los. Administradores continuam vendo tudo. Conferido no servidor.</p>
                        </div>
                        <Switch id="hide_contact_data" checked={formData.hide_contact_data}
                          onCheckedChange={(checked) => setFormData({ ...formData, hide_contact_data: checked })} />
                      </div>

                      <div className="space-y-4 rounded-lg border p-4" data-testid="wallet-settings">
                        <div>
                          <p className="text-base font-medium">Carteira de clientes</p>
                          <p className="text-sm text-muted-foreground">O dono do contato recebe primeiro os atendimentos novos dele, quando está online na fila. O dono também pode ser escolhido à mão no painel do contato, na conversa.</p>
                        </div>
                        <div className="grid gap-4 sm:grid-cols-3">
                          <div className="space-y-2">
                            <Label htmlFor="wallet_mode">Tipo de carteira</Label>
                            <select id="wallet_mode" className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                              value={formData.wallet_mode} onChange={(e) => setFormData({ ...formData, wallet_mode: e.target.value })}>
                              <option value="single">Única (um dono por contato)</option>
                              <option value="multiple">Múltipla (um dono por fila)</option>
                            </select>
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="wallet_auto">Carteirização automática</Label>
                            <select id="wallet_auto" className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                              value={formData.wallet_auto} onChange={(e) => setFormData({ ...formData, wallet_auto: e.target.value })}>
                              <option value="none">Desligada (só à mão)</option>
                              <option value="first_ticket">Quem assumir o atendimento</option>
                              <option value="won">Quem ganhar o negócio no CRM</option>
                            </select>
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="wallet_months">Prazo da carteira</Label>
                            <select id="wallet_months" className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                              value={formData.wallet_months} onChange={(e) => setFormData({ ...formData, wallet_months: parseInt(e.target.value) })}>
                              {Array.from({ length: 13 }, (_, m) => <option key={m} value={m}>{m ? `${m} ${m > 1 ? "meses" : "mês"}` : "Sem prazo"}</option>)}
                            </select>
                          </div>
                        </div>
                        <p className="text-sm text-muted-foreground">
                          Única: bom para pré-venda, o contato é de um vendedor só. Múltipla: bom para pós-venda, cada fila (vendas, suporte, financeiro) tem o seu dono. A carteirização automática só preenche carteira vazia ou vencida; no fim do prazo, o contato volta a ficar sem dono.
                        </p>
                        <div className="flex items-center justify-between space-x-2">
                          <div className="space-y-0.5">
                            <Label htmlFor="wallet_restrict" className="text-base">Atendente só vê os contatos da carteira dele</Label>
                            <p className="text-sm text-muted-foreground">Contatos de outro dono somem da lista para o atendente. Ele continua vendo os sem dono, os dos atendimentos dele e os que esperam na fila. Administrador e supervisor veem todos. Conferido no servidor.</p>
                          </div>
                          <Switch id="wallet_restrict" checked={formData.wallet_restrict}
                            onCheckedChange={(checked) => setFormData({ ...formData, wallet_restrict: checked })} />
                        </div>
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="send_delay_seconds" className="text-base">Tempo de segurança no envio</Label>
                        <select id="send_delay_seconds" className="flex h-10 max-w-[12rem] rounded-md border border-input bg-background px-3 text-sm"
                          value={formData.send_delay_seconds}
                          onChange={(e) => setFormData({ ...formData, send_delay_seconds: parseInt(e.target.value) })}>
                          {[0, 5, 10, 15, 20, 30, 60].map((s) => <option key={s} value={s}>{s ? `${s} segundos` : "Desligado"}</option>)}
                        </select>
                        <p className="text-sm text-muted-foreground">A mensagem do atendente espera esse tempo antes de sair. Dá para cancelar o envio pela própria conversa enquanto o contador corre.</p>
                      </div>

                      <div className="flex items-center justify-between space-x-2">
                        <div className="space-y-0.5">
                          <Label htmlFor="send_delay_group" className="text-base">Juntar mensagens seguidas</Label>
                          <p className="text-sm text-muted-foreground">Textos enviados dentro do tempo de segurança saem juntos, numa mensagem só. Arquivos e respostas citadas saem separados.</p>
                        </div>
                        <Switch id="send_delay_group" checked={formData.send_delay_group} disabled={!formData.send_delay_seconds}
                          onCheckedChange={(checked) => setFormData({ ...formData, send_delay_group: checked })} />
                      </div>

                      <div className="flex items-center justify-between space-x-2">
                        <div className="space-y-0.5">
                          <Label htmlFor="auto_transcribe" className="text-base">Transcrever áudios recebidos</Label>
                          <p className="text-sm text-muted-foreground">O texto de cada áudio do cliente aparece embaixo dele. Usa a chave da OpenAI ou da Groq cadastrada em IA (o custo é cobrado por elas). Desligado, cada áudio tem o botão "Transcrever".</p>
                        </div>
                        <Switch id="auto_transcribe" checked={formData.auto_transcribe}
                          onCheckedChange={(checked) => setFormData({ ...formData, auto_transcribe: checked })} />
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="reopen_grace_minutes" className="text-base">Carência pós-atendimento (minutos)</Label>
                        <Input id="reopen_grace_minutes" type="number" min="1" className="max-w-[12rem]" placeholder="Desligada"
                          value={formData.reopen_grace_minutes ?? ""}
                          onChange={(e) => setFormData({ ...formData, reopen_grace_minutes: e.target.value ? parseInt(e.target.value) : null })} />
                        <p className="text-sm text-muted-foreground">
                          Se o cliente voltar a escrever até esse tempo depois do encerramento, o mesmo atendimento reabre com quem atendeu, sem passar de novo pelo robô e pela fila. Não vale para o chat do site nem para grupos.
                        </p>
                      </div>

                      <HolidaysEditor tenantId={tenant?.id} />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <Button type="submit" disabled={saving}>
                      {saving ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Salvando...
                        </>
                      ) : (
                        <>
                          <Save className="mr-2 h-4 w-4" />
                          Salvar Alterações
                        </>
                      )}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="users" className="space-y-6">
            <Card>
              <CardContent className="pt-6">
                <AccessProfilesEditor tenantId={tenant?.id} />
              </CardContent>
            </Card>
            {isSuperAdmin && <PlatformTeamEditor tenantId={tenant?.id} />}
            <UserManagement />
          </TabsContent>

          <TabsContent value="evaluations">
            {tenant && <EvaluationSettingsTab tenantId={tenant.id} />}
          </TabsContent>

          <TabsContent value="fiscal">
            <FiscalConfigTab />
          </TabsContent>

          <TabsContent value="payments">
            <TenantPaymentConnections />
          </TabsContent>
        </Tabs>
      </div>
    </AppLayout>
  );
}
