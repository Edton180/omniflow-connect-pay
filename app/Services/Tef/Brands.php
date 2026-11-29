<?php

declare(strict_types=1);

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Services\Tef;

/**
 * Catálogo das marcas de maquininha e de como cada uma pode ser integrada.
 *
 * Existem três caminhos possíveis, e cada marca aceita os que a API pública dela
 * permite. O caminho não é escolha nossa: é o que a adquirente publica.
 *
 * - nuvem: o sistema manda a cobrança pela internet e a maquininha do lojista
 *   acende sozinha. Só vale para quem publica API de terminal remoto.
 * - smartpos: o PDV roda na própria maquininha Android e chama o aplicativo de
 *   pagamento dela por deeplink, recebendo o resultado de volta.
 * - agente: pinpad ligado ao computador do caixa, com servidor TEF
 *   (SiTef, PayGo, Stone TEF) atendido pelo agente OmniFlow TEF.
 *
 * Onde a API pública da marca não permite algo, está escrito aqui e em
 * docs/pdv/tef.md. O sistema nunca finge que faz.
 */
final class Brands
{
    public const PATHS = [
        'nuvem' => [
            'name' => 'Maquininha na nuvem',
            'short' => 'nuvem',
            'note' => 'A cobrança sai do sistema e acende na maquininha pela internet. O caixa não precisa de nada instalado.',
        ],
        'smartpos' => [
            'name' => 'PDV na própria maquininha (smart POS)',
            'short' => 'smart POS',
            'note' => 'O PDV abre na tela da maquininha Android e chama o aplicativo de pagamento dela. Exige a maquininha com navegador ou aplicativo do lojista.',
        ],
        'agente' => [
            'name' => 'Pinpad com servidor TEF (agente local)',
            'short' => 'agente local',
            'note' => 'Pinpad ligado ao computador do caixa. Exige o agente OmniFlow TEF instalado nesse computador.',
        ],
    ];

