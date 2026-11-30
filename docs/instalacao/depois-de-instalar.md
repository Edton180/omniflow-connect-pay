# ✅ Primeiros passos depois de instalar

[← Guia de instalação](README.md)

Entre com o super administrador criado na instalação. Siga a ordem abaixo: em 15 minutos o sistema está
pronto para atender.

## 1. Ativar a licença da Evolution Go (WhatsApp por QR Code)

Só nas instalações com Evolution Go (VPS, Docker e Windows opção 1).

1. Menu **Sistema › Evolution Go**. A tela mostra a API online e a licença "aguardando ativação".
2. Clique em **Ativar licença**. Abre o portal da Evolution Foundation: faça o cadastro (é grátis para
   começar) e confirme.
3. Você volta para o OmniFlow com a licença ativa. O canal padrão **WhatsApp (Evolution Go)** é criado
   em até 5 minutos, ou na hora com **Provisionar agora**.

Até ativar, a Evolution Go responde "licença necessária" e o sistema mostra o aviso na tela, sem erros.
Detalhes técnicos: [docs/evolution-go](../evolution-go/README.md).

## 2. Conectar o WhatsApp

1. Menu **Canais** › **WhatsApp (Evolution Go)** › **Conectar**.
2. No celular: WhatsApp › **Configurações** › **Aparelhos conectados** › **Conectar um aparelho** › leia
   o QR Code da tela. Ou use **Código de pareamento** e digite o código no celular.
3. Em segundos o canal fica **Conectado**. Mande uma mensagem de outro número para testar: ela aparece em
   **Atendimentos**.

A conexão fica salva no servidor: reiniciar, atualizar o sistema ou desligar o computador (Docker) não
desconecta. Outros canais (WhatsApp oficial da Meta, Instagram, Facebook, Telegram, e-mail, chat do
site) são configurados na mesma tela; veja o [manual](../manual/README.md).

## 3. E-mail para recuperação de senha e avisos

O sistema manda e-mails de recuperação de senha, confirmação de cadastro e avisos de cobrança. Sem isso
o **Esqueceu a senha?** avisa que o envio de e-mails não foi configurado.

**Pelo painel (recomendado):** entre como Super Admin e abra **Configurações › E-mail (SMTP)**
(`/settings?tab=mail`).

1. Em **Provedor**, escolha o seu (Gmail, Outlook, Hostinger, Zoho, SendGrid, Amazon SES, Brevo ou
   cPanel). O servidor, a porta e a criptografia são preenchidos.
2. Preencha usuário, senha (ou senha de app/chave SMTP), e-mail e nome do remetente e clique em **Salvar**.
   A senha fica criptografada no banco.
3. Em **Testar envio**, digite seu e-mail e clique em **Enviar teste**. Se der erro, a tela diz o motivo
   (senha errada, porta bloqueada pelo provedor da VPS, criptografia errada).

Vale na hora, sem reiniciar nada, e tem prioridade sobre o `.env`.

**Pelo arquivo `.env` (alternativa):** abra o arquivo `.env` na pasta do sistema e preencha:

```ini
MAIL_MAILER=smtp
MAIL_HOST=smtp.seuprovedor.com.br
MAIL_PORT=587
MAIL_USERNAME=atendimento@suaempresa.com.br
MAIL_PASSWORD=senha-do-email-ou-senha-de-app
MAIL_ENCRYPTION=tls
MAIL_FROM_ADDRESS=atendimento@suaempresa.com.br
MAIL_FROM_NAME="Sua Empresa"
```

Depois aplique:

| Instalação | Comando |
|---|---|
| VPS modo Docker / Docker no computador | `cd /opt/omniflow && docker compose up -d` (na pasta do sistema) |
| VPS modo direto | `cd /opt/omniflow && sudo -u www-data php artisan config:cache && sudo systemctl restart omniflow-worker` |
| cPanel / computador sem Docker | Nada: vale na hora (se usou `config:cache`, rode `php artisan config:clear`) |
| Windows opção 1 | Rode o `instalar-windows.bat` de novo (opção 1) |

Gmail: use uma **senha de app** (Conta Google › Segurança › Verificação em duas etapas › Senhas de app).

## 4. Domínio e HTTPS (VPS)

Confira em **Sistema › Domínios e SSL**: o domínio, o certificado e a data de validade. Instalou só com o
IP? Aponte o domínio (registro A) e salve o domínio ali; o servidor faz o resto em até 1 minuto.

O certificado se renova sozinho: o Caddy (Docker) ou o certbot (modo direto) conferem duas vezes por dia e
renovam 30 dias antes de vencer, e o próprio OmniFlow pede a renovação se faltarem 20 dias ou menos. No cartão
**Certificado HTTPS** da mesma tela aparecem os dias que faltam, a última renovação e o botão
**Renovar agora**. Pelo terminal: `sudo bash /opt/omniflow/scripts/dominios.sh --renovar`.

## 5. Pagamentos e planos

Menu **Financeiro › Pagamentos**:

1. Aba **Gateways**: configure um ou mais meios de pagamento (Asaas, Mercado Pago, Stripe, PayPal,
   PagBank, Efí, Pagar.me, Cakto, Cryptomus) ou o pagamento manual por Pix com comprovante.
2. Aba **Planos**: crie os planos (valor, ciclo e limites de canais, atendentes e atendimentos).
3. Aba **Cobranças**: faturas enviadas às empresas.

Em **Configurações** (super administrador) ficam os dias de teste, o cadastro pelo site, a confirmação
de e-mail, os dias antes do vencimento para gerar a fatura e a tolerância após o vencimento.

Uma empresa vencida perde só o acesso às telas: os canais continuam conectados e as mensagens continuam
chegando. Ao pagar, a equipe é liberada na hora.

## 6. Empresas clientes

Em **Gestão › Todas Empresas**, cadastre as empresas, ou deixe o cadastro aberto na página inicial. Cada empresa
tem o próprio administrador, atendentes, canais e setores.

## 7. Backup

Em **Backup/Restore**, gere o primeiro backup completo e **baixe uma cópia** para fora do servidor. Os
automáticos rodam todo dia às 2h (banco) e aos domingos (arquivos). Na VPS e no Docker, faça também o
backup das sessões do WhatsApp: `bash scripts/evolution-go.sh backup`.

## 8. Conferir se está tudo funcionando

VPS e Docker: `sudo bash /opt/omniflow/instalar.sh --diagnostico` (no computador, `bash instalar.sh
--diagnostico` na pasta do sistema). Ele confere o site, o banco, a fila, o agendador, a Evolution Go, a
licença, o certificado e o disco, e diz o que corrigir.
