<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Onboarding;

use App\Data\Store;
use App\Services\Channels\ChannelManager;
use App\Support\MailSettings;
use App\Support\Settings;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Throwable;

/**
 * Boas-vindas da empresa nova (Super admin › Empresas): manda as credenciais de acesso pelo
 * WhatsApp do super admin (API WhatsApp BOB) e pelo e-mail do sistema.
 *
 * O número que envia é o de um canal do super admin, escolhido em Configurações do sistema
 * ("welcome_channel_id") ou, quando não há escolha, o primeiro canal conectado dele - sempre
 * preferindo a API WhatsApp BOB. Nada disso interrompe o cadastro: uma falha só vai para o log.
 */
class WelcomeMessage
{
    /** Texto padrão do WhatsApp quando nada foi escrito na tela. */
    public const WHATSAPP_TEXT = "Olá, {nome}! 👋\n\nA conta da *{empresa}* no {sistema} está pronta.\n\n*Acesso:* {link}\n*E-mail:* {email}\n*Senha:* {senha}\n\nTroque a senha no primeiro acesso. Qualquer dúvida, responda esta mensagem.";

    public const EMAIL_SUBJECT = 'Bem-vindo ao {sistema} - acesso da {empresa}';

    public const EMAIL_TEXT = "Olá, {nome}!\n\nA conta da {empresa} no {sistema} está pronta.\n\nAcesso: {link}\nE-mail: {email}\nSenha: {senha}\n{vencimento}\n\nPor segurança, troque a senha no primeiro acesso.\n\nEquipe {sistema}";

    /**
     * @param  array  $tenant  linha da empresa criada
     * @param  string|null  $password  senha provisória; sem ela, as mensagens não citam senha
     * @return array{whatsapp: bool, email: bool, errors: array<string>}
     */
    public function send(array $tenant, string $adminName, string $adminEmail, ?string $password = null): array
    {
        $out = ['whatsapp' => false, 'email' => false, 'errors' => []];
        if (! Settings::get('welcome_enabled')) {
            return $out;
        }
        $vars = $this->vars($tenant, $adminName, $adminEmail, $password);

        try {
            $out['whatsapp'] = $this->sendWhatsapp($tenant, $vars);
        } catch (Throwable $e) {
            $out['errors'][] = 'WhatsApp: '.$e->getMessage();
            Log::warning('Boas-vindas por WhatsApp não enviadas', ['tenant_id' => $tenant['id'] ?? null, 'error' => $e->getMessage()]);
        }

        try {
            $out['email'] = $this->sendEmail($adminEmail, $vars);
        } catch (Throwable $e) {
            $out['errors'][] = 'E-mail: '.$e->getMessage();
            Log::warning('Boas-vindas por e-mail não enviadas', ['tenant_id' => $tenant['id'] ?? null, 'error' => $e->getMessage()]);
        }

        return $out;
    }

    /** Tipos de canal que enviam WhatsApp, na ordem de preferência (API WhatsApp BOB primeiro). */
    public const WHATSAPP_TYPES = ['whatsapp_bob', 'evolution_go', 'waba', 'whatsapp', 'zapi', 'twilio'];

    /**
     * Canal do super admin que envia as boas-vindas (preferindo a API WhatsApp BOB). Só vale canal de
     * WhatsApp da empresa do super admin: um canal escolhido de outra empresa ou de outro tipo é ignorado.
     */
    public function channel(): ?array
    {
        $tenantId = self::superAdminTenantId();
        if (! $tenantId) {
            return null;
        }
        $db = Store::system();
        $usable = fn (?array $c) => $c
            && ($c['tenant_id'] ?? null) === $tenantId
            && in_array($c['type'] ?? null, self::WHATSAPP_TYPES, true)
            && ChannelManager::supports($c['type']);

        $chosen = (string) Settings::get('welcome_channel_id');
        if ($chosen !== '') {
            $channel = $db->find('channels', $chosen);
            if ($usable($channel)) {
                return $channel;
            }
        }
        $types = "'".implode("', '", self::WHATSAPP_TYPES)."'";
        $rows = DB::table('channels')
            ->where('tenant_id', $tenantId)
            ->whereIn('type', self::WHATSAPP_TYPES)
            ->orderByRaw("FIELD(type, {$types})")
            ->orderByRaw("CASE WHEN status = 'connected' THEN 0 ELSE 1 END")
            ->pluck('id');
        foreach ($rows as $id) {
            $channel = $db->find('channels', (string) $id);
            if ($usable($channel)) {
                return $channel;
            }
        }

        return null;
    }

