# Selecionar e processar uma planilha

## Triggers

- `src/core/ingestion/`
- `src/core/cnpj/`
- `src/core/app/process-csv.use-case.ts`
- `src/renderer/ui/app.ts`
- `src/main/ipc/process-csv.ipc.ts`

## Sub-features

Escolha de arquivo CSV ou XLSX, identificação da coluna de CNPJ, normalização e deduplicação. A linha inválida continua na entrega com estado próprio.

## How to get to it (user POV)

No Painel, escolha Selecionar planilha. Revise o provedor, o arquivo final e a coluna de CNPJ. Use Processar CNPJs.

## Driving it with Electron

Rode `pnpm smoke:electron-ui` com `FISCAL_DESK_SMOKE_INPUT_FORMAT=csv` e depois com `xlsx`, uma execução por vez. O diálogo aponta para a fixture sintética. Abra a captura e confira no XLSX cinco linhas, duas ocorrências do mesmo CNPJ, três CNPJs únicos e uma linha inválida.

## Gotchas

O Excel pode ocultar zeros à esquerda quando uma coluna está configurada como número. As provas conferem os dígitos e a ordem das células armazenadas.
