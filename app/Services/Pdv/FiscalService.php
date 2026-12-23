<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Pdv;

use App\Data\Schema;
use App\Services\Fiscal\FiscalCodes;
use App\Services\Fiscal\FiscalDriver;
use App\Services\Fiscal\FiscalNoteService;
use App\Services\Fiscal\FiscalSale;
use App\Services\Fiscal\FocusNfeDriver;
use App\Services\Fiscal\Rtc\TaxEstimator;
use App\Services\Fiscal\SefazDriver;
use App\Services\Fiscal\WebmaniaDriver;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;

/**
 * Nota fiscal da venda do PDV. O provedor é escolhido em Configurações › Fiscal e
 * cada um tem o seu driver em app/Services/Fiscal; daqui para fora o formato da
 * nota é sempre o mesmo, inclusive na tela e no relatório.
 *
 * Três regras valem para qualquer provedor:
 * 1. A venda nunca trava por causa da nota. Se a comunicação cair, a nota fica
 *    pendente e o fiscal:retry reenvia sozinho.
 * 2. Nota autorizada nunca é reenviada.
 * 3. Nota em processamento ou em contingência é **consultada**, nunca reemitida:
 *    reemitir duplicaria a nota.
 *
 * Ver docs/pdv/tef.md e docs/pdv/nota-fiscal.md.
 */
class FiscalService
{
    /** @var array<string, class-string<FiscalDriver>> */
    public const DRIVERS = [
        'focus_nfe' => FocusNfeDriver::class,
        'webmania' => WebmaniaDriver::class,
        'sefaz_direto' => SefazDriver::class,
    ];

    public const PROVIDERS = ['focus_nfe', 'webmania', 'sefaz_direto'];

    /** Situações em que a nota ainda pode andar sozinha (contingência e reenvio). */
    public const RETRY_STATUSES = ['pendente_comunicacao', 'processando_autorizacao', 'contingencia'];

    /** Situações que são consultadas, nunca reemitidas. */
    public const QUERY_ONLY = ['processando_autorizacao', 'contingencia', 'processando_cancelamento'];

    /** Campos que a filial com CNPJ próprio pode ter diferentes da matriz. O resto vem da matriz. */
    public const BRANCH_FIELDS = ['cnpj', 'inscricao_estadual', 'razao_social', 'nome_fantasia', 'endereco', 'codigo_municipio_ibge', 'inscricao_municipal',
        'csc_token', 'csc_id', 'serie_nfce', 'numero_nfce', 'serie_nfe', 'numero_nfe', 'serie_nfse', 'numero_nfse', 'nfe_api_key',
        'webmania_consumer_key', 'webmania_consumer_secret', 'webmania_access_token', 'webmania_access_token_secret', 'webmania_nfse_token'];

    /**
     * Configuração fiscal da empresa. Com a loja, e se ela tem CNPJ próprio ativo, os dados dela por cima
     * dos da matriz (o id passa a ser o da filial, para a numeração ser dela).
     */
    public function config(string $tenantId, ?string $storeId = null): object
    {
        $c = DB::table('fiscal_config')->where('tenant_id', $tenantId)->whereNull('store_id')->first();
        if ($c && $storeId && ($b = DB::table('fiscal_config')->where('tenant_id', $tenantId)->where('store_id', $storeId)->where('is_active', true)->first())) {
            foreach (self::BRANCH_FIELDS as $k) {
                if ($b->{$k} !== null && $b->{$k} !== '') {
                    $c->{$k} = $b->{$k};
                }
            }
            $c->id = $b->id;
            $c->store_id = $b->store_id;
        }
        if (! $c || ! $c->is_active) {
            throw new InvalidArgumentException('Ative a emissão fiscal em Configurações › Fiscal.');
        }
        if (! in_array($c->nfe_provider, self::PROVIDERS, true)) {
            throw new InvalidArgumentException('Escolha o provedor da nota fiscal em Configurações › Fiscal.');
        }
        if (! $c->cnpj) {
            throw new InvalidArgumentException('Informe o CNPJ da empresa em Configurações › Fiscal.');
        }

        return $c;
    }

    public function driver(string $provider): FiscalDriver
    {
        $class = self::DRIVERS[$provider] ?? null;
        if (! $class) {
            throw new InvalidArgumentException('Provedor de nota fiscal desconhecido: '.$provider.'.');
        }

        return app($class);
    }

