<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

use App\Data\Schema as DataSchema;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * "Departamentos" e "Filas" eram a mesma coisa em duas telas (nome, descrição e equipe).
 * Só as filas entram na distribuição dos atendimentos, então os departamentos viram filas:
 * cada departamento vira uma fila com o mesmo nome (ou junta a equipe numa fila de mesmo nome
 * que já exista) e o supervisor entra como membro. Também passa para queue_members quem só
 * estava em user_queues (a tela de usuários gravava nas duas, a de filas só em queue_members).
 * As tabelas antigas ficam como estão, só deixam de ser usadas.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('queues') || ! Schema::hasTable('queue_members')) {
            return;
        }
        $now = now();

        if (Schema::hasTable('departments')) {
            foreach (DB::table('departments')->orderBy('created_at')->get() as $dep) {
                $name = trim((string) $dep->name);
                if ($name === '' || ! $dep->tenant_id) {
                    continue;
                }
                $queueId = DB::table('queues')->where('tenant_id', $dep->tenant_id)
                    ->whereRaw('LOWER(name) = ?', [mb_strtolower($name)])->value('id');
                if (! $queueId) {
                    $queueId = DataSchema::newId();
                    DB::table('queues')->insert([
                        'id' => $queueId,
                        'tenant_id' => $dep->tenant_id,
                        'name' => $name,
                        'description' => $dep->description,
                        'is_active' => $dep->is_active ?? true,
                        'created_at' => $dep->created_at ?? $now,
                        'updated_at' => $now,
                    ]);
                }

                $users = Schema::hasTable('department_members')
                    ? DB::table('department_members')->where('department_id', $dep->id)->pluck('user_id')->all()
                    : [];
                if ($dep->supervisor_id) {
                    $users[] = $dep->supervisor_id;
                }
                foreach (array_unique(array_filter($users)) as $userId) {
                    $this->addMember($queueId, $userId, $dep->tenant_id, $now);
                }
            }
        }

        if (Schema::hasTable('user_queues')) {
            $rows = DB::table('user_queues')
                ->join('queues', 'queues.id', '=', 'user_queues.queue_id')
                ->select('user_queues.user_id', 'user_queues.queue_id', 'queues.tenant_id')
                ->get();
            foreach ($rows as $row) {
                $this->addMember($row->queue_id, $row->user_id, $row->tenant_id, $now);
            }
        }
    }

    public function down(): void
    {
        // A cópia não é desfeita: as filas criadas aqui podem já ter atendimentos.
    }

    private function addMember(string $queueId, string $userId, ?string $tenantId, $now): void
    {
        if (! $tenantId || DB::table('queue_members')->where('queue_id', $queueId)->where('user_id', $userId)->exists()) {
            return;
        }
        DB::table('queue_members')->insert([
            'id' => DataSchema::newId(),
            'queue_id' => $queueId,
            'user_id' => $userId,
            'tenant_id' => $tenantId,
            'is_active' => true,
            'created_at' => $now,
        ]);
    }
};
