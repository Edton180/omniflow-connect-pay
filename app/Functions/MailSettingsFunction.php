<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Support\Audit;
use App\Support\MailSettings;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Mail;
use Throwable;

/**
 * mail-settings (Super Admin): e-mail de saída do sistema.
 *  {action: "get"}                         → configuração atual (sem a senha)
 *  {action: "save", settings: {...}}       → grava e passa a usar na hora
 *  {action: "test", to: "email"}           → envia um e-mail de teste com a configuração salva
 */
class MailSettingsFunction extends ServerFunction
{
    public function handle(Request $request, Viewer $viewer): array
    {
        $this->requireSuperAdmin($viewer);
        $action = (string) $request->input('action', 'get');

        if ($action === 'save') {
            $in = (array) $request->input('settings', []);
            if (filter_var($in['enabled'] ?? true, FILTER_VALIDATE_BOOLEAN)) {
                if (trim((string) ($in['host'] ?? '')) === '') {
                    $this->fail('Informe o servidor SMTP.');
                }
                $from = trim((string) ($in['from_address'] ?? '')) ?: trim((string) ($in['username'] ?? ''));
                if (! filter_var($from, FILTER_VALIDATE_EMAIL)) {
                    $this->fail('Informe um e-mail de remetente válido.');
                }
            }
            $saved = MailSettings::save($in);
            Audit::log('settings.mail_updated', ['host' => $saved['host'], 'enabled' => $saved['enabled']], 'system_settings', null, null, $viewer->id);

            return ['success' => true, 'settings' => $saved];
        }

        if ($action === 'test') {
            $to = trim((string) $request->input('to', ''));
            if (! filter_var($to, FILTER_VALIDATE_EMAIL)) {
                $this->fail('Informe o e-mail que vai receber o teste.');
            }
            if (! MailSettings::configured()) {
                $this->fail('Salve o servidor SMTP antes de testar.');
            }
            MailSettings::apply();
            try {
                Mail::raw(
                    "Este é um e-mail de teste do ".config('app.name').".\n\nSe você recebeu, a recuperação de senha e os avisos do sistema já podem ser enviados.",
                    fn ($m) => $m->to($to)->subject('Teste de e-mail - '.config('app.name')),
                );
            } catch (Throwable $e) {
                $this->fail('O servidor de e-mail recusou: '.self::friendly($e->getMessage()));
            }

            return ['success' => true, 'message' => "E-mail de teste enviado para {$to}. Confira a caixa de entrada e o spam."];
        }

        return ['success' => true, 'settings' => MailSettings::forScreen()];
    }

    private static function friendly(string $error): string
    {
        $e = mb_substr($error, 0, 300);

        return match (true) {
            str_contains($e, '535') || stripos($e, 'authentication') !== false => 'usuário ou senha incorretos. No Gmail use uma "senha de app".',
            stripos($e, 'Connection could not be established') !== false || stripos($e, 'timed out') !== false => 'não foi possível conectar ao servidor. Confira o servidor, a porta e se o provedor da VPS libera a porta (muitos bloqueiam a 25).',
            stripos($e, 'certificate') !== false || stripos($e, 'SSL') !== false => 'falha na criptografia. Use TLS na porta 587 ou SSL na porta 465.',
            default => $e,
        };
    }
}
