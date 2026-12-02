# Preparar a Base Pública Local

## Triggers

- `src/core/public-base/`
- `src/main/ipc/local-public-base.ipc.ts`
- `src/core/simples/adapters/local-public-base-simples-lookup.adapter.ts`
- `src/renderer/ui/app-local-public-base.ts`

## Sub-features

Preparo de índice, Data da Base, consentimento antes de consulta e reutilização da base local.

## How to get to it (user POV)

No Painel, escolha Base Pública Local. Prepare a base e confirme o aviso da data antes de processar.

## Driving it with Electron

Rode `FISCAL_DESK_SMOKE_PROVIDER=base-publica-local pnpm smoke:electron-ui`. Antes do preparo, a consulta sem aceite e a consulta com índice ausente são recusadas. O roteiro prepara a fixture pelo preload real e confirma o aviso no Painel. A entrega deve apresentar os valores fiscais do índice local.

## Gotchas

A fixture já traz Data da Base e consentimento sintético. O verificador não aciona descoberta ou download da base oficial.
