<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Tef;

use App\Data\Schema;
use App\Data\Viewer;
use App\Services\Payments\GatewayConfig;
use App\Services\Tef\Drivers\AgenteLocalDriver;
use App\Services\Tef\Drivers\MercadoPagoPointDriver;
use App\Services\Tef\Drivers\SimuladoDriver;
use App\Services\Tef\Drivers\SmartPosDriver;
use App\Services\Tef\Drivers\SumUpCloudDriver;
use App\Services\Tef\Drivers\TefDriver;
use App\Support\Audit;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * TEF do PDV: cadastro das maquininhas e o ciclo de vida de cada transação
 * (venda, consulta, confirmação, desfazimento, cancelamento e estorno).
 *
 * Três regras valem para todos os provedores:
 * 1. Nunca cobrar duas vezes: todo início de cobrança leva uma chave de
 *    idempotência; repetir a chave devolve a transação existente.
 * 2. Nunca guardar dado de cartão: só bandeira, 4 últimos dígitos, NSU e autorização.
 * 3. A venda não fecha sem transação aprovada amarrada a ela.
 *
 * Ver docs/pdv/tef.md.
 */
class TefManager
{
    /**
     * O driver de cada caminho. O provedor gravado no banco é "marca.caminho"
     * (por exemplo stone.smartpos), e "simulado" para a maquininha simulada.
     *
     * @var array<string, class-string<TefDriver>>
     */
    public const PATH_DRIVERS = [
        'simulado' => SimuladoDriver::class,
        'smartpos' => SmartPosDriver::class,
        'agente' => AgenteLocalDriver::class,
    ];

    /**
     * O caminho de nuvem depende da marca, porque cada API é a sua. Só entram
     * aqui as marcas que publicam API de cobrança remota de verdade.
     *
     * @var array<string, class-string<TefDriver>>
     */
    public const CLOUD_DRIVERS = [
        'mercadopago' => MercadoPagoPointDriver::class,
        'sumup' => SumUpCloudDriver::class,
    ];

    /** Nomes antigos de provedor, de antes do catálogo por marca. */
    public const LEGACY = [
        'mercadopago_point' => 'mercadopago.nuvem',
        'pagbank_terminal' => 'pagbank.smartpos',
        'cielo_lio' => 'cielo.smartpos',
        'agente_local' => 'stone.agente',
    ];

    /** Transação pendente por mais tempo que isto é desfeita pelo tef:sweep. */
    public const UNDO_AFTER_MINUTES = 10;

    /** Formas de pagamento do PDV que a maquininha captura. */
    public const PDV_METHODS = ['credit_card' => 'credit', 'credit_installments' => 'credit', 'debit_card' => 'debit', 'pix_gateway' => 'pix', 'pix_manual' => 'pix'];

    public const STATUSES = ['pending', 'approved', 'declined', 'cancelled', 'undone', 'error', 'expired'];

    /** Nome do provedor normalizado: aceita os nomes antigos. */
    public static function normalize(string $provider): string
    {
        return self::LEGACY[$provider] ?? $provider;
    }

    public function driver(string $provider): TefDriver
    {
        $provider = self::normalize($provider);
        [$brand, $path] = Brands::split($provider);
        $class = $path === 'nuvem' ? (self::CLOUD_DRIVERS[$brand] ?? null) : (self::PATH_DRIVERS[$path] ?? null);
        if (! $class) {
            throw new TefException(
                $this->providerName($provider).' não tem caminho pronto neste sistema. '
                .'Escolha outro caminho para essa marca ou use a maquininha simulada. Ver docs/pdv/tef.md.'
            );
        }

        return app($class);
    }

    /** Nome do provedor para a tela: "Marca — caminho". */
    public function providerName(string $provider): string
    {
        $provider = self::normalize($provider);
        if ($provider === 'simulado') {
            return 'Maquininha simulada';
        }
        [$brand, $path] = Brands::split($provider);

        return Brands::name($brand).' — '.(Brands::PATHS[$path]['short'] ?? $path);
    }

