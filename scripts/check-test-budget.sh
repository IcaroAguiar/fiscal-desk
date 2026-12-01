#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
base="$(git rev-parse --verify "${1:-origin/main}^{commit}")"
archive="$(mktemp -d)"
trap 'rm -rf "$archive"' EXIT
git archive "$base" | tar -x -C "$archive"

counter="$archive/scripts/test-budget.mjs"
if [[ -f "$counter" ]]; then
  node "$counter" --against "$archive/quality/test-budget.json"
else
  counter="scripts/test-budget.mjs"
fi
node "$counter" --json "$archive" --legacy > "$archive/original.json"
node "$counter" --json "$PWD" > "$archive/candidate.json"
node --input-type=module - "$archive" <<'JS'
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2];
const read = (file) => JSON.parse(readFileSync(join(root, file), "utf8"));
const original = read("original.json");
const candidate = read("candidate.json");
for (const field of ["files", "cases", "lines"]) {
  const total = (report) => Object.values(report).reduce((sum, group) => sum + group[field], 0);
  assert(total(candidate) <= total(original), `A suíte cresceu contra a base em ${field}.`);
}
JS
node scripts/test-budget.mjs