    /** Provedores para a tela, com o que cada um faz. */
    public function providers(): array
    {
        $out = [];
        foreach (self::DRIVERS as $key => $class) {
            $d = app($class);
            $out[] = [
                'provider' => $key,
                'name' => $d->label,
                'models' => $d->models,
                'fields' => $d->fields,
                'offline_contingency' => $d->offlineContingency,
                'correction_models' => $d->correctionModels,
                'disable_models' => $d->disableModels,
            ];
        }

        return $out;
    }

    /** Campos do destinatário que a NF-e e a NFS-e pedem, guardados no contato. */
    public const ADDRESS_FIELDS = ['logradouro', 'numero', 'complemento', 'bairro', 'municipio', 'codigo_municipio', 'uf', 'cep', 'ie', 'im', 'email', 'telefone'];

    /**
     * Emite a nota da venda. CPF/CNPJ do consumidor é opcional na NFC-e e
     * obrigatório na NF-e, junto com o endereço, que vem em $destinatario e é
     * guardado no contato para a próxima venda.
     */
    public function issue(string $orderId, ?string $document = null, string $model = 'nfce', array $destinatario = []): array
    {
        $order = $this->order($orderId);
        if ($order->status === 'cancelled') {
            throw new InvalidArgumentException('Venda cancelada não pode ter nota emitida.');
        }
        $current = $this->fiscal($order);
        if (($current['status'] ?? null) === 'autorizado') {
            return $current;
        }
        if (in_array($current['status'] ?? '', self::QUERY_ONLY, true)) {
            // Já está no provedor: consultar, nunca emitir de novo.
            return $this->refresh($orderId);
        }
        $c = $this->config((string) $order->tenant_id, $order->store_id ?? null);
        $driver = $this->driver((string) $c->nfe_provider);
        if (! in_array($model, $driver->models, true)) {
            throw new InvalidArgumentException($driver->label.' não emite '.mb_strtoupper($model).' neste sistema. Escolha outro provedor em Configurações › Fiscal.');
        }
        $sale = $this->sale($order, $c, $document, $destinatario, $model);
        try {
            $result = $driver->issue($sale, $model);
        } catch (ConnectionException) {
            // A venda já está fechada e não pode esperar a SEFAZ nem a internet.
            return $this->pending($order, $c, $document, $model, 'Sem comunicação com o provedor da nota. Ela fica pendente e o sistema tenta de novo sozinho.', $destinatario);
        }

        return $this->store($order, $result, $document, destinatario: $destinatario);
    }

    /** Consulta a nota no provedor e atualiza a venda. */
    public function refresh(string $orderId): array
    {
        $order = $this->order($orderId);
        $c = $this->config((string) $order->tenant_id, $order->store_id ?? null);
        $fiscal = $this->fiscal($order);
        try {
            $result = $this->driver((string) $c->nfe_provider)->refresh($order, $c, $fiscal);
        } catch (ConnectionException) {
            return $this->pending($order, $c, null, (string) ($fiscal['modelo'] ?? 'nfce'), 'Sem comunicação com o provedor da nota. A consulta será repetida sozinha.');
        }

        return $this->store($order, $result, null);
    }

    /** Cancela a nota autorizada. O prazo é da SEFAZ, não do sistema. */
    public function cancel(string $orderId, string $reason): array
    {
        $order = $this->order($orderId);
        $reason = trim($reason);
        if (mb_strlen($reason) < 15 || mb_strlen($reason) > 255) {
            throw new InvalidArgumentException('A justificativa do cancelamento precisa ter entre 15 e 255 caracteres.');
        }
        $c = $this->config((string) $order->tenant_id, $order->store_id ?? null);
        $result = $this->driver((string) $c->nfe_provider)->cancel($order, $c, $this->fiscal($order), $reason);

        return $this->store($order, $result, null);
    }

    /** Limite de cartas de correção por nota fixado pela SEFAZ. */
    public const MAX_CORRECTIONS = 20;

