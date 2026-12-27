<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services;

use App\Data\Schema;
use App\Support\MediaStorage;
use Database\Seeders\DemoSeeder;
use Illuminate\Support\Facades\DB;

/**
 * Empresas de demonstração: a instalação nova já vem com empresas fictícias completas
 * (atendimento, CRM, vendas/PDV, financeiro, disparos, IA, Segurança do Trabalho...) para testar
 * tudo. O super admin desliga em Configurações: as empresas marcadas com tenants.is_demo e
 * tudo delas (usuários, conversas, vendas, arquivos de cadastro) são apagados. Ligar de novo
 * recria a demonstração do zero. A empresa do super admin nunca é tocada.
 */
class DemoCompanies
{
    /** Marca em system_settings: a instalação já decidiu (trouxe ou não) as empresas de demonstração. */
    public const DECIDED = 'demo_companies_decided';

    public const PASSWORD = 'demo12345';

    /**
     * Versão dos dados de demonstração. Subir sempre que o DemoSeeder ganhar dados novos: na próxima
     * atualização (db:seed), quem está com a demonstração ligada recebe as empresas recriadas.
     */
    public const DATA_VERSION = 4;

    private const VERSION_KEY = 'demo_companies_version';

    /** Logins da demonstração mostrados em Configurações. */
    public const LOGINS = [
        ['email' => 'dono@demo.omniflow', 'role' => 'Dono da empresa (administrador)'],
        ['email' => 'gerente@demo.omniflow', 'role' => 'Gerente (administradora)'],
        ['email' => 'atendente@demo.omniflow', 'role' => 'Atendente'],
        ['email' => 'lucas@demo.omniflow', 'role' => 'Atendente'],
        ['email' => 'patricia@demo.omniflow', 'role' => 'Atendente'],
        ['email' => 'medica@demo.omniflow', 'role' => 'Médica do trabalho (Segurança do Trabalho)'],
        ['email' => 'medico@demo.omniflow', 'role' => 'Médico examinador (Segurança do Trabalho)'],
        ['email' => 'engenheiro@demo.omniflow', 'role' => 'Engenheiro de segurança (Segurança do Trabalho)'],
        ['email' => 'tecnico@demo.omniflow', 'role' => 'Técnica de segurança (Segurança do Trabalho)'],
        ['email' => 'enfermeira@demo.omniflow', 'role' => 'Enfermeira do trabalho (Segurança do Trabalho)'],
        ['email' => 'fono@demo.omniflow', 'role' => 'Fonoaudióloga (Segurança do Trabalho)'],
        ['email' => 'parceiro@demo.omniflow', 'role' => 'Revenda (Loja do Centro)'],
        ['email' => 'vendas.centro@demo.omniflow', 'role' => 'Atendente da Loja do Centro'],
        ['email' => 'supervisor.centro@demo.omniflow', 'role' => 'Supervisor da Loja do Centro'],
        ['email' => 'atendente2.centro@demo.omniflow', 'role' => 'Atendente da Loja do Centro'],
        ['email' => 'medica.centro@demo.omniflow', 'role' => 'Equipe de SST da Loja do Centro (também medico., engenheiro., tecnico., enfermeira. e fono.centro@)'],
        ['email' => 'petfeliz@demo.omniflow', 'role' => 'Cliente da revenda (Pet Feliz)'],
        ['email' => 'atendente.pet@demo.omniflow', 'role' => 'Atendente da Pet Feliz'],
        ['email' => 'supervisor.pet@demo.omniflow', 'role' => 'Supervisor da Pet Feliz'],
        ['email' => 'atendente2.pet@demo.omniflow', 'role' => 'Atendente da Pet Feliz'],
        ['email' => 'medica.pet@demo.omniflow', 'role' => 'Equipe de SST da Pet Feliz (também medico., engenheiro., tecnico., enfermeira. e fono.pet@)'],
        ['email' => 'padaria@demo.omniflow', 'role' => 'Dono da Padaria Pão Quente (cliente da Loja do Centro)'],
        ['email' => 'revenda2@demo.omniflow', 'role' => 'Segunda revenda (Agência Conecta Digital)'],
        ['email' => 'academia@demo.omniflow', 'role' => 'Dona da Academia Movimento (cliente da Agência Conecta)'],
        ['email' => 'autocenter@demo.omniflow', 'role' => 'Dono do Auto Center Silva (cliente da Agência Conecta, em teste)'],
        ['email' => 'clinica@demo.omniflow', 'role' => 'Dono da Clínica Sorriso (em teste)'],
        ['email' => 'recepcao@demo.omniflow', 'role' => 'Recepção da Clínica Sorriso'],
        ['email' => 'supervisor.sorriso@demo.omniflow', 'role' => 'Supervisor da Clínica Sorriso'],
        ['email' => 'atendente2.sorriso@demo.omniflow', 'role' => 'Atendente da Clínica Sorriso'],
        ['email' => 'medica.sorriso@demo.omniflow', 'role' => 'Equipe de SST da Clínica Sorriso (também medico., engenheiro., tecnico., enfermeira. e fono.sorriso@)'],
    ];

