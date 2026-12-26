<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Sst;

use App\Data\DataException;
use App\Data\Viewer;
use App\Services\Pdv\PdvService;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * EPI e EPC (fase 5). A entrega guarda o CA da data (a ficha da NR-6 precisa dele), calcula a
 * próxima troca e dá baixa no Estoque quando o EPI está ligado a um produto. Entrega assinada não
 * muda mais. O EPC tem manutenção periódica com tarefa em Tarefas; concluir a tarefa registra a
 * manutenção e abre a próxima.
 */
class SstPpe
{
    /** Colunas da entrega que ficam travadas depois da assinatura. */
    private const SIGNED_LOCK = ['company_id', 'employee_id', 'ppe_id', 'quantity', 'reason', 'delivered_at', 'signature_url', 'photo_url', 'geo', 'signed_at', 'ca_number', 'ca_expires_on'];

    private const URL = '#^(https://|/)\S{1,499}$#';

    public static function beforeSave(string $table, array $changes, ?array $old): array
    {
        $merged = array_merge($old ?? [], $changes);
        if ($table === 'sst_ppe') {
            if (array_key_exists('name', $changes) || $old === null) {
                $changes['name'] = trim((string) ($merged['name'] ?? ''));
                if ($changes['name'] === '') {
                    throw new DataException('Informe o nome do EPI.', 422, 'missing_fields');
                }
            }
            if (array_key_exists('ca_number', $changes)) {
                $changes['ca_number'] = ltrim(preg_replace('/\D/', '', (string) $changes['ca_number']), '0') ?: null;
                if ($changes['ca_number'] !== null && strlen($changes['ca_number']) > 7) {
                    throw new DataException('O número do CA tem até 7 dígitos.', 422, 'invalid_value');
                }
            }
            if (! empty($changes['product_id'])) {
                $type = DB::table('products')->where('id', $changes['product_id'])->value('product_type') ?? 'product';
                if (in_array($type, ['kit', 'variable', 'service'], true)) {
                    throw new DataException('Escolha um produto com estoque próprio (não kit, serviço ou produto com variações).', 422, 'invalid_reference');
                }
            }
        }
        if ($table === 'sst_ppe_deliveries') {
            unset($changes['stock_moved'], $changes['stock_product_id'], $changes['created_by'], $changes['signed_via']);
            if ($old !== null && ! empty($old['signed_at'])) {
                foreach (self::SIGNED_LOCK as $c) {
                    if (array_key_exists($c, $changes) && (string) $changes[$c] !== (string) ($old[$c] ?? '')) {
                        throw new DataException('Entrega já assinada: só a devolução e as observações podem mudar.', 422, 'signed');
                    }
                }
            }
            foreach (['signature_url', 'photo_url'] as $c) {
                if (! empty($changes[$c]) && ! preg_match(self::URL, (string) $changes[$c])) {
                    throw new DataException('Arquivo da assinatura inválido.', 422, 'invalid_value');
                }
            }
            // Assinatura: a data e a hora são as do servidor
            if (! empty($changes['signature_url']) && empty($old['signed_at'])) {
                $changes['signed_at'] = now()->toDateTimeString();
                $changes['signed_via'] = SstPortal::$signingFromPortal ? 'portal' : 'painel';
            } elseif (empty($old['signed_at'])) {
                unset($changes['signed_at']);
            }
            if ((int) ($merged['quantity'] ?? 1) < 1) {
                throw new DataException('A quantidade precisa ser de pelo menos 1.', 422, 'invalid_value');
            }
            if ($old === null && empty($changes['delivered_at'])) {
                $changes['delivered_at'] = now()->toDateTimeString();
            }
            if (array_key_exists('returned_at', $changes) && empty($changes['returned_at'])) {
                $changes['return_reason'] = null;
                $changes['returned_to_stock'] = false;
            }
            if (! empty($merged['returned_at']) && ! empty($merged['delivered_at']) && Carbon::parse($merged['returned_at'])->lt(Carbon::parse($merged['delivered_at'])->startOfDay())) {
                throw new DataException('A devolução não pode ser antes da entrega.', 422, 'invalid_value');
            }
            // Devolução ao estoque já lançada não volta atrás
            if ($old !== null && ! empty($old['returned_to_stock']) && $old['returned_at'] && array_key_exists('returned_at', $changes) && ! $changes['returned_at']) {
                throw new DataException('A devolução já voltou ao estoque e não pode ser desfeita. Lance uma nova entrega.', 422, 'invalid_value');
            }
            if ($old === null || array_key_exists('ppe_id', $changes) || array_key_exists('delivered_at', $changes)) {
                $ppe = DB::table('sst_ppe')->where('id', $merged['ppe_id'] ?? null)->first();
                if (! $ppe) {
                    throw new DataException('Escolha o EPI.', 422, 'missing_fields');
                }
                if ($old === null && ! $ppe->active) {
                    throw new DataException('Este EPI está inativo.', 422, 'invalid_reference');
                }
                $day = Carbon::parse($changes['delivered_at'] ?? $merged['delivered_at'])->toDateString();
                // NR-6: só pode ser entregue EPI com CA válido
                if ($ppe->ca_expires_on && substr((string) $ppe->ca_expires_on, 0, 10) < $day) {
                    throw new DataException('O CA '.$ppe->ca_number.' deste EPI venceu em '.Carbon::parse($ppe->ca_expires_on)->format('d/m/Y').'. EPI com CA vencido não pode ser entregue (NR-6).', 422, 'ca_expired');
                }
                if (empty($old['signed_at'])) {
                    $changes['ca_number'] = $ppe->ca_number;
                    $changes['ca_expires_on'] = $ppe->ca_expires_on;
                }
                $changes['next_change_on'] = $ppe->replace_days ? Carbon::parse($day)->addDays((int) $ppe->replace_days)->toDateString() : null;
            }
        }
        if ($table === 'sst_epcs') {
            unset($changes['task_id']);
            if ($old === null && trim((string) ($merged['name'] ?? '')) === '') {
                throw new DataException('Informe o nome do EPC.', 422, 'missing_fields');
            }
            if ($old === null || array_key_exists('every_days', $changes) || array_key_exists('last_done_on', $changes)) {
                $every = (int) ($merged['every_days'] ?? 0);
                $last = $merged['last_done_on'] ?? null;
                $changes['next_due_on'] = $every > 0 ? ($last ? Carbon::parse($last)->addDays($every)->toDateString() : now()->toDateString()) : null;
            }
        }

        return $changes;
    }