    /**
     * As marcas pedidas, com o caminho que cada uma aceita.
     *
     * - paths: caminhos possíveis, o primeiro é o recomendado.
     * - limits: o que a API pública da marca não permite. Vai para a tela.
     * - docs: onde a adquirente documenta a integração.
     */
    public const BRANDS = [
        'stone' => [
            'name' => 'Stone',
            'paths' => ['smartpos', 'agente'],
            'note' => 'Líder no varejo físico. O PDV roda na maquininha Stone, ou o pinpad entra pelo Stone TEF no computador do caixa.',
            'limits' => 'A Stone não publica API para mandar cobrança de fora para a maquininha do lojista. Os caminhos públicos são o aplicativo na própria maquininha e o TEF com pinpad.',
            'docs' => 'https://sdkandroid.stone.com.br/',
        ],
        'ton' => [
            'name' => 'Ton',
            'paths' => ['smartpos', 'agente'],
            'note' => 'Marca da Stone para o pequeno lojista. Mesma integração da Stone.',
            'limits' => 'Sem API pública de cobrança remota, como a Stone.',
            'docs' => 'https://sdkandroid.stone.com.br/',
        ],
        'pagbank' => [
            'name' => 'PagBank (PagSeguro)',
            'paths' => ['smartpos', 'agente'],
            'note' => 'Moderninha e PlugPag. O PDV chama o aplicativo na própria maquininha, ou o pinpad entra pelo TEF PagBank.',
            'limits' => 'A API pública do PagBank (pedidos em /orders) é de venda on-line, cartão não presente. Ela não manda cobrança para a maquininha do lojista: a documentação do mundo físico oferece SmartPOS, PlugPag e TEF, todos no próprio aparelho ou no computador do caixa.',
            'docs' => 'https://developer.pagbank.com.br/docs/introducao-mundo-fisico-pagbank',
        ],
        'cielo' => [
            'name' => 'Cielo (LIO e Smart)',
            'paths' => ['smartpos', 'agente'],
            'note' => 'A Cielo recomenda o deeplink na própria maquininha. O pinpad entra pelo SiTef.',
            'limits' => 'A API remota da Cielo (Order Manager) cria e consulta pedido, mas não escolhe para qual maquininha mandar, não estorna e não tem webhook: o cancelamento é feito na própria maquininha, pelo valor total. Por isso o caminho de verdade é o deeplink na maquininha. O SDK Android antigo foi descontinuado pela Cielo.',
            'docs' => 'https://docs.cielo.com.br/cielo-smart/docs/conheca-a-cielo-smart',
        ],
        'rede' => [
            'name' => 'Rede',
            'paths' => ['smartpos', 'agente'],
            'note' => 'Maquininhas Rede e Pop. Aplicativo na maquininha ou pinpad pelo servidor TEF.',
            'limits' => 'A Rede não publica API para acender a maquininha do lojista de fora. O e-Rede público é de venda on-line.',
            'docs' => 'https://developer.userede.com.br/',
        ],
        'getnet' => [
            'name' => 'Getnet',
            'paths' => ['smartpos', 'agente'],
            'note' => 'Maquininhas Getnet Android e pinpad pelo servidor TEF.',
            'limits' => 'A API pública da Getnet é de venda on-line. Para a maquininha, os caminhos são o aplicativo no aparelho e o TEF.',
            'docs' => 'https://developers.getnet.com.br/',
        ],
        'mercadopago' => [
            'name' => 'Mercado Pago Point',
            'paths' => ['nuvem', 'smartpos'],
            'note' => 'Única das grandes com cobrança remota de verdade: o sistema cria o pedido e a Point do lojista acende sozinha.',
            'limits' => 'O estorno vale por 90 dias. Cancelar depois que o pedido chegou à maquininha exige a maquininha livre.',
            'docs' => 'https://www.mercadopago.com.br/developers/pt/docs/mp-point/landing',
        ],
        'infinitepay' => [
            'name' => 'InfinitePay',
            'paths' => ['smartpos'],
            'note' => 'Maquininha InfinitePay com o PDV na própria tela.',
            'limits' => 'Sem API pública de cobrança remota. O caminho é o aplicativo na própria maquininha.',
            'docs' => 'https://docs.infinitepay.io/',
        ],
        'sumup' => [
            'name' => 'SumUp',
            'paths' => ['nuvem', 'smartpos'],
            'note' => 'A SumUp publica a Cloud API: o sistema inicia a cobrança e o leitor Solo ou o terminal Go do lojista pedem o cartão.',
            'limits' => 'A conta precisa estar no Brasil para crédito, débito e parcelado. O token de comerciante vence em 15 minutos, então o sistema o renova sozinho.',
            'docs' => 'https://developer.sumup.com/terminal-payments/cloud-api/',
        ],
        'bin' => [
            'name' => 'Bin (Fiserv)',
            'paths' => ['agente'],
            'note' => 'Atendida pelo SiTef, o servidor TEF mais usado no varejo brasileiro.',
            'limits' => 'Sem API pública de cobrança remota. O caminho é o pinpad com servidor TEF.',
            'docs' => 'https://www.softwareexpress.com.br/',
        ],
        'safrapay' => [
            'name' => 'SafraPay',
            'paths' => ['smartpos', 'agente'],
            'note' => 'Maquininha Android do Banco Safra e pinpad pelo servidor TEF.',
            'limits' => 'Sem API pública de cobrança remota.',
            'docs' => 'https://www.safrapay.com.br/',
        ],
        'azulzinha' => [
            'name' => 'Azulzinha (Caixa)',
            'paths' => ['agente', 'smartpos'],
            'note' => 'Maquininha da Caixa, atendida pelo servidor TEF da adquirente.',
            'limits' => 'A Caixa não publica API de integração para a Azulzinha. O caminho é o pinpad com servidor TEF homologado pela adquirente.',
            'docs' => 'https://www.caixa.gov.br/',
        ],
        'sicredi' => [
            'name' => 'Sicredi',
            'paths' => ['agente', 'smartpos'],
            'note' => 'Maquininha do Sicredi pelo servidor TEF.',
            'limits' => 'Sem API pública de cobrança remota. O credenciamento do TEF é pedido à cooperativa.',
            'docs' => 'https://www.sicredi.com.br/',
        ],
        'sipag' => [
            'name' => 'Sipag (Sicoob)',
            'paths' => ['agente', 'smartpos'],
            'note' => 'Maquininha do Sicoob pelo servidor TEF.',
            'limits' => 'Sem API pública de cobrança remota. O credenciamento do TEF é pedido à cooperativa.',
            'docs' => 'https://www.sipag.com.br/',
        ],
        'vero' => [
            'name' => 'Vero (Banrisul)',
            'paths' => ['agente', 'smartpos'],
            'note' => 'Forte no Sul. Maquininha e pinpad pelo servidor TEF.',
            'limits' => 'Sem API pública de cobrança remota.',
            'docs' => 'https://www.vero.com.br/',
        ],
    ];

    /** Nome da marca, para mensagens e comprovante. */
    public static function name(string $brand): string
    {
        return self::BRANDS[$brand]['name'] ?? ucfirst($brand);
    }

    /** Quebra o provedor gravado no banco ("stone.smartpos") em marca e caminho. */
    public static function split(string $provider): array
    {
        if ($provider === 'simulado') {
            return ['simulado', 'simulado'];
        }
        $parts = explode('.', $provider, 2);

        return [$parts[0], $parts[1] ?? ''];
    }

    public static function exists(string $provider): bool
    {
        if ($provider === 'simulado') {
            return true;
        }
        [$brand, $path] = self::split($provider);

        return isset(self::BRANDS[$brand]) && in_array($path, self::BRANDS[$brand]['paths'], true);
    }

    /** Todos os provedores possíveis, marca por caminho. */
    public static function all(): array
    {
        $out = ['simulado'];
        foreach (self::BRANDS as $brand => $meta) {
            foreach ($meta['paths'] as $path) {
                $out[] = $brand.'.'.$path;
            }
        }

        return $out;
    }
}