    /** @return list<string> */
    public static function tenantIds(): array
    {
        return DB::table('tenants')->where('is_demo', true)->pluck('id')->map(fn ($v) => (string) $v)->all();
    }

    public static function enabled(): bool
    {
        return DB::table('tenants')->where('is_demo', true)->exists();
    }

    /** @return array{enabled: bool, companies: list<array{name: string, is_active: bool}>, logins: list<array{email: string, role: string}>, password: string} */
    public static function status(): array
    {
        $companies = DB::table('tenants')->where('is_demo', true)->orderByRaw("slug = 'demo-bella-moda' desc")->orderBy('name')->get(['name', 'is_active'])
            ->map(fn ($t) => ['name' => (string) $t->name, 'is_active' => (bool) $t->is_active])->all();

        return ['enabled' => $companies !== [], 'companies' => $companies, 'logins' => $companies ? self::LOGINS : [], 'password' => self::PASSWORD];
    }

    /**
     * Chamado pelo db:seed (instalação, atualização e cada início do Docker): só a instalação nova
     * ganha a demonstração, uma única vez. Quem já usa o sistema não recebe empresas fictícias
     * numa atualização; o super admin liga em Configurações quando quiser.
     */
    public static function installOnFirstRun(): bool
    {
        if (DB::table('system_settings')->where('key', self::DECIDED)->exists()) {
            self::refreshIfOutdated();

            return false;
        }
        $fresh = ! DB::table('tenants')->where('slug', '!=', 'master-admin')->exists() && ! DB::table('contacts')->exists();
        if ($fresh) {
            self::install();
        }
        self::markDecided();

        return $fresh;
    }

    public static function install(): void
    {
        if (self::enabled()) {
            return;
        }
        // Sobra de uma demonstração apagada pela metade (ou logins demo soltos) não pode travar a nova
        self::remove();
        DB::transaction(fn () => (new DemoSeeder)->install());
        self::markDecided();
        DB::table('system_settings')->where('key', self::VERSION_KEY)->delete();
        DB::table('system_settings')->insert(['id' => Schema::newId(), 'key' => self::VERSION_KEY, 'value' => (string) self::DATA_VERSION, 'created_at' => now(), 'updated_at' => now()]);
    }

    /** Demonstração ligada com dados de uma versão antiga: recria (são só dados fictícios). */
    public static function refreshIfOutdated(): bool
    {
        if (! self::enabled() || (int) DB::table('system_settings')->where('key', self::VERSION_KEY)->value('value') >= self::DATA_VERSION) {
            return false;
        }
        self::remove();
        self::install();

        return true;
    }

