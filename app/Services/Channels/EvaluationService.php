<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Channels;

use App\Data\Store;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Pesquisa de satisfação (CSAT): envia a pergunta pelo canal do ticket (botões ou lista onde o
 * canal permite, texto numerado nos outros) e registra a nota quando o cliente responde. Cada
 * canal ou equipe pode ter a própria pesquisa; sem uma, vale a configuração geral da empresa.
 */
class EvaluationService
{
    public const MAX_SURVEYS = 20;

    /** Opções de cada estilo, da pior para a melhor nota (o número da opção é a nota). */
    public const STYLES = [
        'humor' => [1 => 'Ruim 😞', 2 => 'Regular 😐', 3 => 'Ótimo 😄'],
        'emoji' => [1 => '😡 Péssimo', 2 => '😕 Ruim', 3 => '😐 Regular', 4 => '🙂 Bom', 5 => '😍 Excelente'],
        'stars' => [1 => '⭐', 2 => '⭐⭐', 3 => '⭐⭐⭐', 4 => '⭐⭐⭐⭐', 5 => '⭐⭐⭐⭐⭐'],
        'nps' => [],
    ];

    private const NO_COMMENT = ['não', 'nao', 'n', 'no', 'pular', 'sem comentário', 'sem comentario', 'nada'];

    public function settings(string $tenantId): ?array
    {
        $s = Store::system()->first('evaluation_settings', ['tenant_id' => $tenantId]);

        return $s && ! empty($s['enabled']) ? $s : null;
    }

    public static function scaleOf(string $style): int
    {
        return match ($style) {
            'humor' => 3,
            'nps' => 10,
            default => 5,
        };
    }

    /** Estilo da configuração geral; quem configurou antes só tinha a escala (3, 5 ou 10). */
    public static function styleOf(array $settings): string
    {
        $style = (string) ($settings['style'] ?? '');
        if (isset(self::STYLES[$style])) {
            return $style;
        }

        return match ((int) ($settings['rating_scale'] ?? 5)) {
            3 => 'humor',
            10 => 'nps',
            default => 'stars',
        };
    }

    /** Satisfeito: nota máxima nas carinhas, 4 ou 5 em cinco, 9 ou 10 de 0 a 10. */
    public static function satisfied(int $score, ?int $scale): bool
    {
        return match ((int) ($scale ?: 5)) {
            3 => $score === 3,
            10 => $score >= 9,
            default => $score >= 4,
        };
    }

    /** Nota levada à faixa de 1 a 5 (gravada no ticket, que não guarda a escala). */
    public static function toFive(int $score, ?int $scale): int
    {
        return match ((int) ($scale ?: 5)) {
            3 => [1 => 1, 2 => 3, 3 => 5][$score] ?? 1,
            10 => max(1, min(5, (int) round($score / 2))),
            default => $score,
        };
    }

    /**
     * Pesquisa que vale para o ticket: a ativa mais específica para o canal e a equipe dele
     * (canal e equipe marcados > só um > nenhum), senão a configuração geral.
     *
     * @return array{survey_id: ?string, style: string, message: string, thanks: ?string, ask_comment: bool}|null
     */
    public function surveyFor(array $ticket): ?array
    {
        $general = $this->settings($ticket['tenant_id']);
        if (! $general) {
            return null;
        }
        $best = null;
        $bestRank = -1;
        foreach (Store::system()->all('csat_surveys', ['tenant_id' => $ticket['tenant_id'], 'active' => true], ['created_at' => 'asc']) as $s) {
            $channels = array_values(array_filter((array) ($s['channel_ids'] ?? [])));
            $queues = array_values(array_filter((array) ($s['queue_ids'] ?? [])));
            if (($channels && ! in_array($ticket['channel_id'] ?? null, $channels, true)) || ($queues && ! in_array($ticket['queue_id'] ?? null, $queues, true))) {
                continue;
            }
            $rank = ($channels ? 1 : 0) + ($queues ? 1 : 0);
            if ($rank > $bestRank) {
                [$best, $bestRank] = [$s, $rank];
            }
        }
        if ($best) {
            return [
                'survey_id' => $best['id'],
                'style' => isset(self::STYLES[$best['style'] ?? '']) ? $best['style'] : 'stars',
                'message' => trim((string) ($best['message'] ?? '')) ?: trim((string) ($general['message_template'] ?? '')),
                'thanks' => ($best['thank_you_message'] ?? null) ?: ($general['thank_you_message'] ?? null),
                'ask_comment' => ! empty($best['ask_comment']),
            ];
        }

        return [
            'survey_id' => null,
            'style' => self::styleOf($general),
            'message' => trim((string) ($general['message_template'] ?? '')),
            'thanks' => $general['thank_you_message'] ?? null,
            'ask_comment' => ! empty($general['ask_comment']),
        ];
    }

