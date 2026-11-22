<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace Database\Seeders;

use App\Data\Schema;
use App\Support\SuperAdmin;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use RuntimeException;

/**
 * Dados de demonstração usados SÓ para as capturas de tela da documentação
 * (docs/ferramentas/capturar-telas.cjs). Nunca rode numa instalação de verdade.
 *
 *   php artisan migrate:fresh --seed && php artisan db:seed --class=DemoSeeder
 *
 * Acesso: admin@demo.omniflow (super admin) e atendente@demo.omniflow, senha demo12345.
 */
class DemoSeeder extends Seeder
{
    private Carbon $now;

    public function run(): void
    {
        if (app()->isProduction() && ! env('OMNIFLOW_DEMO')) {
            throw new RuntimeException('O DemoSeeder é só para demonstração. Use OMNIFLOW_DEMO=1 num banco separado.');
        }
        $this->now = now();

        $admin = SuperAdmin::create('admin@demo.omniflow', 'demo12345', 'Kaik Braz');
        $tenant = DB::table('tenants')->where('slug', 'master-admin')->value('id');
        DB::table('tenants')->where('id', $tenant)->update(['name' => 'Bella Moda Atacado', 'primary_color' => '#7c3aed', 'cnpj_cpf' => '00.000.000/0001-00', 'city' => 'São Paulo', 'state' => 'SP']);

        $agents = [$admin];
        foreach ([['atendente@demo.omniflow', 'Mariana Alves'], ['lucas@demo.omniflow', 'Lucas Ferreira'], ['patricia@demo.omniflow', 'Patrícia Gomes']] as [$email, $name]) {
            $agents[] = $this->user($email, $name, $tenant, 'agent');
        }

        foreach ([['Loja do Centro', 'Ativa'], ['Pet Feliz', 'Ativa'], ['Clínica Sorriso', 'Teste']] as $i => [$name]) {
            $this->row('tenants', ['name' => $name, 'slug' => 'demo-'.$i, 'is_active' => true, 'subscription_status' => $i === 2 ? 'trial' : 'active', 'max_users' => 10, 'expiry_date' => $this->now->copy()->addDays(20 + $i * 10)]);
        }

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

        foreach ([['/preco', 'Nossa tabela de preços atualizada está no link: (envie o catálogo)'], ['/pix', 'Pode pagar no Pix com a chave CNPJ. Assim que cair, envio a confirmação.'], ['/obrigado', 'Obrigado pelo contato, {{nome}}! Qualquer dúvida, é só chamar.']] as [$s, $m]) {
            $this->row('quick_replies', ['tenant_id' => $tenant, 'shortcut' => $s, 'message' => $m]);
        }

        $columns = [];
        foreach ([['Novo lead', '#3b82f6'], ['Em negociação', '#f59e0b'], ['Proposta enviada', '#8b5cf6'], ['Fechado', '#22c55e']] as $p => [$name, $color]) {
            $columns[] = $this->row('crm_columns', ['tenant_id' => $tenant, 'name' => $name, 'color' => $color, 'position' => $p]);
            $stage = $this->row('sales_funnel_stages', ['tenant_id' => $tenant, 'name' => $name, 'color' => $color, 'position' => $p, 'is_active' => true]);
            foreach (array_slice($contacts, $p * 2, 2) as $k => $c) {
                $this->row('sales_opportunities', ['tenant_id' => $tenant, 'stage_id' => $stage, 'contact_id' => $c, 'assigned_to' => $agents[$k], 'title' => 'Pedido atacado '.($p * 2 + $k + 1), 'value' => 800 + $p * 650 + $k * 320, 'probability' => 20 + $p * 25, 'status' => 'open']);
            }
        }
        foreach ($contacts as $i => $c) {
            if ($i > 7) {
                break;
            }
            $this->row('crm_leads', ['tenant_id' => $tenant, 'column_id' => $columns[$i % 4], 'contact_id' => $c, 'name' => $people[$i], 'phone' => null, 'email' => $this->slug($people[$i]).'@exemplo.com.br', 'position' => $i, 'value' => 450 + $i * 210, 'notes' => 'Interesse na coleção de verão']);
        }

        foreach ([['Vestido midi azul', 'Vestidos', 189.9, 34], ['Conjunto de linho', 'Conjuntos', 249.9, 12], ['Camisa social slim', 'Camisas', 129.9, 58], ['Calça pantalona', 'Calças', 159.9, 4], ['Blusa de tricô', 'Blusas', 99.9, 21], ['Saia plissada', 'Saias', 119.9, 17]] as $i => [$name, $cat, $price, $stock]) {
            $this->row('products', ['tenant_id' => $tenant, 'name' => $name, 'category' => $cat, 'unit_price' => $price, 'cost_price' => round($price * 0.45, 2), 'stock_quantity' => $stock, 'stock_min' => 5, 'sku' => 'BM-'.(1001 + $i), 'is_active' => true, 'product_type' => 'product']);
        }

        foreach ([[0, 2, 'Prova do vestido de festa'], [1, 26, 'Reunião com fornecedor'], [2, 50, 'Entrega de pedido atacado']] as [$k, $hours, $title]) {
            $start = $this->now->copy()->startOfHour()->addHours($hours);
            $this->row('appointments', ['tenant_id' => $tenant, 'contact_id' => $contacts[$k], 'user_id' => $agents[$k], 'title' => $title, 'start_time' => $start, 'end_time' => $start->copy()->addHour(), 'location' => 'Loja', 'status' => 'scheduled']);
        }

        $campaign = $this->row('broadcast_campaigns', ['tenant_id' => $tenant, 'channel_id' => $channels['evolution_go'], 'name' => 'Coleção de verão', 'message' => 'Oi {{primeiro_nome}}! A coleção de verão chegou com 15% de desconto até domingo.', 'status' => 'completed', 'interval_seconds' => 5, 'total_contacts' => 12, 'sent_count' => 11, 'failed_count' => 1, 'started_at' => $this->now->copy()->subDay(), 'completed_at' => $this->now->copy()->subDay()->addMinutes(2), 'created_by' => $admin]);
        foreach ($contacts as $i => $c) {
            $this->row('broadcast_recipients', ['campaign_id' => $campaign, 'contact_id' => $c, 'status' => $i === 5 ? 'failed' : 'sent', 'sent_at' => $this->now->copy()->subDay()]);
        }
        $this->row('broadcast_campaigns', ['tenant_id' => $tenant, 'channel_id' => $channels['evolution_go'], 'name' => 'Aviso de feriado', 'message' => 'Olá {{nome}}, na próxima segunda a loja abre às 12h.', 'status' => 'scheduled', 'interval_seconds' => 10, 'total_contacts' => 12, 'scheduled_at' => $this->now->copy()->addDays(2)->setTime(9, 0), 'created_by' => $admin]);

        $this->wabaDemo($tenant, $contacts, $queues['Vendas']);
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
