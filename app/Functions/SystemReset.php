<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Schema;
use App\Data\Viewer;
use App\Support\SuperAdmin;
use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema as DbSchema;

/**
 * system-reset {password, confirmation: "DELETAR TUDO"}: apaga empresas,
 * usuários, conversas, canais e financeiro, mantendo as configurações do
 * sistema (aparência, textos e segredos) e o administrador que pediu.
 * Exige a senha do administrador e respeita 1 reset por hora.
 */
class SystemReset extends ServerFunction
{
    /** Configurações do sistema que permanecem. */
    private const KEEP = ['system_settings', 'system_secrets', 'global_themes', 'help_resources', 'landing_page_settings',
        'migrations', 'cache', 'cache_locks', 'jobs', 'job_batches', 'failed_jobs', 'sessions', 'password_reset_tokens', 'users', 'profiles', 'user_roles', 'audit_logs'];

    public function handle(Request $request, Viewer $viewer): array
    {
        $this->requireSuperAdmin($viewer);
        if ($request->input('confirmation') !== 'DELETAR TUDO') {
            $this->fail('Digite exatamente DELETAR TUDO para confirmar.');
        }
        $user = DB::table('users')->where('id', $viewer->id)->first();
        if (! $user || ! Hash::check((string) $request->input('password'), $user->password)) {
            $this->fail('Senha incorreta.', 403);
        }
        $last = DB::table('audit_logs')->where('action', 'SYSTEM_RESET')->max('created_at');
        if ($last && now()->utc()->subHour()->lt(Carbon::parse($last, 'UTC'))) {
            $this->fail('Aguarde 1 hora entre resets do sistema.', 429);
        }

        $tables = array_values(array_filter(
            array_map(fn ($t) => array_values((array) $t)[0], DB::select("SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'")),
            fn ($t) => ! in_array($t, self::KEEP, true),
        ));
        DbSchema::disableForeignKeyConstraints();
        try {
            foreach ($tables as $table) {
                DB::table($table)->delete();
            }
            DB::table('user_roles')->where('user_id', '!=', $viewer->id)->delete();
            DB::table('profiles')->where('id', '!=', $viewer->id)->delete();
            DB::table('users')->where('id', '!=', $viewer->id)->delete();
            DB::table('user_roles')->where('user_id', $viewer->id)->where('role', '!=', 'super_admin')->delete();
            DB::table('profiles')->where('id', $viewer->id)->update(['tenant_id' => null]);
            DB::table('sessions')->where('user_id', '!=', $viewer->id)->delete();
        } finally {
            DbSchema::enableForeignKeyConstraints();
        }
        // Recria a empresa master do administrador
        SuperAdmin::attachMaster($viewer->id, $user->name ?: 'Administrador');

        DB::table('audit_logs')->insert([
            'id' => Schema::newId(),
            'user_id' => $viewer->id,
            'action' => 'SYSTEM_RESET',
            'entity_type' => 'system',
            'new_data' => json_encode(['tables' => count($tables), 'at' => now()->toIso8601String()]),
            'created_at' => now()->utc()->format('Y-m-d H:i:s.u'),
        ]);

        return ['success' => true, 'message' => 'Sistema limpo: '.count($tables).' tabelas esvaziadas. Seu acesso de administrador foi mantido.'];
    }
}
