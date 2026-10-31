<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Database\Seeders;

use App\Data\Schema;
use App\Support\SuperAdmin;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

/**
 * Dados iniciais do sistema. Pode rodar quantas vezes quiser: só inclui o que
 * ainda não existe (não sobrescreve o que o administrador alterou).
 *
 *   php artisan db:seed --force
 *
 * Com OMNIFLOW_ADMIN_EMAIL e OMNIFLOW_ADMIN_PASSWORD no ambiente, cria também o
 * super administrador quando ainda não há nenhum.
 */
class DatabaseSeeder extends Seeder
{
    /** Tabelas com dados padrão (arquivos em database/seeders/data). */
    private const TABLES = [
        'system_settings' => 'key',
        'landing_page_settings' => null,
        'help_resources' => 'title',
        'global_themes' => 'slug',
    ];

    public function run(): void
    {
        foreach (self::TABLES as $table => $uniqueBy) {
            $this->seedTable($table, $uniqueBy);
        }

        $email = (string) env('OMNIFLOW_ADMIN_EMAIL', '');
        $password = (string) env('OMNIFLOW_ADMIN_PASSWORD', '');
        if ($email !== '' && $password !== '' && ! SuperAdmin::exists()) {
            SuperAdmin::create($email, $password, (string) env('OMNIFLOW_ADMIN_NAME', 'Administrador'));
            $this->command?->info("Super administrador criado: {$email}");
        }
    }

    private function seedTable(string $table, ?string $uniqueBy): void
    {
        $file = database_path("seeders/data/{$table}.json");
        if (! is_file($file) || ! Schema::has($table)) {
            return;
        }
        // Tabela de registro único (ex.: configurações da página inicial)
        if ($uniqueBy === null && DB::table($table)->exists()) {
            return;
        }
        $rows = json_decode((string) file_get_contents($file), true) ?: [];
        foreach ($rows as $row) {
            if ($uniqueBy !== null && DB::table($table)->where($uniqueBy, $row[$uniqueBy] ?? null)->exists()) {
                continue;
            }
            $values = [];
            foreach ($row as $column => $value) {
                if (Schema::hasColumn($table, $column)) {
                    $values[$column] = Schema::castIn($table, $column, $value);
                }
            }
            DB::table($table)->insertOrIgnore($values);
        }
    }
}
