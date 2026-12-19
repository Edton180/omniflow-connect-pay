<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Pdv;

use App\Data\Schema;
use App\Data\Viewer;
use App\Services\Channels\ContactMatcher;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * Delivery e retirada no balcão (referência: Sischef). O pedido é uma venda normal do PDV
 * (estoque, caixa, nota e cashback iguais ao balcão) com o andamento em pdv_deliveries:
 * recebido, em preparo, pronto, saiu para entrega e entregue. A cada etapa o cliente recebe
 * um aviso pelo canal escolhido (qualquer API de WhatsApp conectada) ou pelo da última conversa.
 * Pago na entrega: a venda fica "em andamento" e é concluída com o pagamento quando chega.
 */
class DeliveryService
{
    public const FLOW = ['received', 'preparing', 'ready', 'out', 'delivered', 'cancelled'];

    private const MESSAGES = [
        'received' => 'Olá, {first}! Recebemos seu pedido nº {n}. {eta}Avisaremos por aqui a cada etapa.',
        'preparing' => 'Seu pedido nº {n} está sendo preparado. 👨‍🍳',
        'ready_pickup' => 'Seu pedido nº {n} está pronto para retirar! 🛍️',
        'out' => 'Seu pedido nº {n} saiu para entrega{courier}. 🛵',
        'delivered' => 'Pedido nº {n} entregue. Obrigado pela preferência, {first}! 😊',
        'cancelled' => 'Seu pedido nº {n} foi cancelado. Qualquer dúvida, responda esta mensagem.',
    ];

    public function __construct(private readonly PdvService $pdv) {}

    public function settings(string $tenantId): array
    {
        $row = DB::table('pdv_settings')->where('tenant_id', $tenantId)->first(['delivery_channel_id', 'delivery_notify']);

        return ['delivery_channel_id' => $row->delivery_channel_id ?? null, 'delivery_notify' => (bool) ($row->delivery_notify ?? true)];
    }

    public function saveSettings(string $tenantId, array $in): array
    {
        $channel = $in['delivery_channel_id'] ?? null;
        if ($channel && ! DB::table('channels')->where('id', $channel)->where('tenant_id', $tenantId)->exists()) {
            throw new InvalidArgumentException('Canal não encontrado.');
        }
        $fields = ['delivery_channel_id' => $channel ?: null, 'delivery_notify' => ! empty($in['delivery_notify']), 'updated_at' => now()];
        if (DB::table('pdv_settings')->where('tenant_id', $tenantId)->exists()) {
            DB::table('pdv_settings')->where('tenant_id', $tenantId)->update($fields);
        } else {
            DB::table('pdv_settings')->insert($fields + ['id' => Schema::newId(), 'tenant_id' => $tenantId, 'created_at' => now()]);
        }

        return $this->settings($tenantId);
    }

    public function zones(string $tenantId): array
    {
        return DB::table('pdv_delivery_zones')->where('tenant_id', $tenantId)->orderBy('name')->get()
            ->map(fn ($z) => ['fee' => (float) $z->fee, 'is_active' => (bool) $z->is_active] + (array) $z)->all();
    }

    public function saveZone(string $tenantId, array $in): array
    {
        $name = mb_substr(trim((string) ($in['name'] ?? '')), 0, 100);
        $fee = round((float) ($in['fee'] ?? 0), 2);
        if ($name === '' || $fee < 0) {
            throw new InvalidArgumentException('Informe o bairro e uma taxa válida.');
        }
        $fields = ['name' => $name, 'fee' => $fee, 'minutes' => ! empty($in['minutes']) ? max(1, min(600, (int) $in['minutes'])) : null, 'is_active' => ($in['is_active'] ?? true) ? 1 : 0];
        if (! empty($in['id'])) {
            if (! DB::table('pdv_delivery_zones')->where('id', $in['id'])->where('tenant_id', $tenantId)->update($fields)
                && ! DB::table('pdv_delivery_zones')->where('id', $in['id'])->where('tenant_id', $tenantId)->exists()) {
                throw new InvalidArgumentException('Bairro não encontrado.');
            }

            return $this->zones($tenantId);
        }
        DB::table('pdv_delivery_zones')->insert($fields + ['id' => Schema::newId(), 'tenant_id' => $tenantId, 'created_at' => now()]);

        return $this->zones($tenantId);
    }