    /**
     * Carta de correção (CC-e) da NF-e autorizada. Corrige texto (endereço,
     * transporte, dados adicionais), nunca valor, imposto, quantidade ou quem
     * vende e quem compra: nesses casos o caminho é cancelar ou devolver.
     * A última carta substitui as anteriores, então o texto deve repetir tudo
     * o que continua valendo.
     */
    public function correct(string $orderId, string $text): array
    {
        $order = $this->order($orderId);
        $text = trim(preg_replace('/\s+/u', ' ', $text) ?? '');
        if (mb_strlen($text) < 15 || mb_strlen($text) > 1000) {
            throw new InvalidArgumentException('O texto da carta de correção precisa ter entre 15 e 1000 caracteres.');
        }
        $fiscal = $this->fiscal($order);
        if (($fiscal['status'] ?? null) !== 'autorizado') {
            throw new InvalidArgumentException('Só nota autorizada recebe carta de correção.');
        }
        $model = (string) ($fiscal['modelo'] ?? 'nfce');
        $c = $this->config((string) $order->tenant_id, $order->store_id ?? null);
        $driver = $this->driver((string) ($fiscal['provider'] ?? $c->nfe_provider));
        if (! in_array($model, $driver->correctionModels, true)) {
            throw new InvalidArgumentException($model === 'nfe'
                ? $driver->label.' não envia carta de correção neste sistema.'
                : 'Carta de correção só existe para NF-e. Na '.mb_strtoupper($model).', o caminho é cancelar (no prazo) ou fazer a devolução.');
        }
        $letters = array_values((array) ($fiscal['cartas_correcao'] ?? []));
        $done = count(array_filter($letters, fn ($l) => ($l['status'] ?? null) === 'autorizado'));
        if ($done >= self::MAX_CORRECTIONS) {
            throw new InvalidArgumentException('Esta nota já tem as '.self::MAX_CORRECTIONS.' cartas de correção que a SEFAZ aceita.');
        }
        $result = $driver->correct($order, $c, $fiscal, $text, $done + 1);
        $letters[] = $result + ['texto' => $text, 'em' => now()->utc()->toIso8601String()];
        $data = $this->store($order, ['cartas_correcao' => $letters], null);
        if (($result['status'] ?? null) !== 'autorizado') {
            throw new InvalidArgumentException('A SEFAZ não aceitou a carta de correção: '.($result['mensagem'] ?? 'sem motivo informado').'.');
        }

        return $data;
    }

    /**
     * Inutiliza uma faixa de numeração que pulou (nota rejeitada que não vai ser
     * reemitida com o mesmo número, falha do sistema). Fica registrada para a
     * tela e para o contador.
     */
    public function disable(string $tenantId, ?string $userId, string $model, string $serie, int $from, int $to, string $reason, ?string $storeId = null): array
    {
        $reason = trim($reason);
        $serie = trim($serie);
        if (! in_array($model, ['nfe', 'nfce'], true)) {
            throw new InvalidArgumentException('Escolha NF-e ou NFC-e.');
        }
        if (! preg_match('/^\d{1,3}$/', $serie)) {
            throw new InvalidArgumentException('A série tem de 1 a 3 números.');
        }
        if ($from < 1 || $to < $from) {
            throw new InvalidArgumentException('O número final precisa ser igual ou maior que o inicial.');
        }
        if ($to - $from >= 10000) {
            throw new InvalidArgumentException('Inutilize no máximo 10.000 números de cada vez.');
        }
        if (mb_strlen($reason) < 15 || mb_strlen($reason) > 255) {
            throw new InvalidArgumentException('A justificativa precisa ter entre 15 e 255 caracteres.');
        }
        $c = $this->config($tenantId, $storeId);
        $driver = $this->driver((string) $c->nfe_provider);
        if (! in_array($model, $driver->disableModels, true)) {
            throw new InvalidArgumentException($driver->label.' não inutiliza numeração de '.mb_strtoupper($model).' neste sistema.');
        }
        $result = $driver->disable($c, $model, $serie, $from, $to, $reason);
        $row = [
            'id' => Schema::newId(), 'tenant_id' => $tenantId, 'provider' => (string) $c->nfe_provider, 'modelo' => $model,
            'ambiente' => $c->ambiente, 'serie' => $serie, 'numero_inicial' => $from, 'numero_final' => $to, 'justificativa' => $reason,
            'status' => (string) ($result['status'] ?? 'erro_autorizacao'), 'mensagem' => $result['mensagem'] ?? null,
            'xml_url' => $result['xml_url'] ?? null, 'created_by' => $userId, 'created_at' => now()->utc(),
        ];
        DB::table('fiscal_disablements')->insert($row);

        return $row;
    }

