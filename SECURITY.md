# Segurança do OmniFlow

OmniFlow · Propriedade de Edton Braz - Todos os direitos reservados.

## Como o sistema protege os dados

**Isolamento entre empresas.** Toda leitura e gravação passa pela API de dados do Laravel
(`app/Data`), que aplica as regras de acesso de `app/Data/policies.php` por empresa e por perfil (super
admin, administrador da empresa, gerente e atendente). Tabelas sem regra são exclusivas do super admin.

Além das regras por tabela, nenhuma gravação aceita a empresa de outra pessoa e ninguém troca a própria empresa.

**Contas e sessões.** Senhas com hash bcrypt, sessão por cookie `HttpOnly` com proteção CSRF, cookie
seguro sob HTTPS e limite de tentativas no login (30 por minuto por endereço, 8 erros por conta e endereço e
pausa de 15 minutos após 20 erros na mesma conta) e no cadastro (10 por minuto). Trocar e-mail ou senha exige a
senha atual e encerra as outras sessões; conta desativada perde o acesso na hora.

**Verificação em duas etapas.** Cada pessoa pode ligar, em Perfil, o código de 6 dígitos de um aplicativo
autenticador (Google Authenticator, Microsoft Authenticator, Authy). Com ela ligada, a senha sozinha não entra:
o login pede o código (5 erros encerram a tentativa), cada código vale uma vez só e há 8 códigos de recuperação
para quem perder o celular. O segredo fica cifrado com a `APP_KEY`. O administrador da empresa pode desligar a
verificação de um funcionário que perdeu o celular; o administrador do sistema, de qualquer pessoa.
**Recomendado ligar para todos os administradores.**

**IP do visitante.** As travas de login usam o IP real. Por padrão (`TRUSTED_PROXIES=auto`) o cabeçalho com o
IP só é aceito da própria máquina, da rede interna (Docker, Caddy, Nginx) e da Cloudflare: quem acessa direto
não forja o IP para escapar das travas.

**Chamadas para fora.** Webhooks da empresa não alcançam a rede interna nem os metadados da nuvem, nem por
redirecionamento.

**Navegador.** Todas as respostas levam HSTS (sob HTTPS), proteção contra clickjacking, `nosniff` e políticas de
referência e de permissões.

**Segredos.** Chaves de API, credenciais dos gateways de pagamento e dos canais ficam criptografadas no
banco com a `APP_KEY` e nunca voltam para o navegador (a tela mostra apenas "salvo"). O `.env` não é
versionado e, na hospedagem, o `.htaccess` bloqueia o acesso a ele e às pastas internas.

**Webhooks.** Cada canal tem um endereço com segredo próprio. Nos pagamentos, o aviso do gateway só diz
qual cobrança mudou: a situação é sempre consultada de novo na API do gateway antes de baixar a fatura, e
avisos com assinatura inválida são recusados (401) e registrados.

**Cobrança.** Faturas, pagamentos, assinaturas e vencimento da empresa só são alterados pelo servidor ou
pelo super admin; a empresa não consegue mudar o próprio plano ou vencimento.

**Arquivos.** Todo arquivo novo fica na pasta do usuário ou da empresa dele. Uploads com limite de tamanho e extensões perigosas recusadas, servidos por `/files`: os comprovantes exigem login; as mídias das conversas usam endereços aleatórios (os provedores de WhatsApp precisam baixá-las); SVG enviado por usuário nunca é exibido, nenhum arquivo enviado roda script e só o dono (usuário ou empresa) substitui ou apaga um arquivo.

**Backups.** Banco todo dia e arquivos toda semana, em `storage/app/private/backups` (fora da pasta
pública), com download só para o super admin.

## O que depende da hospedagem

O código não segura sozinho um ataque de negação de serviço (DDoS) nem protege o servidor em si. Em produção:

- **CDN/WAF na frente do domínio** (ex.: Cloudflare, com o proxy ligado): absorve DDoS e bloqueia robôs. O padrão
  `TRUSTED_PROXIES=auto` já reconhece a Cloudflare; com outro proxy de IP público, informe o IP dele.
- **Firewall do servidor**: só as portas 80 e 443 abertas para a internet (e o SSH restrito). MySQL, Evolution Go e
  API WhatsApp BOB não devem ter porta pública.
- **SSH por chave**, sem login por senha, e sistema operacional atualizado; `fail2ban` ajuda.
- **Backups fora do servidor** e a `APP_KEY` guardada em local seguro.

**Privacidade (LGPD e GDPR).** Cada empresa tem a tela Privacidade com os pedidos dos titulares e
prazo, exportação e exclusão dos dados de uma pessoa, histórico de consentimento gravado só pelo
servidor e descadastro de divulgação (palavra "SAIR" no WhatsApp e nos disparos). Detalhes em
`docs/sistema/privacidade-lgpd-gdpr.md`.

## Boas práticas na instalação

- Use HTTPS (automático na VPS; AutoSSL no cPanel).
- Guarde uma cópia da `APP_KEY` (arquivo `.env`): sem ela, os segredos criptografados não podem ser lidos.
- Baixe os backups para fora do servidor com frequência.
- Mantenha o sistema atualizado (`sudo bash instalar.sh --atualizar` ou `php artisan omniflow:atualizar`).
- Dê a cada pessoa o menor perfil necessário e desative quem saiu da equipe.

## Relatar uma falha de segurança

Não abra uma issue pública. Escreva para o titular pelo
[LinkedIn](https://www.linkedin.com/in/edton-braz-8b61732a0) com os passos para reproduzir e aguarde a
correção antes de divulgar.
