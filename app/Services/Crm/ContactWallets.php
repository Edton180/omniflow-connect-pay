<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Crm;

use App\Data\DataException;
use App\Data\Store;
use Illuminate\Support\Facades\DB;

/**
 * Carteiras de clientes (Configurações › Atendimento › Carteira de clientes).
 *
 * - Única (pré-venda): um dono por contato (contacts.owner_id), com prazo opcional de 1 a 12 meses.
 * - Múltipla (pós-venda): um dono por fila/equipe (contact_wallets), cada equipe com o seu.
 * - Carteirização automática: quem assume o primeiro atendimento ou quem ganha o negócio no CRM vira dono.
 * - O atendimento novo do contato vai primeiro para o dono (TicketDistributor::give).
 */
class ContactWallets
{
    public const MODES = ['single', 'multiple'];

    public const AUTO = ['none', 'first_ticket', 'won'];

    /** Confere as opções da carteira antes de gravar a empresa. */
    public static function validateSettings(array $changes): array
    {
        if (array_key_exists('wallet_mode', $changes) && ! in_array($changes['wallet_mode'], self::MODES, true)) {
            throw new DataException('Tipo de carteira inválido.', 422);
        }
        if (array_key_exists('wallet_auto', $changes) && ! in_array($changes['wallet_auto'], self::AUTO, true)) {
            throw new DataException('Carteirização automática inválida.', 422);
        }
        if (array_key_exists('wallet_months', $changes)) {
            $m = (int) $changes['wallet_months'];
            if ($m < 0 || $m > 12) {
                throw new DataException('O prazo da carteira vai de 1 a 12 meses (ou sem prazo).', 422);
            }
            $changes['wallet_months'] = $m;
        }

        return $changes;
    }

    /** Fim do prazo para uma carteira que começa agora (null = sem prazo). */
    public static function until(?string $tenantId): ?string
    {
        $months = (int) DB::table('tenants')->where('id', $tenantId)->value('wallet_months');

        return $months > 0 ? now()->addMonths($months)->toDateTimeString() : null;
    }

    /** Dono do contato para esta fila: carteira da fila (múltipla) e, sem ela, o dono único. */
    public static function ownerFor(string $contactId, ?string $queueId): ?string
    {
        $active = fn ($q, string $col) => $q->where(fn ($w) => $w->whereNull($col)->orWhere($col, '>', now()));
        if ($queueId) {
            $user = $active(DB::table('contact_wallets')->where('contact_id', $contactId)->where('queue_id', $queueId), 'expires_at')->value('user_id');
            if ($user) {
                return (string) $user;
            }
        }
        $owner = $active(DB::table('contacts')->where('id', $contactId), 'owner_until')->value('owner_id');

        return $owner ? (string) $owner : null;
    }

    /**
     * Carteirização automática. $trigger = first_ticket (atendimento assumido) ou won (negócio ganho).
     * Só preenche carteira vazia ou vencida: nunca tira o contato de outro dono.
     */
    public static function claim(?string $tenantId, ?string $contactId, ?string $userId, ?string $queueId, string $trigger): void
    {
        if (! $tenantId || ! $contactId || ! $userId) {
            return;
        }
        $t = DB::table('tenants')->where('id', $tenantId)->first(['wallet_mode', 'wallet_auto']);
        if (! $t || ($t->wallet_auto ?? 'none') !== $trigger) {
            return;
        }
        $until = self::until($tenantId);
        if (($t->wallet_mode ?? 'single') === 'multiple') {
            if (! $queueId) {
                return;
            }
            $row = DB::table('contact_wallets')->where('contact_id', $contactId)->where('queue_id', $queueId)->first();
            if ($row && ($row->expires_at === null || $row->expires_at > now())) {
                return;
            }
            $row
                ? Store::system()->update('contact_wallets', $row->id, ['user_id' => $userId, 'expires_at' => $until])
                : Store::system()->insert('contact_wallets', ['tenant_id' => $tenantId, 'contact_id' => $contactId, 'queue_id' => $queueId,
                    'user_id' => $userId, 'expires_at' => $until]);

            return;
        }
        $c = DB::table('contacts')->where('id', $contactId)->where('tenant_id', $tenantId)->first(['owner_id', 'owner_until']);
        if (! $c || ($c->owner_id && ($c->owner_until === null || $c->owner_until > now()))) {
            return;
        }
        Store::system()->update('contacts', $contactId, ['owner_id' => $userId, 'owner_until' => $until]);
    }

    /** Carteiras vencidas voltam a ficar sem dono. Retorna quantas foram liberadas. */
    public static function expire(): int
    {
        $n = DB::table('contacts')->whereNotNull('owner_until')->where('owner_until', '<=', now())
            ->update(['owner_id' => null, 'owner_until' => null]);

        return $n + DB::table('contact_wallets')->whereNotNull('expires_at')->where('expires_at', '<=', now())->delete();
    }
}