    /** Empresa do super admin (a "master"), dona do número que envia. */
    public static function superAdminTenantId(): ?string
    {
        $id = DB::table('user_roles')->where('role', 'super_admin')->whereNotNull('tenant_id')->value('tenant_id')
            ?: DB::table('tenants')->where('slug', 'master-admin')->value('id');

        return $id ? (string) $id : null;
    }

    /** Valores que substituem as marcas {…} nos textos. */
    public function vars(array $tenant, string $adminName, string $adminEmail, ?string $password = null): array
    {
        $expiry = $tenant['expiry_date'] ?? null;
        $expiryText = '';
        if ($expiry) {
            try {
                $expiryText = 'Válido até: '.Carbon::parse((string) $expiry)->format('d/m/Y');
            } catch (Throwable) {
                $expiryText = '';
            }
        }

        return [
            '{sistema}' => (string) (config('app.name') ?: 'OmniFlow'),
            '{empresa}' => (string) ($tenant['name'] ?? ''),
            '{nome}' => $adminName,
            '{email}' => $adminEmail,
            '{senha}' => $password !== null && $password !== '' ? $password : '(a senha que você já usa nesta conta)',
            '{link}' => rtrim((string) (config('app.url') ?: ''), '/').'/login',
            '{vencimento}' => $expiryText,
        ];
    }

    /** Só os dígitos; número brasileiro digitado sem o país (10 ou 11 dígitos) ganha o 55. */
    public static function phone(string $raw): string
    {
        $digits = preg_replace('/\D/', '', $raw) ?? '';

        return strlen($digits) === 10 || strlen($digits) === 11 ? '55'.$digits : $digits;
    }

    public function render(string $template, array $vars): string
    {
        return trim(strtr($template, $vars));
    }

    private function sendWhatsapp(array $tenant, array $vars): bool
    {
        $phone = self::phone((string) ($tenant['whatsapp'] ?? ''));
        if ($phone === '') {
            return false;
        }
        $channel = $this->channel();
        if (! $channel) {
            return false;
        }
        $text = $this->render((string) (Settings::get('welcome_whatsapp_text') ?: self::WHATSAPP_TEXT), $vars);
        if ($text === '') {
            return false;
        }
        app(ChannelManager::class)->driver((string) $channel['type'])->sendText(
            $channel,
            ['phone' => $phone, 'name' => $vars['{nome}'] ?? null],
            $text,
        );

        return true;
    }

    private function sendEmail(string $to, array $vars): bool
    {
        if (! filter_var($to, FILTER_VALIDATE_EMAIL) || ! MailSettings::configured()) {
            return false;
        }
        $subject = $this->render((string) (Settings::get('welcome_email_subject') ?: self::EMAIL_SUBJECT), $vars);
        $body = $this->render((string) (Settings::get('welcome_email_text') ?: self::EMAIL_TEXT), $vars);
        if ($body === '') {
            return false;
        }
        MailSettings::apply();
        $from = (string) config('mail.from.address');
        Mail::raw($body, function ($m) use ($to, $subject, $from) {
            $m->to($to)->subject($subject !== '' ? $subject : 'Bem-vindo');
            if ($from === '') {
                // Sem remetente configurado o envio nem sai: usa o domínio do próprio sistema
                $host = parse_url((string) config('app.url'), PHP_URL_HOST) ?: 'localhost';
                $m->from('nao-responda@'.$host, (string) (config('app.name') ?: 'OmniFlow'));
            }
        });

        return true;
    }
}
