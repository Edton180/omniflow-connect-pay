<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\System;

use App\Data\Store;
use App\Models\User;
use App\Services\System\DataRetention;
use App\Services\System\SystemHealth;
use App\Support\Settings;
use App\Support\SuperAdmin;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** Governança de dados (retenção), guardião do disco e afinação do hardware. */
class HealthRetentionTest extends TestCase
{
    use RefreshDatabase;

    private function conversation(string $tenant, string $status, string $age): array
    {
        $contact = Store::system()->insert('contacts', ['tenant_id' => $tenant, 'name' => 'Ana', 'phone' => '55119'.random_int(10000000, 99999999)]);
        $ticket = Store::system()->insert('tickets', ['tenant_id' => $tenant, 'contact_id' => $contact['id'], 'channel' => 'whatsapp', 'status' => $status]);
        $old = now()->utc()->sub($age)->format('Y-m-d H:i:s.u');
        Storage::disk('public')->put('ticket-media/'.$ticket['id'].'.jpg', 'imagem');
        $media = Store::system()->insert('messages', ['ticket_id' => $ticket['id'], 'content' => 'foto', 'media_type' => 'image',
            'media_url' => 'http://localhost/files/ticket-media/'.$ticket['id'].'.jpg', 'is_from_contact' => true]);
        $text = Store::system()->insert('messages', ['ticket_id' => $ticket['id'], 'content' => 'oi', 'is_from_contact' => true]);
        DB::table('messages')->whereIn('id', [$media['id'], $text['id']])->update(['created_at' => $old]);

        return [$ticket, $media, $text];
    }

    public function test_sem_prazo_nada_e_apagado_e_com_prazo_so_o_vencido(): void
    {
        Storage::fake('public');
        $tenant = Store::system()->insert('tenants', ['name' => 'Loja', 'slug' => 'loja'])['id'];
        [$open, $openMedia, $openText] = $this->conversation($tenant, 'open', '400 days');
        [$closed, $closedMedia, $closedText] = $this->conversation($tenant, 'closed', '400 days');
        [, $recentMedia] = $this->conversation($tenant, 'closed', '2 days');

        // Padrão: guardar para sempre
        $out = app(DataRetention::class)->run();
        $this->assertSame(0, $out['media'] + $out['messages']);
        $this->assertSame(6, DB::table('messages')->count());

        Settings::save(['retention_media_days' => 90, 'retention_messages_days' => 365]);
        $out = app(DataRetention::class)->run();

        // Atendimento fechado e antigo: mensagens saem; aberto: ficam, só a mídia expira
        $this->assertNull(DB::table('messages')->find($closedText['id']));
        $this->assertNull(DB::table('messages')->find($closedMedia['id']));
        $this->assertNotNull(DB::table('messages')->find($openText['id']));
        $expired = DB::table('messages')->find($openMedia['id']);
        $this->assertNull($expired->media_url);
        $this->assertTrue(json_decode($expired->payload, true)['media_expired']);
        Storage::disk('public')->assertMissing('ticket-media/'.$open['id'].'.jpg');
        // Recente: intocado
        $this->assertNotNull(DB::table('messages')->find($recentMedia['id'])->media_url);
        $this->assertSame(2, $out['messages']);
        $this->assertGreaterThanOrEqual(1, $out['media']);
    }

    public function test_prazo_da_empresa_vale_sobre_o_do_sistema(): void
    {
        $tenant = Store::system()->insert('tenants', ['name' => 'Loja', 'slug' => 'loja2'])['id'];
        Settings::save(['retention_media_days' => 30, 'retention_overrides' => ['tenants' => [$tenant => ['media' => 0]]]]);
        $p = app(DataRetention::class)->policyFor($tenant);
        $this->assertSame(0, $p['media']);
        $this->assertSame(30, app(DataRetention::class)->policyFor('outra')['media']);
    }

    public function test_guardiao_em_emergencia_limpa_logs_e_nunca_conversas(): void
    {
        $tenant = Store::system()->insert('tenants', ['name' => 'Loja', 'slug' => 'loja3'])['id'];
        $this->conversation($tenant, 'closed', '900 days');
        Settings::save(['guardian_alert_percent' => 50, 'guardian_emergency_percent' => 51, 'hardware_auto_tune' => false]);
        $this->mock(SystemHealth::class, function ($m) {
            $m->shouldReceive('disk')->andReturn(['total' => 100, 'free' => 1, 'used_percent' => 99.0, 'inodes_percent' => 10.0]);
            $m->shouldReceive('memory')->andReturn(['total' => 1, 'available' => 1, 'used_percent' => 10.0]);
            $m->shouldReceive('hardwareProfile')->andReturn(['changed' => false, 'last_applied' => null, 'agent_status' => null]);
            $m->shouldReceive('agentAvailable')->andReturn(false);
        });
        $old = storage_path('logs/antigo-teste.log');
        file_put_contents($old, 'x');
        touch($old, time() - 10 * 86400);

        $this->artisan('system:guardian')->assertSuccessful();

        $this->assertSame('emergency', Cache::get('omniflow:guardian:last')['level']);
        $this->assertFileDoesNotExist($old);
        $this->assertSame(2, DB::table('messages')->count(), 'sem prazo configurado, o guardião não apaga conversas');
    }

    public function test_afinacao_pedido_e_resultado_do_agente(): void
    {
        $health = app(SystemHealth::class);
        $t = $health->recommendedTuning();
        $this->assertGreaterThanOrEqual(5, $t['php_max_children']);
        $this->assertGreaterThanOrEqual(1, $t['queue_workers']);

        $this->artisan('system:hardware --pedir')->assertSuccessful();
        $this->assertSame('pending', $health->readAgentFile('status.json')['state']);
        $this->artisan('system:hardware --pendente')->expectsOutputToContain('php_max_children')->assertSuccessful();
        $this->assertSame('running', $health->readAgentFile('status.json')['state']);
        $this->artisan('system:hardware --pendente')->doesntExpectOutputToContain('php_max_children')->assertSuccessful();

        $this->artisan('system:hardware', ['--status' => 'done', '--mensagem' => 'Afinação aplicada', '--aplicado' => '{"queue_workers":2}'])->assertSuccessful();
        $this->assertSame('done', $health->readAgentFile('status.json')['state']);
        $profile = $health->hardwareProfile();
        $this->assertSame(2, $profile['last_applied']['tuning']['queue_workers']);
        $this->assertFalse($profile['changed']);
        @unlink($health->agentDir().'/aplicado.json');
        @unlink($health->agentDir().'/status.json');
    }

    public function test_painel_do_super_admin(): void
    {
        $this->actingAs(User::find(SuperAdmin::create('root@saude.dev', 'segredo123', 'Root')));
        $r = $this->postJson('/api/functions/system-health', ['action' => 'details'])->assertOk();
        $this->assertNotNull($r->json('disk.total'));
        $this->assertArrayHasKey('php_max_children', $r->json('tuning'));
        $this->assertSame(0, $r->json('settings.retention_media_days'));

        $this->postJson('/api/functions/system-health', ['action' => 'settings', 'settings' => ['guardian_alert_percent' => 95, 'guardian_emergency_percent' => 90]])
            ->assertJsonPath('success', false);
        $this->postJson('/api/functions/system-health', ['action' => 'settings', 'settings' => ['retention_media_days' => 180, 'is_admin' => true]])
            ->assertJsonPath('settings.retention_media_days', 180);
        $this->assertSame(180, Settings::get('retention_media_days'));
        // Resumo do painel inicial continua igual
        $this->postJson('/api/functions/system-health', [])->assertJsonPath('database', 'ok');
    }
}