    /** Provedores para a tela de cadastro: cada marca com cada caminho que ela aceita. */
    public function providers(): array
    {
        $out = [[
            'provider' => 'simulado',
            'brand' => 'simulado',
            'brand_name' => 'Maquininha simulada',
            'path' => 'simulado',
            'path_name' => 'Simulada',
            'name' => 'Maquininha simulada',
            'kind' => 'simulado',
            'note' => 'Sem hardware. Para demonstrar, treinar e testar: nenhum dinheiro se move.',
            'limits' => '',
            'docs' => '',
            'available' => true,
            'methods' => app(SimuladoDriver::class)->methods,
            'capabilities' => app(SimuladoDriver::class)->capabilities,
            'fields' => [],
            'needs_agent' => false,
        ]];

        foreach (Brands::BRANDS as $brand => $meta) {
            foreach ($meta['paths'] as $i => $path) {
                $provider = $brand.'.'.$path;
                $driver = null;
                try {
                    $driver = $this->driver($provider);
                } catch (TefException) {
                    // marca sem caminho pronto: ainda aparece na tela, desativada
                }
                $out[] = [
                    'provider' => $provider,
                    'brand' => $brand,
                    'brand_name' => $meta['name'],
                    'path' => $path,
                    'path_name' => Brands::PATHS[$path]['name'],
                    'name' => $meta['name'].' — '.Brands::PATHS[$path]['short'],
                    'kind' => $path,
                    'recommended' => $i === 0,
                    'note' => $meta['note'].' '.Brands::PATHS[$path]['note'],
                    'limits' => $meta['limits'],
                    'docs' => $meta['docs'],
                    'available' => (bool) $driver,
                    'methods' => $driver?->methods ?? [],
                    'capabilities' => $driver?->capabilities ?? [],
                    'fields' => $driver?->fields ?? [],
                    'needs_agent' => (bool) $driver?->needsAgent,
                ];
            }
        }

        return $out;
    }

    // ------------------------------------------------------------- maquininhas

    /** Maquininhas da empresa. As credenciais nunca voltam para a tela. */
    public function terminals(string $tenantId, ?string $storeId = null, bool $onlyActive = false): array
    {
        $rows = DB::table('tef_terminals')->where('tenant_id', $tenantId)
            ->when($storeId, fn ($q) => $q->where(fn ($w) => $w->where('store_id', $storeId)->orWhereNull('store_id')))
            ->when($onlyActive, fn ($q) => $q->where('is_active', true))
            ->orderBy('name')->get();

        return $rows->map(function ($r) {
            $driver = null;
            try {
                $driver = $this->driver($r->provider);
            } catch (TefException) {
                // caminho sem driver pronto: a maquininha aparece, mas não cobra
            }
            [$brand, $path] = Brands::split(self::normalize($r->provider));

            return [
                'id' => $r->id,
                'name' => $r->name,
                'store_id' => $r->store_id,
                'provider' => $r->provider,
                'provider_name' => $this->providerName($r->provider),
                'brand' => $brand,
                'brand_name' => Brands::name($brand),
                'path' => $path,
                'needs_agent' => (bool) $driver?->needsAgent,
                'fields' => $driver?->fields ?? [],
                'simulated' => $r->provider === 'simulado',
                'external_id' => $r->external_id,
                'settings' => $this->decode($r->settings),
                'is_active' => (bool) $r->is_active,
                'available' => (bool) $driver,
                'methods' => $driver?->methods ?? [],
                'capabilities' => $driver?->capabilities ?? [],
                'last_seen_at' => $r->last_seen_at,
                'last_error' => $r->last_error,
            ];
        })->all();
    }

    public function saveTerminal(Viewer $viewer, string $tenantId, array $d): array
    {
        $id = (string) ($d['id'] ?? '');
        $existing = $id ? DB::table('tef_terminals')->where('id', $id)->where('tenant_id', $tenantId)->first() : null;
        if ($id && ! $existing) {
            throw new TefException('Maquininha não encontrada.');
        }
        $provider = self::normalize((string) ($d['provider'] ?? ($existing->provider ?? '')));
        if (! Brands::exists($provider)) {
            throw new TefException('Marca ou caminho de maquininha inválido.');
        }
        $driver = $this->driver($provider); // avisa aqui se o caminho não está pronto
        $name = trim((string) ($d['name'] ?? ''));
        if ($name === '') {
            throw new TefException('Dê um nome à maquininha (por exemplo, Caixa 1).');
        }
        if (! empty($d['store_id']) && ! DB::table('stores')->where('id', $d['store_id'])->where('tenant_id', $tenantId)->exists()) {
            throw new TefException('Loja não encontrada.');
        }
        $credentials = GatewayConfig::protect(
            (array) ($d['credentials'] ?? []),
            $existing ? $this->decode($existing->credentials) : [],
        );
        $row = [
            'tenant_id' => $tenantId,
            'store_id' => $d['store_id'] ?? ($existing->store_id ?? null) ?: null,
            'name' => mb_substr($name, 0, 120),
            'provider' => $provider,
            'external_id' => isset($d['external_id']) ? (mb_substr(trim((string) $d['external_id']), 0, 120) ?: null) : ($existing->external_id ?? null),
            'credentials' => json_encode($credentials, JSON_UNESCAPED_UNICODE),
            'settings' => json_encode((array) ($d['settings'] ?? ($existing ? $this->decode($existing->settings) : [])), JSON_UNESCAPED_UNICODE),
            'is_active' => (bool) ($d['is_active'] ?? ($existing->is_active ?? true)),
            'updated_at' => $this->now(),
        ];
        if ($existing) {
            DB::table('tef_terminals')->where('id', $existing->id)->update($row);
            $id = (string) $existing->id;
        } else {
            $id = Schema::newId();
            DB::table('tef_terminals')->insert($row + ['id' => $id, 'created_by' => $viewer->id, 'created_at' => $this->now()]);
        }
        Audit::log('tef.terminal_saved', ['provider' => $provider, 'name' => $row['name']], 'tef_terminals', $id, $tenantId);

        return $this->terminal($tenantId, $id);
    }

