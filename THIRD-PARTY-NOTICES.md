# Avisos de componentes de terceiros

OmniFlow, criado e desenvolvido por Edton Braz (https://www.linkedin.com/in/edton-braz-8b61732a0).

O OmniFlow usa os componentes de código aberto abaixo. Eles **não** são de autoria de Edton Braz e continuam
sob as licenças de seus autores. O texto completo de cada licença acompanha o pacote na pasta
`node_modules/` (arquivos `LICENSE`, `LICENSE.md` ou `COPYING`). Esta lista cobre as dependências diretas da
interface; as dependências delas seguem as próprias licenças, listadas em `package-lock.json`.

## Componentes principais

| Componente | Uso no sistema | Licença |
|---|---|---|
| React 18 e React DOM | base da interface | MIT |
| Vite | compilação da interface | MIT |
| Tailwind CSS | estilos | MIT |
| shadcn/ui | modelos dos componentes de tela em `src/components/ui/` (código copiado e ajustado) | MIT |
| Radix UI | componentes acessíveis usados pelo shadcn/ui | MIT |
| TanStack Query | cache e sincronização dos dados | MIT |
| lucide-react | ícones | ISC |
| Recharts | gráficos | MIT |
| jsPDF e jspdf-autotable | PDFs de faturas, recibos e relatórios | MIT |
| SheetJS (xlsx) | importação e exportação de planilhas | Apache-2.0 |
| Supabase JS | cliente do banco de dados, autenticação e arquivos | MIT |

## Serviços embutidos

| Componente | Uso no sistema | Licença |
|---|---|---|
| Evolution Go (Evolution Foundation) | API de WhatsApp instalada junto com o OmniFlow (`infra/evolution-go`). A imagem oficial ou o código-fonte oficial são usados sem alterações; a documentação oficial está copiada em `docs/evolution-go/oficial/` com `LICENSE` e `NOTICE` originais. "Evolution Go" e "Evolution Foundation" são marcas da Evolution Foundation, citadas apenas para indicar compatibilidade. | Apache-2.0 |
| PostgreSQL | banco interno da Evolution Go (contêiner oficial `postgres`) | PostgreSQL License |
| Laravel | backend do OmniFlow | MIT |

## Todas as dependências diretas

| Pacote | Versão | Licença |
|---|---|---|
| @hookform/resolvers | 3.10.0 | MIT |
| @radix-ui/react-accordion | 1.2.11 | MIT |
| @radix-ui/react-alert-dialog | 1.1.14 | MIT |
| @radix-ui/react-aspect-ratio | 1.1.7 | MIT |
| @radix-ui/react-avatar | 1.1.10 | MIT |
| @radix-ui/react-checkbox | 1.3.2 | MIT |
| @radix-ui/react-collapsible | 1.1.11 | MIT |
| @radix-ui/react-context-menu | 2.2.15 | MIT |
| @radix-ui/react-dialog | 1.1.14 | MIT |
| @radix-ui/react-dropdown-menu | 2.1.15 | MIT |
| @radix-ui/react-hover-card | 1.1.14 | MIT |
| @radix-ui/react-label | 2.1.7 | MIT |
| @radix-ui/react-menubar | 1.1.15 | MIT |
| @radix-ui/react-navigation-menu | 1.2.13 | MIT |
| @radix-ui/react-popover | 1.1.14 | MIT |
| @radix-ui/react-progress | 1.1.7 | MIT |
| @radix-ui/react-radio-group | 1.3.7 | MIT |
| @radix-ui/react-scroll-area | 1.2.9 | MIT |
| @radix-ui/react-select | 2.2.5 | MIT |
| @radix-ui/react-separator | 1.1.7 | MIT |
| @radix-ui/react-slider | 1.3.5 | MIT |
| @radix-ui/react-slot | 1.2.3 | MIT |
| @radix-ui/react-switch | 1.2.5 | MIT |
| @radix-ui/react-tabs | 1.1.12 | MIT |
| @radix-ui/react-toast | 1.2.14 | MIT |
| @radix-ui/react-toggle | 1.1.9 | MIT |
| @radix-ui/react-toggle-group | 1.1.10 | MIT |
| @radix-ui/react-tooltip | 1.2.7 | MIT |
| @supabase/supabase-js | 2.74.0 | MIT |
| @tanstack/react-query | 5.83.0 | MIT |
| @types/file-saver | 2.0.7 | MIT |
| class-variance-authority | 0.7.1 | Apache-2.0 |
| clsx | 2.1.1 | MIT |
| cmdk | 1.1.1 | MIT |
| date-fns | 4.1.0 | MIT |
| embla-carousel-react | 8.6.0 | MIT |
| file-saver | 2.0.5 | MIT |
| framer-motion | 12.29.2 | MIT |
| input-otp | 1.4.2 | MIT |
| jspdf | 4.2.1 | MIT |
| jspdf-autotable | 5.0.2 | MIT |
| lucide-react | 0.462.0 | ISC |
| next-themes | 0.3.0 | MIT |
| qrcode | 1.5.4 | MIT |
| react | 18.3.1 | MIT |
| react-day-picker | 8.10.1 | MIT |
| react-dom | 18.3.1 | MIT |
| react-hook-form | 7.61.1 | MIT |
| react-qr-code | 2.0.18 | MIT |
| react-resizable-panels | 2.1.9 | MIT |
| react-router-dom | 6.30.1 | MIT |
| recharts | 2.15.4 | MIT |
| sonner | 1.7.4 | MIT |
| tailwind-merge | 2.6.0 | MIT |
| tailwindcss-animate | 1.0.7 | MIT |
| vaul | 0.9.9 | MIT |
| xlsx | 0.18.5 | Apache-2.0 |
| zod | 3.25.76 | MIT |

## Arquivos de modelo

Os arquivos em `src/components/ui/` partem dos modelos do shadcn/ui (licença MIT, Copyright (c) 2023 shadcn)
e foram ajustados para o sistema. As partes vindas do modelo continuam sob a licença MIT; os ajustes seguem o
[LICENSE](LICENSE).
