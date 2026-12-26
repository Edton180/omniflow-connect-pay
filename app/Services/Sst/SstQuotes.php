<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Sst;

use App\Data\DataException;
use App\Data\Schema;
use App\Data\Store;
use App\Data\Viewer;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Proposta comercial da clínica de SST: valor fixo, por vida e tabela de preços. Vai por link (mandado
 * pelo WhatsApp); quem recebe aceita ou recusa na página pública. No aceite, a empresa entra no cadastro
 * (se ainda não estava) e o contrato é criado com os mesmos preços, pronto para o pré-faturamento.
 */
class SstQuotes
{
    public static function list(string $tenantId): array
    {
        return DB::table('sst_quotes as q')->leftJoin('sst_companies as c', 'c.id', '=', 'q.company_id')->where('q.tenant_id', $tenantId)
            ->orderByDesc('q.created_at')->limit(300)->get(['q.*', 'c.name as company'])
            ->map(function ($q) {
                $q->items = json_decode($q->items, true) ?: [];
                unset($q->public_hash, $q->decided_ip);

                return $q;
            })->all();
    }

    public static function save(Viewer $viewer, string $tenantId, array $in): object
    {
        $companyId = ($in['company_id'] ?? null) ?: null;
        $company = $companyId ? SstBilling::company($tenantId, (string) $companyId) : null;
        $name = mb_substr(trim((string) ($in['prospect_name'] ?? '')) ?: (string) ($company->name ?? ''), 0, 160);
        if ($name === '') {
            throw new DataException('Diga para qual empresa é a proposta.', 422, 'missing_fields');
        }
        $doc = preg_replace('/\D/', '', (string) ($in['prospect_document'] ?? ($company->document ?? '')));
        if ($doc !== '' && ! (strlen($doc) === 14 ? SstRules::validCnpj($doc) : (strlen($doc) === 11 && SstRules::validCpf($doc)))) {
            throw new DataException('CNPJ ou CPF inválido.', 422, 'invalid_value');
        }
        $valid = SstBilling::date($in['valid_until'] ?? null) ?? now()->addDays(15)->toDateString();
        $money = fn ($k) => max(0, round((float) ($in[$k] ?? 0), 2));
        $lives = max(0, (int) ($in['lives'] ?? 0));
        $row = [
            'company_id' => $company?->id, 'prospect_name' => $name, 'prospect_document' => $doc ?: null,
            'contact_name' => mb_substr(trim((string) ($in['contact_name'] ?? ($company->contact_name ?? ''))), 0, 120) ?: null,
            'phone' => preg_replace('/\D/', '', (string) ($in['phone'] ?? ($company->phone ?? ''))) ?: null,
            'email' => mb_substr(trim((string) ($in['email'] ?? ($company->email ?? ''))), 0, 160) ?: null,
            'lives' => $lives, 'monthly_fee' => $money('monthly_fee'), 'price_per_life' => $money('price_per_life'),
            'items' => json_encode(SstBilling::prices($tenantId, (array) ($in['items'] ?? [])), JSON_UNESCAPED_UNICODE),
            'monthly_total' => round($money('monthly_fee') + $money('price_per_life') * $lives, 2),
            'valid_until' => $valid, 'notes' => mb_substr(trim((string) ($in['notes'] ?? '')), 0, 3000) ?: null, 'updated_at' => now(),
        ];
        $id = (string) ($in['id'] ?? '');
        if ($id !== '') {
            $q = self::find($tenantId, $id);
            if (! in_array($q->status, ['draft', 'sent'], true)) {
                throw new DataException('Proposta já respondida: crie outra.', 409, 'decided');
            }
            DB::table('sst_quotes')->where('id', $id)->update($row);
        } else {
            $id = Schema::newId();
            $seq = DB::table('sst_quotes')->where('tenant_id', $tenantId)->whereYear('created_at', now()->year)->count() + 1;
            DB::table('sst_quotes')->insert($row + ['id' => $id, 'tenant_id' => $tenantId, 'number' => sprintf('%d-%04d', now()->year, $seq), 'status' => 'draft',
                'created_by' => $viewer->id, 'created_at' => now()]);
        }

        return collect(self::list($tenantId))->firstWhere('id', $id);
    }