    public function deleteTerminal(string $tenantId, string $id): void
    {
        $terminal = DB::table('tef_terminals')->where('id', $id)->where('tenant_id', $tenantId)->first();
        if (! $terminal) {
            throw new TefException('Maquininha não encontrada.');
        }
        if (DB::table('tef_transactions')->where('terminal_id', $id)->where('status', 'approved')->exists()) {
            // O histórico é prova fiscal: a maquininha é desativada, não apagada.
            DB::table('tef_terminals')->where('id', $id)->update(['is_active' => false, 'updated_at' => $this->now()]);
            Audit::log('tef.terminal_disabled', ['name' => $terminal->name], 'tef_terminals', $id, $tenantId);

            return;
        }
        DB::table('tef_terminals')->where('id', $id)->delete();
        Audit::log('tef.terminal_deleted', ['name' => $terminal->name], 'tef_terminals', $id, $tenantId);
    }

    public function testTerminal(string $tenantId, string $id): array
    {
        $terminal = $this->terminalRow($tenantId, $id);
        try {
            $result = $this->driver($terminal->provider)->test($this->credentials($terminal));
            DB::table('tef_terminals')->where('id', $id)->update(['last_seen_at' => $this->now(), 'last_error' => null, 'updated_at' => $this->now()]);

            return $result;
        } catch (TefException $e) {
            DB::table('tef_terminals')->where('id', $id)->update(['last_error' => mb_substr($e->getMessage(), 0, 500), 'updated_at' => $this->now()]);
            throw $e;
        }
    }

    // --------------------------------------------------------------- transação

