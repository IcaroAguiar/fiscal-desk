import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

it("o contador falha quando uma marca impede a execução de um caso", () => {
  const fixture = mkdtempSync(join(tmpdir(), "fiscal-budget-"));
  try {
    const tests = join(fixture, "test");
    mkdirSync(tests);
    for (const marker of ["only", "skip", "fixme", "todo"]) {
      writeFileSync(
        join(tests, "disabled.test.ts"),
        `it.${marker}("caso", () => {});`,
      );
      const count = spawnSync(
        process.execPath,
        ["scripts/test-budget.mjs", "--json", fixture],
        { encoding: "utf8" },
      );
      expect(count.error).toBeUndefined();
      expect(count.status).toBe(1);
      expect(count.stderr).toContain(`it.${marker} desativa um teste`);
    }
    writeFileSync(
      join(tests, "disabled.test.ts"),
      'it("caso", { skip: true }, () => {});',
    );
    const options = spawnSync(
      process.execPath,
      ["scripts/test-budget.mjs", "--json", fixture],
      { encoding: "utf8" },
    );
    expect(options.error).toBeUndefined();
    expect(options.status).toBe(1);
    expect(options.stderr).toContain("it usa opção skip");
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});
