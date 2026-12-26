<?php

namespace Tests\Unit\Data;

use App\Data\Schema;
use Tests\TestCase;

class SchemaRelationTest extends TestCase
{
    public function test_relacao_com_duas_colunas_para_o_mesmo_alvo_usa_a_coluna_natural(): void
    {
        // invoices tem tenant_id e billed_by_tenant_id: "tenant:tenants(...)" é a empresa da fatura
        $rel = Schema::relation('invoices', 'tenants');
        $this->assertSame('tenant_id', $rel['local']);
        $this->assertSame(['table' => 'tenants', 'local' => 'tenant_id', 'foreign' => 'id', 'many' => false], $rel);
    }

    public function test_dica_explicita_continua_valendo(): void
    {
        $this->assertSame('billed_by_tenant_id', Schema::relation('invoices', 'tenants', 'invoices_billed_by_tenant_id_fkey')['local']);
    }
}