    /**
     * Inicia a cobrança na maquininha. Repetir a mesma chave de idempotência
     * devolve a transação que já existe, em vez de cobrar de novo.
     */
    public function start(Viewer $viewer, string $tenantId, array $d): array
    {
        $terminal = $this->terminalRow($tenantId, (string) ($d['terminal_id'] ?? ''));
        if (! $terminal->is_active) {
            throw new TefException('Esta maquininha está desativada.');
        }
        $driver = $this->driver($terminal->provider);
        $method = (string) ($d['method'] ?? 'credit');
        if (! in_array($method, $driver->methods, true)) {
            throw new TefException($driver->label.' não aceita '.$method.'.');
        }
        $amount = round((float) ($d['amount'] ?? 0), 2);
        if ($amount <= 0) {
            throw new TefException('Informe o valor da cobrança.');
        }
        $installments = max(1, min(48, (int) ($d['installments'] ?? 1)));
        if ($installments > 1 && ! in_array('installments', $driver->capabilities, true)) {
            throw new TefException($driver->label.' não aceita parcelamento.');
        }
        $key = mb_substr(trim((string) ($d['idempotency_key'] ?? '')), 0, 80) ?: Schema::newId();
        $already = DB::table('tef_transactions')->where('tenant_id', $tenantId)->where('idempotency_key', $key)->first();
        if ($already) {
            return $this->publicRow($already);
        }
        if (! empty($d['service_order_id']) && ! DB::table('service_orders')->where('id', $d['service_order_id'])->where('tenant_id', $tenantId)->exists()) {
            throw new TefException('Venda não encontrada.');
        }
        if (! empty($d['cash_register_id']) && ! DB::table('cash_registers')->where('id', $d['cash_register_id'])->where('tenant_id', $tenantId)->exists()) {
            throw new TefException('Caixa não encontrado.');
        }

        $id = Schema::newId();
        DB::table('tef_transactions')->insert([
            'id' => $id, 'tenant_id' => $tenantId, 'terminal_id' => $terminal->id,
            'service_order_id' => $d['service_order_id'] ?? null, 'cash_register_id' => $d['cash_register_id'] ?? null,
            'kind' => 'sale', 'status' => 'pending', 'method' => $method, 'amount' => $amount,
            'installments' => $installments, 'simulated' => $terminal->provider === 'simulado',
            'idempotency_key' => $key, 'started_at' => $this->now(), 'created_by' => $viewer->id,
            'created_at' => $this->now(), 'updated_at' => $this->now(),
        ]);

        $request = new TefRequest(
            kind: 'sale', amount: $amount, method: $method, installments: $installments,
            idempotencyKey: $key, serviceOrderId: $d['service_order_id'] ?? null,
            description: isset($d['description']) ? mb_substr((string) $d['description'], 0, 120) : null,
        );
        try {
            $result = $driver->start($this->credentials($terminal, $id), $request);
        } catch (TefException $e) {
            $this->apply($id, new TefResult(status: 'error', message: $e->getMessage()));
            DB::table('tef_terminals')->where('id', $terminal->id)->update(['last_error' => mb_substr($e->getMessage(), 0, 500), 'updated_at' => $this->now()]);
            throw $e;
        }
        DB::table('tef_terminals')->where('id', $terminal->id)->update(['last_seen_at' => $this->now(), 'last_error' => null, 'updated_at' => $this->now()]);
        Audit::log('tef.start', ['amount' => $amount, 'method' => $method, 'installments' => $installments, 'terminal' => $terminal->name], 'tef_transactions', $id, $tenantId);

        return $this->apply($id, $result);
    }

    /** Consulta o andamento. A tela chama a cada 2 segundos. */
    public function status(string $tenantId, string $id): array
    {
        $tx = $this->transaction($tenantId, $id);
        if ($tx->status !== 'pending') {
            return $this->publicRow($tx);
        }
        $terminal = $this->terminalRow($tenantId, (string) $tx->terminal_id);
        $timeout = max(30, (int) ($this->decode($terminal->settings)['tempo_limite_segundos'] ?? 180));
        if (Carbon::parse($tx->started_at ?? $tx->created_at)->addSeconds($timeout)->isPast()) {
            return $this->apply($id, new TefResult(status: 'expired', message: 'A maquininha não respondeu no tempo limite.'));
        }
        try {
            $result = $this->driver($terminal->provider)->status($this->credentials($terminal, $id), $tx);
        } catch (TefException $e) {
            return $this->publicRow($tx) + ['warning' => $e->getMessage()];
        }

        return $this->apply($id, $result);
    }

    /** Cancela a transação do dia na adquirente. */
    public function cancel(Viewer $viewer, string $tenantId, string $id, string $reason): array
    {
        $tx = $this->transaction($tenantId, $id);
        if ($tx->status === 'pending') {
            return $this->undo($viewer, $tenantId, $id, $reason ?: 'Cancelado pelo operador.');
        }
        if ($tx->status !== 'approved') {
            throw new TefException('Só uma transação aprovada pode ser cancelada.');
        }
        if ($tx->settled_at) {
            throw new TefException('Esta transação já foi liquidada. Use o estorno.');
        }
        $terminal = $this->terminalRow($tenantId, (string) $tx->terminal_id);
        $result = $this->driver($terminal->provider)->cancel($this->credentials($terminal, $id), $tx);
        Audit::log('tef.cancel', ['reason' => $reason, 'nsu' => $tx->nsu, 'amount' => (float) $tx->amount], 'tef_transactions', $id, $tenantId);

        return $this->apply($id, $result, ['message' => mb_substr(trim($reason.' '.($result->message ?? '')), 0, 500) ?: null]);
    }

