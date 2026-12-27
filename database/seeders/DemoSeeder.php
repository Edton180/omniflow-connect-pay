<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Database\Seeders;

use App\Data\Schema;
use App\Services\Sst\RiskMatrix;
use App\Services\Sst\SstPcmso;
use App\Services\Sst\SstPrograms;
use App\Services\Sst\SstSchedule;
use App\Support\SuperAdmin;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use RuntimeException;

/**
 * Dados de demonstração. run(): capturas de tela da documentação (docs/ferramentas/capturar-telas.cjs),
 * na empresa do super admin; nunca rode numa instalação de verdade. install(): as empresas de
 * demonstração que a instalação já traz (App\Services\DemoCompanies), que o super admin desliga
 * em Configurações.
 *
 *   php artisan migrate:fresh --seed && php artisan db:seed --class=DemoSeeder
 *
 * Acesso: admin@demo.omniflow (super admin), gerente@demo.omniflow (administradora da empresa)
 * atendente@demo.omniflow e parceiro@demo.omniflow (revenda), senha demo12345.
 */
class DemoSeeder extends Seeder
{
    private Carbon $now;

    /** Sufixo das chaves únicas da Segurança do Trabalho (vazio na empresa principal da demonstração). */
    private string $sstKey = '';

    public function run(): void
    {
        if (app()->isProduction() && ! env('OMNIFLOW_DEMO')) {
            throw new RuntimeException('O DemoSeeder é só para demonstração. Use OMNIFLOW_DEMO=1 num banco separado.');
        }
        $this->now = now();
        // As capturas usam a empresa do super admin; tira as empresas de demonstração da instalação, se houver
        \App\Services\DemoCompanies::remove();

        $admin = SuperAdmin::create('admin@demo.omniflow', 'demo12345', 'Rafael Monteiro');
        $tenant = DB::table('tenants')->where('slug', 'master-admin')->value('id');
        DB::table('tenants')->where('id', $tenant)->update(['name' => 'Bella Moda Atacado', 'primary_color' => '#7c3aed', 'cnpj_cpf' => '00.000.000/0001-00', 'city' => 'São Paulo', 'state' => 'SP']);
        // Pix manual da plataforma (tutorial de faturas)
        $this->row('payment_gateways', ['tenant_id' => null, 'gateway_name' => 'manual', 'is_active' => true,
            'config' => json_encode(['pix_key' => 'financeiro@omniflow.exemplo', 'pix_name' => 'OmniFlow', 'instructions' => 'Pague pelo Pix e envie o comprovante.'])]);

        $this->company($tenant, $admin, 'demo-');
    }

    /**
     * Empresas de demonstração da instalação (Configurações › Empresas de demonstração): a mesma
     * demonstração completa, mas numa empresa própria marcada com tenants.is_demo, sem mexer na
     * empresa do super admin nem nas configurações da plataforma. Senha de todos: demo12345.
     */
    public function install(): void
    {
        $this->now = now();
        $tenant = $this->row('tenants', ['name' => 'Bella Moda Atacado', 'slug' => 'demo-bella-moda', 'is_active' => true, 'is_demo' => true,
            'subscription_status' => 'active', 'max_users' => 20, 'primary_color' => '#7c3aed', 'cnpj_cpf' => '00.000.000/0001-00', 'city' => 'São Paulo', 'state' => 'SP',
            'expiry_date' => $this->now->copy()->addYears(10)]);
        $admin = $this->user('dono@demo.omniflow', 'Rafael Monteiro', $tenant, 'tenant_admin');

        $this->company($tenant, $admin, 'demo-empresa-');
    }