    /** Lojas e, de cada uma, o CNPJ próprio (filial) se tiver. */
    public function branches(string $tenantId): array
    {
        $rows = DB::table('fiscal_config')->where('tenant_id', $tenantId)->whereNotNull('store_id')->get()->keyBy('store_id');

        return DB::table('stores')->where('tenant_id', $tenantId)->orderBy('name')->get(['id', 'name', 'is_active'])
            ->map(function ($s) use ($rows) {
                $b = $rows[$s->id] ?? null;

                return ['store_id' => $s->id, 'store_name' => $s->name, 'store_active' => (bool) $s->is_active, 'branch' => $b ? array_intersect_key((array) $b,
                    array_flip(array_merge(['id', 'is_active'], array_diff(self::BRANCH_FIELDS, self::BRANCH_SECRETS)))) + [
                        'endereco' => json_decode((string) $b->endereco, true) ?: [], 'is_active' => (bool) $b->is_active,
                        'has_own_token' => (bool) ($b->nfe_api_key || $b->webmania_access_token || $b->webmania_nfse_token)] : null];
            })->all();
    }

    /** Tokens do provedor: a tela nunca recebe de volta; vazio ao salvar = mantém (ou usa o da matriz). */
    private const BRANCH_SECRETS = ['nfe_api_key', 'webmania_consumer_key', 'webmania_consumer_secret', 'webmania_access_token', 'webmania_access_token_secret', 'webmania_nfse_token', 'csc_token'];

    /** Liga, muda ou desliga o CNPJ próprio da loja. */
    public function saveBranch(string $tenantId, string $storeId, array $in): array
    {
        if (! DB::table('stores')->where('tenant_id', $tenantId)->where('id', $storeId)->exists()) {
            throw new InvalidArgumentException('Loja não encontrada.');
        }
        if (! DB::table('fiscal_config')->where('tenant_id', $tenantId)->whereNull('store_id')->exists()) {
            throw new InvalidArgumentException('Configure primeiro a matriz em Configurações › Fiscal.');
        }
        $cnpj = FiscalCodes::digits((string) ($in['cnpj'] ?? ''));
        if (strlen($cnpj) !== 14) {
            throw new InvalidArgumentException('O CNPJ da filial tem 14 números.');
        }
        $addr = (array) ($in['endereco'] ?? []);
        foreach (['street' => 'endereço', 'number' => 'número', 'neighborhood' => 'bairro', 'city' => 'cidade', 'state' => 'UF', 'zip_code' => 'CEP'] as $k => $label) {
            if (trim((string) ($addr[$k] ?? '')) === '') {
                throw new InvalidArgumentException('Preencha o '.$label.' da filial.');
            }
        }
        $row = ['cnpj' => $cnpj, 'is_active' => (bool) ($in['is_active'] ?? true), 'updated_at' => now()->utc(),
            'endereco' => json_encode(array_map(fn ($v) => mb_substr(trim((string) $v), 0, 120), array_intersect_key($addr, array_flip(['street', 'number', 'complement', 'neighborhood', 'city', 'state', 'zip_code']))), JSON_UNESCAPED_UNICODE)];
        foreach (['inscricao_estadual', 'razao_social', 'nome_fantasia', 'codigo_municipio_ibge', 'inscricao_municipal', 'csc_id'] as $k) {
            $row[$k] = mb_substr(trim((string) ($in[$k] ?? '')), 0, 255) ?: null;
        }
        foreach (['serie_nfce', 'numero_nfce', 'serie_nfe', 'numero_nfe', 'serie_nfse', 'numero_nfse'] as $k) {
            $row[$k] = max(str_starts_with($k, 'serie') ? 0 : 1, (int) ($in[$k] ?? 1));
        }
        foreach (self::BRANCH_SECRETS as $k) {
            if (trim((string) ($in[$k] ?? '')) !== '') {
                $row[$k] = trim((string) $in[$k]);
            }
        }
        $id = DB::table('fiscal_config')->where('tenant_id', $tenantId)->where('store_id', $storeId)->value('id');
        if ($id) {
            DB::table('fiscal_config')->where('id', $id)->update($row);
        } else {
            DB::table('fiscal_config')->insert($row + ['id' => Schema::newId(), 'tenant_id' => $tenantId, 'store_id' => $storeId,
                'nfe_provider' => null, 'ambiente' => null, 'created_at' => now()->utc()]);
        }

        return collect($this->branches($tenantId))->firstWhere('store_id', $storeId);
    }