    public function deleteZone(string $tenantId, string $id): array
    {
        DB::table('pdv_delivery_zones')->where('id', $id)->where('tenant_id', $tenantId)->delete();

        return $this->zones($tenantId);
    }

    /** Pedidos em andamento (ou os de hoje já encerrados, com done = true). */
    public function list(string $tenantId, ?string $storeId, bool $done = false): array
    {
        $rows = DB::table('pdv_deliveries as d')->join('service_orders as o', 'o.id', '=', 'd.service_order_id')
            ->where('d.tenant_id', $tenantId)->when($storeId, fn ($q) => $q->where('d.store_id', $storeId))
            ->when($done, fn ($q) => $q->whereIn('d.status', ['delivered', 'cancelled'])->where('d.updated_at', '>=', now()->startOfDay()),
                fn ($q) => $q->whereNotIn('d.status', ['delivered', 'cancelled']))
            ->orderBy('d.created_at')->limit(300)
            ->get(['d.*', 'o.order_number', 'o.total_value', 'o.payment_status', 'o.status as sale_status']);
        $items = DB::table('service_order_items')->whereIn('service_order_id', $rows->pluck('service_order_id'))->get(['service_order_id', 'description', 'quantity'])->groupBy('service_order_id');

        return $rows->map(fn ($r) => $this->shape($r, $items[$r->service_order_id] ?? collect()))->all();
    }

    /**
     * Novo pedido. $in: kind (delivery|pickup), contact_id ou customer_name + phone, address, zone_id,
     * items [{product_id?, description?, quantity, unit_price?}], pay_on_delivery, payments (se já pagou),
     * payment_hint (como vai pagar na entrega), change_for, notes, store_id.
     */
    public function create(Viewer $viewer, string $tenantId, array $in): array
    {
        $kind = ($in['kind'] ?? 'delivery') === 'pickup' ? 'pickup' : 'delivery';
        $storeId = $in['store_id'] ?? null;
        $zone = null;
        if ($kind === 'delivery') {
            if (trim((string) ($in['address'] ?? '')) === '') {
                throw new InvalidArgumentException('Informe o endereço de entrega.');
            }
            if (! empty($in['zone_id'])) {
                $zone = DB::table('pdv_delivery_zones')->where('id', $in['zone_id'])->where('tenant_id', $tenantId)->first();
                if (! $zone) {
                    throw new InvalidArgumentException('Bairro não encontrado.');
                }
            }
        }
        $fee = $zone ? (float) $zone->fee : 0.0;
        $items = [];
        foreach ((array) ($in['items'] ?? []) as $i) {
            $product = ! empty($i['product_id']) ? DB::table('products')->where('id', $i['product_id'])->where('tenant_id', $tenantId)->first() : null;
            $qty = (float) ($i['quantity'] ?? 0);
            // Preço do produto com a promoção do dia; item avulso usa o preço informado
            $rule = $product ? PriceRules::apply($product, max($qty, 0.001)) : null;
            $items[] = ['product_id' => $i['product_id'] ?? null, 'description' => trim(($i['description'] ?? '') ?: ($product->name ?? '')).(! empty($i['notes']) ? ' ('.mb_substr((string) $i['notes'], 0, 100).')' : ''),
                'quantity' => $qty, 'unit_price' => $rule ? $rule['unit_price'] : (float) ($i['unit_price'] ?? 0), 'discount' => $rule ? $rule['discount'] : 0];
        }
        if (! $items) {
            throw new InvalidArgumentException('Escolha ao menos um item.');
        }
        if ($fee > 0) {
            $items[] = ['description' => 'Taxa de entrega'.($zone ? ' - '.$zone->name : ''), 'quantity' => 1, 'unit_price' => $fee, 'discount' => 0];
        }
        $payOnDelivery = ! empty($in['pay_on_delivery']);
        $register = $this->register($tenantId, $storeId, ! $payOnDelivery);

        return DB::transaction(function () use ($viewer, $tenantId, $in, $kind, $storeId, $zone, $fee, $items, $payOnDelivery, $register) {
            $contactId = $this->contact($tenantId, $in); // dentro da transação: pedido recusado não cadastra cliente
            $sale = $this->pdv->saveSale($viewer, [
                'tenant_id' => $tenantId, 'store_id' => $storeId, 'cash_register_id' => $register, 'contact_id' => $contactId,
                'status' => $payOnDelivery ? 'in_progress' : 'completed', 'title' => $kind === 'pickup' ? 'Retirada' : 'Delivery',
                'discount' => (float) ($in['discount'] ?? 0), 'items' => $items, 'payments' => $payOnDelivery ? [] : (array) ($in['payments'] ?? []),
                'notes' => mb_substr(trim((string) ($in['notes'] ?? '')), 0, 500) ?: null,
            ]);
            $id = Schema::newId();
            DB::table('pdv_deliveries')->insert([
                'id' => $id, 'tenant_id' => $tenantId, 'store_id' => $storeId, 'service_order_id' => $sale['id'], 'kind' => $kind, 'status' => 'received',
                'contact_id' => $contactId, 'customer_name' => mb_substr(trim((string) ($in['customer_name'] ?? '')), 0, 120) ?: null,
                'phone' => mb_substr(trim((string) ($in['phone'] ?? '')), 0, 30) ?: null,
                'address' => $kind === 'delivery' ? mb_substr(trim((string) $in['address']), 0, 500) : null,
                'zone_id' => $zone->id ?? null, 'zone_name' => $zone->name ?? null, 'delivery_fee' => $fee,
                'pay_on_delivery' => $payOnDelivery, 'payment_hint' => $payOnDelivery ? mb_substr((string) ($in['payment_hint'] ?? ''), 0, 30) ?: null : null,
                'change_for' => $payOnDelivery && ! empty($in['change_for']) ? round((float) $in['change_for'], 2) : null,
                'notes' => mb_substr(trim((string) ($in['notes'] ?? '')), 0, 500) ?: null, 'created_by' => $viewer->id, 'created_at' => now(), 'updated_at' => now(),
            ]);
            $row = $this->row($tenantId, $id);
            DB::afterCommit(fn () => $this->notify($row, 'received', $zone->minutes ?? null));

            return $this->get($tenantId, $id);
        });
    }

