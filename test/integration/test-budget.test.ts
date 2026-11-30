import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

it("o contador falha quando uma marca impede a execução de um caso", () => {
  const fixture = mkdtempSync(join(tmpdir(), "fiscal-budget-"));
  try {
    const tests = join(fixture, "test", "integration");
    mkdirSync(tests, { recursive: true });
    const file = join(tests, "disabled.test.ts");
    const countFixture = (source: string) => {
      writeFileSync(file, source);
      const result = spawnSync(
        process.execPath,
        ["scripts/test-budget.mjs", "--json", fixture],
        { encoding: "utf8" },
      );
      expect(result.error).toBeUndefined();
      return result;
    };
    for (const marker of ["only", "skip", "fixme", "todo"]) {
      const count = countFixture(`it.${marker}("caso", () => {});`);
      expect(count.status).toBe(1);
      expect(count.stderr).toContain(`it.${marker} desativa um teste`);
    }

    const inline = countFixture('it("caso", { skip: true }, () => {});');
    expect(inline.status).toBe(1);
    expect(inline.stderr).toContain("usa opção skip");

    const constant = countFixture(
      'describe("grupo", () => { const opts = { skip: true }; it("caso", opts, () => {}); });',
    );
    expect(constant.status).toBe(1);
    expect(constant.stderr).toContain("usa opção skip");

    const table = countFixture(
      'const opts = { only: true }; it.each([1])("caso", opts, () => {});',
    );
    expect(table.status).toBe(1);
    expect(table.stderr).toContain("usa opção only");

    const spread = countFixture(
      'const opts = getOptions(); it("caso", { ...opts }, () => {});',
    );
    expect(spread.status).toBe(1);
    expect(spread.stderr).toContain("opção não mensurável");

    const missing = countFixture('it("caso");');
    expect(missing.status).toBe(1);
    expect(missing.stderr).toContain("sem função executável");

    mkdirSync(join(fixture, "src"));
    mkdirSync(join(fixture, "scripts"));
    mkdirSync(join(fixture, "qa", "flows"), { recursive: true });
    writeFileSync(
      join(fixture, "qa", "flows", "app.flow.ts"),
      "export default [{}];",
    );
    const enabled = countFixture(
      'const opts = { timeout: 1000 }; it("caso", opts, () => {});',
    );
    expect(enabled.status).toBe(0);
    expect(JSON.parse(enabled.stdout).file.cases).toBe(1);
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});