    /** Inutilizações já feitas pela empresa, da mais nova para a mais antiga. */
    public function disablements(string $tenantId): array
    {
        return DB::table('fiscal_disablements')->where('tenant_id', $tenantId)->orderByDesc('created_at')->limit(100)->get()
            ->map(fn ($r) => (array) $r)->all();
    }

    /**
     * Manda a logo da empresa para o provedor da nota. Só PNG até 200x200 (o que a Focus aceita);
     * sem emissão fiscal ativa não faz nada.
     */
    public function sendLogo(string $tenantId, ?string $base64): array
    {
        $c = DB::table('fiscal_config')->where('tenant_id', $tenantId)->whereNull('store_id')->first();
        if (! $c || ! $c->is_active || ! in_array($c->nfe_provider, self::PROVIDERS, true)) {
            return ['ok' => null, 'message' => 'Emissão fiscal desligada: a logo fica só no sistema e no comprovante.'];
        }
        $png = null;
        if ($base64 !== null && $base64 !== '') {
            $png = base64_decode(preg_replace('#^data:image/png;base64,#', '', $base64), true);
            $size = $png !== false && strlen($png) <= 300_000 ? @getimagesizefromstring($png) : false;
            if (! $size || $size[2] !== IMAGETYPE_PNG || $size[0] > 200 || $size[1] > 200) {
                throw new InvalidArgumentException('A logo da nota precisa ser PNG de até 200x200.');
            }
        }

        return $this->driver((string) $c->nfe_provider)->sendLogo($c, $png);
    }

    public function test(string $tenantId): array
    {
        $c = $this->config($tenantId);

        return $this->driver((string) $c->nfe_provider)->test($c);
    }

    // ------------------------------------------------------------------ venda

