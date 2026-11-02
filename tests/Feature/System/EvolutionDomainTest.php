<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Tests\Feature\System;

use App\Services\System\DomainService;
use Tests\TestCase;

/** Endereço da Evolution Go preenchido automaticamente em todos os modos de instalação. */
class EvolutionDomainTest extends TestCase
{
    public function test_sugere_o_subdominio_da_evolution_pelo_dominio_do_sistema(): void
    {
        $this->assertSame('evolution.empresa.com.br', DomainService::suggestEvolution('atendimento.empresa.com.br'));
        $this->assertSame('evolution.empresa.com.br', DomainService::suggestEvolution('empresa.com.br'));
        $this->assertSame('evolution.app.com', DomainService::suggestEvolution('app.com'));
        $this->assertSame('', DomainService::suggestEvolution('localhost'));
        $this->assertSame('', DomainService::suggestEvolution('192.168.0.10'));
    }

    public function test_endereco_atual_da_evolution_em_cada_modo(): void
    {
        $svc = app(DomainService::class);
        config(['evolution-go.enabled' => true, 'evolution-go.public_domain' => 'evolution.empresa.com.br', 'evolution-go.public_url' => 'http://1.2.3.4:4000']);
        $this->assertSame('https://evolution.empresa.com.br', $svc->evolutionUrl());

        config(['evolution-go.public_domain' => '']);
        $this->assertSame('http://1.2.3.4:4000', $svc->evolutionUrl());

        config(['evolution-go.public_url' => '', 'app.url' => 'http://localhost:8080', 'evolution-go.url' => 'http://evolution-go:4000']);
        $this->assertSame('http://localhost:4000', $svc->evolutionUrl());

        config(['evolution-go.enabled' => false]);
        $this->assertNull($svc->evolutionUrl());
    }
}
