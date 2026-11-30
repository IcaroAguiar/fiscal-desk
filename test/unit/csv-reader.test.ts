import { describe, expect, it } from "vitest";

import { readCsv } from "../../src/core/ingestion/csv-reader";

describe("readCsv", () => {
  it("reads tab-separated files without altering cell content", () => {
    const result = readCsv("\uFEFFcnpj\tnome\r\n123\t  Empresa A  \r\n");

    expect(result.delimiter).toBe("\t");
    expect(result.headers).toEqual(["cnpj", "nome"]);
    expect(result.rows).toEqual([{ cnpj: "123", nome: "  Empresa A  " }]);
  });

  it("ignores textual preamble before the actual table header", () => {
    const result = readCsv(
      [
        "Tabela 1",
        ";;;;;",
        "Código Fornecedor;Nome 1;CNPJ;Concat;EXT.TEXTO;Regime",
        "513441;EMPRESA DELTA;66777888000181;EMPRESA DELTA;EMPRESA DELTA;Normal",
      ].join("\n"),
    );

    expect(result.delimiter).toBe(";");
    expect(result.headers).toEqual([
      "Código Fornecedor",
      "Nome 1",
      "CNPJ",
      "Concat",
      "EXT.TEXTO",
      "Regime",
    ]);
    expect(result.rows).toEqual([
      {
        "Código Fornecedor": "513441",
        "Nome 1": "EMPRESA DELTA",
        CNPJ: "66777888000181",
        Concat: "EMPRESA DELTA",
        "EXT.TEXTO": "EMPRESA DELTA",
        Regime: "Normal",
      },
    ]);
    expect(result.rowLineNumbers).toEqual([4]);
  });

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