    /** Estorna, total ou parcialmente, uma transação já aprovada. */
    public function refund(Viewer $viewer, string $tenantId, string $id, float $amount, string $reason): array
    {
        $tx = $this->transaction($tenantId, $id);
        if ($tx->status !== 'approved') {
            throw new TefException('Só uma transação aprovada pode ser estornada.');
        }
        $amount = round($amount > 0 ? $amount : (float) $tx->amount, 2);
        $refunded = round((float) DB::table('tef_transactions')->where('parent_id', $id)->where('kind', 'refund')->where('status', 'approved')->sum('amount'), 2);
        if ($amount + $refunded > (float) $tx->amount + 0.009) {
            throw new TefException('O estorno passa do valor da transação. Já estornado: '.number_format($refunded, 2, ',', '.').'.');
        }
        $terminal = $this->terminalRow($tenantId, (string) $tx->terminal_id);
        $result = $this->driver($terminal->provider)->refund($this->credentials($terminal, $id), $tx, $amount);

        $child = Schema::newId();
        DB::table('tef_transactions')->insert([
            'id' => $child, 'tenant_id' => $tenantId, 'terminal_id' => $tx->terminal_id, 'parent_id' => $id,
            'service_order_id' => $tx->service_order_id, 'cash_register_id' => $tx->cash_register_id,
            'kind' => 'refund', 'status' => 'pending', 'method' => $tx->method, 'amount' => $amount,
            'installments' => 1, 'simulated' => (bool) $tx->simulated, 'idempotency_key' => 'est-'.$child,
            'started_at' => $this->now(), 'created_by' => $viewer->id, 'created_at' => $this->now(), 'updated_at' => $this->now(),
        ]);
        Audit::log('tef.refund', ['reason' => $reason, 'amount' => $amount, 'nsu' => $tx->nsu], 'tef_transactions', $child, $tenantId);

        return $this->apply($child, $result, ['message' => mb_substr(trim($reason.' '.($result->message ?? '')), 0, 500) ?: null]);
    }

    /**
     * Desfazimento: a transação ficou pendente e a venda não foi fechada.
     * Garante que o cliente não seja cobrado.
     */
    public function undo(Viewer $viewer, string $tenantId, string $id, string $reason = ''): array
    {
        $tx = $this->transaction($tenantId, $id);
        if ($tx->status !== 'pending') {
            return $this->publicRow($tx);
        }
        $terminal = $this->terminalRow($tenantId, (string) $tx->terminal_id);
        try {
            $result = $this->driver($terminal->provider)->undo($this->credentials($terminal, $id), $tx);
        } catch (TefException $e) {
            $result = new TefResult(status: 'error', message: 'Não foi possível desfazer: '.$e->getMessage().' Confira no portal da adquirente.');
        }
        Audit::log('tef.undo', ['reason' => $reason, 'amount' => (float) $tx->amount], 'tef_transactions', $id, $tenantId);

        return $this->apply($id, $result);
    }

    public function reprint(string $tenantId, string $id): array
    {
        $tx = $this->transaction($tenantId, $id);
        $terminal = $this->terminalRow($tenantId, (string) $tx->terminal_id);

        return $this->driver($terminal->provider)->reprint($this->credentials($terminal, $id), $tx);
    }

    public function admin(string $tenantId, string $terminalId, string $operation): array
    {
        $terminal = $this->terminalRow($tenantId, $terminalId);

        return $this->driver($terminal->provider)->admin($this->credentials($terminal), $operation);
    }

    /** Transações pendentes de um caixa ou de uma venda, para o PDV resolver ao abrir. */
    public function pending(string $tenantId, ?string $registerId = null): array
    {
        return DB::table('tef_transactions')->where('tenant_id', $tenantId)->where('status', 'pending')
            ->when($registerId, fn ($q) => $q->where('cash_register_id', $registerId))
            ->orderBy('created_at')->get()->map(fn ($r) => $this->publicRow($r))->all();
    }

    /** Transações de uma venda, para o comprovante e para a devolução. */
    public function byOrder(string $tenantId, string $orderId): array
    {
        return DB::table('tef_transactions')->where('tenant_id', $tenantId)->where('service_order_id', $orderId)
            ->orderBy('created_at')->get()->map(fn ($r) => $this->publicRow($r))->all();
    }

    // ------------------------------------------------------------ conciliação