    private function company(string $tenant, string $admin, string $slugPrefix): void
    {
        $agents = [$admin];
        // Administradora da empresa: os tutoriais mostram o menu como o dono da empresa vê
        $agents[] = $this->user('gerente@demo.omniflow', 'Carla Souza', $tenant, 'tenant_admin');
        foreach ([['atendente@demo.omniflow', 'Mariana Alves'], ['lucas@demo.omniflow', 'Lucas Ferreira'], ['patricia@demo.omniflow', 'Patrícia Gomes']] as [$email, $name]) {
            $agents[] = $this->user($email, $name, $tenant, 'agent');
        }

        // Faturas da assinatura (tutorial de faturas): paga no mês passado e a do mês, a vencer
        $this->row('invoices', ['tenant_id' => $tenant, 'amount' => 299, 'currency' => 'BRL', 'status' => 'paid', 'description' => 'Plano Profissional - novembro',
            'due_date' => $this->now->copy()->subDays(25), 'paid_at' => $this->now->copy()->subDays(26)]);
        $this->row('invoices', ['tenant_id' => $tenant, 'amount' => 299, 'currency' => 'BRL', 'status' => 'pending', 'description' => 'Plano Profissional - dezembro',
            'due_date' => $this->now->copy()->addDays(5)]);

        $demoTenants = [];
        foreach ([['Loja do Centro', 'Ativa'], ['Pet Feliz', 'Ativa'], ['Clínica Sorriso', 'Teste']] as $i => [$name]) {
            $demoTenants[] = $this->row('tenants', ['name' => $name, 'slug' => $slugPrefix.$i, 'is_active' => true, 'is_demo' => true, 'subscription_status' => $i === 2 ? 'trial' : 'active', 'max_users' => 10, 'expiry_date' => $this->now->copy()->addDays(20 + $i * 10)]);
        }
        // Revenda: a Loja do Centro é parceira (taxa paga pela carteira) e a Pet Feliz é cliente dela
        DB::table('tenants')->where('id', $demoTenants[0])->update(['is_partner' => true, 'partner_max_clients' => 10, 'partner_fee_percent' => 10, 'partner_wallet_balance' => 180]);
        DB::table('tenants')->where('id', $demoTenants[1])->update(['parent_tenant_id' => $demoTenants[0]]);
        // Mais revenda para testar: a Loja do Centro também revendeu a Padaria Pão Quente, e a Agência Conecta
        // Digital é uma segunda revendedora, com a Academia Movimento e o Auto Center Silva como clientes
        foreach ([['Padaria Pão Quente', 0, 'active'], ['Agência Conecta Digital', null, 'active'], ['Academia Movimento', 4, 'active'], ['Auto Center Silva', 4, 'trial']] as $i => [$name, $parent, $status]) {
            $demoTenants[] = $this->row('tenants', ['name' => $name, 'slug' => $slugPrefix.(3 + $i), 'is_active' => true, 'is_demo' => true, 'subscription_status' => $status, 'max_users' => 10,
                'expiry_date' => $this->now->copy()->addDays(15 + $i * 7), 'parent_tenant_id' => $parent === null ? null : $demoTenants[$parent]]);
        }
        DB::table('tenants')->where('id', $demoTenants[4])->update(['is_partner' => true, 'partner_max_clients' => 20, 'partner_fee_percent' => 15, 'partner_wallet_balance' => 320]);
        // Extrato da carteira das revendas e mensalidades dos clientes revendidos (paga, a vencer e vencida)
        foreach ([[0, 'topup', 200, 200, 'Recarga por Pix', 40], [0, 'fee', -20, 180, 'Taxa da plataforma - Pet Feliz', 10], [4, 'topup', 400, 400, 'Recarga por Pix', 30],
            [4, 'fee', -45, 355, 'Taxa da plataforma - Academia Movimento', 12], [4, 'fee', -35, 320, 'Taxa da plataforma - Auto Center Silva', 4]] as [$t, $kind, $amount, $after, $desc, $days]) {
            $this->row('partner_wallet_entries', ['tenant_id' => $demoTenants[$t], 'kind' => $kind, 'amount' => $amount, 'balance_after' => $after, 'description' => $desc, 'created_at' => $this->now->copy()->subDays($days)]);
        }
        foreach ([[1, 199, 'paid', -20], [3, 149, 'pending', 6], [5, 299, 'paid', -12], [6, 199, 'overdue', -2]] as [$t, $amount, $status, $days]) {
            $this->row('invoices', ['tenant_id' => $demoTenants[$t], 'amount' => $amount, 'currency' => 'BRL', 'status' => $status, 'description' => 'Mensalidade - dezembro',
                'due_date' => $this->now->copy()->addDays($days), 'paid_at' => $status === 'paid' ? $this->now->copy()->addDays($days - 1) : null]);
        }
        foreach ([['revenda2@demo.omniflow', 'Fernanda Rocha', 4], ['padaria@demo.omniflow', 'Sérgio Batista', 3], ['academia@demo.omniflow', 'Camila Torres', 5], ['autocenter@demo.omniflow', 'José Silva', 6]] as [$email, $name, $t]) {
            $this->user($email, $name, $demoTenants[$t], 'tenant_admin');
        }
        // Planos de exemplo do super admin (marcados com features.demo: a chave apaga só eles). Todas as empresas
        // de demonstração ficam no plano Completo, com todos os módulos, para testar o sistema inteiro
        $modules = fn (array $off = []) => array_fill_keys(array_diff(['tickets', 'contacts', 'crm', 'service_orders', 'products', 'sales_funnel', 'calendar', 'broadcast', 'chatbot',
            'internal_chat', 'analytics', 'queues', 'channels', 'evaluations', 'webchat', 'n8n', 'sst'], $off), true) + array_fill_keys($off, false);
        $plans = [];
        foreach ([
            ['Essencial', 'Atendimento por WhatsApp para equipes pequenas.', 99, 3, 2000, 1, $modules(['broadcast', 'chatbot', 'analytics', 'n8n', 'webchat', 'sst', 'service_orders'])],
            ['Profissional', 'Atendimento, CRM, PDV, disparos e chatbot.', 299, 10, 20000, 3, $modules(['sst'])],
            ['Completo + Segurança do Trabalho', 'Todos os módulos, inclusive Segurança do Trabalho.', 599, 50, null, 10, $modules()],
            ['Anual Profissional', 'Plano Profissional pago por ano (2 meses grátis).', 2990, 10, 20000, 3, $modules(['sst']), 'yearly'],
        ] as $plan) {
            [$name, $desc, $price, $users, $tickets, $connections, $mods] = $plan;
            $plans[$name] = $this->row('plans', ['tenant_id' => null, 'name' => $name, 'description' => $desc.' (plano de exemplo da demonstração)', 'price' => $price, 'currency' => 'BRL',
                'billing_period' => $plan[7] ?? 'monthly', 'max_users' => $users, 'max_tickets' => $tickets, 'is_active' => true,
                'features' => json_encode(['demo' => true, 'num_connections' => $connections, 'sst_storage_mb' => $mods['sst'] ? 2048 : null, 'modules' => $mods])]);
        }
        // Planos que cada revenda vende aos seus clientes (Meus clientes › Planos)
        $resale = [];
        foreach ([[0, 'Loja Start', 149, 15], [0, 'Loja Plus', 249, 30], [4, 'Conecta Básico', 129, 15], [4, 'Conecta Pro', 279, 40]] as [$t, $name, $price, $users]) {
            $resale[$name] = $this->row('plans', ['tenant_id' => $demoTenants[$t], 'name' => $name, 'description' => 'Plano de revenda para os clientes', 'price' => $price, 'currency' => 'BRL',
                'billing_period' => 'monthly', 'max_users' => $users, 'max_tickets' => null, 'is_active' => true]);
        }
        foreach ([$tenant, $demoTenants[0], $demoTenants[2], $demoTenants[4]] as $t) {
            DB::table('tenants')->where('id', $t)->update(['plan_id' => $plans['Completo + Segurança do Trabalho'], 'max_users' => 50]);
        }
        foreach ([1 => 'Loja Plus', 3 => 'Loja Start', 5 => 'Conecta Pro', 6 => 'Conecta Básico'] as $t => $name) {
            DB::table('tenants')->where('id', $demoTenants[$t])->update(['plan_id' => $resale[$name], 'max_users' => DB::table('plans')->where('id', $resale[$name])->value('max_users')]);
        }
        // Dono da Loja do Centro (revenda): tutorial da tela Meus clientes
        $this->user('parceiro@demo.omniflow', 'Roberto Lima', $demoTenants[0], 'tenant_admin');
        $this->user('petfeliz@demo.omniflow', 'Juliana Prado', $demoTenants[1], 'tenant_admin');
        // Comprovante de Pix aguardando conferência (Super admin › Comprovantes) e uma fatura vencida
        $this->row('invoices', ['tenant_id' => $demoTenants[0], 'amount' => 149, 'currency' => 'BRL', 'status' => 'pending_verification', 'description' => 'Plano Essencial - dezembro',
            'due_date' => $this->now->copy()->subDay(), 'proof_file_url' => '/images/demo-comprovante-pix.png', 'proof_submitted_at' => $this->now->copy()->subHours(5)]);
        $this->row('invoices', ['tenant_id' => $demoTenants[2], 'amount' => 99, 'currency' => 'BRL', 'status' => 'overdue', 'description' => 'Plano Básico - dezembro',
            'due_date' => $this->now->copy()->subDays(3)]);

        $queues = [];
        foreach ([['Vendas', '#22c55e'], ['Suporte', '#3b82f6'], ['Financeiro', '#f59e0b']] as [$name, $color]) {
            $queues[$name] = $this->row('queues', ['tenant_id' => $tenant, 'name' => $name, 'color' => $color, 'sla_minutes' => 30, 'is_active' => true, 'description' => "Atendimentos de {$name}"]);
            foreach ($agents as $a) {
                $this->row('queue_members', ['queue_id' => $queues[$name], 'user_id' => $a, 'tenant_id' => $tenant, 'is_active' => true]);
            }
        }
        foreach (['Comercial', 'Pós-venda'] as $d) {
            $this->row('departments', ['tenant_id' => $tenant, 'name' => $d, 'description' => "Equipe {$d}", 'is_active' => true]);
        }

        $channels = [];
        foreach ([['WhatsApp Vendas', 'evolution_go', 'active'], ['Instagram', 'instagram', 'active'], ['Telegram', 'telegram', 'inactive'], ['Chat do site', 'webchat', 'active'], ['E-mail', 'email', 'active']] as [$name, $type, $status]) {
            $channels[$type] = $this->row('channels', ['tenant_id' => $tenant, 'name' => $name, 'type' => $type, 'status' => $status, 'config' => json_encode(['demo' => true]), 'is_default' => $type === 'evolution_go', 'queue_id' => $queues['Vendas']]);
        }

        $people = ['Ana Carolina Souza', 'Bruno Henrique Lima', 'Camila Rocha', 'Diego Martins', 'Eduarda Nunes', 'Felipe Castro', 'Gabriela Pires', 'Henrique Duarte', 'Isabela Moreira', 'João Pedro Ramos', 'Larissa Teixeira', 'Marcelo Vieira'];
        $tags = [['cliente', 'vip'], ['lead'], ['cliente'], ['atacado'], ['lead', 'instagram'], ['cliente']];
        $contacts = [];
        foreach ($people as $i => $name) {
            $contacts[] = $this->row('contacts', ['tenant_id' => $tenant, 'name' => $name, 'phone' => '55119'.str_pad((string) (87650000 + $i * 137), 8, '0', STR_PAD_LEFT), 'email' => $this->slug($name).'@exemplo.com.br', 'tags' => json_encode($tags[$i % 6]), 'metadata' => json_encode([])]);
        }
        // Cadastro repetido (mesmo telefone sem o nono dígito): tela Contatos › Duplicados
        $this->row('contacts', ['tenant_id' => $tenant, 'name' => 'Diego M.', 'phone' => '551187650411', 'email' => null, 'tags' => json_encode(['instagram']), 'metadata' => json_encode([])]);

        // Chamadas: um número na API WhatsApp BOB com chamadas ligadas e um histórico para a tela Chamadas
        $bob = $this->row('channels', ['tenant_id' => $tenant, 'name' => 'WhatsApp Loja', 'type' => 'whatsapp_bob', 'status' => 'active', 'config' => json_encode(['demo' => true, 'calls_enabled' => true]), 'queue_id' => $queues['Suporte']]);
        foreach ([['ended', 'inbound', false, 245], ['missed', 'inbound', false, 0], ['ended', 'outbound', true, 512], ['rejected', 'inbound', false, 0]] as $k => [$status, $direction, $video, $secs]) {
            $start = $this->now->copy()->subHours(2 + $k * 5);
            $this->row('calls', ['tenant_id' => $tenant, 'channel_id' => $bob, 'external_call_id' => 'demo-'.$k, 'contact_id' => $contacts[$k + 2], 'user_id' => $status === 'ended' ? $agents[1] : null, 'direction' => $direction, 'is_video' => $video, 'status' => $status, 'phone' => '55119'.str_pad((string) (87650000 + ($k + 2) * 137), 8, '0', STR_PAD_LEFT), 'contact_name' => $people[$k + 2], 'started_at' => $start, 'answered_at' => $secs ? $start->copy()->addSeconds(6) : null, 'ended_at' => $start->copy()->addSeconds(6 + $secs), 'duration_seconds' => $secs]);
        }

        $talks = [
            ['Oi! Vocês têm o vestido midi azul no tamanho M?', 'Olá, Ana! Temos sim, no M e no G. Quer que eu separe um para você?', 'Quero! Posso pagar no Pix?'],
            ['Bom dia, meu pedido 4521 ainda não chegou.', 'Bom dia, Bruno! Vou verificar com a transportadora agora mesmo.', 'Obrigado, aguardo.'],
            ['Qual o valor mínimo para comprar no atacado?', 'Oi, Camila! O pedido mínimo no atacado é de R$ 500,00, com peças variadas.'],
            ['Preciso da segunda via do boleto, por favor.', 'Claro, Diego! Acabei de enviar o boleto atualizado por aqui.'],
            ['Vi o post do conjunto de linho, ainda tem?', 'Tem sim, Eduarda! Nas cores areia e verde-oliva.'],
            ['Vocês fazem troca de tamanho?', 'Fazemos, Felipe! Você tem até 30 dias com a etiqueta.'],
        ];
        $statuses = ['open', 'open', 'pending', 'open', 'pending', 'closed', 'closed', 'open'];
        $queueNames = ['Vendas', 'Suporte', 'Vendas', 'Financeiro', 'Vendas', 'Suporte'];
        foreach ($contacts as $i => $contact) {
            $talk = $talks[$i % count($talks)];
            $at = $this->now->copy()->subMinutes(15 + $i * 47);
            $type = $i % 4 === 1 ? 'instagram' : 'evolution_go';
            $ticket = $this->row('tickets', ['tenant_id' => $tenant, 'contact_id' => $contact, 'queue_id' => $queues[$queueNames[$i % 6]], 'channel_id' => $channels[$type], 'channel' => $type === 'evolution_go' ? 'whatsapp' : 'instagram', 'assigned_to' => $i % 3 === 2 ? null : $agents[$i % 4], 'status' => $statuses[$i % 8], 'priority' => $i % 5 === 0 ? 'high' : 'medium', 'last_message' => end($talk), 'created_at' => $at, 'updated_at' => $at->copy()->addMinutes(3), 'closed_at' => $statuses[$i % 8] === 'closed' ? $at->copy()->addMinutes(20) : null, 'evaluation_score' => $statuses[$i % 8] === 'closed' ? 5 - ($i % 2) : null]);
            foreach ($talk as $k => $text) {
                $fromContact = $k % 2 === 0;
                $this->row('messages', ['ticket_id' => $ticket, 'contact_id' => $contact, 'sender_id' => $fromContact ? null : $agents[$i % 4], 'content' => $text, 'is_from_contact' => $fromContact, 'status' => 'read', 'created_at' => $at->copy()->addMinutes($k)]);
            }
            if ($statuses[$i % 8] === 'closed') {
                $this->row('evaluations', ['ticket_id' => $ticket, 'contact_id' => $contact, 'agent_id' => $agents[$i % 4], 'tenant_id' => $tenant, 'score' => 5 - ($i % 2), 'feedback' => 'Atendimento rápido e atencioso.']);
            }
        }

        $vendas = $queues[array_key_first($queues)];
        foreach ([
            ['preco', 'Tabela de preços', 'Nossa tabela de preços atualizada está no link: (envie o catálogo)', ['service'], [$vendas], null],
            ['pix', 'Pagamento no Pix', 'Pode pagar no Pix com a chave CNPJ. Assim que cair, envio a confirmação.', ['service', 'scheduled'], [], null],
            ['obrigado', 'Agradecimento', 'Obrigado pelo contato, {{nome}}! Qualquer dúvida, é só chamar.', [], [], null],
            ['lancamento', 'Lançamento da coleção', 'Oi {{primeiro_nome}}! A coleção nova chegou: peças com 15% de desconto até domingo. Quer ver o catálogo?', ['campaign', 'sequence'], [], rtrim((string) config('app.url'), '/').'/logo.png'],
            ['retorno', 'Retomar conversa', 'Oi {{primeiro_nome}}, tudo bem? Ficou alguma dúvida sobre o pedido? Estou por aqui.', ['sequence', 'scheduled'], [], null],
        ] as [$s, $title, $m, $uses, $q, $media]) {
            $this->row('quick_replies', ['tenant_id' => $tenant, 'shortcut' => $s, 'title' => $title, 'message' => $m, 'uses' => $uses ? json_encode($uses) : null, 'queue_ids' => $q ? json_encode($q) : null,
                'media_url' => $media, 'media_type' => $media ? 'image' : null, 'created_by' => $agents[1]]);
        }

        $columns = [];
        $pipeline = $this->row('crm_pipelines', ['tenant_id' => $tenant, 'name' => 'Funil de vendas', 'kind' => 'sales', 'position' => 0]);
        foreach ([['Novo lead', '#3b82f6'], ['Em negociação', '#f59e0b'], ['Proposta enviada', '#8b5cf6'], ['Fechado', '#22c55e']] as $p => [$name, $color]) {
            $columns[] = $this->row('crm_columns', ['tenant_id' => $tenant, 'pipeline_id' => $pipeline, 'name' => $name, 'color' => $color, 'position' => $p]);
            $stage = $this->row('sales_funnel_stages', ['tenant_id' => $tenant, 'name' => $name, 'color' => $color, 'position' => $p, 'is_active' => true]);
            foreach (array_slice($contacts, $p * 2, 2) as $k => $c) {
                $this->row('sales_opportunities', ['tenant_id' => $tenant, 'stage_id' => $stage, 'contact_id' => $c, 'assigned_to' => $agents[$k], 'title' => 'Pedido atacado '.($p * 2 + $k + 1), 'value' => 800 + $p * 650 + $k * 320, 'probability' => 20 + $p * 25, 'status' => 'open']);
            }
        }
        foreach ($contacts as $i => $c) {
            if ($i > 7) {
                break;
            }
            $this->row('crm_leads', ['tenant_id' => $tenant, 'column_id' => $columns[$i % 4], 'contact_id' => $c, 'name' => $people[$i], 'phone' => null, 'email' => $this->slug($people[$i]).'@exemplo.com.br', 'position' => $i, 'value' => 450 + $i * 210, 'notes' => 'Interesse na coleção de verão',
                // dois com prazo (um atrasado) para o quadro mostrar "N atrasados"
                'due_date' => [4 => $this->now->copy()->subDays(2)->toDateString(), 2 => $this->now->copy()->addDays(4)->toDateString()][$i] ?? null]);
        }
        // Negócios fechados no mês: ganhos e perdidos com motivo, para o relatório de vendas
        $reasons = [];
        foreach (['Preço', 'Sem resposta', 'Comprou em outro lugar'] as $p => $name) {
            $reasons[] = $this->row('crm_loss_reasons', ['tenant_id' => $tenant, 'name' => $name, 'position' => $p]);
        }
        foreach ([[8, 'won', null, 2380, 6], [9, 'won', null, 1640, 3], [10, 'lost', 0, 990, 4], [11, 'lost', 1, 720, 1]] as $k => [$who, $status, $reason, $value, $daysAgo]) {
            $this->row('crm_leads', ['tenant_id' => $tenant, 'column_id' => $columns[$status === 'won' ? 3 : 2], 'contact_id' => $contacts[$who] ?? null, 'name' => $people[$who], 'phone' => null,
                'email' => $this->slug($people[$who]).'@exemplo.com.br', 'position' => 8 + $k, 'value' => $value, 'notes' => 'Pedido de atacado',
                'status' => $status, 'closed_at' => $this->now->copy()->subDays($daysAgo), 'lost_reason_id' => $reason === null ? null : $reasons[$reason],
                'created_at' => $this->now->copy()->subDays($daysAgo + 9)]);
        }

        // Crediário (Contas a Receber): parcelas paga, vencida e a vencer
        foreach ([[1, 1, 3, -35, 'paid'], [1, 2, 3, -5, 'pending'], [1, 3, 3, 5, 'pending'], [2, 1, 2, 12, 'pending'], [2, 2, 2, 42, 'pending']] as [$who, $n, $of, $days, $status]) {
            $this->row('accounts_receivable', ['tenant_id' => $tenant, 'contact_id' => $contacts[$who], 'installment_number' => $n, 'total_installments' => $of,
                'amount' => $who === 1 ? 186.30 : 124.95, 'due_date' => now()->addDays($days)->toDateString(), 'status' => $status,
                'paid_at' => $status === 'paid' ? now()->addDays($days) : null, 'payment_method' => $status === 'paid' ? 'pix' : null, 'notes' => 'Crediário da loja']);
        }

        // Financeiro: gaveta e banco com movimento, contas a pagar (vencida, a vencer, paga) e uma conta fixa
        // Categorias padrão do Financeiro, já usadas nos lançamentos (o DRE mostra receitas e despesas por categoria)
        $cat = [];
        foreach (\App\Services\Finance\FinanceService::DEFAULT_CATEGORIES as $kind => $names) {
            foreach ($names as $name) {
                $cat[$name] = $this->row('finance_categories', ['tenant_id' => $tenant, 'name' => $name, 'kind' => $kind, 'is_active' => true]);
            }
        }
        $gaveta = $this->row('finance_accounts', ['tenant_id' => $tenant, 'name' => 'Gaveta do caixa', 'kind' => 'cash', 'opening_balance' => 300, 'is_default' => false]);
        $banco = $this->row('finance_accounts', ['tenant_id' => $tenant, 'name' => 'Banco do Brasil', 'kind' => 'bank', 'opening_balance' => 8500, 'is_default' => true]);
        foreach ([[$gaveta, -6, 'in', 1240.50, 'Vendas em dinheiro', 'manual', 'Vendas'], [$banco, -6, 'in', 3870.20, 'Vendas no Pix e cartão', 'manual', 'Vendas'], [$banco, -4, 'out', 189.90, 'Tarifa do pacote de serviços', 'manual', 'Outras despesas']] as [$acc, $d, $dir, $val, $desc, $src, $c]) {
            $this->row('finance_transactions', ['tenant_id' => $tenant, 'account_id' => $acc, 'date' => now()->addDays($d)->toDateString(), 'direction' => $dir, 'amount' => $val, 'description' => $desc, 'source' => $src, 'category_id' => $cat[$c]]);
        }
        $internet = $this->row('accounts_payable', ['tenant_id' => $tenant, 'description' => 'Internet da loja', 'supplier_name' => 'Fibra Net', 'category_id' => $cat['Internet e telefone'], 'amount' => 149.90, 'due_date' => now()->subDays(8)->toDateString(),
            'status' => 'paid', 'paid_at' => now()->subDays(8), 'paid_amount' => 149.90, 'payment_method' => 'pix', 'account_id' => $banco]);
        $this->row('finance_transactions', ['tenant_id' => $tenant, 'account_id' => $banco, 'date' => now()->subDays(8)->toDateString(), 'direction' => 'out', 'amount' => 149.90, 'description' => 'Internet da loja', 'source' => 'payable', 'source_id' => $internet, 'category_id' => $cat['Internet e telefone']]);
        foreach ([['Energia elétrica', 'Companhia de Energia', 412.37, -3, '83620000004 12370048 00000000 00000000', 'Água e energia'], ['Tecidos da coleção de verão', 'Tecelagem Silva', 1850.00, 0, 'NF 4521', 'Fornecedores'], ['Embalagens e etiquetas', 'Gráfica Rápida', 368.00, 5, null, 'Fornecedores']] as [$desc, $sup, $val, $d, $doc, $c]) {
            $this->row('accounts_payable', ['tenant_id' => $tenant, 'description' => $desc, 'supplier_name' => $sup, 'amount' => $val, 'due_date' => now()->addDays($d)->toDateString(), 'status' => 'pending', 'document' => $doc, 'category_id' => $cat[$c]]);
        }
        $this->row('finance_recurring', ['tenant_id' => $tenant, 'description' => 'Aluguel da loja', 'supplier_name' => 'Imobiliária Centro', 'category_id' => $cat['Aluguel'], 'amount' => 3200, 'day_of_month' => 10, 'is_active' => true]);

        $products = [];
        foreach ([['Vestido midi azul', 'Vestidos', 189.9, 34], ['Conjunto de linho', 'Conjuntos', 249.9, 12], ['Camisa social slim', 'Camisas', 129.9, 58], ['Calça pantalona', 'Calças', 159.9, 4], ['Blusa de tricô', 'Blusas', 99.9, 21], ['Saia plissada', 'Saias', 119.9, 17]] as $i => [$name, $cat, $price, $stock]) {
            $products[$name] = $this->row('products', ['tenant_id' => $tenant, 'name' => $name, 'category' => $cat, 'unit_price' => $price, 'cost_price' => round($price * 0.45, 2), 'stock_quantity' => $stock, 'stock_min' => 5, 'sku' => 'BM-'.(1001 + $i), 'is_active' => true, 'product_type' => 'product', 'ncm' => '61091000', 'cfop' => '5102', 'cst' => '102', 'origin' => '0']);
        }

        // Café da loja: produtos de cozinha para Mesas e comandas, Cozinha, Delivery e cardápio digital
        foreach ([['Café expresso', 7.5], ['Pão de queijo', 6.0], ['Suco de laranja', 9.9]] as $i => [$name, $price]) {
            $products[$name] = $this->row('products', ['tenant_id' => $tenant, 'name' => $name, 'category' => 'Cafeteria', 'unit_price' => $price, 'cost_price' => round($price * 0.35, 2), 'stock_quantity' => 200, 'stock_min' => 10, 'sku' => 'CF-'.(101 + $i), 'is_active' => true, 'product_type' => 'product', 'kitchen' => true, 'show_in_menu' => true, 'ncm' => '21011110', 'cfop' => '5102', 'cst' => '102', 'origin' => '0']);
        }
        // Insumos da cozinha: ficha técnica e ordem de produção do pão de queijo
        foreach ([['Polvilho azedo (kg)', 14.0, 25], ['Queijo minas (kg)', 42.0, 8], ['Ovos (un)', 0.9, 120]] as $i => [$name, $cost, $stock]) {
            $products[$name] = $this->row('products', ['tenant_id' => $tenant, 'name' => $name, 'category' => 'Insumos', 'unit_price' => $cost, 'cost_price' => $cost, 'stock_quantity' => $stock, 'stock_min' => 2, 'sku' => 'IN-'.(201 + $i), 'is_active' => true, 'product_type' => 'product']);
        }

        foreach ([[0, 2, 'Prova do vestido de festa'], [1, 26, 'Reunião com fornecedor'], [2, 50, 'Entrega de pedido atacado']] as [$k, $hours, $title]) {
            $start = $this->now->copy()->startOfHour()->addHours($hours);
            $this->row('appointments', ['tenant_id' => $tenant, 'contact_id' => $contacts[$k], 'user_id' => $agents[$k], 'title' => $title, 'start_time' => $start, 'end_time' => $start->copy()->addHour(), 'location' => 'Loja', 'status' => 'scheduled']);
        }

        $campaign = $this->row('broadcast_campaigns', ['tenant_id' => $tenant, 'channel_id' => $channels['evolution_go'], 'name' => 'Coleção de verão', 'message' => 'Oi {{primeiro_nome}}! A coleção de verão chegou com 15% de desconto até domingo.', 'status' => 'completed', 'interval_seconds' => 5, 'total_contacts' => 12, 'sent_count' => 11, 'failed_count' => 1, 'started_at' => $this->now->copy()->subDay(), 'completed_at' => $this->now->copy()->subDay()->addMinutes(2), 'created_by' => $admin]);
        foreach ($contacts as $i => $c) {
            $sent = $this->now->copy()->subDay();
            // Funil: quase todas entregues, a maioria lida e algumas respondidas
            $this->row('broadcast_recipients', ['campaign_id' => $campaign, 'contact_id' => $c, 'status' => $i === 5 ? 'failed' : 'sent', 'sent_at' => $sent,
                'delivered_at' => $i !== 5 && $i < 10 ? $sent->copy()->addMinute() : null, 'read_at' => $i !== 5 && $i < 8 ? $sent->copy()->addMinutes(9) : null,
                'replied_at' => in_array($i, [0, 2, 4, 7], true) ? $sent->copy()->addMinutes(25) : null] + ($i === 5 ? ['error_message' => 'O número não tem WhatsApp.'] : []));
        }
        DB::table('broadcast_campaigns')->where('id', $campaign)->update(['delivered_count' => 10, 'read_count' => 7]);
        // Aprovação: a atendente cria, a gerente aprova
        DB::table('tenants')->where('id', $tenant)->update(['broadcast_approval' => true]);
        DB::table('profiles')->where('id', $agents[2])->update(['campaign_access' => 'creator']);
        $pending = $this->row('broadcast_campaigns', ['tenant_id' => $tenant, 'channel_id' => $channels['evolution_go'], 'name' => 'Clientes VIP - prova exclusiva', 'message' => 'Oi {{primeiro_nome}}! Sábado tem prova exclusiva da coleção nova para clientes VIP. Posso reservar um horário?', 'status' => 'pending_approval', 'interval_seconds' => 10, 'total_contacts' => 4, 'send_days' => json_encode([1, 2, 3, 4, 5]), 'send_from' => '09:00', 'send_until' => '18:00', 'created_by' => $agents[2]]);
        foreach (array_slice($contacts, 0, 4) as $c) {
            $this->row('broadcast_recipients', ['campaign_id' => $pending, 'contact_id' => $c, 'status' => 'pending']);
        }
        $this->row('broadcast_campaigns', ['tenant_id' => $tenant, 'channel_id' => $channels['evolution_go'], 'name' => 'Aviso de feriado', 'message' => 'Olá {{nome}}, na próxima segunda a loja abre às 12h.', 'status' => 'scheduled', 'interval_seconds' => 10, 'total_contacts' => 12, 'scheduled_at' => $this->now->copy()->addDays(2)->setTime(9, 0), 'created_by' => $admin]);

        $this->wabaDemo($tenant, $contacts, $queues['Vendas']);
        $this->adsDemo($tenant);
        $this->csatDemo($tenant);
        $this->extrasDemo($tenant);
        $this->pdvDemo($tenant, $admin, $agents, $contacts, $products);
        $this->sstDemo($tenant);

        // As outras empresas de demonstração também têm de tudo: atendimento, CRM, produtos, agenda,
        // tarefas, financeiro e Segurança do Trabalho liberada e preenchida
        $this->sideCompanyDemo($demoTenants[0], 'centro', DB::table('users')->where('email', 'parceiro@demo.omniflow')->value('id'), ['vendas.centro@demo.omniflow', 'Thiago Rocha'], [
            'queues' => ['Vendas', 'Pós-venda'], 'channel' => 'WhatsApp Loja do Centro', 'item' => 'pedido', 'area' => 'Loja',
            'people' => ['Sônia Ribeiro', 'Paulo César Nunes', 'Kátia Moreira', 'Rogério Falcão', 'Denise Arantes', 'Marcos Tavares'],
            'talks' => [['Vocês têm a geladeira frost free de 400 litros?', 'Temos sim, Sônia! Em 10x sem juros. Quer que eu reserve?'], ['A entrega do fogão sai amanhã?', 'Sai sim, Paulo! Entre 8h e 12h.'], ['Qual o prazo de garantia da TV?', 'Um ano de fábrica e você pode estender para três anos.']],
            'products' => [['Geladeira frost free 400 L', 'Eletrodomésticos', 3499.0, 6], ['Fogão 5 bocas', 'Eletrodomésticos', 1299.0, 9], ['Smart TV 50 polegadas', 'Eletrônicos', 2599.0, 4], ['Micro-ondas 30 L', 'Eletrodomésticos', 699.0, 15]],
            'events' => ['Entrega da geladeira', 'Visita técnica de instalação'], 'tasks' => ['Ligar para clientes do crediário em atraso', 'Conferir estoque de TVs'],
        ]);
        $this->sideCompanyDemo($demoTenants[1], 'pet', DB::table('users')->where('email', 'petfeliz@demo.omniflow')->value('id'), ['atendente.pet@demo.omniflow', 'Bruna Lima'], [
            'queues' => ['Banho e tosa', 'Loja'], 'channel' => 'WhatsApp Pet Feliz', 'item' => 'agendamento', 'area' => 'Pet shop',
            'people' => ['Rodrigo Alves (tutor do Thor)', 'Fabiana Melo (tutora da Mel)', 'Cláudio Reis', 'Tatiana Barros (tutora do Bob)', 'Leandro Vasconcelos', 'Patrícia Nogueira (tutora da Luna)'],
            'talks' => [['Tem horário para banho e tosa no sábado?', 'Temos às 10h e às 14h, Rodrigo. Qual prefere para o Thor?'], ['A ração da Mel chegou?', 'Chegou sim, Fabiana! Separei um saco de 15 kg para você.'], ['Vocês aplicam vacina?', 'Aplicamos com a veterinária às terças e quintas, Cláudio.']],
            'products' => [['Ração premium cães 15 kg', 'Rações', 219.9, 22], ['Areia sanitária 4 kg', 'Higiene', 29.9, 40], ['Coleira antipulgas', 'Farmácia', 89.9, 3], ['Banho e tosa (porte médio)', 'Serviços', 75.0, 999]],
            'events' => ['Banho e tosa do Thor', 'Vacina da Luna'], 'tasks' => ['Avisar tutores das vacinas do mês', 'Repor coleiras antipulgas'],
        ]);
        $this->sideCompanyDemo($demoTenants[2], 'sorriso', DB::table('users')->where('email', 'clinica@demo.omniflow')->value('id') ?? $this->user('clinica@demo.omniflow', 'Dr. Marcos Vieira', $demoTenants[2], 'tenant_admin'), ['recepcao@demo.omniflow', 'Aline Costa'], [
            'queues' => ['Agendamentos', 'Financeiro'], 'channel' => 'WhatsApp Clínica Sorriso', 'item' => 'tratamento', 'area' => 'Consultório',
            'people' => ['Vera Lúcia Campos', 'Antônio Silva', 'Marina Duarte', 'Gilberto Rangel', 'Helena Bastos', 'Otávio Leme'],
            'talks' => [['Queria marcar uma limpeza.', 'Claro, Vera! Tenho quinta às 9h ou sexta às 15h.'], ['Quanto custa o clareamento?', 'O clareamento sai por R$ 900,00 em até 6x, Antônio.'], ['Preciso remarcar minha consulta de amanhã.', 'Sem problema, Marina. Posso passar para segunda às 10h?']],
            'products' => [['Limpeza e profilaxia', 'Procedimentos', 180.0, 999], ['Clareamento dental', 'Procedimentos', 900.0, 999], ['Restauração em resina', 'Procedimentos', 250.0, 999], ['Kit escova e fio dental', 'Produtos', 39.9, 30]],
            'events' => ['Limpeza: Vera Lúcia', 'Avaliação de clareamento'], 'tasks' => ['Confirmar consultas de amanhã', 'Enviar orçamento de clareamento'],
        ]);
        $extra = [
            ['padaria', 3, 'padaria@demo.omniflow', ['caixa.padaria@demo.omniflow', 'Rita Gomes'], [
                'queues' => ['Encomendas', 'Balcão'], 'channel' => 'WhatsApp Padaria Pão Quente', 'item' => 'encomenda', 'area' => 'Padaria',
                'people' => ['Lúcia Andrade', 'Hélio Fagundes', 'Simone Prates', 'Valter Castro', 'Regina Moraes', 'Caio Barreto'],
                'talks' => [['Vocês fazem bolo de aniversário para 30 pessoas?', 'Fazemos sim, Lúcia! Precisa encomendar com 2 dias. Qual sabor?'], ['Tem pão de queijo saindo agora?', 'Sai uma fornada às 16h, Hélio.'], ['Fazem entrega no condomínio?', 'Entregamos até 3 km, Simone. Taxa de R$ 5,00.']],
                'products' => [['Pão francês (kg)', 'Pães', 16.9, 80], ['Bolo de aniversário (kg)', 'Encomendas', 69.9, 999], ['Pão de queijo (kg)', 'Salgados', 49.9, 25], ['Café coado 300 ml', 'Bebidas', 6.5, 999]],
                'events' => ['Entrega do bolo da Lúcia', 'Coffee break da empresa Valter'], 'tasks' => ['Comprar farinha para a semana', 'Confirmar encomendas de sábado'],
            ]],
            ['conecta', 4, 'revenda2@demo.omniflow', ['suporte.conecta@demo.omniflow', 'Igor Matos'], [
                'queues' => ['Comercial', 'Suporte aos clientes'], 'channel' => 'WhatsApp Agência Conecta', 'item' => 'contrato', 'area' => 'Agência',
                'people' => ['Restaurante Sabor da Casa', 'Ótica Visão Clara', 'Imobiliária Lar Ideal', 'Escola Pequeno Saber', 'Farmácia Bem-Estar', 'Barbearia Navalha'],
                'talks' => [['Quero colocar o atendimento do WhatsApp da minha loja no sistema.', 'Perfeito! Te mando a proposta e ativamos em 1 dia.'], ['Meu atendente não está recebendo as conversas.', 'Vou conferir a fila dele agora mesmo.'], ['Quanto custa o plano com IA?', 'O plano com IA sai por R$ 299,00 por mês.']],
                'products' => [['Plano Essencial (revenda)', 'Planos', 149.0, 999], ['Plano Profissional (revenda)', 'Planos', 299.0, 999], ['Implantação e treinamento', 'Serviços', 450.0, 999], ['Gestão de anúncios', 'Serviços', 800.0, 999]],
                'events' => ['Treinamento da Academia Movimento', 'Reunião com a Ótica Visão Clara'], 'tasks' => ['Cobrar cliente com mensalidade vencida', 'Recarregar a carteira da revenda'],
            ]],
            ['academia', 5, 'academia@demo.omniflow', ['recepcao.academia@demo.omniflow', 'Vinícius Alves'], [
                'queues' => ['Matrículas', 'Alunos'], 'channel' => 'WhatsApp Academia Movimento', 'item' => 'matrícula', 'area' => 'Academia',
                'people' => ['Bianca Freitas', 'Eduardo Lacerda', 'Natália Soares', 'Ricardo Pires', 'Jéssica Cunha', 'André Monteiro'],
                'talks' => [['Qual o valor do plano anual?', 'O anual sai por R$ 99,00 por mês, Bianca. Quer agendar uma aula experimental?'], ['A academia abre no feriado?', 'Abrimos das 8h às 14h, Eduardo.'], ['Posso trancar a matrícula por um mês?', 'Pode sim, Natália. Vou te passar o formulário.']],
                'products' => [['Plano mensal', 'Planos', 129.0, 999], ['Plano anual (mensal)', 'Planos', 99.0, 999], ['Avaliação física', 'Serviços', 60.0, 999], ['Garrafa squeeze', 'Loja', 29.9, 18]],
                'events' => ['Aula experimental: Bianca', 'Avaliação física: Ricardo'], 'tasks' => ['Ligar para alunos sem treinar há 15 dias', 'Renovar contratos de janeiro'],
            ]],
            ['auto', 6, 'autocenter@demo.omniflow', ['oficina.auto@demo.omniflow', 'Wagner Teixeira'], [
                'queues' => ['Orçamentos', 'Serviços em andamento'], 'channel' => 'WhatsApp Auto Center Silva', 'item' => 'ordem de serviço', 'area' => 'Oficina',
                'people' => ['Márcio Fonseca (Gol 2018)', 'Elaine Rocha (HB20)', 'Fábio Teles (Hilux)', 'Sueli Martins (Onix)', 'Rodrigo Pacheco (Corolla)', 'Cristina Lopes (Kwid)'],
                'talks' => [['Quanto fica a troca de óleo do Gol?', 'Com filtro sai R$ 180,00, Márcio. Pode trazer hoje.'], ['O HB20 já ficou pronto?', 'Fica pronto às 17h, Elaine. Te aviso aqui.'], ['Vocês fazem alinhamento e balanceamento?', 'Fazemos sim, Fábio. R$ 120,00 os dois.']],
                'products' => [['Troca de óleo com filtro', 'Serviços', 180.0, 999], ['Alinhamento e balanceamento', 'Serviços', 120.0, 999], ['Pastilha de freio (par)', 'Peças', 159.9, 12], ['Bateria 60 Ah', 'Peças', 549.0, 5]],
                'events' => ['Revisão do Corolla', 'Entrega da Hilux'], 'tasks' => ['Pedir pastilhas de freio ao fornecedor', 'Avisar clientes da revisão de 10 mil km'],
            ]],
        ];
        foreach ($extra as [$key, $t, $owner, $agentLogin, $config]) {
            $this->sideCompanyDemo($demoTenants[$t], $key, DB::table('users')->where('email', $owner)->value('id'), $agentLogin, $config);
        }
    }

