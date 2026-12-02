import { expect, it } from "vitest";
import { parseOfficialSourceDirectoryIndex } from "../../src/core/public-base/local-public-base.official-source";

it("rejects official Simples archive links outside the monthly Receita directory", () => {
  expect(
    parseOfficialSourceDirectoryIndex(
      '<a href="https://evil.example/Simples.zip">Simples.zip</a> 2026-01-11 14:58 268M',
      "https://example.test/2026-01/",
      "https://example.test/",
    ),
  ).toBeNull();
  expect(
    parseOfficialSourceDirectoryIndex(
      '<a href="../Simples.zip">Simples.zip</a> 2026-01-11 14:58 268M',
      "https://example.test/2026-01/",
      "https://example.test/",
    ),
  ).toBeNull();
  expect(
    parseOfficialSourceDirectoryIndex(
      '<a href="Simples.zip">Simples.zip</a> 2026-01-11 14:58 268M',
      "https://evil.example/2026-01/",
      "https://example.test/",
    ),
  ).toBeNull();
});