    /** Monta a venda no formato que os drivers entendem (itens, desconto rateado, pagamentos). */
    public function sale(object $order, object $config, ?string $document, array $destinatario = [], string $model = 'nfce'): FiscalSale
    {
        $items = DB::table('service_order_items as i')
            ->leftJoin('products as p', 'p.id', '=', 'i.product_id')
            ->where('i.service_order_id', $order->id)
            ->get(['i.*', 'p.ncm', 'p.cfop', 'p.cst', 'p.origin', 'p.sku', 'p.internal_code', 'p.gtin', 'p.barcode', 'p.nbs']);
        if ($items->isEmpty()) {
            throw new InvalidArgumentException('A venda não tem itens.');
        }
        // Base do rateio: valor de cada item já sem o desconto dado no próprio item
        $gross = (float) $items->sum(fn ($i) => round((float) $i->quantity * (float) $i->unit_price - (float) ($i->discount ?? 0), 2));
        $discount = (float) $order->discount_value;
        $left = round($discount, 2);
        $rows = [];
        $forTax = [];
        foreach ($items->values() as $n => $i) {
            $value = round((float) $i->quantity * (float) $i->unit_price, 2);
            $itemDiscount = round((float) ($i->discount ?? 0), 2);
            $net = round($value - $itemDiscount, 2);
            // Rateia o desconto da venda entre os itens (o último leva o arredondamento)
            $share = $n === $items->count() - 1 ? $left : ($gross > 0 ? round($discount * $net / $gross, 2) : 0);
            $left = round($left - $share, 2);
            $share = round($share + $itemDiscount, 2);
            $ncm = FiscalCodes::digits((string) $i->ncm);
            // Serviço (NFS-e) não tem NCM: o código dele é o da lista de serviços, na configuração fiscal.
            if (strlen($ncm) !== 8 && $model !== 'nfse') {
                throw new InvalidArgumentException('O item "'.$i->description.'" está sem NCM (8 dígitos). Preencha no cadastro do produto.');
            }
            $gtin = FiscalCodes::digits((string) ($i->gtin ?: $i->barcode));
            $rows[] = [
                'numero' => $n + 1,
                'codigo' => (string) ($i->sku ?: $i->internal_code ?: substr((string) ($i->product_id ?: $i->id), 0, 20)),
                'descricao' => mb_substr((string) $i->description, 0, 120),
                'ncm' => $ncm,
                'cfop' => FiscalCodes::digits((string) ($i->cfop ?: '5102')),
                'cest' => null,
                'unidade' => 'UN',
                'quantidade' => (float) $i->quantity,
                'valor_unitario' => (float) $i->unit_price,
                'valor_bruto' => $value,
                'desconto' => $share > 0 ? $share : 0.0,
                'origem' => preg_match('/^[0-8]$/', (string) $i->origin) ? (string) $i->origin : (in_array($i->origin, ['imported', 'foreign'], true) ? '1' : '0'),
                'cst' => (string) ($i->cst ?: '102'),
                'gtin' => in_array(strlen($gtin), [8, 12, 13, 14], true) ? $gtin : null,
                'nbs' => FiscalCodes::digits((string) ($i->nbs ?? '')) ?: null,
            ];
            $forTax[] = ['product_id' => $i->product_id, 'description' => $i->description, 'quantity' => (float) $i->quantity,
                'total' => round($value - ($share > 0 ? $share : 0), 2)];
        }

        $payments = [];
        foreach (json_decode((string) $order->payment_details, true) ?: [] as $p) {
            $tpag = FiscalCodes::tpag($p['method'] ?? null);
            $card = in_array($p['method'] ?? '', PdvService::CARD_METHODS, true);
            $cnpj = FiscalCodes::digits((string) ($p['tef_acquirer_cnpj'] ?? ''));
            $payments[] = [
                'tpag' => $tpag,
                'valor' => (float) ($p['received'] ?? $p['amount'] ?? 0),
                'integrado' => $card && ! empty($p['tef_transaction_id']),
                'bandeira' => $card ? FiscalCodes::tband($p['tef_brand'] ?? null) : null,
                'autorizacao' => ! empty($p['tef_authorization']) ? (string) $p['tef_authorization'] : null,
                'credenciadora' => strlen($cnpj) === 14 ? $cnpj : null,
                'terminal' => ! empty($p['tef_terminal_serial']) ? (string) $p['tef_terminal_serial'] : null,
                'descricao' => $tpag === '99' ? mb_substr((string) ($p['method'] ?? 'Outros'), 0, 60) : null,
            ];
        }
        if (! $payments) {
            $payments[] = ['tpag' => '01', 'valor' => (float) $order->total_value, 'integrado' => false,
                'bandeira' => null, 'autorizacao' => null, 'credenciadora' => null, 'terminal' => null, 'descricao' => null];
        }

        $doc = FiscalCodes::digits((string) $document);
        $doc = in_array(strlen($doc), [11, 14], true) ? $doc : null;
        $name = null;
        $customer = [];
        if ($order->contact_id) {
            $contact = DB::table('contacts')->where('id', $order->contact_id)->first(['name', 'metadata']);
            $name = $contact?->name;
            $meta = json_decode((string) ($contact->metadata ?? ''), true) ?: [];
            $customer = is_array($meta['endereco'] ?? null) ? $meta['endereco'] : [];
        }
        // O que o caixa digitou agora vale mais do que o que estava guardado.
        $informado = $this->address($destinatario);
        $customer = array_replace($customer, $informado);
        $name = trim((string) ($destinatario['nome'] ?? '')) ?: $name;
        if ($informado && $order->contact_id) {
            $this->saveAddress((string) $order->contact_id, $customer);
        }

        return new FiscalSale(
            order: $order,
            config: $config,
            items: $rows,
            payments: $payments,
            total: (float) $order->total_value,
            discount: $discount,
            document: $doc,
            name: $name,
            customer: $customer,
            ibsCbs: $this->ibsCbs((string) $order->tenant_id, $config, $forTax),
        );
    }

