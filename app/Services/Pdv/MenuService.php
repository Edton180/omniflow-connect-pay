<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Pdv;

use App\Data\Schema;
use App\Data\Viewer;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use InvalidArgumentException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

/**
 * Cardápio digital por QR Code (referência: Sischef). O cliente lê o QR da mesa, vê os produtos
 * marcados "Mostrar no cardápio" e manda o pedido; o pedido fica esperando o garçom, que confirma
 * (entra na mesa e vai para a cozinha) ou recusa. Sem login: o link leva um código secreto da empresa.
 */
class MenuService
{
    public const MAX_ITEMS = 30;

    public const MAX_PENDING_PER_TABLE = 5;

    public function __construct(private readonly TabService $tabs) {}

    public function settings(string $tenantId): array
    {
        $row = DB::table('pdv_settings')->where('tenant_id', $tenantId)->first(['menu_enabled', 'menu_token']);

        return ['menu_enabled' => (bool) ($row->menu_enabled ?? false), 'menu_token' => $row->menu_token ?? null];
    }

    /** Liga/desliga o cardápio. renew = novo código (os QR antigos param de funcionar). */
    public function save(string $tenantId, bool $enabled, bool $renew = false): array
    {
        $current = $this->settings($tenantId);
        $fields = ['menu_enabled' => $enabled, 'updated_at' => now()];
        if ($renew || ($enabled && ! $current['menu_token'])) {
            $fields['menu_token'] = Str::random(32);
        }
        if (DB::table('pdv_settings')->where('tenant_id', $tenantId)->exists()) {
            DB::table('pdv_settings')->where('tenant_id', $tenantId)->update($fields);
        } else {
            DB::table('pdv_settings')->insert($fields + ['id' => Schema::newId(), 'tenant_id' => $tenantId, 'created_at' => now()]);
        }

        return $this->settings($tenantId);
    }

    /** Cardápio público: empresa, loja e produtos por categoria, já com o preço de promoção. */
    public function publicMenu(string $token, ?string $storeId): array
    {
        $tenant = $this->tenantByToken($token);
        $store = $this->store($tenant->id, $storeId);
        $products = DB::table('products')->where('tenant_id', $tenant->id)->where('is_active', true)->where('show_in_menu', true)
            ->where(fn ($q) => $q->whereNull('product_type')->orWhere('product_type', '!=', 'variable'))
            ->orderBy('category')->orderBy('name')->limit(500)->get();

        return [
            'company' => ['name' => $tenant->name, 'logo_url' => $tenant->logo_url, 'primary_color' => $tenant->primary_color],
            'store' => $store ? ['id' => $store->id, 'name' => $store->name] : null,
            'products' => $products->map(function ($p) {
                $rule = PriceRules::apply($p, 1);

                return [
                    'id' => $p->id, 'name' => $p->name, 'description' => $p->description, 'category' => $p->category ?: 'Outros',
                    'image_url' => $p->image_url, 'price' => (float) $p->unit_price, 'menu_price' => $rule['unit_price'],
                ];
            })->values()->all(),
        ];
    }

    /** @param list<array{product_id: string, quantity: int|float, notes?: string}> $items */
    public function publicOrder(string $token, ?string $storeId, string $table, ?string $name, array $items, ?string $notes): array
    {
        $tenant = $this->tenantByToken($token);
        $store = $this->store($tenant->id, $storeId);
        $table = mb_substr(trim($table), 0, 20);
        if ($table === '') {
            throw new InvalidArgumentException('Mesa não informada. Leia de novo o QR Code da mesa.');
        }
        if (! $items || count($items) > self::MAX_ITEMS) {
            throw new InvalidArgumentException('Escolha de 1 a '.self::MAX_ITEMS.' itens.');
        }
        $pending = DB::table('pdv_menu_requests')->where('tenant_id', $tenant->id)->where('status', 'pending')
            ->where('table_number', $table)->where('store_id', $store->id ?? null)->count();
        if ($pending >= self::MAX_PENDING_PER_TABLE) {
            throw new InvalidArgumentException('Esta mesa já tem pedidos esperando o garçom. Aguarde um instante.');
        }
        $products = DB::table('products')->where('tenant_id', $tenant->id)->where('is_active', true)->where('show_in_menu', true)
            ->whereIn('id', array_filter(array_map(fn ($i) => (string) ($i['product_id'] ?? ''), $items)))->get()->keyBy('id');
        $clean = [];
        foreach ($items as $i) {
            $p = $products[(string) ($i['product_id'] ?? '')] ?? null;
            $qty = (int) ($i['quantity'] ?? 0);
            if (! $p || ($p->product_type ?? '') === 'variable') {
                throw new InvalidArgumentException('Um dos produtos não está mais no cardápio. Atualize a página.');
            }
            if ($qty < 1 || $qty > 50) {
                throw new InvalidArgumentException('Quantidade inválida.');
            }
            $clean[] = ['product_id' => $p->id, 'name' => $p->name, 'quantity' => $qty, 'notes' => mb_substr(trim((string) ($i['notes'] ?? '')), 0, 200) ?: null];
        }
        $id = Schema::newId();
        DB::table('pdv_menu_requests')->insert([
            'id' => $id, 'tenant_id' => $tenant->id, 'store_id' => $store->id ?? null, 'table_number' => $table,
            'customer_name' => mb_substr(trim((string) $name), 0, 80) ?: null, 'items' => json_encode($clean, JSON_UNESCAPED_UNICODE),
            'notes' => mb_substr(trim((string) $notes), 0, 300) ?: null, 'status' => 'pending', 'created_at' => now(), 'updated_at' => now(),
        ]);

        return ['id' => $id, 'status' => 'pending'];
    }

