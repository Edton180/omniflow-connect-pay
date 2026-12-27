---
titulo: Sugestões, status e páginas públicas
resumo: Responda as sugestões das empresas, avise instabilidades na página pública de status e conheça o gerador de link do WhatsApp.
categoria: Super admin
ordem: 11
telas: /admin/sugestoes-e-status
perfil: super
video: super-admin/sugestoes-e-status
---

Em Sistema › **Sugestões e status** ficam as ideias que as empresas mandam e os avisos da página pública de status.

## Sugestões das empresas

![Sugestões das empresas](midia/super-admin/sugestoes-e-status-1.jpg)

Tudo o que as pessoas mandam pelo botão **Sugerir melhoria** (menu da conta, no canto de cima) chega aqui, com a empresa, o nome da pessoa, a data e a tela em que ela estava.

1. Use o filtro do canto para ver só as **Recebidas**, **Em análise**, **Planejadas**, **Feitas** ou **Não vamos fazer**.
2. Clique numa sugestão para abrir.
3. Troque a **Situação** e, se quiser, escreva uma **Resposta**.
4. Clique em **Salvar**. A pessoa vê a situação e a resposta em Sugerir melhoria › Minhas sugestões.

## Página pública de status

A página pública `/status` mostra, para qualquer pessoa, a situação de cada módulo: painel e atendimento, canais de WhatsApp, disparos, agentes de IA, pagamentos e API. O sistema confere sozinho o banco de dados, as rotinas agendadas e a fila de envios.

![Página de status](midia/super-admin/sugestoes-e-status-3.jpg)

Para avisar os clientes de uma instabilidade ou manutenção:

1. Na aba **Página de status**, clique em **Novo aviso**.
2. Escolha o **Módulo**, a **Gravidade** (Lentidão, Fora do ar ou Manutenção) e escreva o título e os detalhes.
3. Clique em **Publicar**. O aviso aparece na hora em `/status`.
4. Quando tudo voltar ao normal, clique em **Resolvido**. O aviso vai para o histórico dos últimos 30 dias.

![Novo aviso](midia/super-admin/sugestoes-e-status-2.jpg)

## Gerador de link do WhatsApp

A página pública `/gerador-de-link-whatsapp` é uma ferramenta grátis do site: qualquer pessoa digita o número e a mensagem e recebe o link `wa.me` pronto para copiar, testar e baixar como QR Code. Ela atrai visitas do Google para o site da plataforma. As páginas públicas têm, no rodapé, os links para o **Gerador de link** e o **Status**.

![Gerador de link do WhatsApp](midia/super-admin/sugestoes-e-status-4.jpg)
