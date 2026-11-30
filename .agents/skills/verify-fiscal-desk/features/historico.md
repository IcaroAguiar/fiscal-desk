# Retomar e exportar pendências

## Triggers

- `src/main/execution/`
- `src/main/ipc/process-csv.ipc.ts`
- `src/renderer/ui/app-history-view.ts`
- `src/core/app/process-execution-ledger.port.ts`

## Sub-features

Histórico local, checkpoint por entrada, retomada, pendências, uma execução ativa por vez, pausa e cancelamento.

## How to get to it (user POV)

Abra Histórico. Em uma execução interrompida, escolha Exportar pendências ou Retomar.

## Driving it with Electron

`pnpm smoke:electron-ui` abre um perfil com uma execução sintética interrompida. Faça exportar o CSV de pendências e confira dois CNPJs ainda sem consulta. O roteiro tenta retomar com o arquivo alterado, repõe o conteúdo original e confirma a retomada de um CNPJ. Depois da conclusão, a execução fica no histórico e a retomada é recusada. Pausa e cancelamento interrompem a consulta pelo IPC e o resultado fica com estado CANCELLED.

## Gotchas

O auto-save depende do arquivo selecionado nesta sessão. Uma retomada pode concluir a consulta e informar que não gravou a entrega.
