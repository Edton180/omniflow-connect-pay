---
titulo: Configurações do sistema
resumo: Ajuste o que vale para toda a plataforma: domínio, manutenção, testes e renovação, login, idioma, e-mail de saída e boas-vindas.
categoria: Super admin
ordem: 4
telas: /admin/settings
perfil: super
video: super-admin/configuracoes-do-sistema
---

As **Configurações do sistema** valem para a plataforma inteira. Elas ficam no menu do super admin, em Configurações do sistema.

![Configurações do sistema](midia/super-admin/configuracoes-do-sistema-1.jpg)

## Geral

- **Empresas de demonstração**: a instalação nova já vem com oito empresas fictícias com dados de todas as partes do sistema (conversas, contatos, CRM, vendas e PDV, estoque, agenda, tarefas, financeiro, disparos, IA e Segurança do Trabalho liberada e preenchida). São a Bella Moda Atacado (a mais completa), a Clínica Sorriso (em teste) e duas revendas com os seus clientes: a Loja do Centro, que revendeu a Pet Feliz e a Padaria Pão Quente, e a Agência Conecta Digital, que revendeu a Academia Movimento e o Auto Center Silva (em teste). Cada empresa tem a sua equipe fictícia em Usuários: dono, supervisor, atendentes e toda a equipe de Segurança do Trabalho com login próprio (médica coordenadora, médico examinador, engenheiro, técnica de segurança, enfermeira e fonoaudióloga). Nas empresas além da Bella Moda o e-mail leva o nome da empresa, por exemplo medica.pet@demo.omniflow ou engenheiro.academia@demo.omniflow. Todas as empresas têm loja e caixa aberto no PDV, com vendas, e a equipe inteira vê o PDV, o CRM e os produtos. A demonstração traz também planos de exemplo: quatro do super admin (Essencial, Profissional, Completo + Segurança do Trabalho e Anual Profissional), que você pode editar ou excluir, e os planos que cada revenda vende aos clientes. Os acessos aparecem no quadro (senha demo12345). Desligue a chave para **desativar e apagar** só essas empresas, os planos de exemplo e tudo o que foi feito nelas; a sua empresa e as dos clientes não mudam. Ligar de novo cria a demonstração do zero. Quando uma atualização traz dados de exemplo novos, a demonstração ligada é recriada sozinha na atualização.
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

As sugestões das empresas e os avisos da página pública de status ficam em [Sugestões, status e páginas públicas](#super-admin/sugestoes-e-status).
