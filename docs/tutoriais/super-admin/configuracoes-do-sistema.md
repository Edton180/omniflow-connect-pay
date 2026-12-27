---
titulo: Configurações do sistema
resumo: Ajuste o que vale para toda a plataforma (domínio, manutenção, testes, login, idioma, e-mail) e responda sugestões e avisos de status.
categoria: Super admin
ordem: 4
telas: /admin/settings, /admin/sugestoes-e-status
perfil: super
video: super-admin/configuracoes-do-sistema
---

As **Configurações do sistema** valem para a plataforma inteira. Elas ficam no menu do super admin, em Configurações do sistema.

![Configurações do sistema](midia/super-admin/configuracoes-do-sistema-1.jpg)

## Geral

- **Empresas de demonstração**: a instalação nova já vem com empresas fictícias (Bella Moda Atacado, Loja do Centro, Pet Feliz e Clínica Sorriso) com dados de todas as partes do sistema: conversas, CRM, vendas e PDV, estoque, financeiro, disparos, IA e Segurança do Trabalho. Use para testar e mostrar o sistema. Os acessos aparecem no quadro (senha demo12345). Desligue a chave para **desativar e apagar** só essas empresas e tudo o que foi feito nelas; a sua empresa e as dos clientes não mudam. Ligar de novo cria a demonstração do zero.
- **Webhook URL** e **IP do Servidor**: os endereços para configurar gateways e canais.
- **Domínio e marca**: atalhos para Domínios e SSL e Marca branca.
- **Gateways de pagamento** e **Landing Page**: atalhos para as telas de cada um.
- **Modo Manutenção**: mostra o aviso de manutenção para todos, menos o super admin.
- **Dias de teste para empresas novas**, **Gerar a fatura de renovação** (quantos dias antes do vencimento) e **Tolerância após o vencimento**.
- **Zona de Perigo**: o reset completo do sistema. Ele apaga os dados; use só numa instalação de teste.

## Autenticação

**Permitir Cadastros**, **Verificação de Email**, **Obrigar verificação em duas etapas para administradores** e **Timeout de Sessão**.

![Autenticação](midia/super-admin/configuracoes-do-sistema-2.jpg)

## Idioma

O idioma padrão do sistema, a detecção automática pelo navegador e os idiomas disponíveis.

## E-mail (SMTP)

O servidor que envia os e-mails do sistema (recuperação de senha, faturas, códigos). Escolha o **Provedor** para preencher servidor e porta, informe usuário, senha e remetente e use **Enviar teste**.

![E-mail de saída](midia/super-admin/configuracoes-do-sistema-3.jpg)

## Boas-vindas

A mensagem que a empresa nova recebe: por WhatsApp (escolha o canal que envia) e por e-mail (assunto e texto).

Clique em **Salvar** em cada aba.

## Sugestões e status

Em Sistema › **Sugestões e status** ficam as ideias que as empresas mandam e os avisos da página pública de status.

### Sugestões das empresas

![Sugestões das empresas](midia/super-admin/sugestoes-e-status-1.jpg)

Tudo o que as pessoas mandam pelo botão **Sugerir melhoria** (menu da conta, no canto de cima) chega aqui, com a empresa, o nome da pessoa, a data e a tela em que ela estava.

1. Use o filtro do canto para ver só as **Recebidas**, **Em análise**, **Planejadas**, **Feitas** ou **Não vamos fazer**.
2. Clique numa sugestão para abrir.
3. Troque a **Situação** e, se quiser, escreva uma **Resposta**.
4. Clique em **Salvar**. A pessoa vê a situação e a resposta em Sugerir melhoria › Minhas sugestões.

### Página pública de status

A página pública `/status` mostra, para qualquer pessoa, a situação de cada módulo: painel e atendimento, canais de WhatsApp, disparos, agentes de IA, pagamentos e API. O sistema confere sozinho o banco de dados, as rotinas agendadas e a fila de envios.

![Página de status](midia/super-admin/sugestoes-e-status-2.jpg)

Para avisar os clientes de uma instabilidade ou manutenção:

1. Na aba **Página de status**, clique em **Novo aviso**.
2. Escolha o **Módulo**, a **Gravidade** (Lentidão, Fora do ar ou Manutenção) e escreva o título e os detalhes.
3. Clique em **Publicar**. O aviso aparece na hora em `/status`.
4. Quando tudo voltar ao normal, clique em **Resolvido**. O aviso vai para o histórico dos últimos 30 dias.