    /** Novo link (o anterior deixa de abrir) e, se pedir, envio pelo WhatsApp. */
    public static function send(Viewer $viewer, string $tenantId, string $id, bool $whatsapp): array
    {
        $q = self::find($tenantId, $id);
        if (! in_array($q->status, ['draft', 'sent'], true)) {
            throw new DataException('Proposta já respondida.', 409, 'decided');
        }
        $key = Str::random(40);
        DB::table('sst_quotes')->where('id', $q->id)->update(['public_hash' => hash('sha256', $key), 'status' => 'sent', 'updated_at' => now()]);
        $url = rtrim((string) config('app.url'), '/').'/proposta-sst/'.$key;
        $note = null;
        if ($whatsapp) {
            $clinic = (string) DB::table('tenants')->where('id', $tenantId)->value('name');
            $body = 'Olá'.($q->contact_name ? ", {$q->contact_name}" : '')."! Segue a proposta de Segurança e Saúde no Trabalho da {$clinic} para {$q->prospect_name}. "
                .'Veja os valores e responda por aqui: '.$url;
            $note = SstPortal::whatsapp($tenantId, fn () => self::contact($tenantId, $q), $body, $viewer->id);
        }

        return ['url' => $url, 'sent' => $whatsapp && $note === null, 'note' => $note];
    }

    public static function delete(string $tenantId, string $id): array
    {
        $q = self::find($tenantId, $id);
        if ($q->status === 'accepted') {
            throw new DataException('Proposta aceita não é apagada: ela originou o contrato.', 409, 'accepted');
        }
        DB::table('sst_quotes')->where('id', $q->id)->delete();

        return ['ok' => true];
    }

    // ------------------------------------------------------------------ página pública

    public static function public(string $key): array
    {
        $q = self::byKey($key);
        if (! $q->viewed_at) {
            DB::table('sst_quotes')->where('id', $q->id)->update(['viewed_at' => now()]);
        }
        $t = DB::table('tenants')->where('id', $q->tenant_id)->first(['name', 'logo_url', 'primary_color']);

        return [
            'clinic' => ['name' => $t->name, 'logo_url' => $t->logo_url, 'color' => $t->primary_color],
            'quote' => [
                'number' => $q->number, 'prospect_name' => $q->prospect_name, 'contact_name' => $q->contact_name, 'lives' => (int) $q->lives,
                'monthly_fee' => (float) $q->monthly_fee, 'price_per_life' => (float) $q->price_per_life, 'monthly_total' => (float) $q->monthly_total,
                'items' => array_map(fn ($i) => ['kind' => $i['kind'], 'description' => $i['description'], 'price' => $i['price']], json_decode($q->items, true) ?: []),
                'valid_until' => $q->valid_until, 'notes' => $q->notes, 'status' => $q->status === 'sent' && $q->valid_until < now()->toDateString() ? 'expired' : $q->status,
                'decided_at' => $q->decided_at, 'decided_name' => $q->decided_name,
            ],
        ];
    }

    public static function decide(string $key, bool $accept, string $name, ?string $reason, ?string $ip): array
    {
        $name = mb_substr(trim($name), 0, 120);
        if (mb_strlen($name) < 3) {
            throw new DataException('Escreva seu nome completo.', 422, 'missing_fields');
        }
        $id = DB::transaction(function () use ($key, $accept, $name, $reason, $ip) {
            $q = DB::table('sst_quotes')->where('public_hash', hash('sha256', $key))->lockForUpdate()->first();
            if (! $q) {
                throw new DataException('Proposta não encontrada.', 404, 'not_found');
            }
            if ($q->status !== 'sent') {
                throw new DataException('Esta proposta já foi respondida.', 409, 'decided');
            }
            if ($q->valid_until < now()->toDateString()) {
                throw new DataException('O prazo desta proposta acabou. Peça uma nova à clínica.', 410, 'expired');
            }
            $values = ['status' => $accept ? 'accepted' : 'rejected', 'decided_at' => now(), 'decided_name' => $name, 'decided_ip' => $ip ? mb_substr($ip, 0, 45) : null,
                'reject_reason' => $accept ? null : (mb_substr(trim((string) $reason), 0, 500) ?: null), 'updated_at' => now()];
            if ($accept) {
                $values += self::contract($q);
            }
            DB::table('sst_quotes')->where('id', $q->id)->update($values);
            $label = $accept ? 'aceita' : 'recusada';
            DB::table('tasks')->insert(['id' => Schema::newId(), 'tenant_id' => $q->tenant_id, 'title' => mb_substr("Proposta {$q->number} {$label} por {$name} ({$q->prospect_name})", 0, 255),
                'description' => $accept ? 'O contrato foi criado em Segurança do Trabalho › Faturamento. Confira o dia do faturamento, a categoria e o centro de custo.'
                    : 'Motivo: '.($values['reject_reason'] ?? 'não informado').'.',
                'due_at' => now()->addDay()->format('Y-m-d H:i:s'), 'status' => 'pending', 'priority' => $accept ? 'high' : 'medium',
                'assigned_to' => $q->created_by, 'created_at' => now(), 'updated_at' => now()]);

            return $q->id;
        });

        return ['ok' => true, 'status' => $accept ? 'accepted' : 'rejected', 'id' => $id];
    }

