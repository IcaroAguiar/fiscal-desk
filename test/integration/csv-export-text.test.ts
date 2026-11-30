import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parse } from "csv-parse/sync";
import { expect, it } from "vitest";
import { processCsv } from "../../src/core/app/process-csv.use-case";
import { MockSimplesLookupAdapter } from "../../src/core/simples/adapters/mock-simples-lookup.adapter";

it("entrega texto de origem como texto no CSV processado", async () => {
  const input =
    'cnpj;observacao;referencia;saldo_devedor;saldo_credor;variacao;moeda;expoente\n11222333000181;=1+1;"lote;A";-1.250,50;+150,00;-5,00%;-R$ 1.250,50;-1E5\n';
  const directory = await mkdtemp(join(tmpdir(), "fiscal-csv-text-"));
  try {
    const path = join(directory, "resultado.csv");
    const result = await processCsv(input, new MockSimplesLookupAdapter());
    await writeFile(path, result.outputCsv, "utf8");
    const rows = parse(await readFile(path, "utf8"), {
      columns: true,
      delimiter: ";",
    });
    expect(rows).toEqual([
      expect.objectContaining({
        cnpj: "11222333000181",
        observacao: "'=1+1",
        referencia: "lote;A",
        saldo_devedor: "-1.250,50",
        saldo_credor: "+150,00",
        variacao: "-5,00%",
        moeda: "-R$ 1.250,50",
        expoente: "-1E5",
        status: "SUCCESS",
      }),
    ]);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
