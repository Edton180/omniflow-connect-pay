<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Unit;

use App\Http\Controllers\ManualController;
use App\Services\Broadcast\BroadcastService;
use PHPUnit\Framework\TestCase;

class TextHelpersTest extends TestCase
{
    public function test_variaveis_do_disparo(): void
    {
        $contact = ['name' => 'Ana Carolina Souza', 'phone' => '5511999990000', 'email' => 'ana@exemplo.com'];
        $this->assertSame(
            'Oi Ana, Ana Carolina Souza 5511999990000 ana@exemplo.com',
            BroadcastService::personalize('Oi {{primeiro_nome}}, {{nome}} {{telefone}} {{email}}', $contact)
        );
        $this->assertSame('Oi !', BroadcastService::personalize('Oi {{primeiro_nome}}!', []));
    }

    public function test_ancoras_iguais_as_do_github(): void
    {
        $this->assertSame('crm--kanban', ManualController::slug('CRM / Kanban'));
        $this->assertSame('ordens-de-serviço-e-pdv', ManualController::slug('Ordens de serviço e PDV'));
        $this->assertSame('marca-branca-página-inicial-e-temas', ManualController::slug('Marca branca, página inicial e temas'));
    }
}
