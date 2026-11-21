<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Payments;

use App\Data\Store;
use App\Services\Outbound\OutboundService;
use App\Services\WhatsappBob\WhatsappBobService;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * Cobranças que a empresa faz aos seus próprios clientes, pelos gateways que ela
 * mesma configurou (payment_gateways com tenant_id preenchido). A cobrança fica na
 * conta a receber (accounts_receivable) e o dinheiro cai direto na conta da empresa:
 * o OmniFlow não intermedia o pagamento.
 *
 * Os gateways, os drivers e a cifragem das credenciais são os mesmos das faturas da
 * plataforma (PaymentManager); aqui muda só de quem são as credenciais, quem é o
 * pagador e o que é baixado quando o pagamento entra.
 */
class CustomerCharges
{
    /**
     * Gateways que não cobram parcela a parcela: o manual é da plataforma e a Cakto
     * só tem link fixo de produto, sem consulta da situação.
     */
    public const UNSUPPORTED = ['manual', 'cakto'];

    public static function supports(string $gateway): bool
    {
        return isset(PaymentManager::DRIVERS[$gateway]) && ! in_array($gateway, self::UNSUPPORTED, true);
    }

    public function __construct(
        private readonly PaymentManager $payments,
        private readonly OutboundService $outbound,
    ) {}

    /** Gateways que a empresa pode usar para cobrar (sem credenciais). */
    public function gateways(string $tenantId, bool $onlyActive = true): array
    {
        $q = DB::table('payment_gateways')->where('tenant_id', $tenantId);
        if ($onlyActive) {
            $q->where('is_active', true);
        }

        return $q->orderBy('created_at')->get(['gateway_name', 'is_active'])
            ->filter(fn ($g) => self::supports($g->gateway_name))
            ->map(fn ($g) => [
                'gateway_name' => $g->gateway_name,
                'name' => PaymentManager::LABELS[$g->gateway_name],
                'is_active' => (bool) $g->is_active,
                'methods' => $this->payments->driver($g->gateway_name)->methods,
                'webhook_url' => self::webhookUrl($tenantId, $g->gateway_name),
            ])->values()->all();
    }

    /** Configuração (decifrada) de um gateway da empresa. */
    public function config(string $tenantId, string $gateway, bool $onlyActive = true): array
    {
        $q = DB::table('payment_gateways')->where('tenant_id', $tenantId)->where('gateway_name', $gateway);
        if ($onlyActive) {
            $q->where('is_active', true);
        }
        $row = $q->first(['config']);
        if (! $row) {
            throw new PaymentException('Este gateway não está ativo para a sua empresa. Configure em Contas a Receber › Gateways.');
        }

        return GatewayConfig::reveal(GatewayConfig::decode($row->config));
    }

    public function savedConfig(string $tenantId, string $gateway): array
    {
        try {
            return $this->config($tenantId, $gateway, false);
        } catch (PaymentException) {
            return [];
        }
    }

    /** Salva (cifrado) o gateway da empresa. Segredo vazio mantém o que já estava. */
    public function saveGateway(string $tenantId, string $gateway, array $credentials, bool $active = true): void
    {
        $this->payments->driver($gateway);
        if (! self::supports($gateway)) {
            throw new PaymentException('Este gateway não serve para cobrar clientes parcela a parcela.');
        }
        unset($credentials['_secrets_set']);
        $credentials = array_map(fn ($v) => is_string($v) ? trim($v) : $v, $credentials);
        $row = DB::table('payment_gateways')->where('tenant_id', $tenantId)->where('gateway_name', $gateway)->first(['id', 'config']);
        // Campo que a tela não mandou fica como estava (ex.: só ligar/desligar)
        if ($row) {
            $credentials += GatewayConfig::decode($row->config);
        }
        $db = Store::system();
        $values = ['config' => $credentials, 'is_active' => $active];
        $row ? $db->update('payment_gateways', $row->id, $values)
             : $db->insert('payment_gateways', $values + ['gateway_name' => $gateway, 'tenant_id' => $tenantId]);
    }

    public function deleteGateway(string $tenantId, string $gateway): void
    {
        DB::table('payment_gateways')->where('tenant_id', $tenantId)->where('gateway_name', $gateway)->delete();
    }

    /** Endereço que o gateway da empresa chama quando o pagamento entra. */
    public static function webhookUrl(string $tenantId, string $gateway): string
    {
        return rtrim((string) config('app.url'), '/')."/api/webhooks/pagamentos/{$gateway}/{$tenantId}";
    }