    /**
     * CBS e IBS de cada item pela calculadora oficial da Receita, para irem na nota.
     * Só no regime regular (no Simples vão dentro do DAS). Nunca trava a nota: se a
     * calculadora não responder ou algum item não puder ir, a nota sai sem o grupo, como antes.
     *
     * @return array{items?: array<int, array<string, mixed>>, totals?: array<string, float>}
     */
    private function ibsCbs(string $tenantId, object $config, array $items): array
    {
        if (in_array($config->regime_tributario ?? null, TaxEstimator::SIMPLES, true)) {
            return [];
        }
        try {
            $est = app(TaxEstimator::class)->estimate($tenantId, $items);
        } catch (\Throwable $e) {
            report($e);

            return [];
        }
        $out = ['items' => [], 'totals' => ['base' => 0.0, 'cbs' => 0.0, 'ibs_uf' => 0.0, 'ibs_mun' => 0.0, 'ibs' => 0.0]];
        foreach ($est['items'] ?? [] as $l) {
            // Tudo ou nada: um item sem cálculo deixaria os totais da nota errados. E só
            // CST 000 (tributação integral) e 200 (alíquota reduzida), que o sistema sabe montar.
            if (($l['status'] ?? '') !== 'calculado' || ! in_array($l['cst'], ['000', '200'], true) || ($l['cst'] === '200' && empty($l['reducao']))) {
                return [];
            }
            $out['items'][(int) $l['numero']] = $l;
            foreach (['base', 'cbs', 'ibs_uf', 'ibs_mun', 'ibs'] as $k) {
                $out['totals'][$k] = round($out['totals'][$k] + (float) $l[$k], 2);
            }
        }

        return $out['items'] ? $out : [];
    }

    /** Só os campos de endereço conhecidos, sem vazio. */
    private function address(array $in): array
    {
        $out = [];
        foreach (self::ADDRESS_FIELDS as $f) {
            $v = trim((string) ($in[$f] ?? ''));
            if ($v !== '') {
                $out[$f] = $v;
            }
        }

        return $out;
    }

    /** Guarda o endereço no contato, para a próxima NF-e não ser digitada de novo. */
    private function saveAddress(string $contactId, array $address): void
    {
        $contact = DB::table('contacts')->where('id', $contactId)->first(['metadata']);
        if (! $contact) {
            return;
        }
        $meta = json_decode((string) ($contact->metadata ?? ''), true) ?: [];
        $meta['endereco'] = $address;
        DB::table('contacts')->where('id', $contactId)->update(['metadata' => json_encode($meta, JSON_UNESCAPED_UNICODE)]);
    }

    /** Mantido para compatibilidade: o corpo da NFC-e no formato da Focus NFe. */
    public function payload(object $order, object $c, ?string $document): array
    {
        return app(FocusNfeDriver::class)->payload($this->sale($order, $c, $document));
    }

    // --------------------------------------------------------------- webhook

    /** Endereço que o provedor chama quando a nota muda de situação. */
    public static function webhookUrl(string $tenantId): string
    {
        return rtrim((string) config('app.url'), '/').'/api/webhooks/fiscal/'.$tenantId.'/'.self::webhookSecret($tenantId);
    }

    public static function webhookSecret(string $tenantId): string
    {
        return substr(hash_hmac('sha256', 'fiscal-webhook:'.$tenantId, (string) config('app.key')), 0, 32);
    }

    /**
     * Aviso do provedor. Como em todo webhook do sistema, ele só diz QUAL nota
     * mudou: a situação é consultada de novo na API antes de ser gravada.
     */
    public function webhook(string $tenantId, string $secret, array $data): array
    {
        if (! hash_equals(self::webhookSecret($tenantId), $secret)) {
            throw new InvalidArgumentException('Aviso inválido.');
        }
        $keys = array_filter([
            (string) ($data['uuid'] ?? ''),
            (string) ($data['chave'] ?? ''),
            (string) ($data['ID'] ?? $data['id'] ?? ''),
        ]);
        if (! $keys) {
            return ['ok' => false, 'message' => 'Aviso sem identificação da nota.'];
        }
        $order = null;
        foreach ($keys as $key) {
            $order = DB::table('service_orders')->where('tenant_id', $tenantId)
                ->where(fn ($q) => $q->where('id', $key)->orWhere('fiscal_data', 'like', '%'.$key.'%'))
                ->first(['id']);
            if ($order) {
                break;
            }
        }
        if (! $order) {
            // Nota avulsa (devolução, remessa etc.).
            $notes = app(FiscalNoteService::class);
            foreach ($keys as $key) {
                if ($id = $notes->findByKey($tenantId, $key)) {
                    return ['ok' => true, 'status' => $notes->refreshSystem($tenantId, $id)['fiscal_data']['status'] ?? null];
                }
            }

            return ['ok' => false, 'message' => 'Nota não encontrada nesta empresa.'];
        }
        $fiscal = $this->refresh((string) $order->id);

        return ['ok' => true, 'status' => $fiscal['status'] ?? null];
    }

