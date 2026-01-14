# 🤝 Guia de Contribuição - OmniFlow v8.7.0

Obrigado por considerar contribuir com o OmniFlow! Este documento fornece diretrizes detalhadas para contribuições.

---

## 📋 Índice

- [Código de Conduta](#-código-de-conduta)
- [Como Contribuir](#-como-contribuir)
- [Configuração do Ambiente](#️-configuração-do-ambiente)
- [Fluxo de Desenvolvimento](#-fluxo-de-desenvolvimento)
- [Padrões de Código](#-padrões-de-código)
- [Commits e Branches](#-commits-e-branches)
- [Pull Requests](#-pull-requests)
- [Reportar Bugs](#-reportar-bugs)
- [Sugerir Features](#-sugerir-features)
- [Documentação](#-documentação)

---

## 📜 Código de Conduta

### Nossos Princípios

- **Seja respeitoso** com todos os contribuidores
- **Aceite críticas construtivas** com maturidade
- **Foque no que é melhor** para a comunidade
- **Mostre empatia** com outros membros
- **Mantenha discussões técnicas** profissionais

### Comportamentos Inaceitáveis

- Linguagem ofensiva ou discriminatória
- Assédio de qualquer forma
- Trolling ou comentários depreciativos
- Publicação de informações privadas

---

## 🚀 Como Contribuir

### Tipos de Contribuição

| Tipo | Descrição | Dificuldade |
|------|-----------|-------------|
| 🐛 **Bug Fix** | Correção de erros | Variável |
| ✨ **Feature** | Nova funcionalidade | Média-Alta |
| 📝 **Docs** | Documentação | Baixa |
| 🎨 **UI/UX** | Interface e experiência | Média |
| ♿ **Acessibilidade** | Melhorias de a11y | Média |
| 🌐 **Tradução** | Novos idiomas | Baixa |
| 🧪 **Testes** | Testes automatizados | Média |
| 🔧 **Refactor** | Melhoria de código | Variável |

### Primeiros Passos

1. **Fork** o repositório no GitHub
2. **Clone** seu fork localmente
3. **Configure** o ambiente de desenvolvimento
4. **Crie uma branch** para sua contribuição
5. **Desenvolva** sua mudança
6. **Teste** suas alterações
7. **Commit** seguindo as convenções
8. **Push** para seu fork
9. **Abra um Pull Request**

---

## 🛠️ Configuração do Ambiente

### Pré-requisitos

| Requisito | Versão | Verificar |
|-----------|--------|-----------|
| **Node.js** | 20 LTS | `node -v` |
| **npm** | 10+ | `npm -v` |
| **Git** | 2.x | `git --version` |

### Setup Inicial

```bash
# 1. Fork no GitHub (interface web)

# 2. Clone seu fork
git clone https://github.com/SEU_USUARIO/omniflow-connect-pay.git
cd omniflow-connect-pay

# 3. Adicione o upstream (repositório original)
git remote add upstream https://github.com/Edton180/omniflow-connect-pay.git

# 4. Verifique os remotes
git remote -v
# origin    https://github.com/SEU_USUARIO/omniflow-connect-pay.git (fetch)
# origin    https://github.com/SEU_USUARIO/omniflow-connect-pay.git (push)
# upstream  https://github.com/Edton180/omniflow-connect-pay.git (fetch)
# upstream  https://github.com/Edton180/omniflow-connect-pay.git (push)

# 5. Instale as dependências
npm install

# 6. Configure o ambiente
cp .env.example .env
# Edite o .env se necessário

# 7. Execute em modo desenvolvimento
npm run dev
```

### Comandos Úteis

```bash
# Desenvolvimento
npm run dev          # Servidor de desenvolvimento (hot reload)
npm run build        # Build para produção
npm run preview      # Preview do build local

# Qualidade de Código
npm run lint         # Verificar ESLint
npm run lint:fix     # Corrigir ESLint automaticamente
npm run typecheck    # Verificar TypeScript

# Outros
npm run clean        # Limpar cache e node_modules
```

---

## 🔄 Fluxo de Desenvolvimento

### 1. Sincronize com Upstream

```bash
# Buscar atualizações do repositório original
git fetch upstream

# Mudar para main
git checkout main

# Merge das mudanças
git merge upstream/main

# Push para seu fork
git push origin main
```

### 2. Crie uma Branch

```bash
# Nomenclatura de branches
git checkout -b feat/nova-funcionalidade    # Nova feature
git checkout -b fix/corrige-bug             # Bug fix
git checkout -b docs/atualiza-readme        # Documentação
git checkout -b refactor/melhora-hook       # Refatoração
git checkout -b style/ajusta-layout         # Estilo
git checkout -b test/adiciona-testes        # Testes
```

### 3. Desenvolva

- Faça alterações pequenas e focadas
- Mantenha commits atômicos
- Teste suas mudanças localmente
- Atualize documentação se necessário

### 4. Prepare para PR

```bash
# Verifique se não há erros
npm run lint
npm run typecheck
npm run build

# Sincronize com upstream antes do PR
git fetch upstream
git rebase upstream/main
```

---

## 📏 Padrões de Código

### TypeScript

```typescript
// ✅ Use tipos explícitos
const getUserName = (user: User): string => {
  return user.name;
};

// ✅ Use interfaces para objetos
interface User {
  id: string;
  name: string;
  email: string;
}

// ❌ Evite any
const handleData = (data: any) => {}; // ERRADO

// ✅ Use unknown e narrowing
const handleData = (data: unknown) => {
  if (typeof data === 'string') {
    // TypeScript sabe que é string aqui
  }
};
```

### React

```tsx
// ✅ Componentes funcionais com arrow functions
const UserCard = ({ user }: UserCardProps) => {
  return (
    <div className="p-4">
      <h2>{user.name}</h2>
    </div>
  );
};

// ✅ Desestruturação de props
interface UserCardProps {
  user: User;
  onEdit?: (id: string) => void;
}

// ✅ Hooks customizados
const useUserData = (userId: string) => {
  const { data, isLoading, error } = useQuery({
    queryKey: ['user', userId],
    queryFn: () => fetchUser(userId),
  });

  return { user: data, isLoading, error };
};
```

### Nomenclatura

| Tipo | Convenção | Exemplo |
|------|-----------|---------|
| **Componentes** | PascalCase | `UserProfile.tsx` |
| **Hooks** | camelCase + use | `useAuth.tsx` |
| **Funções** | camelCase | `getUserData()` |
| **Constantes** | UPPER_SNAKE_CASE | `API_ENDPOINT` |
| **Interfaces** | PascalCase + I (opcional) | `IUser` ou `User` |
| **Types** | PascalCase | `UserType` |
| **Arquivos** | kebab-case ou PascalCase | `user-profile.tsx` ou `UserProfile.tsx` |

### Tailwind CSS

```tsx
// ✅ Use classes semânticas do design system
<button className="bg-primary text-primary-foreground hover:bg-primary/90">
  Enviar
</button>

// ❌ Evite cores hardcoded
<button className="bg-blue-500 text-white">
  Enviar
</button>

// ✅ Agrupe classes logicamente
<div className={cn(
  // Layout
  "flex items-center justify-between",
  // Espaçamento
  "p-4 gap-2",
  // Visual
  "bg-card border rounded-lg",
  // Interação
  "hover:shadow-md transition-shadow"
)}>
```

### Estrutura de Componentes

```tsx
// Ordem recomendada dentro de um componente
const MyComponent = ({ prop1, prop2 }: MyComponentProps) => {
  // 1. Hooks de React (useState, useRef, etc.)
  const [state, setState] = useState(false);
  
  // 2. Hooks customizados
  const { data, isLoading } = useMyData();
  
  // 3. Variáveis derivadas
  const computedValue = useMemo(() => {
    return data?.filter(Boolean);
  }, [data]);
  
  // 4. Handlers
  const handleClick = useCallback(() => {
    setState(true);
  }, []);
  
  // 5. Effects
  useEffect(() => {
    // side effects
  }, []);
  
  // 6. Early returns (loading, error states)
  if (isLoading) return <Skeleton />;
  
  // 7. Render
  return (
    <div>
      {/* JSX */}
    </div>
  );
};

export default MyComponent;
```

---

## 📝 Commits e Branches

### Conventional Commits

Seguimos o padrão [Conventional Commits](https://www.conventionalcommits.org/):

```
<tipo>(<escopo>): <descrição>

[corpo opcional]

[rodapé opcional]
```

### Tipos de Commit

| Tipo | Descrição | Exemplo |
|------|-----------|---------|
| `feat` | Nova funcionalidade | `feat(auth): adiciona login com Google` |
| `fix` | Correção de bug | `fix(tickets): corrige status não atualizando` |
| `docs` | Documentação | `docs: atualiza guia de instalação` |
| `style` | Formatação | `style: aplica prettier em todos arquivos` |
| `refactor` | Refatoração | `refactor(hooks): simplifica useAuth` |
| `test` | Testes | `test: adiciona testes para TicketList` |
| `chore` | Manutenção | `chore: atualiza dependências` |
| `perf` | Performance | `perf: otimiza queries do dashboard` |
| `ci` | CI/CD | `ci: adiciona workflow de testes` |

### Exemplos Completos

```bash
# Feature simples
git commit -m "feat(tickets): adiciona filtro por prioridade"

# Bug fix com issue reference
git commit -m "fix(auth): corrige loop infinito no login

Resolve o problema de loop quando o token expira.
Adiciona verificação de expiração antes do refresh.

Fixes #123"

# Breaking change
git commit -m "feat(api)!: altera formato de resposta do webhook

BREAKING CHANGE: O payload agora retorna 'ticketId' ao invés de 'ticket_id'"
```

### Branches

```bash
# Nomenclatura
feat/<nome-descritivo>     # Features
fix/<nome-descritivo>      # Bug fixes
docs/<nome-descritivo>     # Documentação
refactor/<nome-descritivo> # Refatoração
test/<nome-descritivo>     # Testes

# Exemplos
feat/filtro-avancado-tickets
fix/mensagem-nao-enviando
docs/api-reference-atualizada
refactor/consolidar-hooks-auth
```

---

## 🔀 Pull Requests

### Antes de Abrir

- [ ] Branch está sincronizada com `upstream/main`
- [ ] Código passa no lint (`npm run lint`)
- [ ] Código compila sem erros (`npm run build`)
- [ ] Testes passam (quando disponíveis)
- [ ] Documentação foi atualizada (se necessário)

### Template de PR

```markdown
## Descrição

Descreva brevemente o que esta PR faz.

## Tipo de Mudança

- [ ] Bug fix (correção que não quebra funcionalidades)
- [ ] Nova feature (mudança que adiciona funcionalidade)
- [ ] Breaking change (mudança que quebra compatibilidade)
- [ ] Documentação

## Como Testar

1. Passo 1
2. Passo 2
3. Resultado esperado

## Screenshots (se aplicável)

## Checklist

- [ ] Código segue os padrões do projeto
- [ ] Self-review realizado
- [ ] Comentários adicionados onde necessário
- [ ] Documentação atualizada
- [ ] Sem warnings no console
- [ ] Testes adicionados/atualizados

## Issues Relacionadas

Closes #123
```

### Processo de Review

1. **Abertura**: Abra o PR com descrição clara
2. **CI/CD**: Aguarde os checks passarem
3. **Review**: Aguarde review de mantenedores
4. **Feedback**: Responda a comentários/sugestões
5. **Aprovação**: Após aprovação, será feito merge

---

## 🐛 Reportar Bugs

### Template de Bug Report

```markdown
## Descrição do Bug

Descrição clara e concisa do problema.

## Passos para Reproduzir

1. Vá para '...'
2. Clique em '...'
3. Role até '...'
4. Veja o erro

## Comportamento Esperado

O que deveria acontecer.

## Comportamento Atual

O que está acontecendo.

## Screenshots

Se aplicável, adicione screenshots.

## Ambiente

- **OS**: [ex: Ubuntu 22.04, Windows 11]
- **Browser**: [ex: Chrome 120, Firefox 121]
- **Node.js**: [ex: 20.10.0]
- **Versão do OmniFlow**: [ex: 8.7.0]

## Logs (se aplicável)

```
Cole os logs relevantes aqui
```

## Contexto Adicional

Qualquer informação adicional.
```

---

## 💡 Sugerir Features

### Template de Feature Request

```markdown
## Problema/Necessidade

Descreva o problema que esta feature resolveria.

## Solução Proposta

Descrição clara da funcionalidade desejada.

## Alternativas Consideradas

Outras soluções que você considerou.

## Mockups/Wireframes

Se aplicável, adicione designs.

## Impacto Esperado

Como isso beneficiaria os usuários.

## Contexto Adicional

Qualquer informação adicional.
```

---

## 📚 Documentação

### Tipos de Contribuição de Docs

| Tipo | Arquivo | Descrição |
|------|---------|-----------|
| **Correção de Typos** | Qualquer `.md` | Correções simples |
| **Melhoria de Explicação** | `USER_MANUAL.md` | Clarificar seções |
| **Exemplos de Código** | `API_REFERENCE.md` | Adicionar exemplos |
| **Tradução** | `src/i18n/translations/` | Novos idiomas |
| **Diagramas** | READMEs | Melhorar visualização |

### Padrões de Documentação

```markdown
# Título Principal

Descrição breve do documento.

---

## Seção 1

Conteúdo da seção.

### Subseção 1.1

Mais detalhes.

---

## Seção 2

Outra seção.

```

### Adicionar Novo Idioma

1. Copie um arquivo existente em `src/i18n/translations/`
2. Renomeie para o código do idioma (ex: `fr.ts` para francês)
3. Traduza todas as strings
4. Adicione ao `index.ts`
5. Adicione ao `languages.ts`

---

## 🙏 Agradecimentos

Agradecemos a todos os contribuidores que ajudam a melhorar o OmniFlow!

---

## 📄 Licença

Ao contribuir, você concorda que suas contribuições serão licenciadas sob a [Licença MIT](LICENSE) do projeto.

---

**Dúvidas?** Abra uma issue com a tag `question`.

**Obrigado por contribuir! 🎉**
