<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Security;

use App\Data\Schema;
use App\Models\User;
use App\Support\SuperAdmin;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/** Camadas de segurança: isolamento entre empresas, conta, sessão, arquivos e cabeçalhos. */
class SecurityTest extends TestCase
{
    use RefreshDatabase;

    private string $loja;

    private string $outra;

    protected function setUp(): void
    {
        parent::setUp();
        SuperAdmin::create('root@teste.dev', 'segredo123', 'Root');
        $this->loja = $this->tenant('Loja', 'loja');
        $this->outra = $this->tenant('Outra', 'outra');
    }

    private function tenant(string $name, string $slug): string
    {
        $id = Schema::newId();
        DB::table('tenants')->insert(['id' => $id, 'name' => $name, 'slug' => $slug, 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);

        return $id;
    }

    private function user(string $email, string $role, ?string $tenant = null): User
    {
        $tenant ??= $this->loja;
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => $role, 'email' => $email, 'password' => Hash::make('senha12345'), 'is_active' => true, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $tenant, 'full_name' => $role]);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $tenant, 'role' => $role]);

        return User::findOrFail($id);
    }

    private function data(array $req)
    {
        return $this->postJson('/api/data', $req);
    }

    public function test_ninguem_muda_o_proprio_perfil_para_outra_empresa(): void
    {
        $ana = $this->user('ana@teste.dev', 'agent');
        DB::table('contacts')->insert(['id' => Schema::newId(), 'tenant_id' => $this->outra, 'name' => 'Cliente da outra', 'created_at' => now(), 'updated_at' => now()]);
        $this->actingAs($ana);

        $this->data(['table' => 'profiles', 'op' => 'update', 'values' => ['tenant_id' => $this->outra],
            'filters' => [['column' => 'id', 'op' => 'eq', 'value' => $ana->id]]])->assertStatus(403);
        $this->assertSame($this->loja, DB::table('profiles')->where('id', $ana->id)->value('tenant_id'));
        $this->assertCount(0, $this->data(['table' => 'contacts', 'op' => 'select', 'select' => 'id'])->assertOk()->json('data'));

        // os próprios dados continuam editáveis
        $this->data(['table' => 'profiles', 'op' => 'update', 'values' => ['full_name' => 'Ana Maria', 'tenant_id' => $this->loja],
            'filters' => [['column' => 'id', 'op' => 'eq', 'value' => $ana->id]]])->assertOk();
        $this->assertSame('Ana Maria', DB::table('profiles')->where('id', $ana->id)->value('full_name'));
    }

    public function test_administrador_de_uma_empresa_nao_puxa_nem_empurra_usuarios_de_outra(): void
    {
        $admin = $this->user('admin@teste.dev', 'tenant_admin');
        $alheio = $this->user('alheio@teste.dev', 'agent', $this->outra);
        $meu = $this->user('meu@teste.dev', 'agent');
        $this->actingAs($admin);

        $this->data(['table' => 'profiles', 'op' => 'update', 'values' => ['tenant_id' => $this->outra],
            'filters' => [['column' => 'id', 'op' => 'eq', 'value' => $meu->id]]])->assertStatus(403);
        $this->data(['table' => 'profiles', 'op' => 'update', 'values' => ['tenant_id' => $this->loja],
            'filters' => [['column' => 'id', 'op' => 'eq', 'value' => $alheio->id]]]);
        $this->assertSame($this->outra, DB::table('profiles')->where('id', $alheio->id)->value('tenant_id'));
        $this->assertSame($this->loja, DB::table('profiles')->where('id', $meu->id)->value('tenant_id'));
    }

    public function test_nao_grava_registro_em_outra_empresa(): void
    {
        $this->actingAs($this->user('ana@teste.dev', 'agent'));

        $this->data(['table' => 'contacts', 'op' => 'insert', 'values' => ['tenant_id' => $this->outra, 'name' => 'Intruso']])->assertStatus(403);
        $this->assertSame(0, DB::table('contacts')->count());

        $this->data(['table' => 'contacts', 'op' => 'insert', 'values' => ['tenant_id' => $this->loja, 'name' => 'Cliente']])->assertOk();
        $id = DB::table('contacts')->value('id');
        $this->data(['table' => 'contacts', 'op' => 'update', 'values' => ['tenant_id' => $this->outra],
            'filters' => [['column' => 'id', 'op' => 'eq', 'value' => $id]]])->assertStatus(403);
        $this->assertSame($this->loja, DB::table('contacts')->where('id', $id)->value('tenant_id'));
    }

    public function test_trocar_senha_ou_email_exige_a_senha_atual(): void
    {
        $ana = $this->user('ana@teste.dev', 'agent');
        $this->actingAs($ana);

        $this->putJson('/api/auth/user', ['password' => 'novasenha123'])->assertStatus(422);
        $this->putJson('/api/auth/user', ['password' => 'novasenha123', 'current_password' => 'errada'])->assertStatus(422);
        $this->putJson('/api/auth/user', ['email' => 'invasor@teste.dev'])->assertStatus(422);
        $ana->refresh();
        $this->assertSame('ana@teste.dev', $ana->email);
        $this->assertTrue(Hash::check('senha12345', $ana->password));

        $this->putJson('/api/auth/user', ['password' => 'novasenha123', 'current_password' => 'senha12345'])->assertOk();
        $this->assertTrue(Hash::check('novasenha123', $ana->refresh()->password));
        // nome e demais dados do perfil não pedem senha
        $this->putJson('/api/auth/user', ['data' => ['full_name' => 'Ana Maria']])->assertOk();
    }

    public function test_conta_desativada_perde_a_sessao_aberta(): void
    {
        $ana = $this->user('ana@teste.dev', 'agent');
        $this->actingAs($ana);
        $this->data(['table' => 'contacts', 'op' => 'select', 'select' => 'id'])->assertOk();

        DB::table('users')->where('id', $ana->id)->update(['is_active' => false]);
        $this->actingAs($ana->refresh());
        $this->data(['table' => 'contacts', 'op' => 'select', 'select' => 'id'])->assertStatus(401)->assertJsonPath('error.code', 'user_banned');
    }

    public function test_muitas_senhas_erradas_travam_a_conta_mesmo_vindo_de_varios_enderecos(): void
    {
        $this->user('ana@teste.dev', 'agent');
        for ($i = 1; $i <= 20; $i++) {
            $this->withServerVariables(['REMOTE_ADDR' => '203.0.113.'.$i])
                ->postJson('/api/auth/login', ['email' => 'ana@teste.dev', 'password' => 'errada'])->assertStatus(400);
        }
        $this->withServerVariables(['REMOTE_ADDR' => '203.0.113.99'])
            ->postJson('/api/auth/login', ['email' => 'ana@teste.dev', 'password' => 'senha12345'])
            ->assertStatus(429)->assertJsonPath('error.code', 'too_many_requests');
    }

    public function test_respostas_levam_os_cabecalhos_de_seguranca(): void
    {
        $res = $this->get('/api/auth/session', ['X-Forwarded-Proto' => 'https'])->assertOk();
        $res->assertHeader('X-Content-Type-Options', 'nosniff');
        $res->assertHeader('X-Frame-Options', 'SAMEORIGIN');
        $res->assertHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
        $this->assertStringContainsString("frame-ancestors 'self'", (string) $res->headers->get('Content-Security-Policy'));
        $this->assertStringContainsString('max-age=', (string) $res->headers->get('Strict-Transport-Security'));
    }

    public function test_arquivos_comuns_e_de_outras_empresas_nao_sao_substituidos_nem_apagados(): void
    {
        Storage::fake('public');
        Storage::disk('public')->put('tenant-logos/global/logo.png', 'original');
        Storage::disk('public')->put('ticket-media/'.$this->outra.'/foto.png', 'original');
        $this->actingAs($this->user('ana@teste.dev', 'agent'));
        $file = fn () => UploadedFile::fake()->image('logo.png', 8, 8); // PNG de verdade: o upload confere o conteúdo
        $json = ['Accept' => 'application/json'];

        $this->post('/api/storage/tenant-logos/upload', ['file' => $file(), 'path' => 'global/logo.png', 'upsert' => 'true'], $json)->assertStatus(403);
        $this->postJson('/api/storage/tenant-logos/remove', ['paths' => ['global/logo.png']])->assertStatus(403);
        $this->postJson('/api/storage/ticket-media/remove', ['paths' => [$this->outra.'/foto.png']])->assertStatus(403);
        $this->assertSame('original', Storage::disk('public')->get('tenant-logos/global/logo.png'));
        $this->assertTrue(Storage::disk('public')->exists('ticket-media/'.$this->outra.'/foto.png'));

        // arquivo novo fora de uma pasta própria também é recusado (nem na raiz, nem em pasta comum)
        $this->post('/api/storage/ticket-media/upload', ['file' => $file(), 'path' => 'foto-solta.png'], $json)->assertStatus(403);
        $this->post('/api/storage/avatars/upload', ['file' => $file(), 'path' => 'profiles/nova.png'], $json)->assertStatus(403);
        $this->post('/api/storage/ticket-media/upload', ['file' => $file(), 'path' => $this->outra.'/nova.png'], $json)->assertStatus(403);
        $this->assertFalse(Storage::disk('public')->exists('ticket-media/foto-solta.png'));

        // na pasta da própria empresa continua podendo enviar, trocar e apagar
        $path = $this->loja.'/logo.png';
        $this->post('/api/storage/tenant-logos/upload', ['file' => $file(), 'path' => $path], $json)->assertOk();
        $this->post('/api/storage/tenant-logos/upload', ['file' => $file(), 'path' => $path, 'upsert' => 'true'], $json)->assertOk();
        $this->postJson('/api/storage/tenant-logos/remove', ['paths' => [$path]])->assertOk();
        $this->assertFalse(Storage::disk('public')->exists('tenant-logos/'.$path));
    }

    public function test_arquivo_enviado_e_servido_sem_poder_rodar_script(): void
    {
        Storage::fake('public');
        Storage::disk('public')->put('ticket-media/'.$this->loja.'/foto.png', base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='));

        $res = $this->get('/files/ticket-media/'.$this->loja.'/foto.png')->assertOk();
        $res->assertHeader('X-Content-Type-Options', 'nosniff');
        $this->assertStringContainsString('sandbox', (string) $res->headers->get('Content-Security-Policy'));
    }
}