    /**
     * Empresa de demonstração menor (Loja do Centro, Pet Feliz, Clínica Sorriso): equipe, filas, canal,
     * contatos com conversas, CRM, produtos, agenda, tarefas, financeiro e Segurança do Trabalho.
     *
     * @param  array{queues: list<string>, channel: string, item: string, area: string, people: list<string>, talks: list<list<string>>, products: list<array{string, string, float, int}>, events: list<string>, tasks: list<string>}  $c
     */
    private function sideCompanyDemo(string $tenant, string $key, string $owner, array $agentLogin, array $c): void
    {
        $agent = DB::table('users')->where('email', $agentLogin[0])->value('id') ?? $this->user($agentLogin[0], $agentLogin[1], $tenant, 'agent');
        // Equipe completa em Usuários: supervisor e mais um atendente, além do dono e do primeiro atendente
        [$boss, $second] = ['centro' => ['Marina Duarte', 'Felipe Nunes'], 'pet' => ['Gustavo Reis', 'Larissa Mota'], 'sorriso' => ['Beatriz Fontes', 'Diego Paiva'],
            'padaria' => ['Osvaldo Pires', 'Tânia Reis'], 'conecta' => ['Letícia Prado', 'Henrique Sales'], 'academia' => ['Paula Viana', 'Murilo Dantas'], 'auto' => ['Rogério Silva', 'Alex Moura']][$key] ?? ['Supervisor', 'Atendente'];
        $team = [$owner, $agent, $this->user("supervisor.{$key}@demo.omniflow", $boss, $tenant, 'supervisor'), $this->user("atendente2.{$key}@demo.omniflow", $second, $tenant, 'agent')];
        $queues = [];
        foreach ($c['queues'] as $k => $name) {
            $queues[] = $this->row('queues', ['tenant_id' => $tenant, 'name' => $name, 'color' => ['#22c55e', '#3b82f6'][$k % 2], 'sla_minutes' => 30, 'is_active' => true, 'description' => "Atendimentos de {$name}"]);
            foreach ($team as $u) {
                $this->row('queue_members', ['queue_id' => end($queues), 'user_id' => $u, 'tenant_id' => $tenant, 'is_active' => true]);
            }
        }
        $channel = $this->row('channels', ['tenant_id' => $tenant, 'name' => $c['channel'], 'type' => 'evolution_go', 'status' => 'active', 'config' => json_encode(['demo' => true]), 'is_default' => true, 'queue_id' => $queues[0]]);

        $contacts = [];
        $base = ['centro' => 81230000, 'pet' => 82340000, 'sorriso' => 83450000, 'padaria' => 84560000, 'conecta' => 85670000, 'academia' => 86780000, 'auto' => 87890000][$key] ?? 88900000;
        foreach ($c['people'] as $i => $name) {
            $contacts[] = $this->row('contacts', ['tenant_id' => $tenant, 'name' => $name, 'phone' => '55219'.($base + $i * 37), 'email' => $this->slug(preg_replace('/\s*\(.*\)/', '', $name)).'@exemplo.com.br',
                'tags' => json_encode($i % 3 === 0 ? ['cliente', 'vip'] : ['cliente']), 'metadata' => json_encode([])]);
        }
        foreach ($contacts as $i => $contact) {
            $talk = $c['talks'][$i % count($c['talks'])];
            $at = $this->now->copy()->subMinutes(20 + $i * 55);
            $status = ['open', 'pending', 'closed'][$i % 3];
            $ticket = $this->row('tickets', ['tenant_id' => $tenant, 'contact_id' => $contacts[$i], 'queue_id' => $queues[$i % count($queues)], 'channel_id' => $channel, 'channel' => 'whatsapp',
                'assigned_to' => $status === 'pending' ? null : $team[$i % 4], 'status' => $status, 'priority' => 'medium', 'last_message' => end($talk), 'created_at' => $at, 'updated_at' => $at->copy()->addMinutes(2),
                'closed_at' => $status === 'closed' ? $at->copy()->addMinutes(15) : null]);
            foreach ($talk as $k => $text) {
                $this->row('messages', ['ticket_id' => $ticket, 'contact_id' => $contacts[$i], 'sender_id' => $k % 2 ? $team[$i % 4] : null, 'content' => $text, 'is_from_contact' => $k % 2 === 0, 'status' => 'read', 'created_at' => $at->copy()->addMinutes($k)]);
            }
        }
        $this->row('quick_replies', ['tenant_id' => $tenant, 'shortcut' => 'ola', 'title' => 'Boas-vindas', 'message' => 'Olá {{primeiro_nome}}! Como posso ajudar?', 'created_by' => $owner]);

        $pipeline = $this->row('crm_pipelines', ['tenant_id' => $tenant, 'name' => 'Funil de vendas', 'kind' => 'sales', 'position' => 0]);
        $columns = [];
        foreach ([['Novo contato', '#3b82f6'], ['Orçamento enviado', '#f59e0b'], ['Fechado', '#22c55e']] as $p => [$name, $color]) {
            $columns[] = $this->row('crm_columns', ['tenant_id' => $tenant, 'pipeline_id' => $pipeline, 'name' => $name, 'color' => $color, 'position' => $p]);
        }
        foreach ($contacts as $i => $contact) {
            $this->row('crm_leads', ['tenant_id' => $tenant, 'column_id' => $columns[$i % 3], 'contact_id' => $contact, 'name' => $c['people'][$i], 'position' => $i, 'value' => 150 + $i * 230,
                'notes' => ucfirst($c['item']).' em andamento', 'status' => $i === 5 ? 'won' : 'open', 'closed_at' => $i === 5 ? $this->now->copy()->subDays(2) : null]);
        }
        $products = [];
        foreach ($c['products'] as $i => [$name, $cat, $price, $stock]) {
            $products[] = [$this->row('products', ['tenant_id' => $tenant, 'name' => $name, 'category' => $cat, 'unit_price' => $price, 'cost_price' => round($price * 0.5, 2), 'stock_quantity' => $stock, 'stock_min' => 5,
                'sku' => strtoupper(substr($key, 0, 3)).'-'.(101 + $i), 'is_active' => true, 'product_type' => 'product']), $name, $price];
        }
        // PDV: loja cadastrada, caixa aberto hoje, vendas do dia e dos últimos dias; o atendente opera o caixa
        // com desconto limitado e o supervisor pode tudo
        $store = $this->row('stores', ['tenant_id' => $tenant, 'name' => preg_replace('/^WhatsApp /', '', $c['channel']).' · Matriz', 'address' => 'Rua Comercial, '.(100 + strlen($key) * 37), 'phone' => '1132'.($base % 1000000), 'manager_id' => $owner, 'is_active' => true]);
        if (in_array($key, ['centro', 'padaria'], true)) {
            $this->row('stores', ['tenant_id' => $tenant, 'name' => preg_replace('/^WhatsApp /', '', $c['channel']).' · Filial Shopping', 'address' => 'Shopping Center Norte, loja 214', 'manager_id' => $team[2], 'is_active' => true]);
        }
        $this->row('pdv_permissions', ['tenant_id' => $tenant, 'user_id' => $agent, 'can_create_sale' => true, 'can_cancel_sale' => false, 'can_give_discount' => true, 'can_view_reports' => false,
            'can_change_payment' => true, 'can_change_price' => false, 'can_card_without_tef' => false, 'max_discount_percent' => 5]);
        $this->row('pdv_permissions', ['tenant_id' => $tenant, 'user_id' => $team[2], 'can_create_sale' => true, 'can_cancel_sale' => true, 'can_give_discount' => true, 'can_view_reports' => true,
            'can_change_payment' => true, 'can_change_price' => true, 'can_card_without_tef' => false, 'max_discount_percent' => null]);
        $this->row('pdv_settings', ['tenant_id' => $tenant, 'pix_key' => "pix@{$key}.exemplo", 'pix_name' => mb_substr($c['channel'], 9, 25), 'pix_city' => 'Sao Paulo']);
        $register = $this->row('cash_registers', ['tenant_id' => $tenant, 'store_id' => $store, 'opened_by' => $agent, 'opened_at' => $this->now->copy()->startOfDay()->addHours(8), 'opening_balance' => 150, 'status' => 'open']);
        $methods = ['cash', 'pix_manual', 'debit_card', 'credit_card'];
        $number = 500;
        for ($day = 12; $day >= 0; $day--) {
            foreach (range(0, $day % 2) as $k) {
                [$pid, $name, $price] = $products[($day + $k) % count($products)];
                $qty = 1 + ($day + $k) % 2;
                $total = round($qty * $price, 2);
                $at = $day ? $this->now->copy()->subDays($day)->setTime(10 + $k * 4, 20) : $this->now->copy()->subHours(2 - $k);
                $this->demoSale($tenant, $store, $day ? null : $register, $day % 3 ? $agent : $owner, $contacts[($day + $k) % count($contacts)], ++$number, [[$pid, $name, $qty, $price]],
                    [['method' => $methods[($day + $k) % 4], 'amount' => $total]], $total, null, $at);
            }
        }
        foreach ($c['events'] as $k => $title) {
            $start = $this->now->copy()->startOfHour()->addHours(3 + $k * 22);
            $this->row('appointments', ['tenant_id' => $tenant, 'contact_id' => $contacts[$k], 'user_id' => $team[$k % 2], 'title' => $title, 'start_time' => $start, 'end_time' => $start->copy()->addHour(), 'location' => $c['area'], 'status' => 'scheduled']);
        }
        foreach ($c['tasks'] as $k => $title) {
            $this->row('tasks', ['tenant_id' => $tenant, 'title' => $title, 'status' => 'pending', 'priority' => $k ? 'medium' : 'high', 'assigned_to' => $team[$k % 2], 'created_by' => $owner, 'due_at' => $this->now->copy()->addDays($k + 1)]);
        }
        foreach ([[2, -20, 'paid'], [3, -2, 'pending'], [4, 12, 'pending']] as [$who, $days, $status]) {
            $this->row('accounts_receivable', ['tenant_id' => $tenant, 'contact_id' => $contacts[$who], 'installment_number' => 1, 'total_installments' => 1, 'amount' => 120 + $who * 45, 'due_date' => $this->now->copy()->addDays($days)->toDateString(),
                'status' => $status, 'paid_at' => $status === 'paid' ? $this->now->copy()->addDays($days) : null, 'payment_method' => $status === 'paid' ? 'pix' : null]);
        }
        $bank = $this->row('finance_accounts', ['tenant_id' => $tenant, 'name' => 'Conta da empresa', 'kind' => 'bank', 'opening_balance' => 2500, 'is_default' => true]);
        $this->row('finance_transactions', ['tenant_id' => $tenant, 'account_id' => $bank, 'date' => $this->now->copy()->subDays(3)->toDateString(), 'direction' => 'in', 'amount' => 1830.40, 'description' => 'Recebimentos da semana', 'source' => 'manual']);
        $this->row('accounts_payable', ['tenant_id' => $tenant, 'description' => 'Aluguel', 'supplier_name' => 'Imobiliária Central', 'amount' => 1800, 'due_date' => $this->now->copy()->addDays(6)->toDateString(), 'status' => 'pending']);

        $this->sstDemo($tenant, '.'.$key);
    }

