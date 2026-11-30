import type { E2eStep } from "../../scripts/e2e-all";
import { SIMPLES_PROVIDER } from "../../src/core/simples/simples-provider.names";

export default [
  {
    name: "core-csv-mock-provider",
    command: "pnpm",
    args: ["smoke:real-csv"],
    env: { SMOKE_PROVIDER: SIMPLES_PROVIDER.MOCK },
    validates: [
      "CSV ingestion with a real fixture",
      "CNPJ normalization and validation",
      "deduplication and CSV output",
      "offline mock provider",
    ],
  },
  {
    name: "core-csv-local-public-base-provider",
    command: "pnpm",
    args: ["smoke:real-csv"],
    env: { SMOKE_PROVIDER: SIMPLES_PROVIDER.BASE_PUBLICA_LOCAL },
    validates: [
      "Base Publica Local preparation with consent",
      "CSV ingestion against local public-base index",
      "provider lookup without network dependency",
    ],
  },
] satisfies E2eStep[];
