# Avisos de componentes de terceiros

OmniFlow, criado e desenvolvido por Edton Braz (https://www.linkedin.com/in/edton-braz-8b61732a0).

O OmniFlow usa os componentes de código aberto abaixo. Eles **não** são de autoria de Edton Braz e continuam
sob as licenças de seus autores. O texto completo de cada licença acompanha o pacote na pasta
`node_modules/` (arquivos `LICENSE`, `LICENSE.md` ou `COPYING`). Esta lista cobre as dependências diretas da
interface e do servidor; as dependências delas seguem as próprias licenças, listadas em `package-lock.json`
e `composer.lock`.

## Componentes principais

| Componente | Uso no sistema | Licença |
|---|---|---|
| Laravel 13 | servidor, banco de dados, filas, agendador e API | MIT |
| React 19 e React DOM | base da interface | MIT |
| Vite | compilação da interface | MIT |
| Tailwind CSS 4 | estilos | MIT |
| shadcn/ui | modelos dos componentes de tela em `src/components/ui/` (código copiado e ajustado) | MIT |
| Radix UI | componentes acessíveis usados pelo shadcn/ui | MIT |
| TanStack Query | cache e sincronização dos dados | MIT |
| lucide-react | ícones | ISC |
| Recharts | gráficos | MIT |
| jsPDF e jspdf-autotable | PDFs de faturas, recibos e relatórios | MIT |
| SheetJS (xlsx) | importação e exportação de planilhas | Apache-2.0 |

## Serviços embutidos

| Componente | Uso no sistema | Licença |
|---|---|---|
| Evolution Go (Evolution Foundation) | API de WhatsApp instalada junto com o OmniFlow (`infra/evolution-go`). A imagem oficial ou o código-fonte oficial são usados sem alterações; a documentação oficial está copiada em `docs/evolution-go/oficial/` com `LICENSE` e `NOTICE` originais. "Evolution Go" e "Evolution Foundation" são marcas da Evolution Foundation, citadas apenas para indicar compatibilidade. | Apache-2.0 |
| PostgreSQL | banco interno da Evolution Go (contêiner oficial `postgres`) | PostgreSQL License |
| Calculadora de Tributos da Receita Federal (calculadora-rtc-regime-regular) | estimativa de CBS e IBS da reforma tributária (`infra/calculadora-rtc`, opcional). O código oficial é baixado e compilado sem alterações; a licença MIT original vai dentro da imagem em `/app/LICENSE`. Fonte: https://github.com/ReceitaFederal/calculadora-rtc-regime-regular | MIT |
| Laravel | backend do OmniFlow | MIT |

## Todas as dependências diretas

### Servidor (Composer)

| Pacote | Versão | Licença |
|---|---|---|
| laravel/framework | 13.39.0 | MIT |
| laravel/tinker | 3.0.2 | MIT |

### Interface (npm)

| Pacote | Versão | Licença |
|---|---|---|
| @hookform/resolvers | 7.0.0 | MIT |
| @radix-ui/react-accordion | 1.3.1 | MIT |
| @radix-ui/react-alert-dialog | 1.2.1 | MIT |
| @radix-ui/react-aspect-ratio | 1.2.0 | MIT |
| @radix-ui/react-avatar | 1.3.1 | MIT |
| @radix-ui/react-checkbox | 1.4.1 | MIT |
| @radix-ui/react-collapsible | 1.2.1 | MIT |
| @radix-ui/react-context-menu | 2.4.1 | MIT |
| @radix-ui/react-dialog | 1.3.1 | MIT |
| @radix-ui/react-dropdown-menu | 2.2.1 | MIT |
| @radix-ui/react-hover-card | 1.2.1 | MIT |
| @radix-ui/react-label | 2.1.17 | MIT |
| @radix-ui/react-menubar | 1.2.1 | MIT |
| @radix-ui/react-navigation-menu | 1.4.1 | MIT |
| @radix-ui/react-popover | 1.3.1 | MIT |
| @radix-ui/react-progress | 1.2.1 | MIT |
| @radix-ui/react-radio-group | 1.5.1 | MIT |
| @radix-ui/react-scroll-area | 1.4.0 | MIT |
| @radix-ui/react-select | 2.4.1 | MIT |
| @radix-ui/react-separator | 1.2.0 | MIT |
| @radix-ui/react-slider | 1.6.1 | MIT |
| @radix-ui/react-slot | 1.5.0 | MIT |
| @radix-ui/react-switch | 1.4.1 | MIT |
| @radix-ui/react-tabs | 1.2.1 | MIT |
| @radix-ui/react-toast | 1.3.1 | MIT |
| @radix-ui/react-toggle | 1.2.1 | MIT |
| @radix-ui/react-toggle-group | 1.2.1 | MIT |
| @radix-ui/react-tooltip | 1.4.1 | MIT |
| @tanstack/react-query | 5.105.0 | MIT |
| @types/file-saver | 2.0.7 | MIT |
| class-variance-authority | 0.7.1 | Apache-2.0 |
| clsx | 2.1.1 | MIT |
| cmdk | 1.1.1 | MIT |
| date-fns | 4.4.0 | MIT |
| embla-carousel-react | 8.6.0 | MIT |
| file-saver | 2.0.5 | MIT |
| framer-motion | 14.9.0 | MIT |
| input-otp | 1.5.0 | MIT |
| jspdf | 4.2.1 | MIT |
| jspdf-autotable | 5.0.9 | MIT |
| lucide-react | 1.66.0 | ISC |
| next-themes | 0.4.6 | MIT |
| qrcode | 1.5.4 | MIT |
| react | 19.3.1 | MIT |
| react-day-picker | 10.0.2 | MIT |
| react-dom | 19.3.1 | MIT |
| react-hook-form | 7.91.0 | MIT |
| react-qr-code | 2.2.0 | MIT |
| react-resizable-panels | 4.16.0 | MIT |
| react-router-dom | 7.18.5 | MIT |
| recharts | 3.10.1 | MIT |
| sonner | 2.0.8 | MIT |
| tailwind-merge | 3.7.0 | MIT |
| vaul | 1.1.2 | MIT |
| xlsx | 0.18.5 | Apache-2.0 |
| zod | 4.6.7 | MIT |

## Arquivos de modelo

Os arquivos em `src/components/ui/` partem dos modelos do shadcn/ui (licença MIT, Copyright (c) 2023 shadcn)
e foram ajustados para o sistema. As partes vindas do modelo continuam sob a licença MIT; os ajustes seguem o
[LICENSE](LICENSE).
