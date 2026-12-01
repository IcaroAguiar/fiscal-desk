#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
if command -v heavy >/dev/null && [[ "${FISCAL_DESK_VERIFY_QUEUED:-}" != 1 ]]; then
  exec env HEAVY_MAX_WAIT=2147483647 FISCAL_DESK_VERIFY_QUEUED=1 heavy bash "$0" "$@"
fi
if [[ $# != 0 ]]; then
  printf '%s\n' "Uso: qa/verify.sh" >&2
  exit 2
fi
evidence="$(mktemp -d "${TMPDIR:-/tmp}/fiscal-verify.XXXXXX")"
printf 'Evidência em %s\n' "$evidence"
if command -v corepack >/dev/null; then
  mkdir "$evidence/bin"
  corepack enable --install-directory "$evidence/bin" pnpm
  export PATH="$evidence/bin:$PATH"
fi
expected="$(node -p 'require("./package.json").packageManager.split("@").at(-1)')"
[[ "$(pnpm --version)" == "$expected" ]]
[[ -d node_modules ]] || { echo "Instale as dependências pelo pnpm do repositório."; exit 1; }
[[ -z "$(git status --porcelain)" ]] || { echo "Use um checkout limpo para provar o SHA."; exit 1; }
head="$(git rev-parse HEAD)"
[[ "$head" == "${FISCAL_DESK_VERIFY_EXPECTED_SHA:-$head}" ]] || { echo "O checkout mudou antes da verificação."; exit 1; }
printf '%s\n' "$head" > "$evidence/sha"
pnpm lint
pnpm typecheck
node scripts/test-budget.mjs
export FISCAL_DESK_E2E_OUTPUT_DIR="$evidence"
pnpm test:e2e | tee "$evidence/output.log"
[[ "$(git rev-parse HEAD)" == "$head" && -z "$(git status --porcelain)" ]] || {
  echo "O checkout mudou durante a verificação."
  exit 1
}