    /** Apaga as empresas de demonstração e tudo delas. Devolve quantas empresas saíram. */
    public static function remove(): int
    {
        $tenants = self::tenantIds();
        $users = DB::table('users')->where('email', 'like', '%@demo.omniflow')
            ->whereNotIn('id', DB::table('user_roles')->where('role', 'super_admin')->select('user_id'))
            ->where(fn ($q) => $q->whereIn('id', DB::table('profiles')->whereIn('tenant_id', $tenants)->select('id'))
                ->orWhereNotIn('id', DB::table('profiles')->whereNotNull('tenant_id')->select('id')))
            ->pluck('id')->map(fn ($v) => (string) $v)->all();
        if (! $tenants && ! $users) {
            return 0;
        }

        $db = DB::getDatabaseName();
        DB::statement('SET FOREIGN_KEY_CHECKS=0');
        try {
            // 1. Tudo que tem a empresa na linha
            foreach (self::tablesWithColumn($db, 'tenant_id') as $table) {
                if ($tenants) {
                    DB::table($table)->whereIn('tenant_id', $tenants)->delete();
                }
            }
            // 2. Os usuários da demonstração (perfil, papéis e o que for só deles)
            if ($users) {
                foreach (['profiles' => 'id', 'user_roles' => 'user_id', 'users' => 'id'] as $table => $col) {
                    DB::table($table)->whereIn($col, $users)->delete();
                }
            }
            if ($tenants) {
                DB::table('tenants')->whereIn('id', $tenants)->delete();
                foreach ($tenants as $id) {
                    MediaStorage::disk()->deleteDirectory("sst-docs/{$id}");
                }
            }
            // Planos de exemplo do super admin (sem empresa, marcados com features.demo); quem ainda usa fica sem plano
            $plans = DB::table('plans')->whereNull('tenant_id')->where('features->demo', true)->pluck('id')->all();
            if ($plans) {
                DB::table('tenants')->whereIn('plan_id', $plans)->update(['plan_id' => null]);
                DB::table('plans')->whereIn('id', $plans)->delete();
            }
            // 3. Linhas filhas sem tenant_id (mensagens, itens, destinatários...) pelas chaves estrangeiras
            self::sweepOrphans($db);
        } finally {
            DB::statement('SET FOREIGN_KEY_CHECKS=1');
        }

        return count($tenants);
    }

    private static function markDecided(): void
    {
        if (! DB::table('system_settings')->where('key', self::DECIDED)->exists()) {
            DB::table('system_settings')->insert(['id' => Schema::newId(), 'key' => self::DECIDED, 'value' => 'true', 'created_at' => now(), 'updated_at' => now()]);
        }
    }

    /** @return list<string> */
    private static function tablesWithColumn(string $db, string $column): array
    {
        return DB::table('information_schema.columns as c')
            ->join('information_schema.tables as t', fn ($j) => $j->on('t.table_schema', '=', 'c.table_schema')->on('t.table_name', '=', 'c.table_name'))
            ->where('c.table_schema', $db)->where('c.column_name', $column)->where('t.table_type', 'BASE TABLE')
            ->where('c.table_name', '!=', 'tenants')->select('c.table_name as name')->pluck('name')->map(fn ($v) => (string) $v)->all();
    }

    /**
     * Segue as chaves estrangeiras declaradas: linha que aponta para uma linha apagada sai junto
     * (ou fica com o campo vazio, quando a chave é ON DELETE SET NULL). Com as chaves ligadas
     * não existem órfãos antes, então só o que pertencia à demonstração é atingido.
     */
    private static function sweepOrphans(string $db): void
    {
        // Apelidos em minúsculas: o MySQL 8 devolve as colunas do information_schema em maiúsculas
        $fks = DB::table('information_schema.key_column_usage as k')
            ->join('information_schema.referential_constraints as r', fn ($j) => $j->on('r.constraint_name', '=', 'k.constraint_name')->on('r.constraint_schema', '=', 'k.table_schema'))
            ->where('k.table_schema', $db)->whereNotNull('k.referenced_table_name')
            ->get(['k.table_name as child', 'k.column_name as col', 'k.referenced_table_name as parent', 'k.referenced_column_name as pcol', 'r.delete_rule as rule']);

        for ($pass = 0; $pass < 10; $pass++) {
            $changed = 0;
            foreach ($fks as $fk) {
                if ($fk->child === $fk->parent) {
                    continue; // MySQL não apaga com subconsulta na própria tabela; as linhas da empresa já saíram pelo tenant_id
                }
                $orphans = DB::table($fk->child)->whereNotNull($fk->col)
                    ->whereNotExists(fn ($q) => $q->selectRaw('1')->from($fk->parent.' as p')->whereColumn('p.'.$fk->pcol, $fk->child.'.'.$fk->col));
                $changed += strtoupper((string) $fk->rule) === 'SET NULL' ? $orphans->update([$fk->col => null]) : $orphans->delete();
            }
            if ($changed === 0) {
                break;
            }
        }
    }
}
