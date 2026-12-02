import type { E2eStep } from "../../scripts/e2e-all";
import { PROCESS_CSV_INPUT_FORMAT } from "../../src/core/app/process-csv.types";
import { SIMPLES_PROVIDER } from "../../src/core/simples/simples-provider.names";

export default [
  {
    name: "electron-csv-mock-xlsx-delivery",
    command: "tsx",
    args: ["scripts/smoke-electron-ui.ts"],
    env: {
      FISCAL_DESK_SMOKE_INPUT_FORMAT: PROCESS_CSV_INPUT_FORMAT.CSV,
      FISCAL_DESK_SMOKE_PROVIDER: SIMPLES_PROVIDER.MOCK,
    },
    validates: [
      "Electron runtime with CSV input",
      "mock provider selection",
      "checkpoint resume and execution history",
      "XLSX autosave delivery",
    ],
  },
  {
    name: "electron-csv-local-public-base-xlsx-delivery",
    command: "tsx",
    args: ["scripts/smoke-electron-ui.ts"],
    env: {
      FISCAL_DESK_SMOKE_INPUT_FORMAT: PROCESS_CSV_INPUT_FORMAT.CSV,
      FISCAL_DESK_SMOKE_PROVIDER: SIMPLES_PROVIDER.BASE_PUBLICA_LOCAL,
    },
    validates: [
      "Electron runtime with CSV input",
      "Base Publica Local consent and ready status",
      "checkpoint resume and execution history",
      "XLSX autosave delivery",
    ],
  },
  {
    name: "electron-xlsx-mock-xlsx-delivery",
    command: "tsx",
    args: ["scripts/smoke-electron-ui.ts"],
    env: {
      FISCAL_DESK_SMOKE_INPUT_FORMAT: PROCESS_CSV_INPUT_FORMAT.XLSX,
      FISCAL_DESK_SMOKE_PROVIDER: SIMPLES_PROVIDER.MOCK,
    },
    validates: [
      "Electron runtime with XLSX input",
      "mock provider selection",
      "checkpoint resume and execution history",
      "XLSX autosave delivery",
    ],
  },
  {
    name: "electron-xlsx-local-public-base-xlsx-delivery",
    command: "tsx",
    args: ["scripts/smoke-electron-ui.ts"],
    env: {
      FISCAL_DESK_SMOKE_INPUT_FORMAT: PROCESS_CSV_INPUT_FORMAT.XLSX,
      FISCAL_DESK_SMOKE_PROVIDER: SIMPLES_PROVIDER.BASE_PUBLICA_LOCAL,
    },
    validates: [
      "Electron runtime with XLSX input",
      "Base Publica Local consent and ready status",
      "checkpoint resume and execution history",
      "XLSX autosave delivery",
    ],
  },
] satisfies E2eStep[];