    /**
     * Gera a cobrança da conta a receber no gateway da empresa (ou devolve a que já está
     * valendo). Devolve a conta a receber atualizada.
     */
    public function charge(array $row, string $gateway, ?string $method = null, array $payer = []): array
    {
        if (($row['status'] ?? '') === 'paid') {
            throw new PaymentException('Esta parcela já está paga.');
        }
        if (($row['status'] ?? '') === 'cancelled') {
            throw new PaymentException('Esta parcela foi cancelada.');
        }
        $driver = $this->payments->driver($gateway);
        $config = $this->config($row['tenant_id'], $gateway);
        $method = $method && in_array($method, $driver->methods, true) ? $method : $driver->methods[0];

        // Cobrança ainda válida no mesmo gateway e método: não cobra de novo
        if (($row['gateway'] ?? null) === $gateway && ! empty($row['gateway_charge_id'])
            && ($row['payment_method_requested'] ?? null) === $method
            && (empty($row['charge_expires_at']) || strtotime((string) $row['charge_expires_at'].' UTC') > time() + 300)) {
            return $row;
        }

        $charge = $driver->charge($config, $this->context($row, $gateway, $method, $payer));

        return Store::system()->update('accounts_receivable', $row['id'], [
            'gateway' => $gateway,
            'gateway_charge_id' => $charge->externalId,
            'payment_method_requested' => $method,
            'payment_url' => $charge->checkoutUrl,
            'pix_code' => $charge->pixCode,
            'pix_image' => $charge->pixImage,
            'boleto_url' => $charge->boletoUrl,
            'boleto_line' => $charge->boletoLine,
            'charge_expires_at' => $charge->expiresAt ? Carbon::parse($charge->expiresAt)->utc()->format('Y-m-d H:i:s.u') : null,
        ]) ?? $row;
    }

    /** Dados do cliente e da cobrança entregues ao driver. */
    private function context(array $row, string $gateway, string $method, array $payer = []): PaymentContext
    {
        $contact = ! empty($row['contact_id']) ? Store::system()->find('contacts', $row['contact_id']) : null;
        $tenant = DB::table('tenants')->where('id', $row['tenant_id'])->first();
        $custom = (array) ($contact['custom_fields'] ?? []);
        $name = trim((string) ($payer['name'] ?? $contact['name'] ?? '')) ?: 'Cliente';
        $email = trim((string) ($payer['email'] ?? $contact['email'] ?? ''));
        if ($email === '' || ! filter_var($email, FILTER_VALIDATE_EMAIL)) {
            // Vários gateways exigem e-mail do pagador: sem o do cliente, usa o do administrador da empresa
            $adminId = DB::table('user_roles')->where('tenant_id', $row['tenant_id'])->whereIn('role', ['tenant_admin', 'admin'])->orderBy('created_at')->value('user_id');
            $email = (string) ($adminId ? DB::table('users')->where('id', $adminId)->value('email') : '');
            if (! filter_var($email, FILTER_VALIDATE_EMAIL)) {
                throw new PaymentException('Cadastre o e-mail do cliente para gerar a cobrança neste gateway.');
            }
        }
        $doc = preg_replace('/\D+/', '', (string) ($payer['document'] ?? $custom['cpf'] ?? $custom['cnpj'] ?? $custom['documento'] ?? $custom['document'] ?? '')) ?: null;
        $phone = preg_replace('/\D+/', '', (string) ($payer['phone'] ?? $contact['phone'] ?? '')) ?: null;
        $due = Carbon::parse($row['due_date'] ?? now());
        if ($due->isPast()) {
            $due = now()->addDay();
        }
        $description = trim((string) ($row['description'] ?? '')) ?: $this->defaultDescription($row, (string) ($tenant->name ?? ''));

        return new PaymentContext(
            invoiceId: $row['id'],
            amount: round((float) $row['amount'], 2),
            currency: 'BRL',
            description: $description,
            method: $method,
            payerName: $name,
            payerEmail: $email,
            payerDocument: $doc,
            payerPhone: $phone,
            webhookUrl: self::webhookUrl($row['tenant_id'], $gateway),
            returnUrl: rtrim((string) config('app.url'), '/').'/accounts-receivable',
            dueDate: $due->format('Y-m-d'),
            address: [],
            tenantId: $row['tenant_id'],
        );
    }

    private function defaultDescription(array $row, string $tenantName): string
    {
        $total = (int) ($row['total_installments'] ?? 1);
        $parcel = $total > 1 ? ' - parcela '.(int) ($row['installment_number'] ?? 1)."/{$total}" : '';

        return trim(($tenantName !== '' ? $tenantName : 'Cobrança').$parcel);
    }

