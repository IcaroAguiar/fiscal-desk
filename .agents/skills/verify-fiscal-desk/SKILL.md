---
name: verify-fiscal-desk
description: Confirme os fluxos reais do Fiscal Desk no Electron ao alterar ingestão de CSV e XLSX, Base Pública Local, retomada, entrega ou privacidade do histórico e da saída.
---

# Verificar o Fiscal Desk

## Launch

Use um checkout limpo. Com Node 22 e o pnpm declarado no `package.json`, rode `pnpm install --frozen-lockfile` e `qa/verify.sh`. O comando mede o orçamento, compila main, preload e renderer e abre cada cenário em sequência. O Electron usa um perfil descartável, o renderer compilado usa loopback e a fixture usa os provedores locais que fazem parte do aplicativo.

O app local abre sem conta. Use apenas os CNPJs sintéticos da fixture. O verificador cobre `mock` e `base-publica-local`. A consulta assistida e o uso de provedores online ficam fora da execução determinística.

## Doctor

Confira o commit em `sha` no diretório de evidência. O hook confere se os refs enviados apontam para o checkout atual e roda lint e TypeScript antes de iniciar a suíte. Cada cenário do Electron confere sandbox e isolamento da janela, confirma o próprio `userData`, espera a janela do Fiscal Desk e lê o histórico pelo preload antes de agir. A primeira execução cancelada e a contagem de checkpoints precisam bater com a fixture.

## Drive

Escolha os fluxos pelos [Triggers](features/README.md). O roteiro completo exercita quatro combinações de formato de entrada e provedor, uma de cada vez. O smoke de Electron usa o diálogo de arquivo com o caminho sintético, a seleção e o processamento pela interface e o IPC real para ler e escrever os arquivos.

## Evidence

Abra `e2e-all-report.json` e `output.log` no diretório anunciado pelo verificador. O relatório deve indicar `pass` e cada cenário do Electron informa onde ficaram o XLSX gravado e a captura `resultado.png`. Abra a captura. O histórico deve voltar após recarregar e apontar para o arquivo reaberto pela prova. A mesma execução deve mostrar a recusa de auto-save quando a origem ainda não foi selecionada.

## Cleanup

O smoke fecha o Electron e o servidor de loopback ao terminar, inclusive quando falha. O runner usa apenas arquivos sintéticos e conserva os relatórios e as entregas na pasta temporária. Rode um cenário de Electron por vez.

## Helpers

- `qa/verify.sh` roda os testes e os roteiros declarados por glob.
- `pnpm smoke:electron-ui` compila e trabalha pelo aplicativo. Use `FISCAL_DESK_SMOKE_PROVIDER=base-publica-local` e `FISCAL_DESK_SMOKE_INPUT_FORMAT=xlsx` para escolher a combinação afetada.
- `pnpm smoke:real-csv` lê e confere uma planilha sintética no core, com `SMOKE_PROVIDER=mock` ou `SMOKE_PROVIDER=base-publica-local`.

O `pnpm install` instala o pre-push padrão para rodar a suíte em `git push`. Em checkout com um hook próprio, `git -c core.hooksPath=.githooks push` aciona o mesmo roteiro para aquele push.
