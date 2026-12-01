import { spawn } from "node:child_process";
import { glob, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export type E2eStep = {
  name: string;
  command: string;
  args: string[];
  env?: Record<string, string>;
  validates: string[];
};

type E2eStepResult = {
  name: string;
  command: string;
  status: "pass" | "fail";
  durationMs: number;
  validates: string[];
  exitCode: number | null;
  signal: NodeJS.Signals | null;
};

const pnpmCommand = process.platform === "win32" ? "pnpm.cmd" : "pnpm";
const outputDir = resolve(
  process.env.FISCAL_DESK_E2E_OUTPUT_DIR ?? join(tmpdir(), "fiscal-desk-e2e"),
);
const visualSmokeOutputDir = join(outputDir, "visual-smoke");

const flowRoot = fileURLToPath(new URL("../qa/flows/", import.meta.url));
const files = await Array.fromAsync(glob("*.flow.ts", { cwd: flowRoot }));
if (files.length === 0)
  throw new Error("Nenhum roteiro de aplicativo encontrado.");
const flows = await Promise.all(
  files.sort().map(async (file) => {
    const module: { default: E2eStep[] } = await import(
      pathToFileURL(join(flowRoot, file)).href
    );
    return module.default;
  }),
);
const steps: E2eStep[] = [
  {
    name: "contracts-and-coverage",
    command: pnpmCommand,
    args: ["test:coverage"],
    validates: [
      "unit and integration contracts",
      "coverage summary for src/**/*.{ts,tsx}",
    ],
  },
  {
    name: "runtime-build",
    command: pnpmCommand,
    args: ["build"],
    validates: ["renderer production build", "Electron main/preload build"],
  },
  ...flows.flat(),
];

await mkdir(outputDir, { recursive: true });

const startedAt = new Date().toISOString();
const results: E2eStepResult[] = [];

for (const step of steps) {
  const started = Date.now();
  const result = await runStep(step);
  results.push({
    name: step.name,
    command: formatCommand(step),
    status: result.exitCode === 0 ? "pass" : "fail",
    durationMs: Date.now() - started,
    validates: step.validates,
    exitCode: result.exitCode,
    signal: result.signal,
  });

  if (result.exitCode !== 0) {
    await writeReports("fail", startedAt, new Date().toISOString(), results);
    process.exit(result.exitCode ?? 1);
  }
}

await writeReports("pass", startedAt, new Date().toISOString(), results);

function runStep(
  step: E2eStep,
): Promise<{ exitCode: number | null; signal: NodeJS.Signals | null }> {
  return new Promise((resolveStep, reject) => {
    const command =
      process.platform === "win32" && step.command === "tsx"
        ? "tsx.cmd"
        : step.command;
    const child = spawn(command, step.args, {
      env: {
        ...process.env,
        VISUAL_SMOKE_OUTPUT_DIR: visualSmokeOutputDir,
        ...step.env,
      },
      shell: process.platform === "win32",
      stdio: "inherit",
    });

    child.on("error", reject);
    child.on("close", (exitCode, signal) => resolveStep({ exitCode, signal }));
  });
}

async function writeReports(
  status: "pass" | "fail",
  startedAt: string,
  completedAt: string,
  results: E2eStepResult[],
): Promise<void> {
  const report = {
    status,
    startedAt,
    completedAt,
    outputDir,
    coverage: {
      quantitativeCoverageIsSignalOnly: true,
      functionalAcceptanceRequiresRuntimeSmokes: true,
    },
    exclusions: [
      "Receita Web live/massiva: modo assistido/experimental, validacao manual separada",
      "cnpja-open live: provider externo opt-in sujeito a rede/rate limit",
      "publish, signing, notarization, updater real, telemetry and diagnostic sending",
    ],
    results,
  };

  await writeFile(
    join(outputDir, "e2e-all-report.json"),
    JSON.stringify(report, null, 2) + "\n",
    "utf8",
  );
  await writeFile(
    join(outputDir, "e2e-all-report.md"),
    renderMarkdown(report),
    "utf8",
  );

  console.log(JSON.stringify(report, null, 2));
}

function renderMarkdown(report: {
  status: "pass" | "fail";
  startedAt: string;
  completedAt: string;
  outputDir: string;
  exclusions: string[];
  results: E2eStepResult[];
}): string {
  const lines = [
    "# Fiscal Desk E2E Report",
    "",
    `Status: ${report.status}`,
    `Started at: ${report.startedAt}`,
    `Completed at: ${report.completedAt}`,
    `Output dir: ${report.outputDir}`,
    "",
    "## Steps",
    "",
    "| Step | Status | Duration | Validates |",
    "|---|---:|---:|---|",
    ...report.results.map(
      (result) =>
        `| \`${result.name}\` | ${result.status} | ${result.durationMs} ms | ${result.validates.join("; ")} |`,
    ),
    "",
    "## Exclusions",
    "",
    ...report.exclusions.map((item) => `- ${item}`),
    "",
  ];

  return lines.join("\n");
}

function formatCommand(step: E2eStep): string {
  const env = Object.entries(step.env ?? {})
    .map(([key, value]) => `${key}=${value}`)
    .join(" ");
  const command = [step.command, ...step.args].join(" ");

  return env ? `${env} ${command}` : command;
}