    /** Envio automático ao encerrar: "Somente com interação" exige atendente que tenha respondido. */
    public function shouldAutoSend(array $ticket): bool
    {
        $s = $this->settings($ticket['tenant_id']);
        if (! $s || empty($s['auto_send_on_close'])) {
            return false;
        }
        if (($s['send_rule'] ?? 'always') !== 'interaction') {
            return true;
        }

        return ! empty($ticket['assigned_to']) && DB::table('messages')->where('ticket_id', $ticket['id'])
            ->where('is_from_contact', false)->whereNotNull('sender_id')->where(fn ($q) => $q->whereNull('is_private')->orWhere('is_private', false))
            ->exists();
    }

    /** Grava a pergunta na conversa (o servidor envia pelo canal) e aguarda a nota. */
    public function send(array $ticket): bool
    {
        $survey = $this->surveyFor($ticket);
        if (! $survey || empty($ticket['contact_id'])) {
            return false;
        }
        $style = $survey['style'];
        $scale = self::scaleOf($style);
        $options = self::STYLES[$style];
        $text = $survey['message'] ?: 'Como você avalia o nosso atendimento?';
        $db = Store::system();
        $message = ['ticket_id' => $ticket['id'], 'contact_id' => $ticket['contact_id'], 'is_from_contact' => false, 'status' => 'sending'];
        if ($style === 'nps') {
            $db->insert('messages', $message + ['content' => $text."\n\nResponda com um número de 0 (nada provável) a 10 (muito provável)."]);
        } else {
            $ids = array_map(fn ($n) => 'csat:'.$n, array_keys($options));
            $rich = count($options) <= 3
                ? ['type' => 'buttons', 'message' => $text, 'buttons' => array_map(fn ($id, $t) => ['id' => $id, 'title' => $t], $ids, array_values($options))]
                : ['type' => 'list', 'message' => $text, 'listButtonText' => 'Avaliar', 'listSections' => [['title' => 'Sua nota', 'rows' => array_map(fn ($id, $t) => ['id' => $id, 'title' => $t], $ids, array_values($options))]]];
            $db->insert('messages', $message + ['content' => $text, 'payload' => ['rich' => $rich]]);
        }
        $db->mergeJson('contacts', $ticket['contact_id'], 'metadata', [
            'awaiting_evaluation' => [
                'ticket_id' => $ticket['id'], 'scale' => $scale, 'style' => $style, 'survey_id' => $survey['survey_id'],
                'ask_comment' => $survey['ask_comment'], 'thanks' => $survey['thanks'],
                'agent_id' => $ticket['assigned_to'] ?? null, 'at' => now()->toIso8601String(),
            ],
        ]);
        $db->update('tickets', $ticket['id'], ['csat_sent_at' => now()]);

        return true;
    }

    /** Nota pela resposta: número ("4", "4 muito bom") ou o texto do botão/lista escolhido. */
    public static function parseScore(string $text, string $style, int $scale): ?array
    {
        $clean = trim($text);
        foreach (self::STYLES[$style] ?? [] as $score => $title) {
            if (mb_strtolower($clean) === mb_strtolower($title)) {
                return [$score, null];
            }
        }
        if (! preg_match('/^\s*(\d{1,2})\b(.*)$/su', $clean, $m)) {
            return null;
        }
        $score = (int) $m[1];
        if ($score > $scale || ($scale !== 10 && $score < 1)) {
            return null;
        }

        return [$score, trim($m[2]) ?: null];
    }