    /**
     * Avança o pedido. delivered com pagamento na entrega conclui a venda com $payments no caixa aberto;
     * cancelled cancela a venda (devolve o estoque) e precisa da permissão de cancelar.
     */
    public function setStatus(Viewer $viewer, string $tenantId, string $id, string $status, array $in = []): array
    {
        if (! in_array($status, self::FLOW, true)) {
            throw new InvalidArgumentException('Situação inválida.');
        }
        $perms = $this->pdv->permissions($viewer, $tenantId);
        if (! $perms['can_create_sale']) {
            throw new InvalidArgumentException('Você não tem permissão para lançar vendas.');
        }

        return DB::transaction(function () use ($viewer, $tenantId, $id, $status, $in) {
            DB::table('pdv_deliveries')->where('id', $id)->where('tenant_id', $tenantId)->lockForUpdate()->first();
            $d = $this->row($tenantId, $id);
            if (in_array($d->status, ['delivered', 'cancelled'], true)) {
                throw new InvalidArgumentException('Este pedido já foi encerrado.');
            }
            $sale = DB::table('service_orders')->where('id', $d->service_order_id)->first();
            if ($status === 'cancelled') {
                $this->pdv->cancelSale($viewer, $d->service_order_id, mb_substr(trim((string) ($in['reason'] ?? '')), 0, 300) ?: 'Pedido de delivery cancelado');
            } elseif ($status === 'delivered' && ! in_array($sale->status, ['completed', 'delivered'], true)) {
                $current = $this->pdv->sale($d->service_order_id);
                $this->pdv->saveSale($viewer, [
                    'id' => $d->service_order_id, 'tenant_id' => $tenantId, 'store_id' => $d->store_id, 'cash_register_id' => $this->register($tenantId, $d->store_id, true),
                    'contact_id' => $sale->contact_id, 'status' => 'completed', 'title' => $sale->title, 'notes' => $sale->notes,
                    'discount' => (float) $sale->discount_value, 'assigned_to' => $sale->assigned_to,
                    'items' => array_map(fn ($i) => ['product_id' => $i['product_id'], 'description' => $i['description'], 'quantity' => $i['quantity'], 'unit_price' => $i['unit_price'], 'discount' => $i['discount']], $current['items']),
                    'payments' => (array) ($in['payments'] ?? []),
                ]);
            }
            $fields = ['status' => $status, 'updated_at' => now()];
            if (array_key_exists('courier_name', $in)) {
                $fields['courier_name'] = mb_substr(trim((string) $in['courier_name']), 0, 100) ?: null;
            }
            if ($status === 'delivered') {
                $fields['delivered_at'] = now();
            }
            DB::table('pdv_deliveries')->where('id', $id)->update($fields);
            $row = $this->row($tenantId, $id);
            DB::afterCommit(fn () => $this->notify($row, $status));

            return $this->get($tenantId, $id);
        });
    }

