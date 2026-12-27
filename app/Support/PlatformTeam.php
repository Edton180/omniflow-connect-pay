<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Support;

/**
 * Equipe da empresa do dono do sistema (Empresa Master). O super admin dá a cada pessoa da equipe
 * acesso a partes da plataforma. Cada parte é um papel "platform_<área>" em user_roles, ligado à
 * Empresa Master, e só o super admin dá ou tira. Servidor, backup, atualização, domínios,
 * configurações do sistema e gateways de pagamento continuam só do super admin (o dono).
 */
class PlatformTeam
{
    public const PREFIX = 'platform_';

    /** Áreas que o super admin pode liberar, com as tabelas que cada uma lê e altera. */
    public const AREAS = [
        'empresas' => [
            'label' => 'Empresas e usuários',
            'description' => 'Ver, criar e editar as empresas clientes (plano, validade, limites) e os usuários delas.',
            'tables' => ['tenants', 'profiles', 'user_roles', 'subscriptions', 'plans'],
        ],
        'revenda' => [
            'label' => 'Revenda',
            'description' => 'Ver as empresas parceiras, os clientes delas e os ganhos da revenda.',
            'tables' => ['tenants', 'partner_wallet_entries', 'plans'],
        ],
        'suporte' => [
            'label' => 'Suporte às empresas',
            'description' => 'Ver e atender as conversas, canais, CRM, produtos e ordens de serviço de todas as empresas e entrar como um usuário delas.',
            'tables' => [], // usa as regras das empresas: passa a ser administrador de todas
        ],
        'financeiro' => [
            'label' => 'Cobrança da plataforma',
            'description' => 'Ver a receita, as faturas e os comprovantes e dar baixa nos pagamentos das empresas.',
            'tables' => ['invoices', 'payments', 'subscriptions', 'plans', 'invoice_notifications', 'tenants'],
        ],
        'site' => [
            'label' => 'Aparência e site',
            'description' => 'Editar o site, a identidade visual e os temas do sistema.',
            'tables' => ['landing_page_settings', 'global_themes'],
        ],
    ];

    /** Colunas de plano, validade e limites que, além do super admin, só a área Empresas muda. */
    public const BILLING_AREAS = ['empresas', 'revenda'];

    public static function role(string $area): string
    {
        return self::PREFIX.$area;
    }

    public static function isRole(?string $role): bool
    {
        return is_string($role) && str_starts_with($role, self::PREFIX);
    }

    /** Área do papel ("platform_suporte" vira "suporte"), ou null se não for uma área conhecida. */
    public static function areaOf(?string $role): ?string
    {
        if (! self::isRole($role)) {
            return null;
        }
        $area = substr((string) $role, strlen(self::PREFIX));

        return isset(self::AREAS[$area]) ? $area : null;
    }

    /**
     * A área libera esta tabela pela API de dados? Apagar empresa continua só do super admin.
     *
     * @param  string[]  $areas
     */
    public static function coversTable(array $areas, string $table, string $op): bool
    {
        if ($table === 'tenants' && $op === 'delete') {
            return false;
        }
        foreach ($areas as $area) {
            if (in_array($table, self::AREAS[$area]['tables'] ?? [], true)) {
                return true;
            }
        }

        return false;
    }
}
