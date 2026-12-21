<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\Settings;

use App\Data\Schema;
use App\Models\User;
use App\Services\Pdv\FiscalService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/** Marca da empresa: o admin troca só a logo da própria empresa, e o login com a marca só existe para quem pôs logo. */
class CompanyBrandTest extends TestCase
{
    use RefreshDatabase;

    private function tenant(string $slug, ?string $logo = null, bool $active = true): string
    {
        $id = Schema::newId();
        DB::table('tenants')->insert(['id' => $id, 'name' => ucfirst($slug), 'slug' => $slug, 'logo_url' => $logo, 'is_active' => $active, 'created_at' => now(), 'updated_at' => now()]);

        return $id;
    }

    private function admin(string $tenant): User
    {
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => 'Chefe', 'email' => $id.'@teste.dev', 'password' => Hash::make('senha12345'), 'is_active' => true, 'email_verified_at' => now(), 'created_at' => now(), 'updated_at' => now()]);
        DB::table('profiles')->insert(['id' => $id, 'tenant_id' => $tenant, 'full_name' => 'Chefe']);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $tenant, 'role' => 'tenant_admin']);

        return User::findOrFail($id);
    }

    public function test_admin_troca_so_a_logo_da_propria_empresa(): void
    {
        $mine = $this->tenant('minha');
        $other = $this->tenant('outra', '/storage/tenant-logos/outra/logo.png');
        $admin = $this->admin($mine);
        $set = fn (string $tenant) => $this->actingAs($admin)->postJson('/api/data', ['table' => 'tenants', 'op' => 'update', 'values' => ['logo_url' => '/storage/tenant-logos/minha/logo.png'],
            'filters' => [['column' => 'id', 'op' => 'eq', 'value' => $tenant]]]);

        $set($mine)->assertOk();
        $set($other);
        $this->assertSame('/storage/tenant-logos/minha/logo.png', DB::table('tenants')->where('id', $mine)->value('logo_url'));
        $this->assertSame('/storage/tenant-logos/outra/logo.png', DB::table('tenants')->where('id', $other)->value('logo_url'));
    }

    public function test_login_com_marca_so_para_empresa_ativa_com_logo(): void
    {
        $this->tenant('bella-moda', '/storage/tenant-logos/x/logo.png');
        $this->tenant('sem-logo');
        $this->tenant('inativa', '/storage/tenant-logos/y/logo.png', false);

        $this->getJson('/api/entrar/bella-moda')->assertOk()->assertExactJson(['name' => 'Bella-moda', 'logo_url' => '/storage/tenant-logos/x/logo.png']);
        $this->getJson('/api/entrar/sem-logo')->assertNotFound();
        $this->getJson('/api/entrar/inativa')->assertNotFound();
    }

    public function test_logo_vai_para_a_nota_da_focus(): void
    {
        $tenant = $this->tenant('loja');
        DB::table('fiscal_config')->insert(['id' => Schema::newId(), 'tenant_id' => $tenant, 'cnpj' => '12.345.678/0001-23', 'nfe_provider' => 'focus_nfe',
            'nfe_api_key' => 'tok', 'is_active' => true, 'ambiente' => 'homologacao', 'created_at' => now(), 'updated_at' => now()]);
        Http::fake([
            'api.focusnfe.com.br/v2/empresas?*' => Http::response([['id' => 77, 'cnpj' => '12345678000123']]),
            'api.focusnfe.com.br/v2/empresas/77' => Http::response(['id' => 77]),
        ]);
        $img = imagecreatetruecolor(120, 120);
        ob_start();
        imagepng($img);
        $png = base64_encode((string) ob_get_clean());

        $this->assertTrue(app(FiscalService::class)->sendLogo($tenant, $png)['ok']);
        Http::assertSent(fn ($r) => $r->method() === 'PUT' && base64_decode($r['arquivo_logo_base64']) === base64_decode($png));

        // Imagem grande demais não sai do sistema
        $big = imagecreatetruecolor(400, 400);
        ob_start();
        imagepng($big);
        $this->expectException(\InvalidArgumentException::class);
        app(FiscalService::class)->sendLogo($tenant, base64_encode((string) ob_get_clean()));
    }
}