    public function get(string $tenantId, string $id): array
    {
        $r = DB::table('pdv_deliveries as d')->join('service_orders as o', 'o.id', '=', 'd.service_order_id')
            ->where('d.tenant_id', $tenantId)->where('d.id', $id)
            ->first(['d.*', 'o.order_number', 'o.total_value', 'o.payment_status', 'o.status as sale_status']);
        if (! $r) {
            throw new InvalidArgumentException('Pedido não encontrado.');
        }

        return $this->shape($r, DB::table('service_order_items')->where('service_order_id', $r->service_order_id)->get(['description', 'quantity']));
    }

    /** Aviso ao cliente da etapa; falha no envio não trava o pedido. */
    private function notify(object $d, string $status, ?int $minutes = null): void
    {
        $settings = $this->settings($d->tenant_id);
        $key = $status === 'ready' ? ($d->kind === 'pickup' ? 'ready_pickup' : null) : $status;
        if (! $settings['delivery_notify'] || ! $d->contact_id || ! $key || ! isset(self::MESSAGES[$key])) {
            return;
        }
        $n = DB::table('service_orders')->where('id', $d->service_order_id)->value('order_number');
        $text = strtr(self::MESSAGES[$key], [
            '{n}' => (string) $n,
            '{eta}' => $minutes ? "Previsão: cerca de {$minutes} min. " : '',
            '{courier}' => $d->courier_name ? ' com '.$d->courier_name : '',
        ]);
        $this->pdv->notifyContact($d->tenant_id, $d->contact_id, $text, $settings['delivery_channel_id']);
    }

    /** Cliente escolhido, ou achado/cadastrado pelo telefone (para receber os avisos). */
    private function contact(string $tenantId, array $in): ?string
    {
        if (! empty($in['contact_id'])) {
            if (! DB::table('contacts')->where('id', $in['contact_id'])->where('tenant_id', $tenantId)->exists()) {
                throw new InvalidArgumentException('Cliente não encontrado.');
            }

            return (string) $in['contact_id'];
        }
        $phone = preg_replace('/\D+/', '', (string) ($in['phone'] ?? ''));
        if (strlen($phone) < 10) {
            return null;
        }
        if (strlen($phone) <= 11) {
            $phone = '55'.$phone; // número brasileiro sem o código do país
        }
        $found = ContactMatcher::findByPhone($tenantId, $phone);
        if ($found) {
            return (string) $found['id'];
        }
        $id = Schema::newId();
        DB::table('contacts')->insert(['id' => $id, 'tenant_id' => $tenantId, 'phone' => $phone,
            'name' => mb_substr(trim((string) ($in['customer_name'] ?? '')), 0, 120) ?: $phone, 'created_at' => now(), 'updated_at' => now()]);

        return $id;
    }

    private function register(string $tenantId, ?string $storeId, bool $required): ?string
    {
        $id = DB::table('cash_registers')->where('tenant_id', $tenantId)->where('status', 'open')
            ->when($storeId, fn ($q) => $q->where('store_id', $storeId))->orderByDesc('opened_at')->value('id');
        if (! $id && $required) {
            throw new InvalidArgumentException('Abra o caixa da loja para receber o pagamento.');
        }

        return $id;
    }

    private function row(string $tenantId, string $id): object
    {
        $d = DB::table('pdv_deliveries')->where('id', $id)->where('tenant_id', $tenantId)->first();
        if (! $d) {
            throw new InvalidArgumentException('Pedido não encontrado.');
        }

        return $d;
    }

    private function shape(object $r, $items): array
    {
        return [
            'delivery_fee' => (float) $r->delivery_fee, 'total_value' => (float) $r->total_value, 'pay_on_delivery' => (bool) $r->pay_on_delivery,
            'change_for' => $r->change_for !== null ? (float) $r->change_for : null,
            'items' => $items->map(fn ($i) => ['description' => $i->description, 'quantity' => (float) $i->quantity])->values()->all(),
        ] + (array) $r;
    }
}