    // ----------------------------------------------------------------- apoio

    /**
     * Reenvia ou consulta as notas que ficaram para trás (comando fiscal:retry).
     * A que já está no provedor é consultada; a que não saiu é emitida de novo.
     */
    public function retryPending(int $limit = 50, ?string $tenantId = null): array
    {
        $rows = DB::table('service_orders')->whereIn('receipt_type', ['nfce', 'nfe', 'nfse'])
            ->when($tenantId, fn ($q) => $q->where('tenant_id', $tenantId))
            ->where('status', '!=', 'cancelled')
            ->whereNotNull('fiscal_data')
            ->orderBy('created_at')->limit(max(1, $limit) * 4)->get(['id', 'tenant_id', 'fiscal_data']);
        $out = ['tentadas' => 0, 'autorizadas' => 0, 'pendentes' => 0, 'erros' => 0];
        foreach ($rows as $row) {
            $fiscal = json_decode((string) $row->fiscal_data, true) ?: [];
            if (! in_array($fiscal['status'] ?? '', self::RETRY_STATUSES, true)) {
                continue;
            }
            if ($out['tentadas'] >= $limit) {
                break;
            }
            $out['tentadas']++;
            try {
                $result = in_array($fiscal['status'] ?? '', self::QUERY_ONLY, true)
                    ? $this->refresh((string) $row->id)
                    : $this->issue((string) $row->id, $fiscal['documento'] ?? null, (string) ($fiscal['modelo'] ?? 'nfce'), (array) ($fiscal['destinatario'] ?? []));
                $status = $result['status'] ?? '';
                if ($status === 'autorizado') {
                    $out['autorizadas']++;
                } elseif (in_array($status, self::RETRY_STATUSES, true)) {
                    $out['pendentes']++;
                } else {
                    $out['erros']++;
                }
            } catch (ConnectionException) {
                $out['pendentes']++;
            } catch (InvalidArgumentException) {
                $out['erros']++;
            }
        }

        return $out;
    }

    private function order(string $orderId): object
    {
        $order = DB::table('service_orders')->where('id', $orderId)->first();
        if (! $order) {
            throw new InvalidArgumentException('Venda não encontrada.');
        }

        return $order;
    }

    private function fiscal(object $order): array
    {
        return json_decode((string) $order->fiscal_data, true) ?: [];
    }

    /** Marca a nota como pendente de comunicação, sem travar a venda. */
    private function pending(object $order, object $c, ?string $document, string $model, string $message, array $destinatario = []): array
    {
        return $this->store($order, array_filter([
            'provider' => (string) $c->nfe_provider,
            'modelo' => $model,
            'ambiente' => $c->ambiente,
            'ref' => $this->driver((string) $c->nfe_provider)->ref($order, $model),
            'status' => 'pendente_comunicacao',
            'mensagem' => $message,
        ]), $document, true, $destinatario);
    }

    /** Grava a nota na venda, somando ao que já estava lá. */
    private function store(object $order, array $result, ?string $document, bool $countAttempt = false, array $destinatario = []): array
    {
        $previous = $this->fiscal($order);
        $data = array_replace($previous, $result, array_filter([
            'documento' => $document ? FiscalCodes::digits($document) : ($previous['documento'] ?? null),
            // Guardado para o reenvio automático repetir a nota com o mesmo destinatário.
            'destinatario' => $destinatario ?: ($previous['destinatario'] ?? null),
            'atualizado_em' => now()->utc()->toIso8601String(),
            'tentativas' => $countAttempt ? (int) ($previous['tentativas'] ?? 0) + 1 : ($previous['tentativas'] ?? null),
        ], fn ($v) => $v !== null));
        DB::table('service_orders')->where('id', $order->id)->update([
            'fiscal_data' => json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            'receipt_type' => (string) ($data['modelo'] ?? 'nfce'),
        ]);

        return $data;
    }
}