    /** Entrega assinada é documento da ficha de EPI: não se exclui. */
    public static function checkDelete(string $table, array $old): void
    {
        if ($table === 'sst_ppe_deliveries' && ! empty($old['signed_at'])) {
            throw new DataException('Entrega assinada não pode ser excluída: registre a devolução.', 409, 'signed');
        }
    }

    /** Depois de gravar a entrega: baixa no estoque e, na troca, devolve a entrega anterior. */
    public static function afterDeliveryInsert(array $row, Viewer $viewer): void
    {
        DB::table('sst_ppe_deliveries')->where('id', $row['id'])->update(['created_by' => $viewer->id ?: null]);
        if ($row['reason'] === 'troca') {
            DB::table('sst_ppe_deliveries')->where('tenant_id', $row['tenant_id'])->where('employee_id', $row['employee_id'])
                ->where('ppe_id', $row['ppe_id'])->where('id', '!=', $row['id'])->whereNull('returned_at')
                ->update(['returned_at' => $row['delivered_at'], 'return_reason' => 'troca', 'updated_at' => now()]);
        }
        $ppe = DB::table('sst_ppe')->where('id', $row['ppe_id'])->first();
        if (empty($ppe?->product_id) || ! DB::table('products')->where('id', $ppe->product_id)->exists()) {
            return;
        }
        $name = DB::table('sst_employees')->where('id', $row['employee_id'])->value('name');
        app(PdvService::class)->moveStock($row['tenant_id'], $ppe->product_id, -(float) $row['quantity'], 'exit', $viewer, null, null, mb_substr("EPI entregue: {$name}", 0, 250));
        DB::table('sst_ppe_deliveries')->where('id', $row['id'])->update(['stock_moved' => true, 'stock_product_id' => $ppe->product_id]);
    }

    /** Devolução marcada para voltar ao estoque: entrada do produto. */
    public static function afterDeliveryUpdate(array $new, array $old, Viewer $viewer): void
    {
        if (empty($new['returned_at']) || empty($new['returned_to_stock']) || ! empty($old['returned_to_stock']) || empty($new['stock_moved'])) {
            return;
        }
        // Volta para o produto que saiu, mesmo que o EPI tenha sido ligado a outro depois
        $productId = $new['stock_product_id'] ?? DB::table('sst_ppe')->where('id', $new['ppe_id'])->value('product_id');
        if (! $productId || ! DB::table('products')->where('id', $productId)->exists()) {
            return;
        }
        $name = DB::table('sst_employees')->where('id', $new['employee_id'])->value('name');
        app(PdvService::class)->moveStock($new['tenant_id'], $productId, (float) $new['quantity'], 'entry', $viewer, null, null, mb_substr("EPI devolvido: {$name}", 0, 250));
    }