    /** Situação do pedido para o cliente acompanhar no celular. */
    public function publicStatus(string $token, string $id): array
    {
        $tenant = $this->tenantByToken($token);
        $status = DB::table('pdv_menu_requests')->where('tenant_id', $tenant->id)->where('id', $id)->value('status');
        if (! $status) {
            throw new InvalidArgumentException('Pedido não encontrado.');
        }

        return ['id' => $id, 'status' => $status];
    }

    /** Pedidos do cardápio esperando o garçom. */
    public function pending(string $tenantId, ?string $storeId): array
    {
        return DB::table('pdv_menu_requests')->where('tenant_id', $tenantId)->where('status', 'pending')
            ->when($storeId, fn ($q) => $q->where('store_id', $storeId))
            ->orderBy('created_at')->limit(100)->get()
            ->map(fn ($r) => ['items' => json_decode($r->items, true)] + (array) $r)->all();
    }

    /** Confirma: abre a mesa se ainda não estiver aberta e lança os itens (os da cozinha vão para a fila). */
    public function accept(Viewer $viewer, string $tenantId, string $id): array
    {
        return DB::transaction(function () use ($viewer, $tenantId, $id) {
            $r = $this->pendingRow($tenantId, $id);
            $tab = DB::table('pdv_tabs')->where('tenant_id', $tenantId)->where('status', 'open')->where('kind', 'table')->where('number', $r->table_number)
                ->where(fn ($q) => $r->store_id ? $q->where('store_id', $r->store_id) : $q->whereNull('store_id'))->value('id');
            $tab ??= $this->tabs->open($viewer, $tenantId, ['store_id' => $r->store_id, 'kind' => 'table', 'number' => $r->table_number, 'waiter_id' => $viewer->id,
                'notes' => $r->customer_name ? 'Cliente: '.$r->customer_name : null])['id'];
            $items = array_map(fn ($i) => ['product_id' => $i['product_id'], 'quantity' => $i['quantity'],
                'notes' => trim(($i['notes'] ?? '').($r->notes ? ' · '.$r->notes : ''), ' ·') ?: null], json_decode($r->items, true));
            $result = $this->tabs->addItems($viewer, $tenantId, $tab, $items);
            DB::table('pdv_menu_requests')->where('id', $id)->update(['status' => 'accepted', 'tab_id' => $tab, 'handled_by' => $viewer->id, 'updated_at' => now()]);

            return $result;
        });
    }

    public function reject(Viewer $viewer, string $tenantId, string $id): void
    {
        if (! app(PdvService::class)->permissions($viewer, $tenantId)['can_create_sale']) {
            throw new InvalidArgumentException('Você não tem permissão para lançar vendas.');
        }
        DB::transaction(function () use ($viewer, $tenantId, $id) {
            $this->pendingRow($tenantId, $id);
            DB::table('pdv_menu_requests')->where('id', $id)->update(['status' => 'rejected', 'handled_by' => $viewer->id, 'updated_at' => now()]);
        });
    }

    private function pendingRow(string $tenantId, string $id): object
    {
        $r = DB::table('pdv_menu_requests')->where('tenant_id', $tenantId)->where('id', $id)->lockForUpdate()->first();
        if (! $r) {
            throw new InvalidArgumentException('Pedido não encontrado.');
        }
        if ($r->status !== 'pending') {
            throw new InvalidArgumentException('Este pedido já foi atendido.');
        }

        return $r;
    }

    private function tenantByToken(string $token): object
    {
        $t = strlen($token) === 32 ? DB::table('pdv_settings as s')->join('tenants as t', 't.id', '=', 's.tenant_id')
            ->where('s.menu_token', $token)->where('s.menu_enabled', true)->where('t.is_active', true)
            ->first(['t.id', 't.name', 't.logo_url', 't.primary_color']) : null;
        if (! $t) {
            throw new NotFoundHttpException('Cardápio não encontrado.');
        }

        return $t;
    }

    private function store(string $tenantId, ?string $storeId): ?object
    {
        if (! $storeId) {
            return null;
        }
        $s = DB::table('stores')->where('tenant_id', $tenantId)->where('id', $storeId)->where('is_active', true)->first(['id', 'name']);
        if (! $s) {
            throw new NotFoundHttpException('Cardápio não encontrado.');
        }

        return $s;
    }
}