    /**
     * Se o contato está respondendo a uma pesquisa (até 48 h) com uma nota válida, registra e
     * agradece (ou pede o comentário). Devolve true quando a mensagem era a nota ou o comentário.
     */
    public function capture(array $contact, string $text, ChannelManager $channels): bool
    {
        $pending = $contact['metadata']['awaiting_evaluation'] ?? null;
        if (! is_array($pending) || empty($pending['ticket_id'])) {
            return false;
        }
        $db = Store::system();
        $commenting = ($pending['stage'] ?? null) === 'comment';
        if (now()->diffInHours(Carbon::parse($pending['at'] ?? now()), true) > ($commenting ? 1 : 48)) {
            $db->mergeJson('contacts', $contact['id'], 'metadata', ['awaiting_evaluation' => null]);

            return false;
        }
        $ticket = $db->find('tickets', $pending['ticket_id']);
        if (! $ticket) {
            return false;
        }
        if ($commenting) {
            return $this->captureComment($contact, $ticket, $pending, $text, $channels);
        }
        $scale = (int) ($pending['scale'] ?? 5);
        $style = (string) ($pending['style'] ?? ($scale === 3 ? 'humor' : ($scale === 10 ? 'nps' : 'stars')));
        $parsed = self::parseScore($text, $style, $scale);
        if ($parsed === null) {
            return false;
        }
        [$score, $feedback] = $parsed;
        $evaluation = $db->insert('evaluations', [
            'ticket_id' => $ticket['id'],
            'contact_id' => $contact['id'],
            'agent_id' => $pending['agent_id'] ?? $ticket['assigned_to'] ?? null,
            'tenant_id' => $ticket['tenant_id'],
            'score' => $score,
            'scale' => $scale,
            'survey_id' => $pending['survey_id'] ?? null,
            'queue_id' => $ticket['queue_id'] ?? null,
            'channel_id' => $ticket['channel_id'] ?? null,
            'feedback' => $feedback,
        ]);
        $db->update('tickets', $ticket['id'], ['evaluation_score' => self::toFive($score, $scale), 'evaluation_feedback' => $feedback, 'evaluated_at' => now()]);
        $db->insert('messages', ['ticket_id' => $ticket['id'], 'contact_id' => $contact['id'], 'content' => $text, 'is_from_contact' => true, 'status' => 'received']);
        if (! empty($pending['ask_comment']) && $feedback === null) {
            $db->mergeJson('contacts', $contact['id'], 'metadata', ['awaiting_evaluation' => $pending + [
                'stage' => 'comment', 'evaluation_id' => $evaluation['id'], 'at' => now()->toIso8601String(),
            ]]);
            $channels->reply($ticket, 'Quer deixar um comentário sobre o atendimento? Escreva aqui, ou responda "não".');

            return true;
        }
        $db->mergeJson('contacts', $contact['id'], 'metadata', ['awaiting_evaluation' => null]);
        $channels->reply($ticket, $this->thanks($ticket, $pending));

        return true;
    }

    private function captureComment(array $contact, array $ticket, array $pending, string $text, ChannelManager $channels): bool
    {
        $db = Store::system();
        $comment = trim($text);
        if ($comment !== '' && ! in_array(mb_strtolower(rtrim($comment, '.!')), self::NO_COMMENT, true) && ! empty($pending['evaluation_id'])) {
            $db->update('evaluations', $pending['evaluation_id'], ['feedback' => mb_substr($comment, 0, 2000)]);
            $db->update('tickets', $ticket['id'], ['evaluation_feedback' => mb_substr($comment, 0, 2000)]);
        }
        $db->mergeJson('contacts', $contact['id'], 'metadata', ['awaiting_evaluation' => null]);
        $db->insert('messages', ['ticket_id' => $ticket['id'], 'contact_id' => $contact['id'], 'content' => $text, 'is_from_contact' => true, 'status' => 'received']);
        $channels->reply($ticket, $this->thanks($ticket, $pending));

        return true;
    }

    private function thanks(array $ticket, array $pending): string
    {
        $thanks = $pending['thanks'] ?? ($this->settings($ticket['tenant_id'])['thank_you_message'] ?? null);

        return $thanks ?: 'Obrigado pela sua avaliação! 🙏';
    }
}