    /** Entrega (não assinada) excluída: o que saiu do estoque volta. */
    public static function deliveryRemoved(array $old, Viewer $viewer): void
    {
        if (empty($old['stock_moved']) || ! empty($old['returned_to_stock'])) {
            return;
        }
        $productId = $old['stock_product_id'] ?? DB::table('sst_ppe')->where('id', $old['ppe_id'])->value('product_id');
        if ($productId && DB::table('products')->where('id', $productId)->exists()) {
            app(PdvService::class)->moveStock($old['tenant_id'], $productId, (float) $old['quantity'], 'entry', $viewer, null, null, 'Entrega de EPI excluída');
        }
    }

    /**
     * Depois de gravar o EPC: mantém uma tarefa aberta para a próxima manutenção. Registrar a
     * manutenção conclui a tarefa atual e abre a seguinte; EPC inativo ou sem período fica sem tarefa.
     */
    public static function syncEpc(array $row, ?array $old): void
    {
        $task = empty($row['task_id']) ? null : DB::table('tasks')->where('id', $row['task_id'])->where('tenant_id', $row['tenant_id'])->first();
        $open = $task && $task->status !== 'done';
        if (empty($row['active']) || empty($row['next_due_on'])) {
            if ($open) {
                DB::table('tasks')->where('id', $task->id)->delete();
                DB::table('sst_epcs')->where('id', $row['id'])->update(['task_id' => null]);
            }

            return;
        }
        $due = Carbon::parse($row['next_due_on'], self::tz())->setTime(18, 0)->setTimezone('UTC')->format('Y-m-d H:i:s');
        $done = $old !== null && ($row['last_done_on'] ?? null) !== ($old['last_done_on'] ?? null) && ! empty($row['last_done_on']);
        if ($open && ! $done) {
            DB::table('tasks')->where('id', $task->id)->update(['due_at' => $due, 'updated_at' => now()]);

            return;
        }
        if ($open) {
            DB::table('tasks')->where('id', $task->id)->update(['status' => 'done', 'completed_at' => now(), 'updated_at' => now()]);
        }
        $company = DB::table('sst_companies')->where('id', $row['company_id'])->first(['name', 'trade_name']);
        $id = (string) Str::uuid();
        DB::table('tasks')->insert([
            'id' => $id, 'tenant_id' => $row['tenant_id'],
            'title' => mb_substr('Manutenção do EPC: '.$row['name'].' ('.($company->trade_name ?? $company->name ?? '').')', 0, 255),
            'description' => trim(($row['location'] ?? '') ? 'Local: '.$row['location'].'. ' : '').'Manutenção a cada '.$row['every_days'].' dias. Ao concluir esta tarefa, a manutenção fica registrada e a próxima é agendada.',
            'due_at' => $due, 'status' => 'pending', 'priority' => 'medium', 'assigned_to' => self::owner($row['tenant_id']),
            'created_at' => now(), 'updated_at' => now(),
        ]);
        DB::table('sst_epcs')->where('id', $row['id'])->update(['task_id' => $id]);
    }

    /** Tarefa de manutenção concluída em Tarefas: registra a manutenção do EPC na data de hoje. */
    public static function syncTaskEpc(array $new, array $old): void
    {
        if (($new['status'] ?? null) !== 'done' || ($old['status'] ?? null) === 'done') {
            return;
        }
        $epc = DB::table('sst_epcs')->where('task_id', $new['id'])->where('tenant_id', $new['tenant_id'] ?? null)->first();
        if (! $epc) {
            return;
        }
        $prev = (array) $epc;
        $today = now(self::tz())->toDateString();
        $next = $epc->every_days ? Carbon::parse($today)->addDays((int) $epc->every_days)->toDateString() : null;
        DB::table('sst_epcs')->where('id', $epc->id)->update(['last_done_on' => $today, 'next_due_on' => $next, 'updated_at' => now()]);
        self::syncEpc(array_merge($prev, ['last_done_on' => $today, 'next_due_on' => $next]), $prev);
    }