    /**
     * Consulta o gateway e dá baixa na parcela se estiver paga.
     *
     * @return string situação normalizada
     */
    public function confirm(string $tenantId, string $gateway, string $externalId): string
    {
        $driver = $this->payments->driver($gateway);
        $config = $this->config($tenantId, $gateway, false);
        $row = DB::table('accounts_receivable')->where('tenant_id', $tenantId)->where('gateway', $gateway)
            ->where('gateway_charge_id', $externalId)->first();
        if (! $row && method_exists($driver, 'invoiceOf')) {
            // Checkout hospedado (Mercado Pago, PagBank): o aviso traz o pagamento, e a
            // parcela vem na referência externa que mandamos ao criar a cobrança
            $ref = $driver->invoiceOf($config, $externalId);
            $row = $ref ? DB::table('accounts_receivable')->where('tenant_id', $tenantId)->where('id', $ref)->where('gateway', $gateway)->first() : null;
        }
        if (! $row) {
            return 'unknown';
        }
        $status = $driver->status($config, $externalId);
        if ($status === 'approved' && $driver instanceof Drivers\PayPalDriver) {
            $status = $driver->capture($config, $externalId);
        }
        if ($status === 'paid') {
            $this->markPaid((array) $row);
        }

        return $status;
    }

    /**
     * Baixa a parcela uma única vez e avisa o cliente pelo WhatsApp.
     *
     * @return bool false quando já estava paga
     */
    public function markPaid(array $row, ?string $method = null, bool $notify = true): bool
    {
        $now = now()->utc()->format('Y-m-d H:i:s.u');
        $changed = DB::table('accounts_receivable')->where('id', $row['id'])->whereNotIn('status', ['paid', 'cancelled'])->update([
            'status' => 'paid',
            'paid_at' => $now,
            'payment_method' => $method ?: ($row['payment_method_requested'] ?? $row['payment_method'] ?? null),
            'updated_at' => $now,
        ]) > 0;
        if (! $changed) {
            return false;
        }
        Log::info('Cobrança de cliente paga', ['receivable' => $row['id'], 'gateway' => $row['gateway'] ?? null]);
        if ($notify) {
            try {
                $this->notifyPaid($row);
            } catch (\Throwable $e) {
                report($e);
            }
        }

        return true;
    }

    /** Texto da cobrança enviado ao cliente. */
    public function message(array $row): string
    {
        $value = 'R$ '.number_format((float) $row['amount'], 2, ',', '.');
        $text = "*Cobrança*\n";
        if (! empty($row['description'])) {
            $text .= $row['description']."\n";
        }
        $text .= "Valor: *{$value}*\n";
        if (! empty($row['due_date'])) {
            $text .= 'Vencimento: '.Carbon::parse($row['due_date'])->format('d/m/Y')."\n";
        }
        if (! empty($row['pix_code'])) {
            $text .= "\nPague com Pix usando o código copia e cola da próxima mensagem.\n";
        }
        if (! empty($row['payment_url'])) {
            $text .= "\nLink de pagamento: ".$row['payment_url']."\n";
        }
        if (! empty($row['boleto_url'])) {
            $text .= "\nBoleto: ".$row['boleto_url']."\n";
        } elseif (! empty($row['boleto_line'])) {
            $text .= "\nBoleto (linha digitável): ".$row['boleto_line']."\n";
        }

        return trim($text);
    }

    /**
     * Manda a cobrança ao cliente pelo WhatsApp. Com um canal da API WhatsApp BOB, usa as
     * cobranças nativas dela (QR Code do Pix e copia e cola, lembretes e baixa na própria BOB);
     * nos outros canais, vai como mensagem na conversa do cliente.
     */
    public function send(array $row, ?string $senderId = null): array
    {
        if (empty($row['pix_code']) && empty($row['payment_url']) && empty($row['boleto_url']) && empty($row['boleto_line'])) {
            throw new PaymentException('Gere a cobrança no gateway antes de enviar ao cliente.');
        }
        $contact = ! empty($row['contact_id']) ? Store::system()->find('contacts', $row['contact_id']) : null;
        $phone = preg_replace('/\D+/', '', (string) ($contact['phone'] ?? ''));
        if (! $contact || strlen((string) $phone) < 8) {
            throw new PaymentException('O cliente desta parcela não tem telefone cadastrado.');
        }
        $channel = $this->whatsappChannel($row['tenant_id']);
        $text = $this->message($row);
        $native = false;
        if ($channel && $channel['type'] === WhatsappBobService::TYPE) {
            $this->sendByBob($channel, $row, $phone, (string) $contact['name'], $text);
            $native = true;
        } else {
            $this->outbound->send($channel ?: $this->requireChannel($row['tenant_id']), $contact, $text, senderId: $senderId);
            if (! empty($row['pix_code'])) {
                $this->outbound->send($channel, $contact, (string) $row['pix_code'], senderId: $senderId);
            }
        }
        $now = now()->utc()->format('Y-m-d H:i:s.u');
        $updated = Store::system()->update('accounts_receivable', $row['id'], [
            'sent_at' => $now,
            'sent_count' => (int) ($row['sent_count'] ?? 0) + 1,
        ]) ?? $row;

        return ['receivable' => $updated, 'native' => $native, 'channel' => $channel['type'] ?? null];
    }

