import ExcelJS from "exceljs";
import fc from "fast-check";
import { expect, it } from "vitest";
import { processCsv } from "../../src/core/app/process-csv.use-case";
import { normalizeCnpj } from "../../src/core/cnpj/normalize-cnpj";
import { validateCnpj } from "../../src/core/cnpj/validate-cnpj";
import { writeCsv } from "../../src/core/export/csv-writer";
import { readCsv } from "../../src/core/ingestion/csv-reader";
import { MockSimplesLookupAdapter } from "../../src/core/simples/adapters/mock-simples-lookup.adapter";

const digit = fc.integer({ min: 0, max: 9 });

it("preserva todos os dígitos sob formatação e ao normalizar novamente", () => {
  fc.assert(
    fc.property(
      fc.array(digit, { maxLength: 14 }),
      fc.constantFrom(".", "/", "-", " ", " "),
      (digits, punctuation) => {
        const expected = digits.join("");
        const normalized = normalizeCnpj(digits.join(punctuation));
        expect(normalized).toBe(expected);
        expect(normalizeCnpj(normalized)).toBe(expected);
      },
    ),
  );
});

it("cada prefixo variado admite um único par de dígitos verificadores", () => {
  const prefix = fc
    .array(digit, { minLength: 12, maxLength: 12 })
    .filter((digits) => new Set(digits).size > 1);
  fc.assert(
    fc.property(prefix, (digits) => {
      const candidates = Array.from(
        { length: 100 },
        (_, suffix) => digits.join("") + String(suffix).padStart(2, "0"),
      );
      expect(candidates.filter(validateCnpj)).toHaveLength(1);
    }),
  );
});

it("contas feitas de um único dígito repetido são inválidas", () => {
  fc.assert(
    fc.property(digit, (value) => {
      expect(validateCnpj(String(value).repeat(14))).toBe(false);
    }),
  );
});

it("CSV e XLSX preservam ordem, células de texto e uma consulta por CNPJ", async () => {
  const row = fc.record({
    cnpj: fc.constantFrom("11222333000181", "12345678000195", "98765432000198"),
    observacao: fc
      .array(fc.constantFrom("a", "ó", " ", ";", '"', "\n"), { maxLength: 14 })
      .map((parts) => `Nota ${parts.join("")}.`),
  });
  await fc.assert(
    fc.asyncProperty(
      fc.array(row, { minLength: 1, maxLength: 8 }),
      async (input) => {
        const csv = writeCsv(input, ";", ["cnpj", "observacao"]);
        const result = await processCsv(csv, new MockSimplesLookupAdapter(), {
          deliveryFormat: "xlsx",
        });
        expect(result.summary.totalCnpjsUnicosConsultados).toBe(
          new Set(input.map(({ cnpj }) => cnpj)).size,
        );
        expect(
          readCsv(result.outputCsv).rows.map(({ cnpj, observacao }) => ({
            cnpj,
            observacao,
          })),
        ).toEqual(input);

        if (!result.outputXlsx) throw new Error("Entrega XLSX ausente.");
        const workbook = new ExcelJS.Workbook();
        type ExcelJsLoadBuffer = Parameters<typeof workbook.xlsx.load>[0];
        await workbook.xlsx.load(
          Buffer.from(result.outputXlsx) as unknown as ExcelJsLoadBuffer,
        );
        const sheet = workbook.getWorksheet("Resultados");
        expect(sheet?.rowCount).toBe(input.length + 1);
        expect(
          input.map((_, index) => ({
            cnpj: sheet?.getCell(index + 2, 1).value,
            observacao: sheet?.getCell(index + 2, 2).value,
          })),
        ).toEqual(input);
      },
    ),
    { numRuns: 12 },
  );
});
