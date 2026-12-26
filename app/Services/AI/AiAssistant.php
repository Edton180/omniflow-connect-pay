<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\AI;

use Illuminate\Support\Facades\DB;
use RuntimeException;

/**
 * Assistente de IA do atendimento: sugestões ao atendente (sugerir, melhorar,
 * resumir, traduzir) e robô que responde o cliente com a base de conhecimento.
 */
class AiAssistant
{
    public function __construct(private readonly AiProviders $ai) {}

    public function settings(string $tenantId): array
    {
        $row = array_filter((array) (DB::table('chatbot_settings')->where('tenant_id', $tenantId)->first() ?? []), fn ($v) => $v !== null);

        return $row + [
            'is_active' => false, 'suggestions_enabled' => true, 'suggestions_tone' => 'professional', 'suggestions_count' => 3,
            'auto_improve_enabled' => true, 'auto_summary_enabled' => true, 'auto_translate_enabled' => false,
        ];
    }

    /**
     * Base de conhecimento para o prompt. Com $query (o que o cliente escreveu), entram também os trechos
     * dos arquivos e as linhas das tabelas que combinam; $categories limita às categorias do agente.
     */
    public function knowledge(string $tenantId, int $limit = 50, string $query = '', array $categories = []): string
    {
        $items = DB::table('ai_knowledge_base')->where('tenant_id', $tenantId)->where('is_active', true)->whereNotIn('type', ['file', 'table'])
            ->when($categories, fn ($q) => $q->whereIn('category', $categories))
            ->orderByDesc('priority')->limit($limit)->get(['type', 'title', 'question', 'answer', 'content', 'category']);
        $files = $query !== '' ? KnowledgeFiles::context($tenantId, $query, $categories) : '';
        if ($items->isEmpty() && $files === '') {
            return '';
        }
        $out = "\n\n### BASE DE CONHECIMENTO DA EMPRESA ###\n";
        foreach (['instruction' => 'INSTRUÇÕES PARA O ASSISTENTE', 'faq' => 'PERGUNTAS FREQUENTES', 'document' => 'DOCUMENTOS E POLÍTICAS', 'example' => 'EXEMPLOS DE BOAS RESPOSTAS'] as $type => $title) {
            $group = $items->where('type', $type);
            if ($group->isEmpty()) {
                continue;
            }
            $out .= "\n## {$title}:\n";
            foreach ($group as $i) {
                $out .= $type === 'faq' ? "P: {$i->question}\nR: {$i->answer}\n\n" : "### {$i->title}\n{$i->content}\n\n";
            }
        }

        return $out.$files;
    }

    private function chainFor(string $tenantId, array $settings, ?string $channel = null): array
    {
        return $this->ai->chain($tenantId, ($settings['default_model'] ?? null) ?: null, ($settings['ai_provider'] ?? null) ?: null);
    }

    /** @return array{suggestion: string, action: string} */
    public function assist(string $tenantId, string $action, array $messages, ?string $targetLanguage = null): array
    {
        $s = $this->settings($tenantId);
        $flag = ['suggest' => 'suggestions_enabled', 'improve' => 'auto_improve_enabled', 'summarize' => 'auto_summary_enabled', 'translate' => 'auto_translate_enabled'][$action] ?? null;
        if ($flag && empty($s[$flag])) {
            throw new RuntimeException('Este recurso de IA está desativado em Chatbot › Assistente.');
        }
        $tone = match ($s['suggestions_tone']) {
            'formal' => 'Use um tom formal e respeitoso, evitando gírias e expressões informais.',
            'casual' => 'Use um tom casual e amigável, sem perder o profissionalismo.',
            'technical' => 'Use um tom técnico e preciso.',
            default => 'Use um tom profissional e acolhedor, equilibrando formalidade e empatia.',
        };
        $kb = $this->knowledge($tenantId);
        $base = $kb ? "Use as informações da base de conhecimento abaixo para responder de forma alinhada com a empresa:\n{$kb}\n\n" : '';
        $count = max(1, min(5, (int) $s['suggestions_count']));
        $conversation = collect($messages)->take(-30)->map(fn ($m) => (($m['is_from_contact'] ?? $m['role'] ?? '') === true || ($m['role'] ?? '') === 'user' ? 'Cliente' : 'Atendente').': '.($m['content'] ?? ''))->implode("\n");
        $last = (string) (collect($messages)->last()['content'] ?? '');

        if ($action === 'variations') {
            // Fluxos: 5 jeitos de dizer a mesma mensagem, sorteados no envio para não parecer robô
            $res = $this->ai->withFallback($this->chainFor($tenantId, $s), "{$base}Você escreve mensagens de WhatsApp para uma empresa. {$tone} Mantenha o sentido, as variáveis entre chaves (como {name}) e o tamanho parecido.",
                "Escreva 5 variações desta mensagem, uma por linha, sem numerar e sem aspas:\n\n{$last}", 800, 0.9);
            $lines = collect(preg_split('/\R+/', trim($res['text'])))->map(fn ($l) => trim(preg_replace('/^\s*(\d+[.)-]|[-*•])\s*/u', '', $l), " \t\"'"))->filter()->unique()->take(5)->values()->all();

            return ['variations' => $lines, 'action' => $action, 'provider' => $res['provider'], 'model' => $res['model']];
        }

        [$system, $user] = match ($action) {
            'improve' => ["{$base}Você é um assistente de redação. {$tone} Melhore o texto mantendo o significado. Responda só com o texto melhorado.", "Melhore este texto:\n\n{$last}"],
            'summarize' => ["{$base}Você resume conversas de atendimento de forma clara e objetiva, em português.", "Resuma esta conversa:\n\n{$conversation}"],
            'translate' => ['Você é um tradutor profissional. Traduza mantendo o tom e o significado. Responda só com a tradução.', 'Traduza para '.($targetLanguage ?: 'o português').":\n\n{$last}"],
            default => ["{$base}Você é um assistente de atendimento ao cliente. {$tone}", "Conversa:\n\n{$conversation}\n\nSugira {$count} respostas diretas e úteis para o atendente enviar agora. Retorne apenas as sugestões numeradas."],
        };
        $res = $this->ai->withFallback($this->chainFor($tenantId, $s), $system, $user, 600, 0.7);

        return ['suggestion' => trim($res['text']), 'action' => $action, 'provider' => $res['provider'], 'model' => $res['model']];
    }