    /**
     * Conciliação de um dia: busca a liquidação de cada maquininha na adquirente,
     * grava taxa, líquido e data do crédito, e aponta as divergências.
     *
     * Divergência que importa: o sistema aprovou e a adquirente não confirmou.
     */
    public function reconcile(string $tenantId, string $date, ?string $terminalId = null): array
    {
        $day = Carbon::parse($date)->toDateString();
        $terminals = DB::table('tef_terminals')->where('tenant_id', $tenantId)
            ->when($terminalId, fn ($q) => $q->where('id', $terminalId))->get();
        $report = [];
        foreach ($terminals as $terminal) {
            $rows = DB::table('tef_transactions')->where('terminal_id', $terminal->id)
                ->where('status', 'approved')->whereIn('kind', ['sale', 'refund'])
                ->whereBetween('created_at', [$day.' 00:00:00', $day.' 23:59:59.999999'])->get();
            $line = [
                'terminal_id' => $terminal->id, 'terminal' => $terminal->name,
                'provider' => $terminal->provider, 'simulated' => $terminal->provider === 'simulado',
                'count' => $rows->count(),
                'sales' => round((float) $rows->where('kind', 'sale')->sum('amount'), 2),
                'refunds' => round((float) $rows->where('kind', 'refund')->sum('amount'), 2),
                'fees' => 0.0, 'net' => 0.0, 'settled' => 0, 'missing' => [], 'error' => null,
            ];
            if ($rows->isEmpty()) {
                $report[] = $line;

                continue;
            }
            try {
                $answer = $this->driver($terminal->provider)->settlement($this->credentials($terminal), $day, $rows->all());
            } catch (TefException $e) {
                $line['error'] = $e->getMessage();
                $report[] = $line;

                continue;
            }
            foreach ($rows as $tx) {
                $found = $answer[(string) $tx->id] ?? null;
                if (! $found) {
                    $line['missing'][] = ['id' => $tx->id, 'nsu' => $tx->nsu, 'amount' => (float) $tx->amount, 'kind' => $tx->kind];

                    continue;
                }
                $fee = round((float) ($found['fee'] ?? 0), 2);
                $net = round((float) ($found['net'] ?? ((float) $tx->amount - $fee)), 2);
                DB::table('tef_transactions')->where('id', $tx->id)->update([
                    'fee_amount' => $fee, 'net_amount' => $net,
                    'settlement_date' => ! empty($found['settlement_date']) ? Carbon::parse($found['settlement_date'])->toDateString() : null,
                    'settled_at' => $this->now(), 'updated_at' => $this->now(),
                ]);
                $line['fees'] = round($line['fees'] + $fee, 2);
                $line['net'] = round($line['net'] + ($tx->kind === 'refund' ? -$net : $net), 2);
                $line['settled']++;
            }
            $report[] = $line;
        }

        return ['date' => $day, 'terminals' => $report];
    }

    /**
     * O que a conciliação já gravou para um dia, sem falar com a adquirente,
     * mais as vendas de cartão do PDV que não têm transação de maquininha.
     */
    public function reconciliation(string $tenantId, string $date): array
    {
        $day = Carbon::parse($date)->toDateString();
        $rows = DB::table('tef_transactions as t')->leftJoin('tef_terminals as m', 'm.id', '=', 't.terminal_id')
            ->where('t.tenant_id', $tenantId)->whereIn('t.kind', ['sale', 'refund'])
            ->whereBetween('t.created_at', [$day.' 00:00:00', $day.' 23:59:59.999999'])
            ->orderBy('t.created_at')
            ->get(['t.id', 't.terminal_id', 't.kind', 't.status', 't.method', 't.amount', 't.installments', 't.nsu',
                't.authorization_code', 't.brand', 't.simulated', 't.fee_amount', 't.net_amount', 't.settlement_date',
                't.settled_at', 't.service_order_id', 't.created_at', 'm.name as terminal']);

        $cardsWithoutTef = [];
        $orders = DB::table('service_orders')->where('tenant_id', $tenantId)->where('status', '!=', 'cancelled')
            ->whereBetween('created_at', [$day.' 00:00:00', $day.' 23:59:59.999999'])->get(['id', 'order_number', 'payment_details']);
        foreach ($orders as $o) {
            foreach ($this->decode($o->payment_details) as $p) {
                if (isset(self::PDV_METHODS[$p['method'] ?? '']) && in_array($p['method'], ['credit_card', 'credit_installments', 'debit_card'], true) && empty($p['tef_transaction_id'])) {
                    $cardsWithoutTef[] = ['order_id' => $o->id, 'order_number' => $o->order_number, 'method' => $p['method'], 'amount' => (float) ($p['amount'] ?? 0)];
                }
            }
        }

        $approved = $rows->where('status', 'approved');

        return [
            'date' => $day,
            'transactions' => $rows->map(fn ($r) => (array) $r)->all(),
            'totals' => [
                'sales' => round((float) $approved->where('kind', 'sale')->sum('amount'), 2),
                'refunds' => round((float) $approved->where('kind', 'refund')->sum('amount'), 2),
                'fees' => round((float) $approved->sum('fee_amount'), 2),
                'net' => round((float) $approved->where('kind', 'sale')->sum('net_amount') - (float) $approved->where('kind', 'refund')->sum('net_amount'), 2),
                'settled' => $approved->whereNotNull('settled_at')->count(),
                'approved' => $approved->count(),
                'declined' => $rows->whereIn('status', ['declined', 'error', 'expired'])->count(),
            ],
            'cards_without_tef' => $cardsWithoutTef,
        ];
    }

