---
titulo: Entrar como um usuário ou empresa
resumo: Como dono do sistema, entre na conta de qualquer usuário ou empresa para ver as telas dele, testar e ajustar o perfil, e volte ao super admin com um clique.
categoria: Super admin
ordem: 3
telas: /admin/users, /admin/tenants
perfil: super
video: super-admin/entrar-como-usuario
---

O super admin é o dono do sistema inteiro. Ele pode entrar na conta de **qualquer usuário** (agente, supervisor, administrador, revenda) de **qualquer empresa** e ver o sistema exatamente como essa pessoa vê: o menu, as telas, as permissões, os dados da empresa e o perfil dela. Use para dar suporte, conferir se tudo funciona e fazer ajustes pela própria conta da pessoa.

## Entrar como um usuário

1. Abra **Usuários** (menu do super admin).
2. Busque a pessoa pelo nome, e-mail ou empresa.
3. No menu **⋯** da linha, clique em **Entrar como este usuário**.

![Entrar como este usuário](midia/super-admin/entrar-como-usuario-1.jpg)

Também dá para entrar pela tela **Empresas**, em **⋯ › Usuários e funcionalidades**, no botão de entrada ao lado de cada pessoa.

## Entrar numa empresa

Em **Empresas**, no menu **⋯** da empresa, clique em **Entrar na empresa**. O sistema entra com o administrador mais antigo da empresa (se ela não tiver administrador, com o usuário ativo mais antigo).

## Enquanto estiver na conta da pessoa

![Selo de conta assumida](midia/super-admin/entrar-como-usuario-2.jpg)

- Um selo roxo pequeno fica no topo da tela, ao lado dos botões do cabeçalho, com o nome da conta (passe o mouse para ver o e-mail). Ele não cobre nenhum botão.
- Você usa o sistema como a pessoa: o que fizer (responder conversas, mudar cadastros) sai em nome dela.
- Em **Perfil** dá para mudar os dados dela. Para trocar a senha ou o e-mail, confirme com **a sua senha de super admin**.
- A verificação em duas etapas da pessoa não é pedida, porque você já passou pela sua.
- Se a empresa estiver com a fatura vencida, você vê a mesma tela de pagamento que ela vê.

## Voltar ao super admin

Clique em **Voltar** no selo roxo do topo. Você volta para a sua conta, na tela Usuários, sem digitar a senha. Para entrar em outra conta, volte primeiro.

## Segurança

- Só o super admin tem esse botão. Administradores de empresa e de revenda não conseguem entrar na conta de outras pessoas.
- Não é possível entrar na conta de outro super admin nem de um usuário desativado.
- A conta assumida não fica "lembrada": ao fechar o navegador, ela não continua aberta.
- Cada entrada e cada volta ficam na **Auditoria** do super admin ("Super admin entrou como o usuário" / "voltou à própria conta"), com a pessoa, a empresa, o horário e o IP. A empresa não recebe aviso de que você entrou.
