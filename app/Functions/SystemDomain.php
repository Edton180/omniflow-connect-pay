<?php

/*
 * OmniFlow - Propriedade de Edton Braz - Todos os direitos reservados.
 */

namespace App\Functions;

use App\Data\Viewer;
use App\Services\System\DomainService;
use Illuminate\Http\Request;
use InvalidArgumentException;

/**
 * system-domain (Super Admin › Domínios e SSL)
 *  {action: get}                       domínios atuais, modo e situação
 *  {action: check, domain}             DNS e certificado de um domínio
 *  {action: save, system_domain, evolution_domain, acme_email}
 *  {action: certificates}              validade dos certificados e situação da renovação
 *  {action: renew}                     pede ao servidor a renovação agora
 */
class SystemDomain extends ServerFunction
{
    public function __construct(private readonly DomainService $domains) {}

    public function handle(Request $request, Viewer $viewer): array
    {
        $this->requireSuperAdmin($viewer);
        try {
            return match ((string) $request->input('action', 'get')) {
                'check' => $this->check((string) $request->input('domain', '')),
                'certificates' => $this->certificates(),
                'renew' => ['success' => true] + $this->domains->requestRenewal(false, $viewer->id),
                'save' => ['success' => true] + $this->domains->request(
                    (string) $request->input('system_domain', ''),
                    (string) $request->input('evolution_domain', ''),
                    (string) $request->input('acme_email', ''),
                    $viewer->id,
                ),
                default => [
                    'success' => true,
                    'mode' => $this->domains->mode(),
                    'agent' => $this->domains->usesAgent(),
                    'server_ip' => $this->domains->publicIp(),
                    'current' => $this->domains->current(),
                    'request' => $this->domains->read('pedido.json'),
                    'status' => $this->domains->read('status.json'),
                    'renewal' => $this->domains->read('renovacao.json'),
                ],
            };
        } catch (InvalidArgumentException $e) {
            $this->fail($e->getMessage());
        }
    }

    private function certificates(): array
    {
        return [
            'success' => true,
            'certificates' => $this->domains->certificates(),
            'renewal' => $this->domains->read('renovacao.json'),
            'renew_before_days' => DomainService::RENEW_BEFORE_DAYS,
        ];
    }

    private function check(string $domain): array
    {
        $domain = DomainService::normalize($domain);
        if ($domain === '') {
            $this->fail('Informe o domínio.');
        }

        return ['success' => true, 'dns' => $this->domains->dns($domain), 'ssl' => $this->domains->ssl($domain)];
    }
}
