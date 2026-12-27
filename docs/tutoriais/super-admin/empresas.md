---
titulo: Empresas da plataforma
resumo: Veja todas as empresas, busque e filtre, cadastre uma empresa nova com o responsável e edite ou exclua.
categoria: Super admin
ordem: 1
telas: /admin/tenants
perfil: super
video: super-admin/empresas
---

A tela **Empresas** lista todas as empresas que usam a plataforma, com a situação da assinatura, os usuários (usados e o limite), o limite de atendimentos e a data de criação.

A primeira empresa (a sua, marcada como **dono do sistema**) não tem limite: usuários e atendimentos aparecem como **Ilimitado**, ela não vence e os limites de canais e de espaço do plano não valem para ela. Ela fica no menu do super admin, em Plataforma › Empresas.

![Empresas](midia/super-admin/empresas-1.jpg)

## Encontrar uma empresa

- Busque pelo nome ou pelo endereço (slug).
- Filtre pela situação: ativa, em teste, vencida, suspensa ou cancelada.
- **Exportar** baixa a lista.

## Ações de cada empresa

No menu **⋯** de cada linha:

- **Entrar na empresa**: abre o sistema como o administrador da empresa vê. Veja [Entrar como um usuário ou empresa](#super-admin/entrar-como-usuario).
- **Editar**: nome, WhatsApp, vencimento, plano, situação da assinatura e limites.

## Limites de cada empresa

Em **Editar** (ou ao cadastrar), o quadro **Limites desta empresa** tem **Usuários**, **Atendimentos por mês** e **Canais (conexões)**.

- Escolher o **Plano** preenche os três com os limites do plano (cadastrados em Planos e preços).
- Para dar um limite diferente só para esta empresa, mude o número e salve.
- Campo vazio = sem limite. Em canais, vazio usa o limite do plano.
- A renovação do mesmo plano mantém os limites que você deu. Se a empresa assinar outro plano, valem os limites do plano novo.

![Limites desta empresa](midia/super-admin/empresas-3.jpg)
- **Usuários e funcionalidades**: as pessoas da empresa e as funções que o plano libera.
- **Excluir**: apaga a empresa. Use só quando tiver certeza, porque os dados da empresa saem junto.

## Cadastrar uma empresa

1. Clique em **Nova empresa**.
2. Em **Informações**, envie a foto (opcional) e preencha o **Nome**, o **WhatsApp**, a **Data/Hora Vencimento** e o **Status da Assinatura** (teste ou ativa).
3. Em **Cadastrar Usuário Responsável**, informe o nome, o **E-mail** e a **Senha** (mínimo 8 caracteres) do administrador da empresa.
4. Clique em **Salvar**. A empresa recebe a mensagem de boas-vindas configurada em [Configurações do sistema](#super-admin/configuracoes-do-sistema).

![Cadastrar empresa](midia/super-admin/empresas-2.jpg)
