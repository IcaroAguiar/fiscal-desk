import assert from "node:assert/strict";
import { access, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { parse } from "csv-parse/sync";
import ExcelJS from "exceljs";
import {
  _electron as electron,
  type ElectronApplication,
  type Page,
} from "playwright";
import { preview, type PreviewServer } from "vite";

import { FileProcessExecutionLedger } from "../src/main/execution/file-process-execution-ledger";
import {
  FISCAL_DESK_DISABLE_COMPLETION_DIALOG_ENV,
  FISCAL_DESK_DISABLE_DEVTOOLS_ENV,
  FISCAL_DESK_DEV_SERVER_URL_ENV,
  FISCAL_DESK_USER_DATA_DIR_ENV,
} from "../src/main/runtime-env";
import type { ProcessExecutionHistoryItem } from "../src/main/types";
import {
  PROCESS_CSV_INPUT_FORMAT,
  type ProcessCsvInputFormat,
} from "../src/core/app/process-csv.types";
import {
  SIMPLES_PROVIDER,
  type SimplesProviderName,
} from "../src/core/simples/simples-provider.names";

const fixturePath = fileURLToPath(
  new URL("../test/fixtures/smoke/cnpjs-sinteticos-smoke.csv", import.meta.url),
);
const localPublicBaseFixturePath = fileURLToPath(
  new URL("../test/fixtures/smoke/base-publica-local.csv", import.meta.url),
);
const smokeProvider = resolveSmokeProvider(
  process.env.FISCAL_DESK_SMOKE_PROVIDER,
);
const smokeInputFormat = resolveSmokeInputFormat(
  process.env.FISCAL_DESK_SMOKE_INPUT_FORMAT,
);
const tempDir = await mkdtemp(join(tmpdir(), "fiscal-desk-electron-smoke-"));
const userDataDir = join(tempDir, "user-data");
const sourceFilePath = join(tempDir, `entrada.${smokeInputFormat}`);
const fixtureCsv = await readFile(fixturePath, "utf8");
const localPublicBaseCsv = await readFile(localPublicBaseFixturePath, "utf8");
const sourceContent = await createSmokeInputFile(
  sourceFilePath,
  fixtureCsv,
  smokeInputFormat,
);
let server: PreviewServer | null = null;
let electronApp: ElectronApplication | null = null;

await seedInterruptedExecution();

try {
  server = await preview({
    root: resolve("src/renderer"),
    configFile: false,
    build: { outDir: resolve("dist") },
    preview: { host: "127.0.0.1", port: 0, strictPort: true },
  });
  const address = server.httpServer?.address();
  if (!address || typeof address === "string") {
    throw new Error(
      "Não foi possível servir o renderer compilado em loopback.",
    );
  }

  const electronEnvironment: NodeJS.ProcessEnv = {
    ...process.env,
    ELECTRON_ENABLE_LOGGING: "1",
    ELECTRON_ENABLE_STACK_DUMPING: "1",
    [FISCAL_DESK_DISABLE_COMPLETION_DIALOG_ENV]: "1",
    [FISCAL_DESK_DISABLE_DEVTOOLS_ENV]: "1",
    [FISCAL_DESK_DEV_SERVER_URL_ENV]: `http://127.0.0.1:${address.port}`,
    [FISCAL_DESK_USER_DATA_DIR_ENV]: userDataDir,
  };
  delete electronEnvironment.ELECTRON_RUN_AS_NODE;
  electronApp = await electron.launch({
    args: createElectronLaunchArgs(),
    env: electronEnvironment,
  });

  let mainOutput = "";
  for (const stream of [
    electronApp.process().stdout,
    electronApp.process().stderr,
  ]) {
    stream?.on("data", (chunk: Buffer) => {
      mainOutput += chunk.toString();
    });
  }
  const page = await electronApp.firstWindow();
  await page.waitForSelector("text=Fiscal Desk", { timeout: 20_000 });
  assert.equal(
    await electronApp.evaluate(({ app }) => app.getPath("userData")),
    userDataDir,
  );
  assert.equal(await page.evaluate(() => typeof require), "undefined");
  const windowSecurity = await electronApp.evaluate(({ BrowserWindow }) => {
    const contents = BrowserWindow.getAllWindows()[0]?.webContents as {
      getLastWebPreferences(): Record<string, unknown>;
    };
    const { contextIsolation, nodeIntegration, sandbox } =
      contents.getLastWebPreferences();
    return { contextIsolation, nodeIntegration, sandbox };
  });
  assert.deepEqual(windowSecurity, {
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
  });
  const historyBefore = await page.evaluate(() =>
    window.appBridge.listExecutions(),
  );
  assert.equal(historyBefore.length, 1);
  assert.equal(historyBefore[0]?.status, "CANCELLED");
  const ledgerKey = historyBefore[0]?.ledgerKey;
  assert(ledgerKey);
  await checkIpcRejections(page, ledgerKey);

  if (smokeProvider === SIMPLES_PROVIDER.BASE_PUBLICA_LOCAL) {
    await page.evaluate(
      async ({ content, sourceFilePath }) => {
        const result = await window.appBridge.prepareLocalPublicBase({
          content,
          consent: {
            accepted: true,
            acceptedAt: new Date().toISOString(),
            baseDateAcknowledged: "2026-05-20",
            stalenessWarningAcknowledged:
              "Fixture local de smoke com Data da Base 2026-05-20.",
          },
          sourceFileName: "base-publica-local.csv",
          sourceFilePath,
        });

        if (result.status.state !== "ready") {
          throw new Error("Base Publica Local nao ficou pronta no smoke.");
        }
      },
      {
        content: localPublicBaseCsv,
        sourceFilePath: localPublicBaseFixturePath,
      },
    );
    await page.reload();
    await page.waitForSelector("text=Fiscal Desk", { timeout: 20_000 });
  }
  if (smokeProvider !== SIMPLES_PROVIDER.BASE_PUBLICA_LOCAL) {
    await page.selectOption('[data-field="provider"]', smokeProvider);
  }
  await checkChangedSource(page, ledgerKey);
  await page.selectOption('[data-field="delivery-format"]', "xlsx");
  await page.click('[data-view="historico"]');
  await page.waitForSelector('[data-action="resume-execution"]', {
    timeout: 20_000,
  });
  await checkPendingExport(electronApp, page);
  await page.click('[data-action="resume-execution"]');
  if (smokeProvider === SIMPLES_PROVIDER.BASE_PUBLICA_LOCAL) {
    await page.waitForFunction(() => {
      const provider = document.querySelector<HTMLSelectElement>(
        '[data-field="provider"]',
      );
      const notice = document.querySelector<HTMLElement>(
        '[data-slot="local-public-base-notice-panel"]',
      );
      return (
        provider?.value === "base-publica-local" &&
        notice !== null &&
        notice.style.display !== "none"
      );
    });
    await page.click('[data-view="painel"]');
    await page.check('[data-field="local-public-base-notice"]');
    await page.click('[data-view="historico"]');
    await page.click('[data-action="resume-execution"]');
  }
  await page.waitForFunction(() =>
    document
      .querySelector('[data-slot="execution-resume"]')
      ?.textContent?.includes("1 CNPJ retomado"),
  );
  const history = await page.evaluate(() => window.appBridge.listExecutions());
  const latestHistory = history[0];

  if (!latestHistory) {
    throw new Error("Historico local nao refletiu a execucao retomada.");
  }

  const uiMessage = await page.locator('[data-slot="message"]').textContent();

  assertElectronSmokeHistory(latestHistory, uiMessage);
  await access(latestHistory.checkpointPath);
  await assert.rejects(
    () =>
      page.evaluate((key) => window.appBridge.resumeExecution(key), ledgerKey),
    /execucoes concluidas com sucesso ficam apenas no historico/iu,
  );

  const screenshotPath = join(tempDir, "resultado.png");
  const savedWorkbook = await checkTrustedDelivery(
    electronApp,
    page,
    screenshotPath,
  );
  await checkExclusiveExecution(page);
  await checkInterruption(page);
  await checkReceitaConsent(page);
  const productLogs = mainOutput
    .match(/^\[csv\].*(?:\n[ \t]+.*)*/gmu)
    ?.join("\n");
  assert(
    productLogs?.includes("[csv] processamento iniciado"),
    "O roteiro precisa passar pelo processo principal.",
  );
  for (const privateValue of [
    basename(tempDir),
    "11222333000181",
    "11.222.333/0001-81",
    "98765432000198",
    "98.765.432/0001-98",
    "12345678000195",
    "12.345.678/0001-95",
  ]) {
    assert(
      !productLogs?.includes(privateValue),
      "O log do produto expôs um identificador da fixture.",
    );
  }
  assert(
    !/\b(?:sourceFilePath|savedPath|outputPath|checkpointPath)\s*:/u.test(
      productLogs ?? "",
    ),
    "O log do produto expôs um campo de caminho.",
  );

  console.log(
    JSON.stringify(
      {
        status: "pass",
        app: "electron",
        provider: smokeProvider,
        deliveryFormat: "xlsx",
        inputFormat: smokeInputFormat,
        sourceFilePath,
        savedPath: savedWorkbook,
        screenshotPath,
        blockedUntrustedSave: latestHistory.outputPath === null,
        checkpointPath: latestHistory.checkpointPath,
        runId: latestHistory.runId,
        historyCount: history.length,
        uiMessage,
        uiResumeText: await page
          .locator('[data-slot="execution-resume"]')
          .textContent(),
        summary: latestHistory.summary,
      },
      null,
      2,
    ),
  );
} finally {
  try {
    await electronApp?.close();
  } finally {
    await server?.close();
  }
}

async function checkIpcRejections(page: Page, ledgerKey: string) {
  const csv = "cnpj\n11222333000181\n";
  await assert.rejects(
    () =>
      page.evaluate(
        ({ file, content }) => window.appBridge.autoSaveCsvFile(file, content),
        { file: sourceFilePath, content: csv },
      ),
    /origem não foi validado/iu,
  );
  await assert.rejects(access(join(tempDir, "entrada-processado.csv")), {
    code: "ENOENT",
  });
  await assert.rejects(
    () =>
      page.evaluate(
        (content) =>
          window.appBridge.processCsv({
            content,
            provider: "base-publica-local",
          }),
        csv,
      ),
    /aviso de Data da Base/iu,
  );
  await assert.rejects(
    () =>
      page.evaluate(
        (content) =>
          window.appBridge.processCsv({
            content,
            provider: "base-publica-local",
            acceptedLocalPublicBaseNotice: true,
          }),
        csv,
      ),
    /Base Pública Local/iu,
  );
  await assert.rejects(
    () =>
      page.evaluate(() => window.appBridge.resumeExecution("../desconhecida")),
    /identificador de ledger invalido/iu,
  );
  await assert.rejects(
    () =>
      page.evaluate(
        (content) =>
          window.appBridge.processCsv({
            content,
            provider: "mock",
            deliveryFormat: "exe" as "csv",
          }),
        csv,
      ),
    /formato|entrega/iu,
  );
  await assert.rejects(
    () =>
      page.evaluate(
        (key) =>
          window.appBridge.resumeExecution(
            key,
            undefined,
            false,
            "planilha-sem-artefato" as never,
          ),
        ledgerKey,
      ),
    /entrega/iu,
  );
  const after = await page.evaluate(() => window.appBridge.listExecutions());
  assert.equal(after.length, 1);
  assert.equal(after[0]?.status, "CANCELLED");
}

async function checkExclusiveExecution(page: Page) {
  const outcomes = await page.evaluate(async () => {
    const results = await Promise.allSettled([
      window.appBridge.processCsv({
        content: "cnpj\n11222333000181\n",
        provider: "mock",
      }),
      window.appBridge.processCsv({
        content: "cnpj\n12345678000195\n",
        provider: "mock",
      }),
    ]);
    return results.map((result) =>
      result.status === "fulfilled"
        ? { status: result.status, value: result.value.runStatus }
        : { status: result.status, value: String(result.reason) },
    );
  });
  assert.equal(
    outcomes.filter(({ status }) => status === "fulfilled").length,
    1,
  );
  assert.equal(
    outcomes.find(({ status }) => status === "fulfilled")?.value,
    "SUCCESS",
  );
  assert.match(
    outcomes.find(({ status }) => status === "rejected")?.value ?? "",
    /processamento em andamento/iu,
  );
}

async function checkInterruption(page: Page) {
  const outcomes = await page.evaluate(async () => {
    const results = [];
    for (const action of ["pauseProcessing", "cancelProcessing"] as const) {
      const [run, accepted] = await Promise.all([
        window.appBridge.processCsv({
          content: `cnpj;observacao\n11222333000181;${action}\n`,
          provider: "mock",
        }),
        window.appBridge[action](),
      ]);
      results.push({ accepted, status: run.runStatus });
    }
    return results;
  });
  assert.deepEqual(outcomes, [
    { accepted: true, status: "CANCELLED" },
    { accepted: true, status: "CANCELLED" },
  ]);
}

async function checkReceitaConsent(page: Page) {
  // A planilha sem linhas mantém esta prova na fronteira do IPC.
  const emptySheet = "cnpj\n";
  await assert.rejects(
    () =>
      page.evaluate(
        (content) =>
          window.appBridge.processCsv({
            content,
            provider: "receita-web-parallel-experimental",
          }),
        emptySheet,
      ),
    /modo experimental/iu,
  );
  const inputPath = join(tempDir, "entrada-sem-linhas.csv");
  await writeFile(inputPath, emptySheet);
  const ledger = new FileProcessExecutionLedger(
    join(userDataDir, "execution-ledgers"),
  );
  const run = await ledger.startRun({
    cnpjColumn: "cnpj",
    inputContent: emptySheet,
    inputFormat: "csv",
    providerName: "receita-web-parallel-experimental",
    sourceFilePath: inputPath,
  });
  await run.setTotalUniqueLookups(1);
  await run.finish({ status: "CANCELLED", outputPath: null, summary: null });
  const resumable = await page.evaluate(async () =>
    (await window.appBridge.listExecutions()).find(
      (item) => item.providerName === "receita-web-parallel-experimental",
    ),
  );
  assert(resumable?.canResume);
  await assert.rejects(
    () =>
      page.evaluate(
        (key) => window.appBridge.resumeExecution(key, "csv"),
        resumable.ledgerKey,
      ),
    /modo experimental/iu,
  );
}

async function checkChangedSource(page: Page, ledgerKey: string) {
  await writeFile(sourceFilePath, "entrada sintética alterada");
  try {
    if (smokeProvider === SIMPLES_PROVIDER.BASE_PUBLICA_LOCAL) {
      await assert.rejects(
        () =>
          page.evaluate(
            (key) => window.appBridge.resumeExecution(key, "xlsx"),
            ledgerKey,
          ),
        /aviso de Data da Base/iu,
      );
    }
    await assert.rejects(
      () =>
        page.evaluate(
          (key) => window.appBridge.resumeExecution(key, "xlsx", true),
          ledgerKey,
        ),
      /original mudou desde o checkpoint/iu,
    );
  } finally {
    await writeFile(sourceFilePath, sourceContent);
  }
  const after = await page.evaluate(() => window.appBridge.listExecutions());
  assert.equal(after.length, 1);
  assert.equal(after[0]?.status, "CANCELLED");
}

async function checkPendingExport(app: ElectronApplication, page: Page) {
  const path = join(tempDir, "pendencias.csv");
  await app.evaluate(({ dialog }, path) => {
    const original = dialog.showSaveDialog;
    dialog.showSaveDialog = async () => {
      dialog.showSaveDialog = original;
      return { canceled: false, filePath: path };
    };
  }, path);
  await page
    .getByRole("button", { name: "Exportar pendências", exact: true })
    .click();
  await page.waitForFunction(() =>
    document
      .querySelector('[data-slot="message"]')
      ?.textContent?.includes("pendentes"),
  );
  const rows = parse(await readFile(path, "utf8"), {
    bom: true,
    columns: true,
    delimiter: ";",
    skip_empty_lines: true,
  });
  assert.deepEqual(rows, [
    { cnpj: "98765432000198" },
    { cnpj: "12345678000195" },
  ]);
}

async function checkTrustedDelivery(
  app: ElectronApplication,
  page: Page,
  screenshotPath: string,
) {
  const output = join(tempDir, "entrada-processado.xlsx");
  await assert.rejects(access(output), { code: "ENOENT" });
  await app.evaluate(({ dialog }, source) => {
    const original = dialog.showOpenDialog;
    dialog.showOpenDialog = async () => {
      dialog.showOpenDialog = original;
      return { canceled: false, filePaths: [source] };
    };
  }, sourceFilePath);
  await page.click('[data-view="painel"]');
  await page.locator('[data-action="pick-file"]').click();
  await page.waitForFunction(() =>
    document
      .querySelector('[data-slot="message"]')
      ?.textContent?.includes("pronto"),
  );
  await page
    .getByRole("button", { name: "Processar CNPJs", exact: true })
    .click();
  await page.waitForFunction(() =>
    document
      .querySelector('[data-slot="message"]')
      ?.textContent?.includes("Arquivo salvo automaticamente."),
  );

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(output);
  const rows = workbook.getWorksheet("Resultados");
  assert(rows);
  assert.equal(rows.rowCount, 6);
  const column = (name: string) => {
    const match = rows.getRow(1).values;
    assert(Array.isArray(match));
    const index = match.indexOf(name);
    assert(index > 0, `Coluna ausente: ${name}`);
    return index;
  };
  const cnpj = column("cnpj_normalizado");
  const status = column("status");
  assert.deepEqual(
    [2, 3, 4, 5].map((row) => rows.getCell(row, cnpj).value),
    ["11222333000181", "98765432000198", "12345678000195", "11222333000181"],
  );
  assert.deepEqual(
    [2, 3, 4, 5, 6].map((row) => rows.getCell(row, status).value),
    [
      "SUCCESS",
      smokeProvider === SIMPLES_PROVIDER.MOCK ? "NOT_FOUND" : "SUCCESS",
      "SUCCESS",
      "SUCCESS",
      "INVALID_CNPJ",
    ],
  );
  assert.equal(rows.getCell(2, column("simples_nacional")).value, "Sim");
  await page.screenshot({ path: screenshotPath });
  await page.reload();
  const persisted = await page.evaluate(() =>
    window.appBridge.listExecutions(),
  );
  const completed = persisted.find(({ outputPath }) => outputPath === output);
  assert.equal(completed?.status, "SUCCESS");
  assert.equal(completed?.canResume, false);
  return output;
}

function assertElectronSmokeHistory(
  history: ProcessExecutionHistoryItem,
  uiMessage: string | null,
): void {
  if (history.status !== "SUCCESS") {
    throw new Error(`Esperado SUCCESS, recebido ${history.status}`);
  }

  if (history.outputPath !== null) {
    throw new Error(
      `Smoke Electron nao deve auto-salvar sem file picker, recebido ${history.outputPath}`,
    );
  }

  if (!uiMessage?.includes("auto-save foi ignorado")) {
    throw new Error(
      `Smoke Electron nao informou bloqueio de auto-save: ${uiMessage}`,
    );
  }

  if (!history.checkpointPath) {
    throw new Error("Smoke Electron nao gerou ledger de checkpoint.");
  }

  if (!history.summary) {
    throw new Error("Smoke Electron nao gravou summary no historico.");
  }

  if (history.canResume) {
    throw new Error("Execucao SUCCESS nao deve ficar retomavel no historico.");
  }

  if (history.summary.totalCnpjsRetomados < 1) {
    throw new Error("Smoke Electron nao retomou checkpoint preexistente.");
  }

  if (history.summary.totalLinhas !== 5) {
    throw new Error(
      `Esperado 5 linhas, recebido ${history.summary.totalLinhas}`,
    );
  }

  if (history.summary.totalCnpjsUnicosConsultados !== 3) {
    throw new Error(
      `Esperado 3 CNPJs unicos, recebido ${history.summary.totalCnpjsUnicosConsultados}`,
    );
  }
}

async function seedInterruptedExecution(): Promise<void> {
  const ledger = new FileProcessExecutionLedger(
    join(userDataDir, "execution-ledgers"),
  );
  const run = await ledger.startRun({
    cnpjColumn: "cnpj",
    inputContent: sourceContent,
    inputFormat: smokeInputFormat,
    providerName: smokeProvider,
    sourceFilePath,
  });

  await run.setTotalUniqueLookups(3);
  await run.saveLookup({
    cnpj: "11222333000181",
    simplesNacional: true,
    simei: false,
    source: smokeProvider,
    status: "SUCCESS",
  });
  await run.finish({
    status: "CANCELLED",
    outputPath: null,
    summary: null,
  });
}

function resolveSmokeProvider(value: string | undefined): SimplesProviderName {
  if (value === SIMPLES_PROVIDER.BASE_PUBLICA_LOCAL) {
    return SIMPLES_PROVIDER.BASE_PUBLICA_LOCAL;
  }

  return SIMPLES_PROVIDER.MOCK;
}

function createElectronLaunchArgs(): string[] {
  if (process.platform !== "linux") {
    return ["."];
  }

  return ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "."];
}

function resolveSmokeInputFormat(
  value: string | undefined,
): ProcessCsvInputFormat {
  return value === PROCESS_CSV_INPUT_FORMAT.XLSX
    ? PROCESS_CSV_INPUT_FORMAT.XLSX
    : PROCESS_CSV_INPUT_FORMAT.CSV;
}

async function createSmokeInputFile(
  filePath: string,
  csv: string,
  inputFormat: ProcessCsvInputFormat,
): Promise<string | Uint8Array> {
  if (inputFormat === PROCESS_CSV_INPUT_FORMAT.CSV) {
    await writeFile(filePath, csv, "utf8");
    return csv;
  }

  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet("entrada");

  for (const row of csv
    .trim()
    .split(/\r?\n/)
    .map((line) => line.split(";"))) {
    worksheet.addRow(row);
  }

  const bytes = await workbook.xlsx.writeBuffer();
  const content = new Uint8Array(bytes);
  await writeFile(filePath, content);
  return content;
}