    /** Tarefa de manutenção excluída em Tarefas: o EPC ganha uma nova, para o lembrete não sumir. */
    public static function taskRemoved(array $old): void
    {
        $epc = DB::table('sst_epcs')->where('task_id', $old['id'] ?? null)->where('tenant_id', $old['tenant_id'] ?? null)->first();
        if (! $epc) {
            return;
        }
        DB::table('sst_epcs')->where('id', $epc->id)->update(['task_id' => null]);
        self::syncEpc(array_merge((array) $epc, ['task_id' => null]), null);
    }

    /** Responsável pela tarefa: quem está gravando ou, sem usuário (rotina), o primeiro administrador. */
    private static function owner(string $tenantId): ?string
    {
        $id = Viewer::current()->id ?? null;

        return $id ?: DB::table('user_roles')->where('tenant_id', $tenantId)->where('role', 'admin')->orderBy('id')->value('user_id');
    }

    public static function epcRemoved(array $old): void
    {
        if (! empty($old['task_id'])) {
            DB::table('tasks')->where('id', $old['task_id'])->where('status', '!=', 'done')->delete();
        }
    }

    /**
     * Base pública de CA (arquivo de texto separado por "|", com cabeçalho). Devolve, por número de
     * CA, a validade, a situação e o fabricante. Só lê as linhas dos CAs pedidos.
     *
     * @param  iterable<string>  $lines
     * @param  array<string,bool>  $wanted
     * @return array<string,array{expires:?string,status:?string,manufacturer:?string}>
     */
    public static function parseCaepi(iterable $lines, array $wanted): array
    {
        $idx = null;
        $out = [];
        foreach ($lines as $line) {
            $line = rtrim((string) $line, "\r\n");
            if ($line === '') {
                continue;
            }
            if (! mb_check_encoding($line, 'UTF-8')) {
                $line = mb_convert_encoding($line, 'UTF-8', 'Windows-1252');
            }
            $cols = explode('|', $line);
            if ($idx === null) {
                $norm = array_map(fn ($c) => strtoupper(preg_replace('/[^A-Za-z ]/', '', iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $c) ?: $c)), $cols);
                $find = function (string $needle) use ($norm) {
                    foreach ($norm as $i => $c) {
                        if (str_contains($c, $needle)) {
                            return $i;
                        }
                    }

                    return null;
                };
                $idx = ['ca' => $find('REGISTRO CA') ?? 0, 'exp' => $find('VALIDADE'), 'status' => $find('SITUACAO'), 'maker' => $find('RAZAO SOCIAL')];

                continue;
            }
            $ca = ltrim(preg_replace('/\D/', '', $cols[$idx['ca']] ?? ''), '0');
            if ($ca === '' || ! isset($wanted[$ca])) {
                continue;
            }
            $raw = trim($cols[$idx['exp'] ?? -1] ?? '');
            $exp = preg_match('#^(\d{2})/(\d{2})/(\d{4})#', $raw, $m) ? "{$m[3]}-{$m[2]}-{$m[1]}" : (preg_match('/^\d{4}-\d{2}-\d{2}/', $raw) ? substr($raw, 0, 10) : null);
            // O arquivo pode trazer o mesmo CA mais de uma vez: fica a validade mais longa
            if (isset($out[$ca]) && $out[$ca]['expires'] && (! $exp || $exp <= $out[$ca]['expires'])) {
                continue;
            }
            $out[$ca] = [
                'expires' => $exp,
                'status' => mb_substr(trim($cols[$idx['status'] ?? -1] ?? ''), 0, 30) ?: null,
                'manufacturer' => mb_substr(trim($cols[$idx['maker'] ?? -1] ?? ''), 0, 160) ?: null,
            ];
        }

        return $out;
    }

    /** Aplica o resultado da base de CA a todos os EPIs com aqueles números. Devolve quantos mudaram. */
    public static function applyCaepi(array $found, ?string $tenantId = null): int
    {
        $n = 0;
        foreach ($found as $ca => $info) {
            $q = DB::table('sst_ppe')->where('ca_number', (string) $ca);
            if ($tenantId) {
                $q->where('tenant_id', $tenantId);
            }
            $upd = ['ca_expires_on' => $info['expires'], 'ca_status' => $info['status'], 'ca_checked_at' => now(), 'updated_at' => now()];
            if ($info['manufacturer']) {
                $q2 = clone $q;
                $q2->whereNull('manufacturer')->update(['manufacturer' => $info['manufacturer']]);
            }
            $n += $q->update($upd);
        }

        return $n;
    }

    private static function tz(): string
    {
        return (string) config('app.business_timezone', 'America/Sao_Paulo');
    }
}
