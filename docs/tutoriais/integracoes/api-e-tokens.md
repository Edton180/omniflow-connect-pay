---
titulo: API e tokens
resumo: Crie tokens para ligar o sistema ao seu site, ERP, N8N ou Make e teste a API sem programar.
categoria: Integrações
ordem: 1
telas: /api-tokens, /acoes/:id
perfil: admin
video: integracoes/api-e-tokens
---

A tela **API e tokens** liga o sistema a outros programas: o seu site, o ERP, o N8N ou o Make. Pela API dá para enviar mensagens, cadastrar contatos, consultar tickets e inscrever contatos em sequências. Fica em Integrações › API e tokens.

![API e tokens](midia/integracoes/api-e-tokens-1.jpg)

## Criar um token

1. Em **Nome do token**, escreva quem vai usar o token (por exemplo, "Loja virtual").
2. Clique em **Criar token**.
3. Clique em **Copiar** e guarde o token no sistema que vai usar a API. **Por segurança, ele não aparece de novo.**
4. Clique em **Já copiei**.

![Token criado](midia/integracoes/api-e-tokens-2.jpg)

Cada token acessa só os dados desta empresa. A lista mostra quando o token foi criado e usado pela última vez. **Revogar** desliga o token na hora: as integrações que usam esse token param de funcionar.

## Como usar

O quadro **Como usar** traz o endereço base (terminado em `/api/v1`) e todas as rotas. Envie o token no cabeçalho `Authorization: Bearer`. O limite é de 120 chamadas por minuto por token.

- `GET /canais`: lista os canais da empresa.
- `POST /mensagens`: envia uma mensagem (texto ou mídia) para um telefone ou e-mail. Cria o contato e a conversa se não existirem.
- `GET /mensagens/{id}`: situação do envio.
- `GET /contatos` e `POST /contatos`: lista, busca, cria ou atualiza contatos.
- `GET /tickets` e `PATCH /tickets/{id}`: lista os tickets e muda a situação.
- `GET /sequencias` e `POST /sequencias/{id}/inscrever`: lista as sequências e inscreve um contato.
- `POST /login-link`: login integrado (veja abaixo).
- `POST /empresas`: só para revenda, cria uma empresa cliente.

![Como usar](midia/integracoes/api-e-tokens-3.jpg)

As respostas são JSON. Erros voltam com o código HTTP 401, 404 ou 422 e a mensagem do problema.

## Testar a API

Em **Testar a API**, cole um token e clique em **Conferir token e canais**. Depois, informe um telefone, escolha o canal e envie uma mensagem de teste.


## Limitar por IP e login integrado

Ao criar o token, preencha **IPs autorizados** (um por linha) para o token só funcionar a partir desses endereços. Ligue **Login integrado** para o seu sistema gerar, pelo `POST /login-link`, um link que faz a pessoa entrar sem digitar a senha. O link vale uma vez, por 2 minutos. Para mudar depois, clique em **Ajustar** no token.

## Ações e menus personalizados

No quadro **Ações e menus personalizados**, clique em **Nova ação** para criar um botão que abre uma tela do seu sistema:

1. Dê um nome (por exemplo, "Pedidos do cliente") e cole o endereço.
2. Em **Onde aparece**, escolha **Na conversa** (botão de raio **Ações**, no topo da conversa) ou **No menu lateral** (grupo **Seus sistemas**).
3. Em **Como abre**, escolha dentro do sistema ou em nova aba.
4. Marque quem vê o botão e clique em **Salvar**.

O endereço recebe `omniflow_token`, assinado com o **segredo da assinatura** mostrado no quadro. Com ele, o seu sistema sabe quem clicou e de qual conversa e contato. **Gerar outro** troca o segredo.

![Nova ação](midia/integracoes/api-e-tokens-4.jpg)

![Ação salva](midia/integracoes/api-e-tokens-5.jpg)

Na conversa, o botão de raio **Ações** mostra os botões criados. Com **Dentro do Omniflow**, a tela do seu sistema abre ao lado da conversa:

![Ação aberta na conversa](midia/integracoes/api-e-tokens-6.jpg)
