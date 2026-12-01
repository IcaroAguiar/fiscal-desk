import { describe, expect, it } from "vitest";

import { readCsv } from "../../src/core/ingestion/csv-reader";

describe("readCsv", () => {
  it("fails explicitly when the delimiter is ambiguous", () => {
    expect(() => readCsv("cnpj;nome,razao\n123;Empresa A,LTDA\n")).toThrow(
      "Não foi possível determinar o delimitador do CSV de forma confiável. Use um arquivo com separador consistente (, ; ou tab).",
    );
  });

  it("fails when a single-column file has delimiters in later lines", () => {
    expect(() => readCsv("cnpj\n123\n456;Empresa A\n")).toThrow(
      "O arquivo parece ser de uma coluna única, mas algumas linhas usam separador. Mantenha o arquivo consistente ou remova os delimitadores extras.",
    );
  });
});