    /** Cobrança nativa da API WhatsApp BOB: ela monta a mensagem, o QR Code e guarda a situação. */
    private function sendByBob(array $channel, array $row, string $phone, string $name, string $text): void
    {
        $bob = app(WhatsappBobService::class);
        $client = $bob->clientFor($channel);
        $client->request($bob->token($channel), 'POST', '/charge/create', array_filter([
            'number' => $phone,
            'customerName' => $name,
            'description' => (string) ($row['description'] ?? ''),
            'amountCents' => (int) round((float) $row['amount'] * 100),
            'dueDate' => ! empty($row['due_date']) ? Carbon::parse($row['due_date'])->format('Y-m-d') : '',
            'pixCode' => (string) ($row['pix_code'] ?? ''),
            'paymentUrl' => (string) ($row['payment_url'] ?? ''),
            'boletoLine' => (string) ($row['boleto_line'] ?? ''),
            'reference' => $row['id'],
            'message' => $text,
            'send' => true,
        ], fn ($v) => $v !== '' && $v !== null));
    }

    /** Avisa o cliente de que o pagamento entrou (e dá baixa na cobrança dentro da BOB). */
    private function notifyPaid(array $row): void
    {
        $contact = ! empty($row['contact_id']) ? Store::system()->find('contacts', $row['contact_id']) : null;
        if (! $contact || strlen((string) preg_replace('/\D+/', '', (string) ($contact['phone'] ?? ''))) < 8) {
            return;
        }
        $value = 'R$ '.number_format((float) $row['amount'], 2, ',', '.');
        $text = "✅ *Pagamento confirmado!*\nRecebemos {$value}";
        $text .= ! empty($row['description']) ? ' referente a '.$row['description'].'. Obrigado!' : '. Obrigado!';
        $channel = $this->whatsappChannel($row['tenant_id']);
        if (! $channel) {
            return;
        }
        if ($channel['type'] === WhatsappBobService::TYPE) {
            $bob = app(WhatsappBobService::class);
            $bob->clientFor($channel)->request($bob->token($channel), 'POST', '/charge/'.$row['id'].'/pay', ['notify' => true, 'message' => $text]);

            return;
        }
        $this->outbound->send($channel, $contact, $text);
    }

    /** Canal de WhatsApp ativo da empresa (a BOB tem preferência, por causa das cobranças nativas). */
    private function whatsappChannel(string $tenantId): ?array
    {
        $db = Store::system();
        foreach ([[WhatsappBobService::TYPE], ['evolution_go', 'whatsapp', 'waba', 'zapi']] as $types) {
            $channel = $db->first('channels', ['tenant_id' => $tenantId, 'type' => $types, 'status' => 'active'], ['is_default' => 'desc', 'created_at' => 'asc']);
            if ($channel) {
                return $channel;
            }
        }

        return null;
    }

    private function requireChannel(string $tenantId): array
    {
        throw new PaymentException('Nenhum canal de WhatsApp ativo para enviar a cobrança. Cadastre o canal em Canais.');
    }

    /** Consulta nos gateways as cobranças pendentes das empresas (se um webhook se perder). */
    public function pollPending(int $limit = 50): int
    {
        $rows = DB::table('accounts_receivable')->whereNotIn('status', ['paid', 'cancelled'])->whereNotNull('gateway_charge_id')
            ->where('updated_at', '>=', now()->utc()->subDays(60)->format('Y-m-d H:i:s.u'))
            ->orderBy('updated_at')->limit($limit)->get();
        $paid = 0;
        foreach ($rows as $row) {
            // Vai para o fim da fila: a próxima rodada confere as seguintes
            DB::table('accounts_receivable')->where('id', $row->id)->update(['updated_at' => now()->utc()->format('Y-m-d H:i:s.u')]);
            try {
                if ($this->confirm((string) $row->tenant_id, (string) $row->gateway, (string) $row->gateway_charge_id) === 'paid') {
                    $paid++;
                }
            } catch (\Throwable $e) {
                if (! $e instanceof PaymentException) {
                    report($e);
                }
            }
        }

        return $paid;
    }
}