    /** Totais aprovados na maquininha de um caixa, para o fechamento conferir. */
    public function registerTotals(string $registerId): array
    {
        $rows = DB::table('tef_transactions')->where('cash_register_id', $registerId)->where('status', 'approved')->get();
        $byMethod = [];
        foreach ($rows->where('kind', 'sale') as $tx) {
            $m = (string) $tx->method;
            $byMethod[$m] = round(($byMethod[$m] ?? 0) + (float) $tx->amount, 2);
        }

        return [
            'by_method' => $byMethod,
            'sales' => round((float) $rows->where('kind', 'sale')->sum('amount'), 2),
            'refunds' => round((float) $rows->where('kind', 'refund')->sum('amount'), 2),
            'count' => $rows->where('kind', 'sale')->count(),
        ];
    }

    /** Desfaz as pendentes antigas (comando tef:sweep). Devolve quantas foram tratadas. */
    public function sweep(int $minutes = self::UNDO_AFTER_MINUTES): int
    {
        $cut = Carbon::now()->subMinutes(max(1, $minutes));
        $rows = DB::table('tef_transactions')->where('status', 'pending')->where('created_at', '<', $cut->format('Y-m-d H:i:s.u'))->limit(200)->get();
        $done = 0;
        foreach ($rows as $tx) {
            $terminal = DB::table('tef_terminals')->where('id', $tx->terminal_id)->first();
            if (! $terminal) {
                continue;
            }
            try {
                // Primeiro consulta: pode ter sido aprovada e o PDV não ter sabido.
                $config = $this->credentials($terminal, (string) $tx->id);
                $driver = $this->driver($terminal->provider);
                $result = $driver->status($config, $tx);
                if ($result->status === 'pending') {
                    $result = $driver->undo($config, $tx);
                }
                if ($result->status === 'pending') {
                    // Caminhos em que o resultado vem de fora (smart POS, agente do caixa):
                    // sem retorno, o sistema não garante o desfazimento e não pode dizer que desfez.
                    $result = new TefResult(
                        status: 'error',
                        message: 'A maquininha não devolveu o resultado e o sistema não pode garantir o desfazimento. '
                            .'Confira na maquininha ou no portal da adquirente antes de cobrar de novo.',
                    );
                }
                $this->apply((string) $tx->id, $result);
                $done++;
            } catch (TefException $e) {
                DB::table('tef_transactions')->where('id', $tx->id)->update(['message' => mb_substr($e->getMessage(), 0, 500), 'updated_at' => $this->now()]);
            }
        }

        return $done;
    }

    // ----------------------------------------------------------------- apoio

    /** Grava a resposta do provedor na transação. */
    private function apply(string $id, TefResult $result, array $extra = []): array
    {
        $columns = $result->columns() + $extra;
        if (! in_array($columns['status'] ?? 'pending', self::STATUSES, true)) {
            $columns['status'] = 'error';
        }
        if (($columns['status'] ?? '') !== 'pending') {
            $columns['finished_at'] = $this->now();
        }
        DB::table('tef_transactions')->where('id', $id)->update($columns + ['updated_at' => $this->now()]);

        return $this->publicRow(DB::table('tef_transactions')->where('id', $id)->first());
    }

    /** O que a tela recebe. Nunca inclui credencial. */
    private function publicRow(object $r): array
    {
        return [
            'id' => $r->id,
            'terminal_id' => $r->terminal_id,
            'service_order_id' => $r->service_order_id,
            'cash_register_id' => $r->cash_register_id,
            'parent_id' => $r->parent_id,
            'kind' => $r->kind,
            'status' => $r->status,
            'method' => $r->method,
            'amount' => (float) $r->amount,
            'installments' => (int) $r->installments,
            'nsu' => $r->nsu,
            'authorization_code' => $r->authorization_code,
            'brand' => $r->brand,
            'card_last4' => $r->card_last4,
            'acquirer' => $r->acquirer,
            'simulated' => (bool) $r->simulated,
            'message' => $r->message,
            'receipt_customer' => $r->receipt_customer,
            'receipt_merchant' => $r->receipt_merchant,
            'started_at' => $r->started_at,
            'finished_at' => $r->finished_at,
            'settled_at' => $r->settled_at,
            'created_at' => $r->created_at,
            'acao' => $this->action($r),
        ];
    }

