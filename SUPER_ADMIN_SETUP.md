# Super Admin Setup Guide

## Como Configurar o Super Admin

### ✅ Novo Fluxo Simplificado

Agora o super admin é configurado automaticamente através do fluxo normal de cadastro:

1. **Acesse a página de autenticação**: `/auth`
2. **Crie uma conta** com:
   - Nome completo
   - Email
   - Senha (mínimo 6 caracteres)
3. **Pronto!** O primeiro usuário a se cadastrar automaticamente se torna super_admin

### 🔑 Login do Super Admin

O super admin faz login pela mesma página que todos os outros usuários (`/auth`), usando o email e senha cadastrados.

### 🎯 Funcionalidades do Super Admin

No painel do super admin (`/dashboard`), você pode:

- ✅ **Gerenciar Tenants** - Criar e gerenciar empresas/clientes
- ✅ **Gerenciar Usuários** - Administrar usuários do sistema
- ✅ **Planos e Pagamentos** - Configurar planos e processar pagamentos
- ✅ **Configurações do Sistema** - Ajustes globais da plataforma

### 🔧 Se Você Já Tem uma Conta

Se você já criou uma conta anteriormente:

1. Faça logout se estiver logado
2. Faça login novamente com suas credenciais
3. Se foi o primeiro usuário cadastrado, você já é super_admin
4. Todos os botões do painel agora funcionam corretamente

### 🚨 Recuperação de Super Admin

Se você não está vendo as funções de super_admin mesmo sendo o primeiro usuário:

1. **Verifique se a role existe** executando no SQL Editor:
   ```sql
   SELECT * FROM user_roles WHERE role = 'super_admin';
   ```

2. **Se não existir**, insira manualmente:
   ```sql
   INSERT INTO user_roles (user_id, tenant_id, role)
   SELECT id, NULL, 'super_admin'
   FROM auth.users
   WHERE email = 'SEU_EMAIL_AQUI'
   AND NOT EXISTS (
     SELECT 1 FROM user_roles 
     WHERE user_id = auth.users.id AND role = 'super_admin'
   );
   ```

3. **Faça logout e login novamente** para recarregar as roles

### 📝 Importante

- ❌ Não existe mais a rota `/setup` separada
- ✅ Todo o cadastro é feito através de `/auth`
- ✅ O primeiro usuário automaticamente recebe permissões de super_admin
- ✅ Não é necessário configuração manual de roles