    /**
     * Robô de atendimento: responde o cliente ou pede transferência.
     *
     * @return array{shouldRespond: bool, response: ?string, transferToAgent: bool, intent: ?string, confidence: float}
     */
    public function chatbot(string $tenantId, string $message, ?string $channel = null, ?string $ticketId = null): array
    {
        $none = ['shouldRespond' => false, 'response' => null, 'transferToAgent' => false, 'intent' => null, 'confidence' => 0.0];
        if ($ticketId && DB::table('ticket_ai_sessions')->where('ticket_id', $ticketId)->where('is_ai_active', false)->exists()) {
            return $none + ['reason' => 'human_takeover'];
        }
        $s = $this->settings($tenantId);
        if (empty($s['is_active'])) {
            return ['transferToAgent' => true, 'reason' => 'disabled'] + $none;
        }
        $enabled = json_decode((string) ($s['enabled_channels'] ?? '[]'), true) ?: [];
        if ($channel && $enabled && ! in_array($channel, $enabled, true)) {
            return ['transferToAgent' => true, 'reason' => 'channel_disabled'] + $none;
        }
        $intents = DB::table('chatbot_intents')->where('tenant_id', $tenantId)->where('is_active', true)->get();
        $kb = $this->knowledge($tenantId, 20, $message);
        $personality = $s['personality_prompt'] ?? '';
        $intentList = $intents->map(fn ($i) => ['name' => $i->name, 'examples' => json_decode((string) $i->examples, true) ?: [], 'description' => mb_substr((string) $i->response, 0, 100)])->values();

        $system = trim($personality)."\nVocê é um assistente virtual de atendimento ao cliente, em português do Brasil.\n"
            ."Classifique a mensagem numa das intenções e, se a base de conhecimento tiver a resposta, responda diretamente.\n{$kb}\n"
            .'Intenções: '.json_encode($intentList, JSON_UNESCAPED_UNICODE)."\n"
            .'Responda SEMPRE só com JSON: {"intent": "nome ou null", "confidence": 0.0 a 1.0, "direct_answer": "resposta ou null"}';
        try {
            $res = $this->ai->withFallback($this->chainFor($tenantId, $s, $channel), $system, "Mensagem do cliente: \"{$message}\"",
                (int) ($s['max_tokens'] ?? 800), (float) ($s['temperature'] ?? 0.4));
        } catch (RuntimeException $e) {
            return ['shouldRespond' => (bool) ($s['fallback_message'] ?? null), 'response' => $s['fallback_message'] ?? null, 'transferToAgent' => true, 'intent' => null, 'confidence' => 0.0, 'error' => $e->getMessage()];
        }
        $parsed = preg_match('/\{.*\}/s', $res['text'], $m) ? (json_decode($m[0], true) ?: []) : [];
        $confidence = (float) ($parsed['confidence'] ?? 0);
        $intentName = $parsed['intent'] ?? null;
        if (! empty($parsed['direct_answer']) && $confidence >= 0.7) {
            return ['shouldRespond' => true, 'response' => $parsed['direct_answer'], 'transferToAgent' => false, 'intent' => $intentName ?: 'knowledge_base', 'confidence' => $confidence];
        }
        $threshold = (float) ($s['default_confidence_threshold'] ?? 0.7);
        if ($intentName && $confidence >= $threshold && ($intent = $intents->firstWhere('name', $intentName))) {
            $transfer = $intent->action === 'transfer';

            return ['shouldRespond' => true, 'response' => $transfer ? ($s['transfer_message'] ?? null) : $intent->response, 'transferToAgent' => $transfer, 'intent' => $intent->name, 'confidence' => $confidence];
        }

        return ['shouldRespond' => (bool) ($s['fallback_message'] ?? null), 'response' => $s['fallback_message'] ?? null, 'transferToAgent' => true, 'intent' => $intentName, 'confidence' => $confidence];
    }
}