    /** Empresa (cadastrada no aceite, se ainda não existia) e contrato com os preços da proposta. */
    private static function contract(object $q): array
    {
        $companyId = $q->company_id;
        if (! $companyId) {
            $doc = (string) $q->prospect_document;
            $companyId = $doc !== '' ? DB::table('sst_companies')->where('tenant_id', $q->tenant_id)->where('document', $doc)->value('id') : null;
            $companyId ??= Store::system()->insert('sst_companies', ['tenant_id' => $q->tenant_id, 'name' => $q->prospect_name, 'doc_type' => strlen($doc) === 11 ? 'cpf' : 'cnpj',
                'document' => $doc ?: null, 'contact_name' => $q->contact_name, 'phone' => $q->phone, 'email' => $q->email, 'is_active' => true])['id'];
        }
        $contract = Schema::newId();
        DB::table('sst_contracts')->insert(['id' => $contract, 'tenant_id' => $q->tenant_id, 'company_id' => $companyId, 'title' => "Contrato da proposta {$q->number}",
            'status' => 'active', 'monthly_fee' => $q->monthly_fee, 'price_per_life' => $q->price_per_life, 'min_lives' => 0, 'starts_on' => now()->toDateString(),
            'billing_day' => 1, 'due_days' => 10, 'quote_id' => $q->id, 'created_by' => $q->created_by, 'created_at' => now(), 'updated_at' => now()]);
        foreach (json_decode($q->items, true) ?: [] as $p) {
            DB::table('sst_contract_prices')->insert(['id' => Schema::newId(), 'tenant_id' => $q->tenant_id, 'contract_id' => $contract, 'kind' => $p['kind'],
                'exam_id' => $p['exam_id'] ?? null, 'course_id' => $p['course_id'] ?? null, 'program_kind' => $p['program_kind'] ?? null,
                'description' => $p['description'], 'price' => $p['price'], 'created_at' => now(), 'updated_at' => now()]);
        }

        return ['company_id' => $companyId, 'contract_id' => $contract];
    }

    private static function contact(string $tenantId, object $q): ?string
    {
        if ($q->company_id) {
            return SstPortal::companyContact(DB::table('sst_companies')->where('id', $q->company_id)->first());
        }
        $phone = preg_replace('/\D/', '', (string) $q->phone);
        if (strlen($phone) < 10) {
            return null;
        }
        $phone = strlen($phone) <= 11 ? '55'.$phone : $phone;
        $id = DB::table('contacts')->where('tenant_id', $tenantId)->where('phone', $phone)->value('id');
        if (! $id) {
            $id = Schema::newId();
            DB::table('contacts')->insert(['id' => $id, 'tenant_id' => $tenantId, 'name' => $q->contact_name ?: $q->prospect_name, 'phone' => $phone, 'created_at' => now(), 'updated_at' => now()]);
        }

        return $id;
    }

    private static function byKey(string $key): object
    {
        if (strlen($key) !== 40) {
            throw new DataException('Proposta não encontrada.', 404, 'not_found');
        }

        return DB::table('sst_quotes')->where('public_hash', hash('sha256', $key))->first() ?? throw new DataException('Proposta não encontrada.', 404, 'not_found');
    }

    private static function find(string $tenantId, string $id): object
    {
        return DB::table('sst_quotes')->where('tenant_id', $tenantId)->where('id', $id)->first() ?? throw new DataException('Proposta não encontrada.', 404, 'not_found');
    }
}