    /**
     * Segurança do Trabalho de demonstração: o módulo é opcional, então a empresa de demonstração
     * ganha a liberação e alguns cadastros (profissionais, empresas atendidas, estrutura e funcionários).
     */
    private function sstDemo(string $tenant, string $key = ''): void
    {
        $this->sstKey = $key;
        $this->row('tenant_feature_overrides', ['tenant_id' => $tenant, 'feature_key' => 'sst', 'enabled' => true]);
        $doctor = $this->row('sst_professionals', ['tenant_id' => $tenant, 'name' => 'Dra. Helena Prado', 'kind' => 'medico', 'cpf' => $this->cpf('529982247'), 'council' => 'CRM', 'council_number' => '123456', 'council_state' => 'SP', 'email' => 'helena.prado@exemplo.com.br', 'is_active' => true]);
        $engineer = $this->row('sst_professionals', ['tenant_id' => $tenant, 'name' => 'Eng. Roberto Lins', 'kind' => 'engenheiro', 'cpf' => $this->cpf('111444777'), 'council' => 'CREA', 'council_number' => '5060708090', 'council_state' => 'SP', 'is_active' => true]);
        $technician = $this->row('sst_professionals', ['tenant_id' => $tenant, 'name' => 'Téc. Sandra Melo', 'kind' => 'tecnico', 'council' => 'MTE', 'council_number' => 'SP/04512', 'council_state' => 'SP', 'is_active' => true]);
        // Equipe da clínica: médico examinador, enfermagem e fonoaudiologia (audiometria)
        $examiner = $this->row('sst_professionals', ['tenant_id' => $tenant, 'name' => 'Dr. Paulo Mendes', 'kind' => 'medico', 'cpf' => $this->cpf('390533447'), 'council' => 'CRM', 'council_number' => '654321', 'council_state' => 'SP', 'email' => 'paulo.mendes@exemplo.com.br', 'phone' => '5511987001122', 'is_active' => true]);
        $nurse = $this->row('sst_professionals', ['tenant_id' => $tenant, 'name' => 'Enf. Renata Dias', 'kind' => 'enfermeiro', 'council' => 'COREN', 'council_number' => '345678', 'council_state' => 'SP', 'is_active' => true]);
        $speech = $this->row('sst_professionals', ['tenant_id' => $tenant, 'name' => 'Fga. Lívia Castro', 'kind' => 'fonoaudiologo', 'council' => 'CRFa', 'council_number' => '2-11223', 'council_state' => 'SP', 'is_active' => true]);
        $this->row('sst_professionals', ['tenant_id' => $tenant, 'name' => 'Dr. Jorge Almeida (aposentado)', 'kind' => 'medico', 'council' => 'CRM', 'council_number' => '098765', 'council_state' => 'SP', 'is_active' => false]);
        // Cada profissional ativo entra no sistema com login próprio (aparece em Usuários); nas outras
        // empresas o e-mail leva o nome dela: medica.pet@, engenheiro.sorriso@ etc.
        foreach (['medica' => [$doctor, 'Dra. Helena Prado'], 'medico' => [$examiner, 'Dr. Paulo Mendes'], 'engenheiro' => [$engineer, 'Eng. Roberto Lins'],
            'tecnico' => [$technician, 'Sandra Melo'], 'enfermeira' => [$nurse, 'Enf. Renata Dias'], 'fono' => [$speech, 'Fga. Lívia Castro']] as $login => [$professional, $name]) {
            DB::table('sst_professionals')->where('id', $professional)->update(['user_id' => $this->user($login.$key.'@demo.omniflow', $name, $tenant, 'agent')]);
        }

        $companies = [
            ['Metalúrgica Horizonte Ltda', 'Metalúrgica Horizonte', '112223330001', '2599399', 3, 'Guarulhos', ['Usinagem' => ['Torneiro mecânico', '722310'], 'Solda' => ['Soldador', '724315'], 'Administrativo' => ['Assistente administrativo', '411010']]],
            ['Construtora Vale Verde S.A.', 'Vale Verde', '445556660001', '4120400', 3, 'São Paulo', ['Obra' => ['Pedreiro', '715210'], 'Almoxarifado' => ['Almoxarife', '414105']]],
            ['Padaria Pão Dourado Ltda', 'Pão Dourado', '778889990001', '1091102', 2, 'São Paulo', ['Produção' => ['Padeiro', '848305'], 'Atendimento' => ['Atendente de balcão', '521140']]],
        ];
        $names = ['Adriano Costa', 'Beatriz Fonseca', 'Carlos Eduardo Reis', 'Daniela Barros', 'Elias Moura', 'Fernanda Lopes', 'Gustavo Prates', 'Helena Antunes', 'Igor Sampaio', 'Juliana Freitas', 'Kleber Nogueira', 'Luana Batista', 'Márcio Teles', 'Natália Cunha'];
        $n = 0;
        $first = null;
        $prevRole = null;
        $sectorIds = $gheIds = $companyIds = $empIds = $roleIds = [];
        foreach ($companies as $ci => [$name, $trade, $cnpj, $cnae, $grade, $city, $structure]) {
            // As duas primeiras são do mesmo grupo; a construtora presta serviço para a metalúrgica
            $company = $this->row('sst_companies', ['tenant_id' => $tenant, 'name' => $name, 'trade_name' => $trade, 'group_name' => $ci < 2 ? 'Grupo Horizonte' : null, 'contractor_company_id' => $ci === 1 ? $first : null, 'doc_type' => 'cnpj', 'document' => $this->cnpj($cnpj), 'cnae' => $cnae, 'risk_grade' => $grade, 'city' => $city, 'state' => 'SP', 'contact_name' => 'RH '.$trade, 'phone' => '551130'.str_pad((string) (400000 + $ci * 1111), 6, '0'), 'pcmso_doctor_id' => $ci < 2 ? $doctor : null, 'environment_responsible_id' => $ci < 2 ? $engineer : null, 'is_active' => true]);
            $first ??= $company;
            $unit = $this->row('sst_units', ['tenant_id' => $tenant, 'company_id' => $company, 'name' => 'Matriz', 'city' => $city, 'state' => 'SP', 'is_active' => true]);
            $ghe = $this->row('sst_ghes', ['tenant_id' => $tenant, 'company_id' => $company, 'code' => 'GHE 01', 'name' => 'Operacional', 'is_active' => true]);
            foreach ($structure as $sector => [$role, $cbo]) {
                $sectorId = $this->row('sst_sectors', ['tenant_id' => $tenant, 'company_id' => $company, 'unit_id' => $unit, 'name' => $sector, 'is_active' => true]);
                $sectorIds[$ci][$sector] = $sectorId;
                $gheIds[$ci] = $ghe;
                $companyIds[$ci] = $company;
                $roleId = $roleIds[$ci][$sector] = $this->row('sst_roles', ['tenant_id' => $tenant, 'company_id' => $company, 'name' => $role, 'cbo' => $ci === 2 && $sector === 'Atendimento' ? null : $cbo, 'is_active' => true]);
                for ($k = 0; $k < 2 && $n < count($names); $k++, $n++) {
                    $gheId = $sector === 'Administrativo' || $sector === 'Atendimento' ? null : $ghe;
                    $admission = $this->now->copy()->subMonths(3 + $n * 5);
                    $emp = $this->row('sst_employees', ['tenant_id' => $tenant, 'company_id' => $company, 'unit_id' => $unit, 'sector_id' => $sectorId, 'role_id' => $roleId, 'ghe_id' => $gheId, 'name' => $names[$n], 'cpf' => $this->cpf((string) (200000000 + $n * 7654321)), 'birth_date' => $this->now->copy()->subYears(24 + $n * 2)->subDays($n * 40)->toDateString(), 'gender' => $n % 2 ? 'F' : 'M', 'registration' => (string) (1000 + $n), 'admission_date' => $admission->toDateString(), 'phone' => '55119'.(76540000 + $n * 311), 'status' => $n === 4 ? 'away' : 'active']);
                    $empIds[$ci][] = ['id' => $emp, 'role' => $roleId, 'ghe' => $gheId];
                    // Histórico de lotação; o terceiro funcionário começou em outro cargo e foi promovido
                    $start = $admission->toDateString();
                    if ($n === 2 && $prevRole) {
                        $start = $admission->copy()->addMonths(6)->toDateString();
                        $this->row('sst_employee_history', ['tenant_id' => $tenant, 'employee_id' => $emp, 'company_id' => $company, 'unit_id' => $unit, 'sector_id' => $sectorId, 'role_id' => $prevRole, 'ghe_id' => $gheId, 'started_at' => $admission->toDateString(), 'ended_at' => $start]);
                    }
                    $this->row('sst_employee_history', ['tenant_id' => $tenant, 'employee_id' => $emp, 'company_id' => $company, 'unit_id' => $unit, 'sector_id' => $sectorId, 'role_id' => $roleId, 'ghe_id' => $gheId, 'started_at' => $start]);
                }
                $prevRole = $roleId;
            }
        }

        // Mais gente nas empresas: admitidos nesta semana (ASO admissional pendente) e desligados
        $extra = [
            [0, 'Usinagem', 'Otávio Ribeiro', 'M', 'active', 5], [0, 'Solda', 'Priscila Andrade', 'F', 'active', 2], [0, 'Administrativo', 'Rafael Tavares', 'M', 'dismissed', 400],
            [1, 'Obra', 'Sérgio Batista', 'M', 'active', 3], [1, 'Obra', 'Tatiane Moraes', 'F', 'active', 8], [1, 'Almoxarifado', 'Ulisses Carvalho', 'M', 'dismissed', 300],
            [2, 'Produção', 'Vanessa Queiroz', 'F', 'active', 1], [2, 'Atendimento', 'Wagner Pires', 'M', 'active', 6],
        ];
        foreach ($extra as $k => [$ci, $sector, $name, $gender, $status, $days]) {
            $company = $companyIds[$ci];
            $unit = DB::table('sst_units')->where('company_id', $company)->value('id');
            $gheId = in_array($sector, ['Administrativo', 'Atendimento'], true) ? null : $gheIds[$ci];
            $admission = $this->now->copy()->subDays($days)->toDateString();
            $dismissal = $status === 'dismissed' ? $this->now->copy()->subDays(20)->toDateString() : null;
            $emp = $this->row('sst_employees', ['tenant_id' => $tenant, 'company_id' => $company, 'unit_id' => $unit, 'sector_id' => $sectorIds[$ci][$sector], 'role_id' => $roleIds[$ci][$sector], 'ghe_id' => $gheId,
                'name' => $name, 'cpf' => $this->cpf((string) (300000000 + $k * 1234567)), 'birth_date' => $this->now->copy()->subYears(21 + $k * 3)->toDateString(), 'gender' => $gender,
                'registration' => (string) (2000 + $k), 'admission_date' => $admission, 'dismissal_date' => $dismissal, 'phone' => '55119'.(71230000 + $k * 211), 'status' => $status]);
            $this->row('sst_employee_history', ['tenant_id' => $tenant, 'employee_id' => $emp, 'company_id' => $company, 'unit_id' => $unit, 'sector_id' => $sectorIds[$ci][$sector], 'role_id' => $roleIds[$ci][$sector], 'ghe_id' => $gheId,
                'started_at' => $admission, 'ended_at' => $dismissal]);
        }

        // Inventário de riscos e plano de ação da metalúrgica, na matriz padrão do sistema (5 × 5)
        $m = RiskMatrix::builtin();
        $risks = [
            ['Usinagem', 'fisico', 'Ruído contínuo', 'Tornos e fresas', 'Perda auditiva induzida por ruído', 'quantitativa', 'NHO 01 da Fundacentro', 'Dosímetro de ruído', 88.5, 85, 'dB(A)', true, 4, 4, 'Enclausuramento parcial do compressor', null, 'Protetor auricular tipo plug'],
            ['Usinagem', 'acidente', 'Partes móveis sem proteção', 'Torno mecânico', 'Esmagamento e amputação', 'qualitativa', null, null, null, null, null, false, 3, 5, null, null, null],
            ['Solda', 'quimico', 'Fumos metálicos', 'Solda MIG', 'Doenças respiratórias', 'quantitativa', 'NHO 08 da Fundacentro', 'Bomba de amostragem', 3.2, 5, 'mg/m³', false, 3, 3, 'Exaustão local', 'Exaustor sobre a bancada', 'Respirador PFF2'],
            ['Solda', 'fisico', 'Radiação não ionizante', 'Arco de solda', 'Queimaduras e lesões nos olhos', 'qualitativa', null, null, null, null, null, false, 2, 3, null, 'Biombo de proteção', 'Máscara de solda com filtro'],
            ['Administrativo', 'ergonomico', 'Postura sentada prolongada', 'Trabalho em computador', 'Dores lombares e LER/DORT', 'qualitativa', null, null, null, null, null, false, 2, 2, 'Pausas a cada 2 horas', null, null],
        ];
        $riskIds = [];
        foreach ($risks as [$sector, $type, $hazard, $source, $damage, $assessment, $technique, $instrument, $measured, $limit, $unitName, $special, $p, $sev, $controls, $epc, $epi]) {
            $e = RiskMatrix::evaluate($m, $p, $sev);
            $riskIds[$hazard] = $this->row('sst_risks', ['tenant_id' => $tenant, 'company_id' => $companyIds[0], 'sector_id' => $sectorIds[0][$sector], 'ghe_id' => $sector === 'Administrativo' ? null : $gheIds[0], 'hazard_type' => $type, 'hazard' => $hazard, 'source' => $source, 'damage' => $damage, 'exposure' => 'habitual', 'assessment' => $assessment, 'technique' => $technique, 'instrument' => $instrument, 'measured_value' => $measured, 'limit_value' => $limit, 'unit' => $unitName, 'exposure_time' => '8 h/dia', 'special_activity' => $special, 'probability' => $p, 'severity' => $sev, 'score' => $e['score'], 'level' => $e['level'], 'level_color' => $e['color'], 'controls' => $controls, 'epc' => $epc, 'epi' => $epi, 'assessed_at' => $this->now->copy()->subDays(20)->toDateString(), 'assessor_id' => $engineer, 'is_active' => true]);
        }
        // Conclusões de laudo: ruído acima do limite é insalubre (grau médio, anexo 1 da NR-15)
        DB::table('sst_risks')->where('id', $riskIds['Ruído contínuo'])->update(['insalubrity' => 'medio', 'insalubrity_annex' => '1 - Ruído contínuo']);
        $task = $this->row('tasks', ['tenant_id' => $tenant, 'title' => 'Metalúrgica Horizonte: instalar proteção fixa no torno', 'status' => 'pending', 'priority' => 'high', 'due_at' => $this->now->copy()->addDays(10)]);
        $lathe = $this->row('sst_actions', ['tenant_id' => $tenant, 'company_id' => $companyIds[0], 'risk_id' => $riskIds['Partes móveis sem proteção'], 'title' => 'Instalar proteção fixa no torno', 'control' => 'engenharia', 'responsible' => 'Manutenção', 'due_date' => $this->now->copy()->addDays(10)->toDateString(), 'status' => 'pending', 'task_id' => $task]);
        $this->row('sst_actions', ['tenant_id' => $tenant, 'company_id' => $companyIds[0], 'risk_id' => $riskIds['Ruído contínuo'], 'title' => 'Enclausurar o compressor da usinagem', 'control' => 'engenharia', 'responsible' => 'Eng. Roberto Lins', 'due_date' => $this->now->copy()->subDays(3)->toDateString(), 'status' => 'doing']);
        $this->row('sst_actions', ['tenant_id' => $tenant, 'company_id' => $companyIds[0], 'risk_id' => $riskIds['Fumos metálicos'], 'title' => 'Treinar soldadores no uso do respirador', 'control' => 'epi', 'responsible' => 'Téc. Sandra Melo', 'due_date' => $this->now->copy()->subDays(8)->toDateString(), 'status' => 'done', 'completed_at' => $this->now->copy()->subDays(9)]);

        // Máquinas (NR-12): torno com pendência ligada ao plano, prensa interditada e serra adequada
        $machine = fn (string $name, array $v) => $this->row('sst_machines', ['tenant_id' => $tenant, 'company_id' => $companyIds[0], 'sector_id' => $sectorIds[0]['Usinagem'] ?? null, 'name' => $name, 'is_active' => true] + $v);
        $finding = fn (string $m, array $v) => $this->row('sst_machine_findings', ['tenant_id' => $tenant, 'company_id' => $companyIds[0], 'machine_id' => $m] + $v);
        $torno = $machine('Torno mecânico', ['kind' => 'Torno', 'serial_number' => 'T-0451', 'year' => 2009, 'energy' => 'Elétrica', 'has_manual' => true, 'operators_trained' => true, 'inspected_at' => $this->now->copy()->subDays(20)->toDateString(), 'status' => 'pending']);
        $finding($torno, ['topic' => 'protecoes', 'description' => 'Placa e castanhas sem proteção móvel com intertravamento', 'severity' => 'high', 'status' => 'open', 'action_id' => $lathe]);
        $finding($torno, ['topic' => 'emergencia', 'description' => 'Botão de emergência fora do alcance do operador', 'severity' => 'medium', 'status' => 'open']);
        $prensa = $machine('Prensa excêntrica 40 t', ['kind' => 'Prensa', 'year' => 1998, 'capacity' => '40 t', 'energy' => 'Mecânica', 'has_manual' => false, 'operators_trained' => false, 'inspected_at' => $this->now->copy()->subDays(20)->toDateString(), 'status' => 'blocked', 'notes' => 'Interditada até instalar cortina de luz e comando bimanual.']);
        $finding($prensa, ['topic' => 'protecoes', 'description' => 'Zona de prensagem sem cortina de luz nem comando bimanual', 'severity' => 'high', 'status' => 'open']);
        $serra = $machine('Serra de fita', ['kind' => 'Serra', 'year' => 2018, 'energy' => 'Elétrica', 'has_manual' => true, 'operators_trained' => true, 'inspected_at' => $this->now->copy()->subDays(20)->toDateString(), 'status' => 'adequate']);
        $finding($serra, ['topic' => 'sinalizacao', 'description' => 'Faltava sinalização de uso de óculos', 'severity' => 'low', 'status' => 'fixed', 'fixed_at' => $this->now->copy()->subDays(10)]);

        // PGR emitido há quase 2 anos (vence em breve, pronto para renovar) e um PAE em rascunho
        $pgr = ['tenant_id' => $tenant, 'company_id' => $companyIds[0], 'kind' => 'pgr', 'title' => 'Programa de Gerenciamento de Riscos', 'version' => 1, 'status' => 'issued', 'responsible_id' => $engineer,
            'valid_from' => $this->now->copy()->subDays(700)->toDateString(), 'valid_until' => $this->now->copy()->addDays(30)->toDateString(), 'issued_at' => $this->now->copy()->subDays(700),
            'sections' => json_encode(array_map(fn ($t) => ['title' => $t[0], 'body' => $t[1]], [
                ['Objetivo', 'Este programa reúne o inventário de riscos ocupacionais e o plano de ação da organização, conforme o gerenciamento de riscos ocupacionais previsto na NR-1.'],
                ['Responsabilidades', 'A organização implementa as medidas de prevenção, informa os trabalhadores sobre os riscos e as medidas adotadas e acompanha a execução do plano de ação.'],
                ['Metodologia', 'Os perigos foram identificados por setor, grupo de exposição e cargo. O nível de cada risco resulta da combinação da probabilidade com a severidade.'],
            ]), JSON_UNESCAPED_UNICODE)];
        $pgr['snapshot'] = json_encode(SstPrograms::snapshot($pgr), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $this->row('sst_programs', $pgr);
        $this->row('sst_programs', ['tenant_id' => $tenant, 'company_id' => $companyIds[0], 'kind' => 'pae', 'title' => 'Plano de Atendimento a Emergências', 'version' => 1, 'status' => 'draft', 'responsible_id' => $engineer,
            'sections' => json_encode([['title' => 'Cenários de emergência', 'body' => 'Incêndio na área de solda, vazamento de óleo na usinagem e acidente com vítima no torno.'], ['title' => 'Contatos de emergência', 'body' => 'Bombeiros 193 · SAMU 192 · Brigada interna ramal 200']], JSON_UNESCAPED_UNICODE)]);

        // Laudo de insalubridade e periculosidade emitido, com código de autenticidade
        $ltip = ['tenant_id' => $tenant, 'company_id' => $companyIds[0], 'kind' => 'ltip', 'title' => 'Laudo Técnico de Insalubridade e Periculosidade', 'version' => 1, 'status' => 'issued', 'responsible_id' => $engineer,
            'valid_from' => $this->now->copy()->subDays(15)->toDateString(), 'issued_at' => $this->now->copy()->subDays(15), 'auth_code' => $this->sstKey === '' ? '7KD4F9B2CE' : SstPcmso::authCode(),
            'sections' => json_encode([['title' => 'Objetivo', 'body' => 'Caracterizar as atividades e operações insalubres (NR-15) e perigosas (NR-16), para fins do pagamento dos adicionais previstos na CLT.']], JSON_UNESCAPED_UNICODE)];
        $ltip['snapshot'] = json_encode(SstPrograms::snapshot($ltip), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $this->row('sst_programs', $ltip);

        // Vale Verde: PGR aguardando revisão (com tarefa para o revisor) e laudo externo de PCA anexado
        $review = ['tenant_id' => $tenant, 'company_id' => $companyIds[1], 'kind' => 'pgr', 'title' => 'Programa de Gerenciamento de Riscos', 'version' => 1, 'status' => 'review', 'responsible_id' => $engineer, 'reviewer_id' => $doctor,
            'sections' => json_encode([['title' => 'Objetivo', 'body' => 'Inventário de riscos e plano de ação da obra, conforme a NR-1 e a NR-18.']], JSON_UNESCAPED_UNICODE)];
        $review['id'] = $this->row('sst_programs', $review);
        \App\Services\Sst\SstPrograms::afterUpdate($review, ['status' => 'draft']);
        $pdf = "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj 4 0 obj<</Length 60>>stream\nBT /F1 18 Tf 60 760 Td (Programa de Conservacao Auditiva) Tj ET\nendstream endobj 5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n";
        \App\Support\MediaStorage::disk()->put("sst-docs/{$tenant}/pca-vale-verde.pdf", $pdf);
        $this->row('sst_programs', ['tenant_id' => $tenant, 'company_id' => $companyIds[1], 'kind' => 'pca', 'title' => 'PCA (prestador externo)', 'version' => 1, 'status' => 'issued', 'external' => true, 'responsible_id' => $engineer,
            'attachment_url' => "/files/sst-docs/{$tenant}/pca-vale-verde.pdf", 'valid_from' => $this->now->copy()->subDays(320)->toDateString(), 'valid_until' => $this->now->copy()->addDays(45)->toDateString(),
            'issued_at' => $this->now->copy()->subDays(320), 'auth_code' => $this->sstKey === '' ? '9C4E2B7FD3' : SstPcmso::authCode(), 'sections' => json_encode([])]);

        // PCMSO da metalúrgica: catálogo de exames, regras por GHE/cargo e ASOs (um vencido, um a vencer e um rascunho)
        $exam = fn (string $name, string $kind, ?string $code = null) => $this->row('sst_exams', ['tenant_id' => $tenant, 'name' => $name, 'kind' => $kind, 'esocial_code' => $code, 'is_active' => true]);
        $clinico = $exam('Exame clínico (anamnese e exame físico)', 'clinico');
        $audio = $exam('Audiometria tonal', 'complementar', '0281');
        $espiro = $exam('Espirometria', 'complementar', '0723');
        $exam('Acuidade visual', 'complementar');
        $exam('Hemograma completo', 'complementar');
        $rule = fn (string $examId, array $v) => $this->row('sst_exam_rules', $v + ['tenant_id' => $tenant, 'company_id' => $companyIds[0], 'exam_id' => $examId, 'on_admission' => true, 'on_return' => false, 'on_change' => false, 'on_dismissal' => false]);
        $rule($clinico, ['periodic_months' => 12, 'on_return' => true, 'on_change' => true, 'on_dismissal' => true]);
        $rule($audio, ['ghe_id' => $gheIds[0], 'periodic_months' => 6, 'on_dismissal' => true]);
        $rule($espiro, ['role_id' => $roleIds[0]['Solda'], 'periodic_months' => 12]);
        $aso = function (array $emp, string $kind, int $daysAgo, bool $issued, array $exams) use ($tenant, $companyIds, $doctor) {
            $date = $this->now->copy()->subDays($daysAgo)->toDateString();
            $a = ['tenant_id' => $tenant, 'company_id' => $companyIds[0], 'employee_id' => $emp['id'], 'kind' => $kind, 'exam_date' => $date, 'doctor_id' => $doctor, 'result' => $issued ? 'apto' : null, 'status' => 'draft'];
            $a['id'] = $this->row('sst_asos', $a);
            foreach ($exams as [$examId, $months]) {
                $this->row('sst_employee_exams', ['tenant_id' => $tenant, 'company_id' => $companyIds[0], 'employee_id' => $emp['id'], 'exam_id' => $examId, 'aso_id' => $a['id'], 'performed_at' => $date, 'result' => $issued ? 'normal' : null,
                    'next_due' => $this->now->copy()->subDays($daysAgo)->addMonthsNoOverflow($months)->toDateString()]);
            }
            if ($issued) {
                DB::table('sst_asos')->where('id', $a['id'])->update(['status' => 'issued', 'issued_at' => $this->now->copy()->subDays($daysAgo), 'auth_code' => SstPcmso::authCode(),
                    'snapshot' => json_encode(SstPcmso::snapshot($a), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]);
            }
        };
        $aso($empIds[0][0], 'periodico', 190, true, [[$clinico, 12], [$audio, 6]]);
        $aso($empIds[0][1], 'admissional', 350, true, [[$clinico, 12], [$audio, 6]]);
        $aso($empIds[0][2], 'periodico', 0, false, [[$clinico, 12], [$audio, 6], [$espiro, 12]]);

        // Agenda de exames: um amanhã (com lembrete), um realizado e uma falta; cada um vai para a Agenda
        $tz = (string) config('app.business_timezone', 'America/Sao_Paulo');
        foreach ([[$empIds[0][1], 1, 9, 'scheduled'], [$empIds[0][3], 2, 14, 'scheduled'], [$empIds[0][0], -6, 10, 'done'], [$empIds[0][5], -3, 8, 'missed']] as [$emp, $days, $hour, $status]) {
            $row = ['tenant_id' => $tenant, 'company_id' => $companyIds[0], 'employee_id' => $emp['id'], 'kind' => 'periodico', 'duration_minutes' => 30, 'place' => 'Clínica, unidade Centro', 'status' => $status, 'remind' => true,
                'scheduled_at' => Carbon::now($tz)->addDays($days)->setTime($hour, 0)->utc()->format('Y-m-d H:i:s')];
            $row['id'] = $this->row('sst_exam_schedules', $row);
            SstSchedule::sync($row);
        }

        // Acidentes e afastamentos: CAT a emitir (vira tarefa), CAT emitida com afastamento longo
        // (pede exame de retorno), um afastado pelo INSS e outros dois afastamentos
        $accident = function (array $emp, int $company, int $daysAgo, array $extra) use ($tenant, $companyIds, $tz) {
            $row = $extra + ['tenant_id' => $tenant, 'company_id' => $companyIds[$company], 'employee_id' => $emp['id'], 'kind' => 'tipico', 'cat_type' => 'inicial', 'status' => 'pending',
                'occurred_at' => Carbon::now($tz)->subDays($daysAgo)->setTime(10, 30)->utc()->format('Y-m-d H:i:s')];
            $row['id'] = $this->row('sst_accidents', $row);
            \App\Services\Sst\SstLeaves::syncAccident($row);

            return $row['id'];
        };
        $cut = $accident($empIds[0][2], 0, 1, ['place' => 'Setor de usinagem, torno 3', 'body_part' => 'Mão esquerda', 'agent' => 'Cavaco metálico', 'injury' => 'Corte', 'cid' => 'S610', 'removal' => false, 'witness' => 'Adriano Costa', 'hospital' => 'Pronto-socorro municipal', 'description' => 'Ao retirar a peça do torno, o cavaco cortou a palma da mão.']);
        $long = $accident($empIds[0][3], 0, 41, ['place' => 'Setor de solda', 'body_part' => 'Pé direito', 'agent' => 'Chapa de aço', 'injury' => 'Fratura', 'cid' => 'S925', 'removal' => true, 'hospital' => 'Hospital Geral', 'description' => 'Chapa escorregou da bancada e atingiu o pé.', 'status' => 'issued', 'cat_number' => '2026.004512-7', 'cat_issued_at' => $this->now->copy()->subDays(40)->toDateString()]);
        $day = fn (int $ago) => $this->now->copy()->subDays($ago)->toDateString();
        foreach ([
            [$empIds[0][3], 0, 'acidente_trabalho', 'S925', 40, 5, $long],
            [$empIds[1][0] ?? $empIds[0][4], 1, 'doenca', 'M545', 20, null, null],
            [$empIds[2][0] ?? $empIds[0][5], 2, 'doenca', 'J11', 3, null, null],
            [$empIds[0][1], 0, 'doenca', 'K297', 90, 84, null],
        ] as [$emp, $company, $reason, $cid, $from, $to, $acc]) {
            $this->row('sst_leaves', ['tenant_id' => $tenant, 'company_id' => $companyIds[$company], 'employee_id' => $emp['id'], 'accident_id' => $acc, 'reason' => $reason, 'cid' => $cid,
                'starts_on' => $day($from), 'ends_on' => $to === null ? null : $day($to), 'days' => $to === null ? null : $from - $to + 1]);
        }

        // EPI: catálogo ligado ao Estoque (um com CA vencido e um abaixo do mínimo), entregas assinadas,
        // uma troca vencendo e uma entrega esperando assinatura; EPC com manutenção atrasada
        $sigFile = 'assinatura-demo.svg';
        $sig = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="90"><path d="M10 60 C 40 10, 60 90, 90 45 S 140 20, 160 55 S 220 80, 290 30" fill="none" stroke="#123" stroke-width="3" stroke-linecap="round"/></svg>';
        if (function_exists('imagecreatetruecolor')) {
            // Rubrica desenhada em PNG, como a que sai do quadro de assinatura
            $im = imagecreatetruecolor(300, 90);
            imagefill($im, 0, 0, imagecolorallocate($im, 255, 255, 255));
            imagesetthickness($im, 3);
            $ink = imagecolorallocate($im, 17, 34, 51);
            $prev = null;
            for ($x = 10; $x <= 290; $x += 4) {
                $y = (int) (45 + 22 * sin($x / 18) * cos($x / 47));
                if ($prev) {
                    imageline($im, $prev[0], $prev[1], $x, $y, $ink);
                }
                $prev = [$x, $y];
            }
            ob_start();
            imagepng($im);
            $sig = (string) ob_get_clean();
            $sigFile = 'assinatura-demo.png';
        }
        \App\Support\MediaStorage::disk()->put("sst-docs/{$tenant}/epi/{$sigFile}", $sig);
        $ppeIds = [];
        foreach ([
            ['Luva de vaqueta', 'membros_superiores', '12345', 400, 30, 4, 10, 'Luvas Brasil Ltda'],
            ['Protetor auricular tipo plug', 'auditiva', '5745', 600, 15, 120, 30, 'Proaudi Indústria'],
            ['Óculos de proteção incolor', 'olhos_face', '11268', 200, 180, 25, 5, 'Visão Segura EPI'],
            ['Botina de segurança com bico', 'membros_inferiores', '42155', 500, 180, 18, 6, 'Calçados Forte'],
            ['Máscara PFF2', 'respiratoria', '38503', -20, 7, 50, 20, 'Respira Bem Ltda'],
        ] as [$name, $cat, $ca, $valid, $every, $stock, $min, $maker]) {
            $product = $this->row('products', ['tenant_id' => $tenant, 'name' => $name, 'category' => 'EPI', 'unit_price' => 0, 'cost_price' => 12.5, 'stock_quantity' => $stock, 'stock_min' => $min, 'is_active' => true, 'product_type' => 'product', 'unit' => 'UN']);
            $ppeIds[$name] = $this->row('sst_ppe', ['tenant_id' => $tenant, 'name' => $name, 'category' => $cat, 'ca_number' => $ca, 'ca_expires_on' => $this->now->copy()->addDays($valid)->toDateString(), 'ca_status' => $valid > 0 ? 'VÁLIDO' : 'VENCIDO',
                'manufacturer' => $maker, 'product_id' => $product, 'replace_days' => $every, 'shared' => false, 'active' => true]);
        }
        $deliver = function (array $emp, int $company, string $ppe, int $ago, bool $signed) use ($tenant, $companyIds, $ppeIds, $sigFile, $tz) {
            $p = DB::table('sst_ppe')->where('id', $ppeIds[$ppe])->first();
            $at = Carbon::now($tz)->subDays($ago)->setTime(8, 15)->utc();
            $this->row('sst_ppe_deliveries', ['tenant_id' => $tenant, 'company_id' => $companyIds[$company], 'employee_id' => $emp['id'], 'ppe_id' => $p->id, 'quantity' => 1, 'reason' => 'entrega',
                'delivered_at' => $at, 'ca_number' => $p->ca_number, 'ca_expires_on' => $p->ca_expires_on, 'next_change_on' => $at->copy()->addDays((int) $p->replace_days)->toDateString(),
                'signature_url' => $signed ? "/files/sst-docs/{$tenant}/epi/{$sigFile}" : null, 'signed_at' => $signed ? $at->copy()->addMinutes(2) : null, 'geo' => $signed ? '-23.46280,-46.53330' : null,
                'stock_moved' => false]);
        };
        foreach ([0, 1, 2] as $k) {
            $deliver($empIds[0][$k], 0, 'Luva de vaqueta', 26, true);
            $deliver($empIds[0][$k], 0, 'Protetor auricular tipo plug', 9, true);
            $deliver($empIds[0][$k], 0, 'Botina de segurança com bico', 120, true);
        }
        $deliver($empIds[0][3], 0, 'Óculos de proteção incolor', 0, false);
        foreach ([[0, 'Exaustor da cabine de solda', 'Setor de solda', 90, 100], [0, 'Proteção fixa do torno 3', 'Usinagem', 180, 30], [1, 'Guarda-corpo da laje', 'Obra, 3º andar', 30, 12]] as [$company, $name, $place, $every, $ago]) {
            $row = ['tenant_id' => $tenant, 'company_id' => $companyIds[$company], 'name' => $name, 'location' => $place, 'every_days' => $every, 'last_done_on' => $day($ago),
                'next_due_on' => $this->now->copy()->subDays($ago)->addDays($every)->toDateString(), 'active' => true];
            $row['id'] = $this->row('sst_epcs', $row);
            \App\Services\Sst\SstPpe::syncEpc($row, null);
        }

        // Treinamentos: cursos exigidos por cargo, certificados em dia, vencendo e vencidos, turma
        // prevista com inscritos e um evento (SIPAT); certificados com código de conferência
        $courses = [];
        foreach ([
            ['NR-06', 'Uso correto de EPI', 2, 12, "Tipos de EPI e CA\nUso, guarda e conservação\nResponsabilidades do empregado e do empregador"],
            ['NR-12', 'Segurança em máquinas e equipamentos', 8, 24, "Riscos mecânicos\nDispositivos de segurança e parada de emergência\nBloqueio e etiquetagem"],
            ['NR-35', 'Trabalho em altura', 8, 24, "Análise de risco e permissão de trabalho\nSistemas de proteção contra quedas\nResgate e primeiros socorros"],
            ['NR-23', 'Brigada de incêndio', 8, 12, "Classes de fogo e extintores\nAbandono de área\nPrimeiros socorros"],
        ] as [$nr, $name, $hours, $months, $content]) {
            $courses[$nr] = $this->row('sst_courses', ['tenant_id' => $tenant, 'name' => $name, 'nr' => $nr, 'hours' => $hours, 'validity_months' => $months, 'content' => $content, 'active' => true]);
        }
        $this->row('sst_course_requirements', ['tenant_id' => $tenant, 'course_id' => $courses['NR-06'], 'company_id' => $companyIds[0], 'role_id' => null]);
        $this->row('sst_course_requirements', ['tenant_id' => $tenant, 'course_id' => $courses['NR-12'], 'company_id' => $companyIds[0], 'role_id' => $roleIds[0]['Usinagem']]);
        $this->row('sst_course_requirements', ['tenant_id' => $tenant, 'course_id' => $courses['NR-35'], 'company_id' => $companyIds[1], 'role_id' => $roleIds[1]['Obra']]);
        $class = function (array $t, array $people) use ($tenant, $tz, $sigFile) {
            $start = Carbon::now($tz)->addDays($t['in'])->setTime($t['hour'] ?? 8, 0)->utc();
            unset($t['in'], $t['hour']);
            $row = $t + ['tenant_id' => $tenant, 'kind' => 'training', 'starts_at' => $start, 'ends_at' => $start->copy()->addHours($t['hours'] ?? 8), 'status' => 'planned', 'remind' => true, 'billed' => false];
            unset($row['hours']);
            $row['id'] = $this->row('sst_trainings', $row);
            $months = $row['course_id'] ? (int) DB::table('sst_courses')->where('id', $row['course_id'])->value('validity_months') : 0;
            foreach ($people as [$emp, $company, $status]) {
                $present = $status === 'present' && $row['status'] === 'done';
                $this->row('sst_training_participants', ['tenant_id' => $tenant, 'training_id' => $row['id'], 'employee_id' => $emp['id'], 'company_id' => $company, 'status' => $status,
                    'passed' => $present, 'signature_url' => $present ? "/files/sst-docs/{$tenant}/epi/{$sigFile}" : null, 'signed_at' => $present ? $start->copy()->addMinutes(5) : null,
                    'cert_code' => $present ? substr(str_replace(['0', 'O', '1', 'I'], '', strtoupper(bin2hex(random_bytes(8)))), 0, 10) : null,
                    'cert_issued_at' => $present ? $row['ends_at'] : null,
                    'valid_until' => $present && $months ? $start->copy()->setTimezone($tz)->addMonthsNoOverflow($months)->toDateString() : null]);
            }
            \App\Services\Sst\SstTrainings::afterTrainingSave((array) DB::table('sst_trainings')->where('id', $row['id'])->first(), null);
            if (! empty($row['billed_at'])) {
                DB::table('sst_trainings')->where('id', $row['id'])->update(['billed_at' => $row['billed_at']]);
            }
        };
        $m = $companyIds[0];
        $class(['course_id' => $courses['NR-06'], 'company_id' => $m, 'in' => -335, 'hours' => 2, 'status' => 'done', 'place' => 'Refeitório', 'instructor_id' => null, 'instructor_name' => 'Téc. Sandra Melo', 'price' => 60, 'cost' => 80, 'billed' => true, 'billed_at' => $this->now->copy()->subDays(334)],
            [[$empIds[0][0], $m, 'present'], [$empIds[0][1], $m, 'present'], [$empIds[0][2], $m, 'present'], [$empIds[0][3], $m, 'present'], [$empIds[0][4], $m, 'absent']]);
        $class(['course_id' => $courses['NR-12'], 'company_id' => $m, 'in' => -760, 'status' => 'done', 'place' => 'Usinagem', 'instructor_name' => 'Eng. Roberto Lins', 'price' => 220, 'cost' => 300],
            [[$empIds[0][0], $m, 'present'], [$empIds[0][1], $m, 'present']]);
        $v = $companyIds[1];
        $class(['course_id' => $courses['NR-35'], 'company_id' => null, 'in' => 6, 'place' => 'Centro de treinamento, sala 2', 'instructor_name' => 'Eng. Roberto Lins', 'seats' => 12, 'price' => 180, 'cost' => 650],
            [[$empIds[1][0], $v, 'enrolled'], [$empIds[1][1], $v, 'enrolled'], [$empIds[0][2], $m, 'enrolled']]);
        // NR-35 feita a distância antes de 16/07/2026: aparece no quadro de regularização (prazo 16/07/2027)
        $class(['course_id' => $courses['NR-35'], 'company_id' => $v, 'modality' => 'ead', 'in' => -230, 'status' => 'done', 'place' => 'Plataforma on-line', 'instructor_name' => 'Eng. Roberto Lins'],
            [[$empIds[1][2], $v, 'present']]);
        $class(['kind' => 'event', 'course_id' => null, 'title' => 'SIPAT 2027: saúde mental e ergonomia', 'company_id' => $m, 'in' => 20, 'hour' => 14, 'hours' => 2, 'place' => 'Auditório', 'instructor_name' => 'Dra. Helena Prado'],
            [[$empIds[0][0], $m, 'enrolled'], [$empIds[0][3], $m, 'enrolled']]);

        // Brigadista com curso NR-23 em dia
        $class(['course_id' => $courses['NR-23'], 'company_id' => $m, 'in' => -120, 'status' => 'done', 'place' => 'Pátio', 'instructor_name' => 'Sgt. Paulo Reis', 'price' => 150, 'cost' => 400],
            [[$empIds[0][1], $m, 'present'], [$empIds[0][4], $m, 'present']]);

        // CIPA: mandato em curso na metalúrgica (eleição apurada, membros e reuniões com ata) e eleição
        // aberta na construtora com parte dos votos; brigada e ordem de serviço com ciência
        $term = ['tenant_id' => $tenant, 'company_id' => $m, 'title' => 'CIPA '.$this->now->copy()->subMonths(4)->year.'/'.($this->now->copy()->subMonths(4)->year + 1),
            'starts_on' => $this->now->copy()->subMonths(4)->startOfMonth()->toDateString(), 'ends_on' => $this->now->copy()->subMonths(4)->startOfMonth()->addYear()->subDay()->toDateString(),
            'seats' => 1, 'alternates' => 1, 'status' => 'active', 'election_starts_at' => $this->now->copy()->subMonths(5), 'election_ends_at' => $this->now->copy()->subMonths(5)->addDays(7), 'tallied_at' => $this->now->copy()->subMonths(5)->addDays(7)];
        $term['id'] = $this->row('sst_cipa_terms', $term);
        foreach ([[2, 1, 3, 'elected'], [3, 2, 2, 'alternate'], [5, 3, 0, null]] as [$k, $num, $votes, $result]) {
            $this->row('sst_cipa_candidates', ['tenant_id' => $tenant, 'term_id' => $term['id'], 'company_id' => $m, 'employee_id' => $empIds[0][$k]['id'], 'number' => $num, 'votes' => $votes, 'result' => $result]);
        }
        foreach ([0, 1, 2, 3, 5] as $i => $k) {
            $this->row('sst_cipa_voters', ['tenant_id' => $tenant, 'term_id' => $term['id'], 'employee_id' => $empIds[0][$k]['id'], 'token' => hash('sha256', Str::random(40)), 'voted_at' => $this->now->copy()->subMonths(5)->addDays(2)]);
        }
        foreach ([[0, 'employer', 'presidente'], [1, 'employer', 'secretario'], [2, 'employees', 'vice'], [3, 'employees', 'suplente']] as [$k, $side, $role]) {
            $this->row('sst_cipa_members', ['tenant_id' => $tenant, 'term_id' => $term['id'], 'company_id' => $m, 'employee_id' => $empIds[0][$k]['id'], 'side' => $side, 'role' => $role]);
        }
        for ($i = 0; $i < 12; $i++) {
            $at = Carbon::parse($term['starts_on'], $tz)->addMonthsNoOverflow($i)->setDay(10)->setTime(9, 0)->utc();
            $done = $at->lt($this->now);
            $meet = ['tenant_id' => $tenant, 'term_id' => $term['id'], 'company_id' => $m, 'kind' => 'ordinaria', 'scheduled_at' => $at, 'place' => 'Sala de reuniões',
                'agenda' => $i === 0 ? 'Posse, calendário anual e plano de trabalho' : 'Acompanhamento do plano de trabalho e das medidas de prevenção',
                'minutes' => $done ? ($i === 1 ? "Analisado o acidente com cavaco no torno 3.\nDecidido instalar proteção fixa no torno (responsável: manutenção, 30 dias).\nReforçar o uso de luvas na retirada de peças." : "Lido o relatório de inspeção do mês.\nSem novas ocorrências. Plano de trabalho em dia.") : null,
                'status' => $done ? 'done' : 'planned'];
            $meet['id'] = $this->row('sst_cipa_meetings', $meet);
            \App\Services\Sst\SstCipa::syncMeeting($meet);
        }
        $vote = ['tenant_id' => $tenant, 'company_id' => $v, 'title' => 'CIPA '.$this->now->copy()->addMonth()->year.'/'.($this->now->copy()->addMonth()->year + 1), 'starts_on' => $this->now->copy()->addMonth()->startOfMonth()->toDateString(),
            'ends_on' => $this->now->copy()->addMonth()->startOfMonth()->addYear()->subDay()->toDateString(), 'seats' => 1, 'alternates' => 1, 'status' => 'election',
            'election_starts_at' => $this->now->copy()->subDay(), 'election_ends_at' => $this->now->copy()->addDays(5)->setTime(18, 0)];
        $vote['id'] = $this->row('sst_cipa_terms', $vote);
        $cand = [];
        foreach ($empIds[1] as $k => $e) {
            if ($k < 2) {
                $cand[] = $this->row('sst_cipa_candidates', ['tenant_id' => $tenant, 'term_id' => $vote['id'], 'company_id' => $v, 'employee_id' => $e['id'], 'number' => $k + 1]);
            }
            $this->row('sst_cipa_voters', ['tenant_id' => $tenant, 'term_id' => $vote['id'], 'employee_id' => $e['id'], 'token' => hash('sha256', Str::random(40)), 'voted_at' => $k === 0 ? $this->now->copy()->subHours(3) : null]);
        }
        DB::table('sst_cipa_ballots')->insert(['id' => Schema::newId(), 'tenant_id' => $tenant, 'term_id' => $vote['id'], 'candidate_id' => $cand[1] ?? null]); // voto secreto: sem data
        foreach ([[1, 'lider', 'Manhã'], [4, 'brigadista', 'Manhã'], [2, 'socorrista', 'Tarde']] as [$k, $role, $shift]) {
            $this->row('sst_brigade_members', ['tenant_id' => $tenant, 'company_id' => $m, 'employee_id' => $empIds[0][$k]['id'], 'role' => $role, 'shift' => $shift, 'active' => true]);
        }
        $order = $this->row('sst_work_orders', ['tenant_id' => $tenant, 'company_id' => $m, 'role_id' => $roleIds[0]['Usinagem'], 'title' => 'Ordem de serviço · Torneiro mecânico', 'status' => 'issued', 'issued_at' => $this->now->copy()->subDays(30),
            'content' => <<<'TXT'
Empresa: Metalúrgica Horizonte
Cargo: Torneiro mecânico

1. Riscos da atividade
- Ruído contínuo (fonte: Tornos e fresas). Possíveis danos: Perda auditiva induzida por ruído
- Partes móveis sem proteção (fonte: Torno mecânico). Possíveis danos: Esmagamento e amputação

2. Medidas de prevenção
- Seguir os procedimentos de trabalho, a sinalização e as orientações do SESMT e da CIPA.
- Manter a área de trabalho limpa e organizada e não remover proteções de máquinas.
- Comunicar ao superior qualquer condição de risco, quase acidente ou defeito em equipamento.

3. Equipamentos de proteção individual obrigatórios
- Luva de vaqueta (CA 12345)
- Protetor auricular tipo plug (CA 5745)
- Botina de segurança com bico (CA 42155)

4. Em caso de acidente
- Interromper a atividade, avisar o superior imediato e procurar atendimento.
- Todo acidente, mesmo sem afastamento, deve ser comunicado para a emissão da CAT.

5. Proibições
- Executar atividade para a qual não foi treinado ou autorizado.
- Trabalhar sem os EPIs indicados ou sob efeito de álcool ou drogas.

O descumprimento desta ordem de serviço constitui ato faltoso (art. 158 da CLT).
TXT]);
        $this->row('sst_work_order_signs', ['tenant_id' => $tenant, 'order_id' => $order, 'company_id' => $m, 'employee_id' => $empIds[0][0]['id'], 'signature_url' => "/files/sst-docs/{$tenant}/epi/{$sigFile}", 'signed_at' => $this->now->copy()->subDays(29)]);

        // Inspeções (uma concluída com não conformidades que viraram ações, outra em andamento),
        // investigação do acidente com cavaco e canal de denúncias com duas denúncias
        $items = [];
        foreach ([['Ordem e limpeza', 'Corredores e saídas de emergência desobstruídos'], ['Ordem e limpeza', 'Piso sem óleo, água ou buracos'], ['Incêndio', 'Extintores sinalizados, desobstruídos e dentro da validade'],
            ['Incêndio', 'Iluminação de emergência funcionando'], ['Máquinas', 'Proteções fixas e móveis instaladas'], ['Máquinas', 'Botão de parada de emergência acessível e funcionando'],
            ['Elétrica', 'Quadros fechados, sinalizados e sem fios expostos'], ['EPI', 'Funcionários usando os EPIs exigidos']] as $k => [$sec, $text]) {
            $items[] = ['id' => 'i'.$k, 'section' => $sec, 'text' => $text];
        }
        $list = $this->row('sst_checklists', ['tenant_id' => $tenant, 'name' => 'Inspeção geral de segurança', 'description' => 'Ronda mensal nos setores', 'items' => json_encode($items, JSON_UNESCAPED_UNICODE), 'active' => true]);
        $ans = fn (array $nok, array $na = [], bool $all = true) => array_map(fn ($it, $k) => $it + ['answer' => in_array($k, $nok, true) ? 'nok' : (in_array($k, $na, true) ? 'na' : ($all || $k < 3 ? 'ok' : null)),
            'note' => match ($k) { 1 => 'Óleo no piso perto do torno 2', 5 => 'Botão de emergência do torno 3 sem funcionar', default => null }, 'photos' => [], 'action' => true], $items, array_keys($items));
        $done = ['tenant_id' => $tenant, 'company_id' => $m, 'checklist_id' => $list, 'title' => 'Inspeção geral de segurança', 'place' => 'Setor de usinagem', 'inspector_name' => 'Téc. Sandra Melo',
            'performed_at' => $this->now->copy()->subDays(12), 'status' => 'done', 'answers' => json_encode($ans([1, 5], [3]), JSON_UNESCAPED_UNICODE), 'ok_count' => 5, 'nok_count' => 2, 'score' => 71.4];
        $done['id'] = $this->row('sst_inspections', $done);
        \App\Services\Sst\SstInspections::afterInspectionSave($done, null);
        $this->row('sst_inspections', ['tenant_id' => $tenant, 'company_id' => $m, 'checklist_id' => $list, 'title' => 'Inspeção geral de segurança', 'place' => 'Setor de solda', 'inspector_name' => 'Téc. Sandra Melo',
            'status' => 'draft', 'answers' => json_encode($ans([], [], false), JSON_UNESCAPED_UNICODE), 'ok_count' => 3, 'nok_count' => 0, 'score' => 100]);
        DB::table('sst_accidents')->where('id', $cut)->update(['investigation_status' => 'done', 'investigated_at' => $this->now->copy()->subHours(20), 'investigation' => json_encode([
            'team' => 'Téc. Sandra Melo, supervisor da usinagem e Carlos (CIPA)', 'sequence' => "Peça retirada do torno com a máquina ainda girando.\nO cavaco preso na peça cortou a palma da mão esquerda.",
            'immediate' => 'Retirada da peça sem parar a máquina e sem luva.', 'whys' => ['A máquina não foi parada para retirar a peça', 'A produção estava atrasada e o operador quis ganhar tempo', 'Não há procedimento escrito para a retirada de peças'],
            'root_cause' => 'Falta de procedimento de retirada de peças com a máquina parada', 'conclusion' => 'Criar o procedimento, treinar os operadores e instalar proteção no torno 3.'], JSON_UNESCAPED_UNICODE)]);
        $this->row('sst_actions', ['tenant_id' => $tenant, 'company_id' => $m, 'accident_id' => $cut, 'title' => 'Escrever procedimento de retirada de peças com a máquina parada', 'due_date' => $this->now->copy()->addDays(10)->toDateString(), 'status' => 'pending']);
        DB::table('sst_companies')->where('id', $m)->update(['report_key' => Str::random(32)]);
        foreach ([['assedio_moral', 'O encarregado do turno da noite grita com a equipe e ameaça demitir quem pede para ir ao banheiro.', 'Usinagem, turno da noite', 3, 'investigating', null],
            ['seguranca', 'A porta de emergência do almoxarifado fica trancada com cadeado durante o expediente.', 'Almoxarifado', 15, 'closed', 'O cadeado foi retirado e a porta passou a ser vistoriada toda semana. Obrigado por avisar.']] as [$cat, $text, $place, $ago, $status, $reply]) {
            $at = $this->now->copy()->subDays($ago);
            $r = ['tenant_id' => $tenant, 'company_id' => $m, 'protocol' => strtoupper(Str::random(10)), 'secret_hash' => hash('sha256', 'DEMO1234'.$this->sstKey), 'category' => $cat, 'description' => $text, 'place' => $place,
                'status' => $status, 'public_reply' => $reply, 'closed_at' => $status === 'closed' ? $at->copy()->addDays(5) : null, 'created_at' => $at, 'updated_at' => $at->copy()->addDays($status === 'closed' ? 5 : 1)];
            $r['id'] = $this->row('sst_reports', $r);
            DB::table('sst_report_events')->insert(['id' => Schema::newId(), 'tenant_id' => $tenant, 'report_id' => $r['id'], 'kind' => 'received', 'created_at' => $at]);
            DB::table('sst_report_events')->insert(['id' => Schema::newId(), 'tenant_id' => $tenant, 'report_id' => $r['id'], 'kind' => 'status', 'body' => $status, 'created_at' => $at->copy()->addDay()]);
        }
        $this->sstPsychosocialDemo($tenant, $m, $sectorIds[0]);
        $this->sstEsocialDemo($tenant, $m);
        $this->sstPortalDemo($tenant, $m);
        $this->sstAiDemo($tenant, $m);
        $this->sstClinicDemo($tenant, $m);
        $this->sstVaccineDemo($tenant, $m);
        $this->sstProviderDemo($tenant, $m);
        $this->sstBillingDemo($tenant, $m);
        $this->sstIntegrationDemo($tenant, $m);
    }

    /** Fase 10c: token da folha de pagamento e a pasta de importação com um arquivo da tela e um da API. */
    private function sstIntegrationDemo(string $tenant, string $company): void
    {
        $author = $this->author($tenant);
        $token = $this->row('api_tokens', ['tenant_id' => $tenant, 'name' => 'Folha de pagamento', 'token_hash' => hash('sha256', Str::random(48)), 'last_four' => 'f0lh', 'created_by' => $author,
            'last_used_at' => $this->now->copy()->subHours(2)]);
        $day = $this->now->copy()->subDays(4)->format('d/m/Y');
        $csv = "Nome;CPF;Admissão;Setor;Cargo;CBO\nRenata Alves;{$this->cpf('284153970')};{$day};Usinagem;Torneiro mecânico;721410\n"
            ."Sérgio Dias;{$this->cpf('617245830')};{$day};Solda;Soldador;724315\nTiago;123.456.789-00;01/02/2026;Solda;Soldador;\n";
        [, $rows] = \App\Services\Sst\SstEmployeeImport::parse($csv, 'admissoes-folha.csv');
        \App\Services\Sst\SstEmployeeImport::run($tenant, $company, $rows, ['source' => 'upload', 'file_name' => 'admissoes-folha.csv', 'format' => 'csv', 'contents' => $csv, 'user_id' => $author]);
        $first = DB::table('sst_employees')->where('company_id', $company)->where('status', 'active')->orderBy('name')->first(['name', 'cpf']);
        \App\Services\Sst\SstEmployeeImport::run($tenant, $company, [['name' => $first->name, 'cpf' => $first->cpf, 'registration' => '1042']],
            ['source' => 'api', 'file_name' => 'API (1 funcionário)', 'format' => 'json', 'token_id' => $token]);
        DB::table('sst_imports')->where('tenant_id', $tenant)->where('source', 'upload')->update(['created_at' => $this->now->copy()->subDays(1)]);
    }

    /** Fase 10b: centro de custo, contrato da metalúrgica com tabela de preços, rascunho da fatura do mês e propostas. */
    private function sstBillingDemo(string $tenant, string $company): void
    {
        $author = $this->author($tenant);
        $cc = $this->row('finance_cost_centers', ['tenant_id' => $tenant, 'name' => 'Segurança do Trabalho', 'is_active' => true]);
        $this->row('finance_cost_centers', ['tenant_id' => $tenant, 'name' => 'Loja', 'is_active' => true]);
        $income = DB::table('finance_categories')->where('tenant_id', $tenant)->where('kind', 'income')->where('name', '!=', 'Vendas')->orderBy('name')->value('id');
        $exam = fn (string $name) => DB::table('sst_exams')->where('tenant_id', $tenant)->where('name', 'like', $name.'%')->value('id');
        $prices = array_values(array_filter([
            $exam('Audiometria') ? ['kind' => 'exam', 'exam_id' => $exam('Audiometria'), 'price' => 45] : null,
            $exam('Acuidade') ? ['kind' => 'exam', 'exam_id' => $exam('Acuidade'), 'price' => 25] : null,
            ['kind' => 'program', 'program_kind' => 'pgr', 'description' => 'PGR', 'price' => 900],
            ['kind' => 'program', 'program_kind' => 'ltcat', 'description' => 'LTCAT', 'price' => 1200],
            ['kind' => 'other', 'description' => 'Visita técnica extra', 'price' => 180],
        ]));
        foreach (DB::table('sst_courses')->where('tenant_id', $tenant)->whereIn('nr', ['NR-35', 'NR-10'])->get(['id']) as $c) {
            $prices[] = ['kind' => 'training', 'course_id' => $c->id, 'price' => 95];
        }
        $prices = \App\Services\Sst\SstBilling::prices($tenant, $prices);
        $contract = $this->row('sst_contracts', ['tenant_id' => $tenant, 'company_id' => $company, 'title' => 'Contrato anual de SST', 'status' => 'active', 'monthly_fee' => 350, 'price_per_life' => 12,
            'min_lives' => 10, 'starts_on' => $this->now->copy()->subMonths(8)->startOfMonth()->toDateString(), 'billing_day' => 5, 'due_days' => 10, 'category_id' => $income, 'cost_center_id' => $cc, 'created_by' => $author]);
        foreach ($prices as $p) {
            $this->row('sst_contract_prices', $p + ['tenant_id' => $tenant, 'contract_id' => $contract]);
        }
        \App\Services\Sst\SstBilling::generate($tenant, $this->now->format('Y-m'), [$contract]);
        $q = fn (array $v) => $this->row('sst_quotes', $v + ['tenant_id' => $tenant, 'items' => json_encode(array_slice($prices, 0, 3), JSON_UNESCAPED_UNICODE), 'created_by' => $author]);
        // Link fixo da demonstração: /proposta-sst/PropostaDemo0000000000000000000000000001
        $q(['number' => $this->now->year.'-0001', 'prospect_name' => 'Padaria Pão Dourado', 'prospect_document' => $this->cnpj('114447770001'), 'contact_name' => 'Marcos', 'phone' => '5511977001122',
            'lives' => 18, 'monthly_fee' => 250, 'price_per_life' => 11, 'monthly_total' => 448, 'valid_until' => $this->now->copy()->addDays(12)->toDateString(), 'status' => 'sent',
            'public_hash' => hash('sha256', 'PropostaDemo0000000000000000000000000001'.$this->sstKey), 'viewed_at' => $this->now->copy()->subHours(5), 'notes' => 'Inclui PGR e PCMSO no primeiro mês, exames no laboratório parceiro.']);
        $q(['number' => $this->now->year.'-0002', 'prospect_name' => 'Transportes Rota Sul', 'contact_name' => 'Fernanda', 'phone' => '5511966003344', 'lives' => 42, 'monthly_fee' => 400, 'price_per_life' => 10,
            'monthly_total' => 820, 'valid_until' => $this->now->copy()->addDays(15)->toDateString(), 'status' => 'draft']);
        $q(['number' => $this->now->year.'-0003', 'prospect_name' => 'Gráfica Ponto Final', 'contact_name' => 'Rui', 'lives' => 9, 'monthly_fee' => 200, 'price_per_life' => 14, 'monthly_total' => 326,
            'valid_until' => $this->now->copy()->subDays(3)->toDateString(), 'status' => 'rejected', 'decided_at' => $this->now->copy()->subDays(6), 'decided_name' => 'Rui Antunes', 'reject_reason' => 'Fechamos com o SESMT do grupo.']);
    }

    /** Fase 10a: histórico do assistente de IA (o banco de demonstração não tem chave de IA). */
    private function sstAiDemo(string $tenant, string $company): void
    {
        $author = $this->author($tenant);
        $run = function (string $kind, string $title, array $output, int $hours) use ($tenant, $company, $author) {
            DB::table('sst_ai_runs')->insert(['id' => Schema::newId(), 'tenant_id' => $tenant, 'company_id' => $company, 'kind' => $kind, 'title' => $title, 'input' => '{}',
                'output' => json_encode($output, JSON_UNESCAPED_UNICODE), 'provider' => 'openai', 'model' => 'gpt-6-luna', 'created_by' => $author, 'created_at' => $this->now->copy()->subHours($hours)]);
        };
        $exam = fn (string $name) => DB::table('sst_exams')->where('tenant_id', $tenant)->where('name', 'like', $name.'%')->value('id');
        $run('exams', 'Exames para Torneiro mecânico', ['notes' => 'Conferir a dosimetria de ruído antes de fechar a periodicidade.', 'exams' => [
            ['exam_id' => $exam('Exame clínico'), 'name' => 'Exame clínico (anamnese e exame físico)', 'periodic_months' => 12, 'on_admission' => true, 'on_return' => true, 'on_change' => true, 'on_dismissal' => true, 'reason' => 'NR-7: exame clínico em todos os exames ocupacionais', 'exists' => true],
            ['exam_id' => $exam('Audiometria'), 'name' => 'Audiometria tonal', 'periodic_months' => 12, 'on_admission' => true, 'on_return' => false, 'on_change' => true, 'on_dismissal' => true, 'reason' => 'Ruído de 88 dB(A), acima do nível de ação (NR-7, anexo II)', 'exists' => true],
            ['exam_id' => null, 'name' => 'Acuidade visual', 'periodic_months' => 24, 'on_admission' => true, 'on_return' => false, 'on_change' => false, 'on_dismissal' => false, 'reason' => 'Operação de máquina com projeção de partículas', 'exists' => false],
        ]], 30);
        $run('photo', 'Foto do setor Usinagem · Metalúrgica Horizonte', ['observations' => 'A foto não mostra o nível de ruído nem a iluminação: medir no local.',
            'probability_labels' => ['Rara', 'Improvável', 'Possível', 'Provável', 'Quase certa'], 'severity_labels' => ['Leve', 'Menor', 'Moderada', 'Grave', 'Catastrófica'], 'risks' => [
            ['hazard_type' => 'acidente', 'hazard' => 'Partes móveis do torno sem proteção', 'source' => 'Placa e castanhas expostas', 'damage' => 'Esmagamento e amputação de dedos', 'probability' => 3, 'severity' => 4, 'controls' => 'Proteção móvel intertravada (NR-12)', 'epi' => 'Óculos de proteção'],
            ['hazard_type' => 'acidente', 'hazard' => 'Cavaco metálico no piso', 'source' => 'Acúmulo ao redor da máquina', 'damage' => 'Cortes e quedas', 'probability' => 4, 'severity' => 2, 'controls' => 'Limpeza por turno e bandeja coletora', 'epi' => 'Calçado de segurança'],
            ['hazard_type' => 'ergonomico', 'hazard' => 'Postura em pé prolongada', 'source' => 'Bancada sem apoio para os pés', 'damage' => 'Dores lombares e nas pernas', 'probability' => 3, 'severity' => 2, 'controls' => 'Pausas e apoio para os pés (NR-17)', 'epi' => ''],
        ]], 20);
        $run('summary', 'Resumo Metalúrgica Horizonte', ['headline' => 'Exames quase todos em dia, mas o absenteísmo por lesões pede atenção.',
            'text' => "A empresa mantém a maior parte dos exames periódicos em dia e emitiu os ASO do período sem inaptidões.\n\nOs afastamentos se concentram em lesões (capítulo XIX da CID), ligadas a dois acidentes típicos na usinagem e na solda. Há ações do plano de ação atrasadas e certificados vencendo nos próximos 30 dias.",
            'actions' => ['Concluir as ações atrasadas do plano de ação da usinagem', 'Agendar os exames que vencem em 30 dias', 'Reciclar os treinamentos que vencem no mês', 'Rever as proteções das máquinas (NR-12)']], 4);
    }

    /** Sala de atendimento: ficha de anamnese, fila do dia (atendido, em consulta, chamado e esperando) e audiogramas. */
    private function sstClinicDemo(string $tenant, string $company): void
    {
        $f = fn (string $key, string $label, string $type, array $options = []) => ['key' => $key, 'label' => $label, 'type' => $type] + ($options ? ['options' => $options] : []);
        $fields = [
            $f('s1', 'Queixa e história atual', 'section'), $f('queixa', 'Queixa atual', 'textarea'), $f('tratamento', 'Está em tratamento médico?', 'yesno'), $f('medicamentos', 'Medicamentos em uso', 'text'),
            $f('s2', 'Antecedentes pessoais', 'section'), $f('hipertensao', 'Hipertensão', 'yesno'), $f('diabetes', 'Diabetes', 'yesno'), $f('coluna', 'Problemas de coluna', 'yesno'), $f('audicao', 'Perda auditiva ou zumbido', 'yesno'),
            $f('s3', 'Hábitos', 'section'), $f('tabagismo', 'Tabagismo', 'select', ['Nunca fumou', 'Ex-fumante', 'Fumante']), $f('atividade', 'Atividade física', 'select', ['Sedentário', '1 a 2 vezes por semana', '3 vezes ou mais']),
            $f('s4', 'Exame físico', 'section'), $f('estado', 'Estado geral', 'select', ['Bom', 'Regular', 'Ruim']), $f('cardio', 'Aparelho cardiovascular', 'text'), $f('obs', 'Observações do médico', 'textarea'),
        ];
        $form = $this->row('sst_clinical_forms', ['tenant_id' => $tenant, 'name' => 'Anamnese e exame físico ocupacional', 'fields' => json_encode($fields, JSON_UNESCAPED_UNICODE), 'is_active' => true]);
        $doctor = DB::table('sst_professionals')->where('tenant_id', $tenant)->where('kind', 'medico')->orderByRaw('user_id is null')->orderBy('created_at')->value('id');
        $author = $this->author($tenant);
        $emps = DB::table('sst_employees')->where('company_id', $company)->where('status', 'active')->orderBy('name')->limit(6)->get(['id'])->pluck('id')->all();
        $tz = (string) config('app.business_timezone', 'America/Sao_Paulo');
        $today = Carbon::now($tz)->toDateString();
        $at = fn (int $min) => Carbon::now()->subMinutes($min);
        $answers = ['queixa' => 'Sem queixas.', 'tratamento' => false, 'hipertensao' => false, 'diabetes' => false, 'coluna' => true, 'audicao' => false, 'tabagismo' => 'Nunca fumou', 'atividade' => '1 a 2 vezes por semana', 'estado' => 'Bom', 'cardio' => 'Ritmo regular, sem sopros.', 'obs' => 'Lombalgia leve, orientado sobre postura.'];
        foreach ([
            ['done', 'periodico', 'Consultório 1', 95, $answers, ['pas' => 120, 'pad' => 80, 'fc' => 72, 'spo2' => 98, 'weight' => 78, 'height' => 1.74]],
            ['in_progress', 'admissional', 'Consultório 1', 40, ['queixa' => 'Nenhuma.', 'tabagismo' => 'Ex-fumante'], ['pas' => 135, 'pad' => 88, 'fc' => 80, 'weight' => 92, 'height' => 1.70]],
            ['called', 'periodico', 'Audiometria', 25, [], []],
            ['waiting', 'retorno', null, 15, [], []],
            ['waiting', 'periodico', null, 6, [], []],
        ] as $i => [$status, $kind, $room, $ago, $ans, $vitals]) {
            if (! isset($emps[$i])) {
                break;
            }
            $vitals = $vitals ? \App\Services\Sst\SstClinic::vitals($vitals) : [];
            $this->row('sst_consultations', ['tenant_id' => $tenant, 'company_id' => $company, 'employee_id' => $emps[$i], 'kind' => $kind, 'day' => $today, 'queue_number' => $i + 1, 'status' => $status, 'room' => $room,
                'arrived_at' => $at($ago), 'called_at' => $status === 'waiting' ? null : $at($ago - 5), 'started_at' => in_array($status, ['in_progress', 'done'], true) ? $at($ago - 6) : null,
                'finished_at' => $status === 'done' ? $at($ago - 30) : null, 'doctor_id' => in_array($status, ['in_progress', 'done'], true) ? $doctor : null, 'form_id' => $ans ? $form : null,
                'answers' => $ans ? json_encode($ans, JSON_UNESCAPED_UNICODE) : null, 'vitals' => $vitals ? json_encode($vitals) : null, 'created_by' => $author]);
        }

        // Audiogramas nas audiometrias já feitas: um de referência normal e um sequencial com queda em 4 kHz
        $audio = DB::table('sst_exams')->where('tenant_id', $tenant)->where('name', 'like', 'Audiometria%')->value('id');
        $curve = fn (array $r, array $l) => ['type' => 'audiometria', 'right' => array_combine(['250', '500', '1000', '2000', '3000', '4000', '6000', '8000'], $r), 'left' => array_combine(['250', '500', '1000', '2000', '3000', '4000', '6000', '8000'], $l)];
        $rows = DB::table('sst_employee_exams')->where('tenant_id', $tenant)->where('exam_id', $audio)->whereNotNull('result')->orderBy('performed_at')->get(['id']);
        foreach ($rows as $n => $r) {
            $m = $n === 0 ? $curve([10, 10, 15, 10, 15, 20, 15, 10], [10, 15, 10, 10, 15, 15, 20, 15]) : $curve([15, 10, 15, 20, 30, 40, 30, 20], [10, 15, 15, 20, 25, 35, 30, 20]);
            DB::table('sst_employee_exams')->where('id', $r->id)->update(['measurements' => json_encode($m), 'result' => \App\Services\Sst\SstClinic::audiometryResult($m)]);
        }
    }

    /** Vacinação: catálogo comum e carteiras com doses em dia, uma atrasada e um reforço vencendo. */
    private function sstVaccineDemo(string $tenant, string $company): void
    {
        $v = fn (string $name, int $doses, array $iv, ?int $booster) => $this->row('sst_vaccines', ['tenant_id' => $tenant, 'name' => $name, 'doses' => $doses, 'intervals' => json_encode($iv), 'booster_months' => $booster, 'is_active' => true]);
        $hepb = $v('Hepatite B', 3, [30, 150], null);
        $dt = $v('Difteria e tétano (dT)', 3, [60, 60], 120);
        $flu = $v('Influenza (gripe)', 1, [], 12);
        $v('Febre amarela', 1, [], null);
        $v('Tríplice viral (sarampo, caxumba e rubéola)', 2, [30], null);
        $emps = DB::table('sst_employees')->where('company_id', $company)->where('status', 'active')->orderBy('name')->get(['id'])->pluck('id')->all();
        $author = $this->author($tenant);
        $dose = function (string $emp, string $vac, int $n, int $daysAgo, ?int $nextIn) use ($tenant, $company, $author) {
            $this->row('sst_employee_vaccines', ['tenant_id' => $tenant, 'company_id' => $company, 'employee_id' => $emp, 'vaccine_id' => $vac, 'dose' => $n, 'applied_on' => $this->now->copy()->subDays($daysAgo)->toDateString(),
                'lot' => 'L'.(2600 + $daysAgo), 'place' => 'Clínica, unidade Centro', 'next_due' => $nextIn === null ? null : $this->now->copy()->addDays($nextIn)->toDateString(), 'created_by' => $author]);
        };
        foreach ($emps as $i => $emp) {
            // Hepatite B: os três primeiros completos, o quarto com a 2ª dose atrasada, o quinto vencendo em 10 dias
            if ($i < 3) {
                $dose($emp, $hepb, 1, 400, -370);
                $dose($emp, $hepb, 2, 370, -220);
                $dose($emp, $hepb, 3, 220, null);
            } elseif ($i === 3) {
                $dose($emp, $hepb, 1, 45, -15);
            } elseif ($i === 4) {
                $dose($emp, $hepb, 1, 20, 10);
            }
            // Gripe: todo mundo tomou na campanha; dois com o reforço anual vencendo
            $dose($emp, $flu, 1, $i < 2 ? 350 : 200, $i < 2 ? 15 : 165);
            if ($i < 4) {
                $dose($emp, $dt, 3, 900 + $i * 30, 2700 - $i * 30);
            }
        }
    }

    /** Credenciados: laboratório e clínica de imagem com tabela de preço, exames feitos por eles e um repasse do mês passado. */
    private function sstProviderDemo(string $tenant, string $company): void
    {
        $exam = fn (string $name) => DB::table('sst_exams')->where('tenant_id', $tenant)->where('name', 'like', $name.'%')->value('id');
        $lab = $this->row('sst_providers', ['tenant_id' => $tenant, 'name' => 'Laboratório Vida Diagnósticos', 'document' => '11444777000161', 'city' => 'São Paulo', 'state' => 'SP', 'phone' => '1133224455', 'email' => 'atendimento@vidadiagnosticos.exemplo', 'is_active' => true]);
        $audio = $this->row('sst_providers', ['tenant_id' => $tenant, 'name' => 'Centro Auditivo Escuta', 'document' => '45723174000110', 'city' => 'Guarulhos', 'state' => 'SP', 'phone' => '1124567788', 'is_active' => true]);
        $prices = [[$lab, 'Hemograma', 18.0], [$lab, 'Espirometria', 45.0], [$audio, 'Audiometria', 32.0], [$audio, 'Acuidade', 15.0]];
        foreach ($prices as [$p, $name, $price]) {
            if ($id = $exam($name)) {
                $this->row('sst_provider_prices', ['tenant_id' => $tenant, 'provider_id' => $p, 'exam_id' => $id, 'price' => $price]);
            }
        }
        // As audiometrias da metalúrgica foram feitas pelo centro auditivo; as do mês passado já repassadas
        $rows = DB::table('sst_employee_exams')->where('company_id', $company)->where('exam_id', $exam('Audiometria'))->get(['id', 'performed_at']);
        $last = $this->now->copy()->subMonthNoOverflow()->format('Y-m');
        foreach ($rows as $r) {
            DB::table('sst_employee_exams')->where('id', $r->id)->update(['provider_id' => $audio, 'provider_cost' => 32.0]);
        }
        // Repasse lançado do mês passado, com exames do mês passado
        $emps = DB::table('sst_employees')->where('company_id', $company)->where('status', 'active')->orderBy('name')->limit(3)->pluck('id')->all();
        $payable = Schema::newId();
        $payout = Schema::newId();
        foreach ($emps as $i => $e) {
            $this->row('sst_employee_exams', ['tenant_id' => $tenant, 'company_id' => $company, 'employee_id' => $e, 'exam_id' => $exam('Hemograma'), 'performed_at' => $this->now->copy()->subMonthNoOverflow()->startOfMonth()->addDays(5 + $i)->toDateString(),
                'result' => 'normal', 'provider_id' => $lab, 'provider_cost' => 18.0, 'payout_id' => $payout]);
        }
        DB::table('accounts_payable')->insert(['id' => $payable, 'tenant_id' => $tenant, 'description' => 'Repasse de exames '.$this->now->copy()->subMonthNoOverflow()->format('m/Y').' · Laboratório Vida Diagnósticos', 'supplier_name' => 'Laboratório Vida Diagnósticos',
            'amount' => 18.0 * count($emps), 'due_date' => $this->now->copy()->startOfMonth()->addDays(9)->toDateString(), 'status' => 'pending', 'installment_number' => 1, 'total_installments' => 1, 'created_at' => $this->now, 'updated_at' => $this->now]);
        $this->row('sst_provider_payouts', ['id' => $payout, 'tenant_id' => $tenant, 'provider_id' => $lab, 'period' => $last, 'exams' => count($emps), 'total' => 18.0 * count($emps), 'due_date' => $this->now->copy()->startOfMonth()->addDays(9)->toDateString(), 'payable_id' => $payable]);
    }

    /** Fase 9: pedidos e conversas dos portais, um documento no GED e uma entrega de EPI esperando a assinatura remota. */
    private function sstPortalDemo(string $tenant, string $company): void
    {
        $emps = DB::table('sst_employees')->where('company_id', $company)->where('status', 'active')->orderBy('name')->get(['id', 'name']);
        $first = $emps[0];
        $usinagem = DB::table('sst_sectors')->where('company_id', $company)->where('name', 'Usinagem')->value('id');
        $torneiro = DB::table('sst_roles')->where('company_id', $company)->where('name', 'Torneiro mecânico')->value('id');
        $at = fn (int $hours) => $this->now->copy()->subHours($hours);
        $req = function (string $kind, array $payload, string $author, int $hours, ?string $employee = null) use ($tenant, $company, $at) {
            DB::table('sst_portal_requests')->insert(['id' => Schema::newId(), 'tenant_id' => $tenant, 'company_id' => $company, 'employee_id' => $employee, 'kind' => $kind,
                'payload' => json_encode($payload, JSON_UNESCAPED_UNICODE), 'author' => $author, 'status' => 'pending', 'created_at' => $at($hours), 'updated_at' => $at($hours)]);
        };
        $req('employee', ['name' => 'Otávio Ramos', 'cpf' => $this->cpf('390533447'), 'admission_date' => $this->now->copy()->addDays(5)->toDateString(), 'sector_id' => $usinagem, 'role_id' => $torneiro, 'phone' => '5511976551234'], 'RH Metalúrgica Horizonte', 20);
        $req('exam', ['name' => 'Otávio Ramos', 'cpf' => $this->cpf('390533447'), 'role_id' => $torneiro, 'kind' => 'admissional', 'preferred_date' => $this->now->copy()->addDays(2)->toDateString(), 'notes' => 'Começa na próxima segunda.'], 'RH Metalúrgica Horizonte', 19);
        $req('atestado', ['starts_on' => $this->now->copy()->subDays(1)->toDateString(), 'days' => 2, 'cid' => 'J11', 'notes' => null], $emps[1]->name, 3, $emps[1]->id);
        $msg = function (?string $employee, bool $fromPortal, string $author, string $body, int $hours) use ($tenant, $company, $at) {
            DB::table('sst_portal_messages')->insert(['id' => Schema::newId(), 'tenant_id' => $tenant, 'company_id' => $company, 'employee_id' => $employee, 'from_portal' => $fromPortal,
                'author' => $author, 'body' => $body, 'read_at' => $fromPortal && $hours > 10 ? $at($hours - 1) : null, 'created_at' => $at($hours)->format('Y-m-d H:i:s.u')]);
        };
        $msg(null, true, 'RH Metalúrgica Horizonte', 'Bom dia! O PGR novo já foi emitido? A fiscalização pediu a versão deste ano.', 30);
        $msg(null, false, 'Dra. Helena Prado', 'Bom dia! Já está no portal, em Documentos › Programas e laudos.', 28);
        $msg(null, true, 'RH Metalúrgica Horizonte', 'Perfeito, obrigado. Mandei o pedido do admissional do Otávio.', 2);
        // Documento do GED: contrato de prestação de serviços (PDF de exemplo)
        $pdf = "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj 4 0 obj<</Length 66>>stream\nBT /F1 18 Tf 60 760 Td (Contrato de prestacao de servicos de SST) Tj ET\nendstream endobj 5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF";
        [$path] = \App\Support\MediaStorage::put('sst-docs', $tenant.'/ged', $pdf, 'application/pdf');
        $group = Schema::newId();
        foreach ([1, 2] as $v) {
            $this->row('sst_documents', ['tenant_id' => $tenant, 'company_id' => $company, 'group_id' => $group, 'version' => $v, 'title' => 'Contrato de prestação de serviços', 'category' => 'contrato',
                'file_url' => '/files/sst-docs/'.$path, 'file_name' => 'contrato.pdf', 'size' => strlen($pdf), 'share_company' => true, 'share_employee' => false,
                'valid_until' => $this->now->copy()->addMonths(10)->toDateString(), 'notes' => $v === 2 ? 'Reajuste anual' : null, 'created_at' => $this->now->copy()->subMonths($v === 1 ? 12 : 1)]);
        }
        // Convite de ligação entre contas com código conhecido, para o tutorial da empresa cliente (só no banco de demonstração)
        $this->row('sst_account_links', ['tenant_id' => $tenant, 'company_id' => $company, 'invite_hash' => hash('sha256', 'CLINICADEMO1'.$this->sstKey), 'status' => 'pending', 'invite_expires_at' => $this->now->copy()->addDays(7)]);
        // Entrega de EPI do primeiro funcionário esperando a assinatura pelo portal
        $p = DB::table('sst_ppe')->where('tenant_id', $tenant)->where('name', 'Óculos de proteção incolor')->first();
        if ($p) {
            $this->row('sst_ppe_deliveries', ['tenant_id' => $tenant, 'company_id' => $company, 'employee_id' => $first->id, 'ppe_id' => $p->id, 'quantity' => 1, 'reason' => 'troca',
                'delivered_at' => $this->now->copy()->subHours(5), 'ca_number' => $p->ca_number, 'ca_expires_on' => $p->ca_expires_on, 'stock_moved' => false]);
        }
    }

    /** Fase 8: eventos de SST do eSocial da metalúrgica (um S-2240 aceito com recibo e outro pronto para enviar). */
    private function sstEsocialDemo(string $tenant, string $company): void
    {
        $doc = DB::table('sst_companies')->where('id', $company)->value('document');
        DB::table('sst_units')->where('company_id', $company)->whereNull('document')->update(['document' => $doc]);
        DB::table('sst_risks')->where('company_id', $company)->where('hazard', 'Ruído contínuo')->update(['esocial_code' => '02.01.001']);
        $usinagem = DB::table('sst_sectors')->where('company_id', $company)->where('name', 'Usinagem')->value('id');
        $emps = DB::table('sst_employees')->where('company_id', $company)->where('sector_id', $usinagem)->where('status', 'active')->orderBy('name')->limit(2)->pluck('id');
        foreach ($emps as $i => $emp) {
            $ev = \App\Services\Sst\SstEsocial::generate($tenant, null, 'S-2240', $emp, []);
            if ($i === 0 && $ev->status === 'ready') {
                $at = $this->now->copy()->subDays(12);
                DB::table('sst_esocial_events')->where('id', $ev->id)->update(['status' => 'accepted', 'receipt' => '1.1.0000000000004827315', 'protocol' => '1.2.202612.0000000000004827315',
                    'sent_at' => $at, 'processed_at' => $at->copy()->addMinutes(4), 'created_at' => $at, 'updated_at' => $at]);
            }
        }
    }

    /** Fase 7: duas avaliações psicossociais da metalúrgica (a anterior e a atual), com respostas anônimas por setor. */
    private function sstPsychosocialDemo(string $tenant, string $company, array $sectors): void
    {
        $questions = array_map(fn ($r) => ['id' => $r[0], 'dimension' => $r[1], 'text' => $r[2], 'reverse' => $r[3], 'weight' => 1], [
            ['c1', 'Exigências do trabalho', 'O seu trabalho se acumula por falta de tempo para fazê-lo?', false],
            ['c2', 'Exigências do trabalho', 'Você precisa trabalhar muito rápido?', false],
            ['c3', 'Exigências do trabalho', 'O seu trabalho exige que você esconda as suas emoções?', false],
            ['c4', 'Exigências do trabalho', 'O seu trabalho deixa você emocionalmente desgastado(a)?', false],
            ['c5', 'Influência e desenvolvimento', 'Você tem influência sobre as decisões do seu trabalho?', true],
            ['c6', 'Influência e desenvolvimento', 'Você tem como aprender coisas novas no seu trabalho?', true],
            ['c7', 'Influência e desenvolvimento', 'Você sente que o seu trabalho é importante?', true],
            ['c8', 'Clareza e previsibilidade', 'Você é informado(a) com antecedência sobre decisões e mudanças importantes?', true],
            ['c9', 'Clareza e previsibilidade', 'Você sabe exatamente o que se espera de você no trabalho?', true],
            ['c10', 'Clareza e previsibilidade', 'Você recebe pedidos que vão contra outros pedidos que já recebeu?', false],
            ['c11', 'Reconhecimento e justiça', 'O seu trabalho é reconhecido e valorizado pela chefia?', true],
            ['c12', 'Reconhecimento e justiça', 'Você é tratado(a) de forma justa no trabalho?', true],
            ['c13', 'Reconhecimento e justiça', 'Os conflitos são resolvidos de forma justa?', true],
            ['c14', 'Apoio e relacionamento', 'Os colegas ajudam você quando precisa?', true],
            ['c15', 'Apoio e relacionamento', 'A sua chefia escuta os seus problemas no trabalho?', true],
            ['c16', 'Apoio e relacionamento', 'Existe um bom clima entre você e os colegas?', true],
            ['c17', 'Liderança e confiança', 'A sua chefia planeja bem o trabalho?', true],
            ['c18', 'Liderança e confiança', 'Você confia nas informações que vêm da direção?', true],
            ['c19', 'Liderança e confiança', 'A direção confia que os funcionários fazem bem o trabalho?', true],
            ['c20', 'Insegurança e conflito trabalho-família', 'Você se preocupa em perder o emprego?', false],
            ['c21', 'Insegurança e conflito trabalho-família', 'O trabalho toma tanto tempo ou energia que atrapalha a sua vida pessoal ou familiar?', false],
            ['c22', 'Insegurança e conflito trabalho-família', 'Você leva preocupações do trabalho para casa?', false],
            ['c23', 'Saúde e bem-estar', 'Você se sente fisicamente esgotado(a)?', false],
            ['c24', 'Saúde e bem-estar', 'Você se sente emocionalmente esgotado(a)?', false],
            ['c25', 'Saúde e bem-estar', 'Você tem dificuldade para dormir por causa do trabalho?', false],
            ['c26', 'Saúde e bem-estar', 'Você se sente irritado(a) ou tenso(a)?', false],
            ['c27', 'Saúde e bem-estar', 'Você se sente triste ou sem interesse pelas coisas?', false],
            ['c28', 'Comportamentos ofensivos', 'Você foi alvo de insultos, gritos ou humilhações no trabalho?', false],
            ['c29', 'Comportamentos ofensivos', 'Você sofreu assédio sexual no trabalho?', false],
            ['c30', 'Comportamentos ofensivos', 'Você sofreu ameaças ou violência no trabalho?', false],
            ['c31', 'Comportamentos ofensivos', 'Você foi excluído(a) ou isolado(a) pelos colegas ou pela chefia?', false],
            ['c32', 'Satisfação', 'Você está satisfeito(a) com o seu trabalho como um todo?', true],
        ]);
        // Risco desejado (0 a 1) por fator em cada setor; a avaliação anterior era um pouco pior na usinagem
        $profile = [
            'Usinagem' => ['Exigências do trabalho' => .8, 'Reconhecimento e justiça' => .62, 'Liderança e confiança' => .55, 'Insegurança e conflito trabalho-família' => .7, 'Saúde e bem-estar' => .6, 'Comportamentos ofensivos' => .4],
            'Solda' => ['Exigências do trabalho' => .5, 'Saúde e bem-estar' => .4],
            'Administrativo' => ['Exigências do trabalho' => .45],
        ];
        mt_srand(7);
        $make = function (string $title, string $status, int $monthsAgo, ?string $previous, array $counts, float $shift) use ($tenant, $company, $sectors, $questions, $profile) {
            $created = $this->now->copy()->subMonths($monthsAgo);
            $id = $this->row('sst_psy_surveys', ['tenant_id' => $tenant, 'company_id' => $company, 'title' => $title, 'instrument' => 'copsoq',
                'intro' => 'Esta pesquisa é anônima. Queremos entender como o trabalho afeta o seu bem-estar para melhorar o ambiente. Responda pensando nas últimas 4 semanas.',
                'questions' => json_encode($questions, JSON_UNESCAPED_UNICODE), 'min_group' => 5, 'status' => $status, 'token' => Str::random(32),
                'previous_id' => $previous, 'created_at' => $created, 'updated_at' => $created]);
            foreach ($counts as $sector => $n) {
                for ($i = 0; $i < $n; $i++) {
                    $answers = [];
                    foreach ($questions as $q) {
                        $risk = min(1, max(0, ($profile[$sector][$q['dimension']] ?? .22) + $shift + (mt_rand(-20, 20) / 100)));
                        $v = (int) max(1, min(5, round(1 + $risk * 4)));
                        $answers[$q['id']] = $q['reverse'] ? 6 - $v : $v;
                    }
                    DB::table('sst_psy_responses')->insert(['id' => Schema::newId(), 'tenant_id' => $tenant, 'survey_id' => $id, 'sector_id' => $sectors[$sector],
                        'channel' => ['qr', 'whatsapp', 'link', 'paper'][mt_rand(0, 3)], 'answers' => json_encode($answers), 'answered_on' => $created->copy()->addDays(mt_rand(1, 10))->toDateString()]);
                }
            }
            \App\Services\Sst\SstPsychosocial::refresh($id);

            return $id;
        };
        $old = $make('Avaliação psicossocial 2025', 'closed', 12, null, ['Usinagem' => 9, 'Solda' => 10, 'Administrativo' => 5], .08);
        DB::table('sst_psy_surveys')->where('id', $old)->update(['pgr_at' => $this->now->copy()->subMonths(11)]);
        $make('Avaliação psicossocial 2026', 'open', 0, $old, ['Usinagem' => 10, 'Solda' => 12, 'Administrativo' => 4], 0);
    }

    /** CPF de demonstração válido a partir de 9 dígitos. */
    private function cpf(string $base): string
    {
        $d = substr(str_pad($base, 9, '0', STR_PAD_LEFT), 0, 9);
        foreach ([10, 11] as $w) {
            $sum = 0;
            for ($i = 0; $i < $w - 1; $i++) {
                $sum += (int) $d[$i] * ($w - $i);
            }
            $r = ($sum * 10) % 11;
            $d .= $r === 10 ? '0' : (string) $r;
        }

        return $d;
    }

    /** CNPJ de demonstração válido a partir de 12 dígitos. */
    private function cnpj(string $base): string
    {
        $d = $base;
        foreach ([[5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2], [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]] as $weights) {
            $sum = 0;
            foreach ($weights as $i => $w) {
                $sum += (int) $d[$i] * $w;
            }
            $r = $sum % 11;
            $d .= $r < 2 ? '0' : (string) (11 - $r);
        }

        return $d;
    }

    /**
     * PDV de demonstração: loja, caixa aberto, vendas fechadas (dinheiro, cartão
     * capturado na maquininha e Pix) e a nota fiscal de duas delas.
     *
     * A maquininha é a **simulada**, para a demonstração não falar com adquirente
     * nenhuma, e a emissão fiscal fica **desativada**, com o provedor já escolhido:
     * assim as telas aparecem preenchidas sem o sistema chamar a API de ninguém.
     *
     * @param  list<string>  $agents
     * @param  list<string>  $contacts
     * @param  array<string, string>  $products
     */
    private function pdvDemo(string $tenant, string $admin, array $agents, array $contacts, array $products): void
    {
        $store = $this->row('stores', ['tenant_id' => $tenant, 'name' => 'Loja Matriz', 'address' => 'Avenida Principal, 1200', 'phone' => '1133334444', 'manager_id' => $admin, 'is_active' => true]);
        foreach (array_slice($agents, 0, 3) as $i => $user) {
            $this->row('pdv_permissions', ['tenant_id' => $tenant, 'user_id' => $user, 'can_create_sale' => true,
                'can_cancel_sale' => $i === 0, 'can_give_discount' => true, 'can_view_reports' => $i === 0,
                'can_change_payment' => true, 'can_change_price' => $i === 0, 'can_card_without_tef' => false,
                // Mariana (atendente@) dá até 5% de desconto; acima disso pede ao gerente (tutorial de pré-venda)
                'max_discount_percent' => $i === 2 ? 5 : null]);
        }
        $register = $this->row('cash_registers', ['tenant_id' => $tenant, 'store_id' => $store, 'opened_by' => $admin,
            'opened_at' => $this->now->copy()->startOfDay()->addHours(8), 'opening_balance' => 200, 'status' => 'open']);

        $terminal = $this->row('tef_terminals', ['tenant_id' => $tenant, 'store_id' => $store, 'name' => 'Maquininha do caixa 1',
            'provider' => 'simulado', 'external_id' => 'DEMO-0001', 'is_active' => true, 'created_by' => $admin,
            'last_seen_at' => $this->now->copy()->subMinutes(4),
            'settings' => json_encode(['cnpj_credenciadora' => '01027058000191', 'comportamento' => 'aprovar'])]);

        // Venda 1: dinheiro, com NFC-e autorizada
        $this->demoSale($tenant, $store, $register, $admin, $contacts[0], 1001, [[$products['Camisa social slim'], 'Camisa social slim', 2, 129.9]],
            [['method' => 'cash', 'amount' => 300, 'received' => 259.8]], 259.8, $this->nota('nfce', '12', '3525011234567800012365001000000012150000000121'), $this->now->copy()->subHours(5));

        // Venda 2: crédito em 2x capturado na maquininha, com NFC-e autorizada e os dados do cartão na nota
        $tx = $this->row('tef_transactions', ['tenant_id' => $tenant, 'terminal_id' => $terminal, 'cash_register_id' => $register,
            'kind' => 'sale', 'status' => 'approved', 'method' => 'credit', 'amount' => 189.9, 'installments' => 2,
            'nsu' => '000123456', 'host_nsu' => '557788', 'authorization_code' => 'A1B2C3', 'brand' => 'Visa', 'card_last4' => '4321',
            'acquirer' => 'Maquininha simulada', 'terminal_serial' => 'DEMO-0001', 'simulated' => true,
            'message' => 'Aprovada na maquininha simulada', 'idempotency_key' => 'demo-'.substr(md5('tx1'), 0, 20),
            'started_at' => $this->now->copy()->subHours(3), 'finished_at' => $this->now->copy()->subHours(3)->addSeconds(22),
            'created_at' => $this->now->copy()->subHours(3), 'created_by' => $admin]);
        $this->demoSale($tenant, $store, $register, $admin, $contacts[1], 1002, [[$products['Vestido midi azul'], 'Vestido midi azul', 1, 189.9]],
            [['method' => 'credit_installments', 'amount' => 189.9, 'installments' => 2, 'tef_transaction_id' => $tx,
                'tef_acquirer_cnpj' => '01027058000191', 'tef_nsu' => '000123456', 'tef_authorization' => 'A1B2C3',
                'tef_brand' => 'Visa', 'tef_last4' => '4321', 'tef_acquirer' => 'Maquininha simulada', 'tef_simulated' => true]],
            189.9, $this->nota('nfce', '13', '3525011234567800012365001000000013150000000132'), $this->now->copy()->subHours(3));

        // Venda 3: Pix, ainda sem nota (para a tela mostrar o botão de emitir)
        $this->demoSale($tenant, $store, $register, $admin, $contacts[2], 1003, [[$products['Conjunto de linho'], 'Conjunto de linho', 1, 249.9]],
            [['method' => 'pix_manual', 'amount' => 249.9]], 249.9, null, $this->now->copy()->subHours(1));

        // Vendas dos últimos 29 dias (caixas já fechados): gráfico do Resumo, DRE e relatórios com movimento.
        // Números abaixo de 1001 para a próxima venda do caixa continuar sendo a 1004.
        $mix = [['Camisa social slim', 129.9], ['Vestido midi azul', 189.9], ['Conjunto de linho', 249.9], ['Saia plissada', 119.9], ['Blusa de tricô', 99.9], ['Calça pantalona', 159.9]];
        $methods = ['cash', 'pix_manual', 'credit_card', 'debit_card', 'pix_manual'];
        $number = 900;
        for ($day = 29; $day >= 1; $day--) {
            for ($k = 0; $k < 1 + ($day * 7) % 3; $k++) {
                $number++;
                [$name, $price] = $mix[($day + $k * 2) % count($mix)];
                if (! isset($products[$name])) {
                    continue;
                }
                $qty = 1 + ($day + $k) % 3;
                $total = round($qty * $price, 2);
                $this->demoSale($tenant, $store, null, $admin, $contacts[($day + $k) % count($contacts)], $number, [[$products[$name], $name, $qty, $price]],
                    [['method' => $methods[($day + $k) % count($methods)], 'amount' => $total]], $total, null, $this->now->copy()->subDays($day)->setTime(10 + $k * 3, 15));
            }
        }

        // Débito do dia, já conciliado com taxa e data de repasse (tela de conciliação)
        $this->row('tef_transactions', ['tenant_id' => $tenant, 'terminal_id' => $terminal, 'kind' => 'sale', 'status' => 'approved',
            'method' => 'debit', 'amount' => 119.9, 'installments' => 1, 'nsu' => '000123400', 'authorization_code' => 'Z9Y8X7',
            'brand' => 'Mastercard', 'card_last4' => '9876', 'acquirer' => 'Maquininha simulada', 'terminal_serial' => 'DEMO-0001',
            'simulated' => true, 'fee_amount' => 2.4, 'net_amount' => 117.5, 'settlement_date' => $this->now->copy()->addDay()->toDateString(),
            'idempotency_key' => 'demo-'.substr(md5('tx2'), 0, 20), 'started_at' => $this->now->copy()->subHours(6),
            'finished_at' => $this->now->copy()->subHours(6)->addSeconds(18), 'settled_at' => $this->now->copy()->subHours(5),
            'created_at' => $this->now->copy()->subHours(6), 'created_by' => $admin]);

        // Uma recusada, para a demonstração mostrar como a venda não fecha sem aprovação
        $this->row('tef_transactions', ['tenant_id' => $tenant, 'terminal_id' => $terminal, 'kind' => 'sale', 'status' => 'declined',
            'method' => 'credit', 'amount' => 99.9, 'installments' => 1, 'brand' => 'Elo', 'acquirer' => 'Maquininha simulada',
            'terminal_serial' => 'DEMO-0001', 'simulated' => true, 'message' => 'Cartão recusado pelo emissor (saldo insuficiente)',
            'idempotency_key' => 'demo-'.substr(md5('tx3'), 0, 20), 'started_at' => $this->now->copy()->subHours(2),
            'finished_at' => $this->now->copy()->subHours(2)->addSeconds(15), 'created_at' => $this->now->copy()->subHours(2), 'created_by' => $admin]);

        // Pix do caixa: QR Code com o valor da venda na forma PIX (Manual); chave de exemplo
        $this->row('pdv_settings', ['tenant_id' => $tenant, 'pix_key' => 'pix@bellamoda.exemplo', 'pix_name' => 'Bella Moda', 'pix_city' => 'Sao Paulo']);

        $this->row('fiscal_config', ['tenant_id' => $tenant, 'cnpj' => '00.000.000/0001-00', 'inscricao_estadual' => '110042490114',
            'razao_social' => 'Bella Moda Atacado LTDA', 'nome_fantasia' => 'Bella Moda', 'nfe_provider' => 'webmania',
            'webmania_classe_imposto' => 'REF000000', 'ambiente' => 'homologacao', 'serie_nfce' => 1, 'numero_nfce' => 14,
            'endereco' => json_encode(['street' => 'Avenida Principal', 'number' => '1200', 'neighborhood' => 'Centro']),
            'is_active' => false]);
    }

    /** Nota fiscal autorizada de demonstração (nenhuma chamada a provedor). */
    private function nota(string $modelo, string $numero, string $chave): array
    {
        return ['provider' => 'webmania', 'modelo' => $modelo, 'ambiente' => 'homologacao', 'status' => 'autorizado',
            'status_sefaz' => 'aprovado', 'numero' => $numero, 'serie' => '1', 'chave' => $chave,
            'mensagem' => 'Autorizado o uso da nota (demonstração)', 'atualizado_em' => $this->now->toIso8601String()];
    }

    /**
     * Venda fechada no PDV, com itens, pagamentos e nota.
     *
     * @param  list<array{0:string,1:string,2:float,3:float}>  $items
     * @param  list<array<string, mixed>>  $payments
     */
    private function demoSale(string $tenant, string $store, ?string $register, string $user, string $contact, int $number, array $items, array $payments, float $total, ?array $fiscal, $at): void
    {
        $order = $this->row('service_orders', ['tenant_id' => $tenant, 'store_id' => $store, 'cash_register_id' => $register,
            'contact_id' => $contact, 'created_by' => $user, 'assigned_to' => $user, 'title' => 'Venda '.$number,
            'order_number' => (string) $number, 'status' => 'completed', 'priority' => 'medium', 'total_value' => $total,
            'discount_value' => 0, 'payment_status' => 'paid', 'payment_method' => (string) $payments[0]['method'],
            'payment_details' => json_encode($payments, JSON_UNESCAPED_UNICODE),
            'receipt_type' => $fiscal ? (string) $fiscal['modelo'] : null,
            'fiscal_data' => $fiscal ? json_encode($fiscal, JSON_UNESCAPED_UNICODE) : null,
            'completed_at' => $at, 'created_at' => $at, 'updated_at' => $at]);
        foreach ($items as [$productId, $name, $qty, $price]) {
            $this->row('service_order_items', ['service_order_id' => $order, 'product_id' => $productId, 'description' => $name,
                'quantity' => $qty, 'unit_price' => $price, 'total' => round($qty * $price, 2), 'discount' => 0, 'created_at' => $at]);
            // Saída do estoque com o custo, como o caixa grava: o DRE tira daqui o custo dos produtos vendidos
            $product = DB::table('products')->where('id', $productId)->first(['cost_price', 'stock_quantity']);
            $this->row('stock_movements', ['tenant_id' => $tenant, 'product_id' => $productId, 'store_id' => $store, 'service_order_id' => $order,
                'type' => 'sale', 'quantity' => -$qty, 'balance_after' => $product->stock_quantity ?? 0, 'reason' => 'Venda Nº '.$number,
                'created_by' => $user, 'created_at' => $at, 'unit_cost' => $product->cost_price ?? null]);
        }
    }

    /**
     * WhatsApp oficial de demonstração: custos do mês, WhatsApp Flows com respostas e um agente de IA.
     * Nada aqui fala com a Meta: o número e os IDs são fictícios.
     *
     * @param  list<string>  $contacts
     */
    private function wabaDemo(string $tenant, array $contacts, string $queue): void
    {
        $channel = $this->row('channels', ['tenant_id' => $tenant, 'name' => 'WhatsApp oficial', 'type' => 'waba', 'status' => 'active', 'config' => json_encode(['demo' => true, 'phone_number_id' => '000000000000000', 'display_phone_number' => '+55 11 90000-0000']), 'is_default' => false, 'queue_id' => $queue]);

        $start = $this->now->copy()->startOfMonth();
        $days = max(1, (int) $start->diffInDays($this->now));
        foreach (['service' => 412, 'marketing' => 186, 'utility' => 94, 'authentication' => 27] as $category => $total) {
            for ($k = 0; $k < $total; $k++) {
                DB::table('waba_message_costs')->insert([
                    'id' => Schema::newId(),
                    'tenant_id' => $tenant,
                    'channel_id' => $channel,
                    'external_message_id' => 'wamid.demo.'.$category.'.'.$k,
                    'category' => $category,
                    'billable' => $category !== 'service' && ! ($category === 'utility' && $k % 3 === 0),
                    'pricing_type' => $category === 'service' ? 'free_customer_service' : 'regular',
                    'pricing_model' => 'PMP',
                    'created_at' => $start->copy()->addMinutes(($k * 997) % ($days * 1440)),
                ]);
            }
        }
        // Modelos aprovados, em análise e recusado para a tela de modelos do WhatsApp
        foreach ([
            ['pedido_enviado', 'UTILITY', 'APPROVED', 'Oi {{1}}! Seu pedido {{2}} saiu para entrega e chega até {{3}}.', null],
            ['lembrete_prova', 'UTILITY', 'APPROVED', 'Oi {{1}}, lembrando da sua prova de roupas amanhã às {{2}} na Bella Moda.', null],
            ['colecao_verao', 'MARKETING', 'APPROVED', 'Oi {{1}}! A coleção de verão chegou com 15% de desconto até domingo.', null],
            ['liquidacao_natal', 'MARKETING', 'PENDING', 'Oi {{1}}! A liquidação de Natal começou: até 40% de desconto.', null],
            ['codigo_acesso', 'AUTHENTICATION', 'REJECTED', 'Seu código é {{1}}.', 'Formato de autenticação fora do padrão da Meta.'],
        ] as $k => [$name, $cat, $status, $body, $reason]) {
            $this->row('waba_templates', ['tenant_id' => $tenant, 'channel_id' => $channel, 'template_id' => '10000000000000'.$k, 'template_name' => $name, 'language' => 'pt_BR', 'category' => $cat, 'status' => $status, 'components' => json_encode([['type' => 'BODY', 'text' => $body]]), 'rejected_reason' => $reason, 'last_synced_at' => $this->now]);
        }
        $this->row('waba_cost_settings', ['tenant_id' => $tenant, 'channel_id' => $channel, 'currency' => 'USD', 'monthly_budget' => 25, 'free_service_limit' => 1000, 'block_on_budget' => false]);

        $flow = $this->row('waba_flows', ['tenant_id' => $tenant, 'channel_id' => $channel, 'meta_flow_id' => '0000000000000001', 'name' => 'Agendar prova de roupa', 'categories' => json_encode(['APPOINTMENT_BOOKING']), 'status' => 'PUBLISHED', 'cta' => 'Agendar', 'body' => 'Escolha o dia e o horário da sua prova na loja.', 'synced_at' => $this->now, 'definition' => json_encode(['screens' => [
            ['title' => 'Seus dados', 'button' => 'Continuar', 'fields' => [
                ['type' => 'heading', 'text' => 'Agende sua prova'],
                ['type' => 'input', 'label' => 'Nome', 'name' => 'nome', 'required' => true, 'input_type' => 'text'],
                ['type' => 'input', 'label' => 'Telefone', 'name' => 'telefone', 'required' => true, 'input_type' => 'phone'],
            ]],
            ['title' => 'Dia e horário', 'button' => 'Agendar', 'fields' => [
                ['type' => 'date', 'label' => 'Dia', 'name' => 'dia', 'required' => true],
                ['type' => 'radio', 'label' => 'Horário', 'name' => 'horario', 'required' => true, 'options' => ['10h', '14h', '17h']],
                ['type' => 'optin', 'label' => 'Quero receber novidades da loja', 'name' => 'novidades'],
            ]],
        ]])]);
        $this->row('waba_flows', ['tenant_id' => $tenant, 'channel_id' => $channel, 'name' => 'Pesquisa de satisfação', 'categories' => json_encode(['SURVEY']), 'status' => 'DRAFT', 'cta' => 'Responder', 'body' => 'Conte como foi a sua compra.', 'definition' => json_encode(['screens' => [
            ['title' => 'Sua opinião', 'button' => 'Enviar', 'fields' => [
                ['type' => 'radio', 'label' => 'Como foi o atendimento?', 'name' => 'nota', 'required' => true, 'options' => ['Ótimo', 'Bom', 'Regular', 'Ruim']],
                ['type' => 'textarea', 'label' => 'Quer deixar um comentário?', 'name' => 'comentario'],
            ]],
        ]])]);
        foreach (array_slice($contacts, 0, 3) as $k => $contact) {
            $this->row('waba_flow_responses', ['tenant_id' => $tenant, 'flow_id' => $flow, 'channel_id' => $channel, 'contact_id' => $contact, 'flow_token' => 'demo-'.$k, 'created_at' => $this->now->copy()->subHours(3 + $k * 7), 'response' => json_encode(['nome' => ['Ana Carolina', 'Bruno', 'Camila'][$k], 'dia' => $this->now->copy()->addDays($k + 1)->format('Y-m-d'), 'horario' => ['10h', '14h', '17h'][$k], 'novidades' => $k !== 1])]);
        }

        $this->row('ai_agents', ['tenant_id' => $tenant, 'name' => 'Assistente de vendas', 'instructions' => "Você é a assistente da Bella Moda Atacado. Responda dúvidas sobre tamanhos, trocas, pedido mínimo do atacado e prazos de entrega, sempre com educação e em mensagens curtas.\nQuando o cliente quiser fechar um pedido, passe para um atendente.", 'channel_ids' => json_encode([$channel]), 'handoff_queue_id' => $queue, 'handoff_message' => 'Vou chamar uma pessoa da equipe para continuar com você.', 'handoff_keywords' => 'atendente, humano, pessoa, fechar pedido', 'max_replies' => 8, 'use_knowledge' => true, 'temperature' => 0.4, 'is_active' => true]);
    }

    private function user(string $email, string $name, string $tenant, string $role): string
    {
        $id = Schema::newId();
        DB::table('users')->insert(['id' => $id, 'name' => $name, 'email' => $email, 'email_verified_at' => $this->now, 'password' => Hash::make('demo12345'), 'is_active' => true, 'created_at' => $this->now, 'updated_at' => $this->now]);
        DB::table('profiles')->insert(['id' => $id, 'full_name' => $name, 'tenant_id' => $tenant, 'setup_completed' => true, 'created_at' => $this->now, 'updated_at' => $this->now]);
        DB::table('user_roles')->insert(['id' => Schema::newId(), 'user_id' => $id, 'tenant_id' => $tenant, 'role' => $role, 'created_at' => $this->now]);

        return $id;
    }

    /**
     * Anúncios: contas do Meta Ads e do Google Ads com 14 dias de investimento, origem nas conversas, nos contatos
     * e nos cards do CRM (alguns ganhos), e pesquisa de satisfação enviada nas conversas encerradas.
     */
    private function adsDemo(string $tenant): void
    {
        if (! DB::getSchemaBuilder()->hasTable('ad_spend')) {
            return;
        }
        $ads = [
            ['meta', 'instagram', 'Coleção de verão', 'Público feminino 25-45', 'Vestido midi azul', '120210000000001', 38.5, 4200, 96],
            ['meta', 'facebook', 'Liquidação de inverno', 'Clientes antigos', 'Combo 3 peças', '120210000000002', 22.0, 2600, 51],
            ['google', 'google', 'Pesquisa - moda atacado', 'Atacado feminino', 'Atacado a partir de R$ 500', '701230000001', 31.0, 1900, 74],
        ];
        $accounts = [
            'meta' => $this->row('ad_accounts', ['tenant_id' => $tenant, 'platform' => 'meta', 'name' => 'Bella Moda - Instagram e Facebook', 'external_id' => 'act_100200300', 'currency' => 'BRL', 'credentials' => Crypt::encryptString(json_encode(['demo' => true])), 'status' => 'active', 'synced_at' => $this->now->copy()->subHours(2)]),
            'google' => $this->row('ad_accounts', ['tenant_id' => $tenant, 'platform' => 'google', 'name' => 'Bella Moda - Google Ads', 'external_id' => '1234567890', 'currency' => 'BRL', 'credentials' => Crypt::encryptString(json_encode(['demo' => true])), 'status' => 'active', 'synced_at' => $this->now->copy()->subHours(2)]),
        ];
        foreach ($ads as $k => [$platform, , $campaign, $adset, $ad, $adId, $spend, $impressions, $clicks]) {
            for ($d = 13; $d >= 0; $d--) {
                $f = 0.75 + (($d * 7 + $k * 3) % 10) / 20;
                DB::table('ad_spend')->insert(['id' => Schema::newId(), 'tenant_id' => $tenant, 'account_id' => $accounts[$platform], 'platform' => $platform, 'date' => $this->now->copy()->subDays($d)->toDateString(),
                    'campaign_id' => 'c'.$adId, 'campaign' => $campaign, 'adset_id' => 's'.$adId, 'adset' => $adset, 'ad_id' => $adId, 'ad' => $ad,
                    'spend' => round($spend * $f, 2), 'impressions' => (int) ($impressions * $f), 'clicks' => (int) ($clicks * $f)]);
            }
        }
        $origin = function (int $i) use ($ads): array {
            [$platform, $source, $campaign, $adset, $ad, $adId] = $ads[$i % 3];

            return array_filter(['type' => $platform === 'meta' ? 'ad' : 'utm', 'platform' => $platform, 'source' => $source, 'medium' => $platform === 'google' ? 'cpc' : null,
                'campaign' => $campaign, 'adset' => $adset, 'ad' => $ad, 'ad_id' => $adId, 'at' => $this->now->copy()->subDays($i)->toIso8601String()]);
        };
        $tickets = DB::table('tickets')->where('tenant_id', $tenant)->orderBy('created_at')->get(['id', 'contact_id', 'status', 'closed_at', 'created_at']);
        foreach ($tickets as $i => $t) {
            if ($t->status === 'closed') {
                DB::table('tickets')->where('id', $t->id)->update(['csat_sent_at' => $t->closed_at ?? $t->created_at]);
            }
            if ($i % 4 === 3) {
                continue; // nem toda conversa vem de anúncio
            }
            $o = json_encode($origin($i));
            DB::table('tickets')->where('id', $t->id)->update(['origin' => $o]);
            if ($t->contact_id) {
                DB::table('contacts')->where('id', $t->contact_id)->whereNull('origin')->update(['origin' => $o]);
            }
        }
        foreach (DB::table('crm_leads')->where('tenant_id', $tenant)->whereNotNull('contact_id')->orderBy('position')->get(['id', 'contact_id']) as $l) {
            $o = DB::table('contacts')->where('id', $l->contact_id)->value('origin');
            if ($o) {
                DB::table('crm_leads')->where('id', $l->id)->update(['origin' => $o]);
            }
        }
        // Vendas fechadas que vieram de anúncio, para o retorno (ROAS) aparecer
        foreach (DB::table('crm_leads')->where('tenant_id', $tenant)->where('status', 'won')->orderByDesc('value')->limit(3)->pluck('id') as $i => $id) {
            DB::table('crm_leads')->where('id', $id)->update(['origin' => json_encode($origin($i)), 'created_at' => $this->now->copy()->subDays(4 + $i), 'closed_at' => $this->now->copy()->subDays(1 + $i)]);
        }
    }

    /**
     * Pesquisa de satisfação: um ano de atendimentos encerrados e avaliados, com notas e comentários variados,
     * para o Relatório de CSAT, o ranking e o painel de avaliações.
     */
    private function csatDemo(string $tenant): void
    {
        $agents = DB::table('tickets')->where('tenant_id', $tenant)->whereNotNull('assigned_to')->distinct()->pluck('assigned_to')->values();
        $queues = DB::table('queues')->where('tenant_id', $tenant)->pluck('id')->values();
        $channels = DB::table('channels')->where('tenant_id', $tenant)->whereIn('name', ['WhatsApp oficial', 'WhatsApp Loja', 'Instagram', 'Chat do site'])->get(['id', 'type'])->values();
        $contacts = DB::table('contacts')->where('tenant_id', $tenant)->pluck('id')->values();
        if ($agents->isEmpty() || $queues->isEmpty() || $channels->isEmpty() || $contacts->isEmpty()) {
            return;
        }
        $notes = [5, 5, 4, 5, 3, 5, 4, 5, 2, 5, 4, 5, 1, 4, 5];
        $comments = [5 => 'Atendimento excelente, resolveram tudo rapidinho.', 4 => 'Gostei, só demorou um pouco para responder.', 3 => 'Resolveu, mas precisei explicar duas vezes.', 2 => 'Esperei bastante pela resposta.', 1 => 'Não resolveram o meu problema.'];
        $n = 0;
        for ($m = 11; $m >= 0; $m--) {
            $count = 6 + (11 - $m) % 5;
            for ($k = 0; $k < $count; $k++, $n++) {
                $at = $this->now->copy()->startOfMonth()->subMonths($m)->addDays(($k * 4 + $n) % 27)->setTime(9 + $n % 8, ($n * 7) % 60);
                if ($at->greaterThan($this->now)) {
                    $at = $this->now->copy()->subHours(2 + $k * 5);
                }
                $score = $notes[$n % count($notes)];
                $channel = $channels[$n % $channels->count()];
                $ticket = $this->row('tickets', ['tenant_id' => $tenant, 'contact_id' => $contacts[$n % $contacts->count()], 'queue_id' => $queues[$n % $queues->count()],
                    'channel_id' => $channel->id, 'channel' => $channel->type, 'assigned_to' => $agents[$n % $agents->count()], 'status' => 'closed', 'priority' => 'medium',
                    'last_message' => 'Obrigado pelo atendimento!', 'created_at' => $at, 'updated_at' => $at->copy()->addMinutes(25), 'closed_at' => $at->copy()->addMinutes(25),
                    'csat_sent_at' => $at->copy()->addMinutes(25), 'evaluation_score' => $n % 6 === 5 ? null : $score]);
                if ($n % 6 === 5) {
                    continue; // pesquisa enviada e não respondida
                }
                $this->row('evaluations', ['ticket_id' => $ticket, 'contact_id' => $contacts[$n % $contacts->count()], 'agent_id' => $agents[$n % $agents->count()], 'tenant_id' => $tenant,
                    'score' => $score, 'scale' => 5, 'queue_id' => $queues[$n % $queues->count()], 'channel_id' => $channel->id,
                    'feedback' => $n % 3 === 0 || $score <= 3 ? $comments[$score] : null, 'created_at' => $at->copy()->addMinutes(30)]);
            }
        }
    }

    /**
     * Extras: sugestões de melhoria das empresas para o super admin responder.
     */
    private function extrasDemo(string $tenant): void
    {
        if (! DB::getSchemaBuilder()->hasTable('suggestions')) {
            return;
        }
        // Sem segunda empresa para a atendente aqui: os testes de ponta a ponta usam esse login com uma empresa só.
        // O tutorial Meu perfil cria o vínculo com a Loja do Centro no próprio roteiro.
        $centro = DB::table('tenants')->where('name', 'Loja do Centro')->where('is_demo', true)->value('id');
        $atendente = DB::table('users')->where('email', 'atendente@demo.omniflow')->value('id');
        $gerente = DB::table('users')->where('email', 'gerente@demo.omniflow')->value('id');
        foreach ([
            [$tenant, $gerente, 'melhoria', 'Queria filtrar o relatório de atendimentos por etiqueta.', '/advanced-analytics', 'nova', null, 2],
            [$tenant, $atendente, 'problema', 'O áudio às vezes demora para carregar no celular.', '/view-tickets', 'analise', 'Estamos vendo com a equipe técnica.', 5],
            [$centro, null, 'melhoria', 'Poder agendar o disparo em massa para toda segunda-feira.', '/broadcast', 'planejada', 'Boa ideia! Entra na próxima versão.', 9],
            [$centro, null, 'elogio', 'O PDV ficou muito rápido depois da última atualização.', '/pdv', 'feita', 'Obrigado pelo retorno!', 14],
        ] as [$t, $u, $cat, $msg, $page, $status, $reply, $days]) {
            $this->row('suggestions', ['tenant_id' => $t, 'user_id' => $u, 'category' => $cat, 'message' => $msg, 'page' => $page, 'status' => $status, 'reply' => $reply,
                'created_at' => $this->now->copy()->subDays($days), 'updated_at' => $this->now->copy()->subDays($days)]);
        }
    }

    /** Quem assina o que a demonstração cria: a gerente na empresa principal, o administrador nas outras. */
    private function author(string $tenant): ?string
    {
        return DB::table('users')->join('user_roles', 'user_roles.user_id', '=', 'users.id')->where('user_roles.tenant_id', $tenant)->where('user_roles.role', 'tenant_admin')
            ->orderByRaw("users.email = 'gerente@demo.omniflow' desc")->value('users.id');
    }

    private function row(string $table, array $values): string
    {
        $values['id'] ??= Schema::newId();
        $values['created_at'] ??= $this->now;
        if (DB::getSchemaBuilder()->hasColumn($table, 'updated_at')) {
            $values['updated_at'] ??= $this->now;
        }
        DB::table($table)->insert($values);

        return $values['id'];
    }

    private function slug(string $name): string
    {
        return strtolower(preg_replace('/[^a-z]+/i', '.', iconv('UTF-8', 'ASCII//TRANSLIT', $name)));
    }
}
