# Gravar e conferir a entrega

## Triggers

- `src/core/export/`
- `src/main/ipc/process-csv-output-files.ts`
- `src/main/ipc/process-csv-delivery-selection.ts`
- `src/main/preload.ts`
- `src/renderer/ui/app-delivery.ts`

## Sub-features

Escolha de formato, bloqueio de caminho sem picker, gravação e releitura da entrega e privacidade de logs.

## How to get to it (user POV)

Depois de selecionar a planilha, escolha Excel em Arquivo final. Ao processar, confira a mensagem Arquivo salvo automaticamente e abra a entrega.

## Driving it with Electron

`pnpm smoke:electron-ui` tenta primeiro salvar sem seleção e verifica a recusa. Depois da seleção pela interface, o roteiro abre o arquivo real com ExcelJS, confere as células de Resultados e localiza a entrega no histórico recarregado. A prova rejeita formato não suportado e verifica que o log do processo principal não contém o caminho do arquivo nem o CNPJ completo.

## Gotchas

A planilha com formato incorreto não deve ser entregue. Use arquivos de entrada sintéticos quando guardar a evidência.
