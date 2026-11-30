import { describe, expect, it } from "vitest";

import { detectCnpjColumn } from "../../src/core/ingestion/detect-cnpj-column";

describe("detectCnpjColumn", () => {
  it("matches override with trim and case-insensitive comparison", () => {
    expect(
      detectCnpjColumn(["cpf_cnpj", "nome"], { override: " CPF_CNPJ " }),
    ).toBe("cpf_cnpj");
  });

  it("returns null when no supported column is present", () => {
    expect(detectCnpjColumn(["nome", "cidade"])).toBeNull();
  });
});
