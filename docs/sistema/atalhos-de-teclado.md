# Atalhos de teclado

O botão **Atalhos** no fim do menu lateral mostra a lista. Eles valem em todas as telas com o menu lateral.

| Teclas | O que faz |
|---|---|
| Ctrl+K (⌘+K no Mac) | Abre a paleta de comandos: ir a qualquer tela, novo atendimento, novo contato, sair (o campo "Buscar telas e ações" da barra superior abre a mesma paleta) |
| G e depois D | Painel |
| G e depois T | Atendimentos |
| G e depois C | Contatos |
| G e depois S | Configurações (só administradores da empresa) |
| / | Vai para o campo de busca da tela |
| ? | Mostra a lista de atalhos |
| Esc | Fecha a janela aberta |
| Enter / Shift+Enter | No atendimento: envia / quebra a linha |

Aperte uma tecla depois da outra (não juntas), com até 1 segundo entre elas. Os atalhos não valem enquanto
você digita num campo de texto ou com uma janela aberta, para não atrapalhar a escrita.

Código: `src/hooks/useKeyboardShortcuts.ts` (ligado no menu lateral), `src/components/CommandPalette.tsx` e
`src/components/KeyboardShortcutsHelp.tsx`.