    /**
     * O que a tela do caixa tem de fazer para essa transação andar: abrir o
     * deeplink da maquininha ou chamar o agente local. Vale só enquanto pendente.
     */
    private function action(object $r): ?array
    {
        if ($r->status !== 'pending') {
            return null;
        }
        $payload = $this->decode($r->provider_payload);
        $acao = array_filter([
            'deeplink' => $payload['deeplink'] ?? null,
            'agente' => $payload['agente'] ?? null,
        ]);

        return $acao ? $acao + ['retorno_url' => $this->callbackUrl((string) $r->id)] : null;
    }

    private function terminal(string $tenantId, string $id): array
    {
        $rows = array_values(array_filter($this->terminals($tenantId), fn ($t) => $t['id'] === $id));
        if (! $rows) {
            throw new TefException('Maquininha não encontrada.');
        }

        return $rows[0];
    }

    private function terminalRow(string $tenantId, string $id): object
    {
        $row = DB::table('tef_terminals')->where('id', $id)->where('tenant_id', $tenantId)->first();
        if (! $row) {
            throw new TefException('Maquininha não encontrada.');
        }

        return $row;
    }

    private function transaction(string $tenantId, string $id): object
    {
        $row = DB::table('tef_transactions')->where('id', $id)->where('tenant_id', $tenantId)->first();
        if (! $row) {
            throw new TefException('Transação não encontrada.');
        }

        return $row;
    }

    /** Credenciais em texto claro + ajustes + a marca. Só no servidor. */
    private function credentials(object $terminal, ?string $txId = null): array
    {
        [$brand, $path] = Brands::split(self::normalize($terminal->provider));

        return GatewayConfig::reveal($this->decode($terminal->credentials))
            + $this->decode($terminal->settings)
            + array_filter([
                'external_id' => $terminal->external_id,
                'brand' => $brand,
                'brand_name' => Brands::name($brand),
                'path' => $path,
                'callback_url' => $txId ? $this->callbackUrl($txId) : null,
            ], fn ($v) => $v !== null);
    }

    /** Endereço público que a maquininha (ou o agente do caixa) usa para devolver o resultado. */
    public function callbackUrl(string $txId): string
    {
        return rtrim((string) config('app.url'), '/').'/api/tef/retorno/'.$txId.'/'.$this->callbackSecret($txId);
    }

    public function callbackSecret(string $txId): string
    {
        return substr(hash_hmac('sha256', 'tef-retorno:'.$txId, (string) config('app.key')), 0, 32);
    }

    /**
     * Resultado trazido de fora: o aplicativo da maquininha no smart POS, o
     * agente do caixa ou o webhook do provedor de nuvem.
     *
     * A transação só é fechada uma vez: um retorno repetido devolve o que já está
     * gravado, sem cobrar nem alterar nada.
     */
    public function callback(string $txId, string $secret, array $data): array
    {
        if (! hash_equals($this->callbackSecret($txId), $secret)) {
            throw new TefException('Retorno inválido.');
        }
        $tx = DB::table('tef_transactions')->where('id', $txId)->first();
        if (! $tx) {
            throw new TefException('Transação não encontrada.');
        }
        if ($tx->status !== 'pending') {
            return $this->publicRow($tx);
        }
        $terminal = DB::table('tef_terminals')->where('id', $tx->terminal_id)->first();
        if (! $terminal) {
            throw new TefException('Maquininha não encontrada.');
        }
        $driver = $this->driver($terminal->provider);
        if (! method_exists($driver, 'callback')) {
            // Provedor de nuvem: o retorno só avisa que mudou, quem decide é a consulta.
            return $this->status((string) $tx->tenant_id, $txId);
        }
        $result = $driver->callback($this->credentials($terminal, $txId), $tx, $data);
        Audit::log('tef.callback', ['status' => $result->status], 'tef_transactions', $txId, (string) $tx->tenant_id);

        return $this->apply($txId, $result);
    }

    private function decode(mixed $v): array
    {
        if (is_array($v)) {
            return $v;
        }

        return is_string($v) ? (json_decode($v, true) ?: []) : [];
    }

    private function now(): string
    {
        return Carbon::now()->utc()->format('Y-m-d H:i:s.u');
    }
}
