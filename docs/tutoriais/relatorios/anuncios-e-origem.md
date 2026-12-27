---
titulo: Anúncios e origem dos clientes
resumo: Conecte o Meta Ads e o Google Ads, veja o custo e o retorno de cada campanha e saiba de qual anúncio veio cada conversa, contato e card do CRM.
categoria: Relatórios
ordem: 3
telas: /advanced-analytics, /contacts, /crm
perfil: admin
video: relatorios/anuncios-e-origem
---

O Omniflow guarda de onde veio cada cliente: o anúncio, a campanha e a plataforma. Com as contas de anúncio conectadas, ele junta essa origem ao valor investido e mostra quanto custou cada conversa, cada card do CRM e quanto voltou em vendas.

## De onde vem a origem

- **Anúncio clique para WhatsApp** (Facebook e Instagram): a conversa já chega com a campanha e o anúncio.
- **Link com UTM no site**: o chat do site lê `utm_source`, `utm_campaign`, `gclid` e os demais parâmetros do link (anúncios do Google e campanhas próprias).
- **À mão**: no card do CRM, para indicação, evento ou outra campanha.

Conversa nova do mesmo contato, aberta em até 30 dias, herda a origem da anterior. O contato guarda a primeira origem; o card, a da conversa do contato quando ele é criado.

## Relatório de anúncios

Abra **Relatórios › Anúncios** e escolha o período no alto.

![Relatório de anúncios](midia/relatorios/anuncios-e-origem-1.jpg)

- **Investimento**: o gasto das contas conectadas no período.
- **Conversas de anúncio** e **Custo por conversa**.
- **Cards no CRM** e **Custo por card (CPL)**.
- **Retorno (ROAS)**: vendas dos cards ganhos ÷ investimento.

A tabela **Campanhas** soma os anúncios de cada campanha; a tabela **Anúncios** mostra cada anúncio. Use o filtro de plataforma para ver só Meta Ads, só Google Ads ou outras origens.

![Anúncios](midia/relatorios/anuncios-e-origem-2.jpg)

## Conectar uma conta de anúncio

1. Em **Contas de anúncio**, clique em **Conectar conta**.
2. Escolha a **Plataforma**:
   - **Meta Ads (Facebook e Instagram)**: informe o **ID da conta de anúncios** (`act_...`) e um **Token de acesso** com permissão de leitura dos anúncios (`ads_read`).
   - **Google Ads**: informe o **ID do cliente**, o **Token de desenvolvedor**, o **Client ID**, o **Client secret** e o **Refresh token** do OAuth. Se a conta é acessada por uma conta gerente (MCC), informe também o **ID da conta gerente**.
3. Dê um nome, se quiser, e clique em **Conectar**.

![Contas de anúncio](midia/relatorios/anuncios-e-origem-3.jpg)

![Conectar conta do Meta Ads](midia/relatorios/anuncios-e-origem-4.jpg)

![Conectar conta do Google Ads](midia/relatorios/anuncios-e-origem-5.jpg)

Os dados de acesso ficam guardados criptografados. O investimento é atualizado a cada 3 horas; o botão de atualizar busca na hora. Para trocar um token, conecte a mesma conta de novo. Sem conta conectada, o relatório mostra as conversas e os cards por anúncio, sem o investimento.

## O selo de origem

O selo com o megafone mostra a origem em três lugares. Passe o mouse sobre ele para ver a plataforma, a campanha, o conjunto e o anúncio.

- **Contatos**: no cartão do contato.
- **Atendimentos**: nos **Dados do contato** da conversa, na linha **Origem**.
- **CRM**: no card. O filtro de origem mostra só os cards do Meta Ads, do Google Ads, de outras origens ou sem origem.

![Origem nos contatos](midia/relatorios/anuncios-e-origem-6.jpg)

![Origem na conversa](midia/relatorios/anuncios-e-origem-7.jpg)

![Filtro de origem no CRM](midia/relatorios/anuncios-e-origem-8.jpg)

## Informar a origem à mão

Edite o card no CRM e, em **Origem**, clique em **Informar** (ou **Alterar**). Escolha de onde veio e preencha a campanha, o conjunto e o anúncio. Clique em **Usar esta origem** e salve o card. **Remover** tira a origem.

![Origem no card](midia/relatorios/anuncios-e-origem-9.jpg)

Quando o card é ganho, o valor entra nas **Vendas** e no **Retorno (ROAS)** da campanha.
