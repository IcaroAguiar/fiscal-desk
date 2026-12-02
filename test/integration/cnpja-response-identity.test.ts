import { createServer } from "node:http";
import { expect, it } from "vitest";
import { processCsv } from "../../src/core/app/process-csv.use-case";
import { FetchHttpClient } from "../../src/core/infra/http-client";
import { readCsv } from "../../src/core/ingestion/csv-reader";
import { CnpjaOpenSimplesLookupAdapter } from "../../src/core/simples/adapters/cnpja-open-simples-lookup.adapter";

const requested = "11222333000181";
const other = "12345678000195";
const marker = "QA_PRIVATE_MARKER";

async function runWithProviderBody(body: string) {
  const server = createServer((request, response) => {
    if (request.url !== `/office/${requested}`) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { "Content-Type": "application/json" }).end(body);
  });
  try {
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("Loopback indisponível");
    const http = new FetchHttpClient();
    const adapter = new CnpjaOpenSimplesLookupAdapter(
      {
        get(url, options) {
          const endpoint = new URL(url);
          expect(endpoint.hostname).toBe("open.cnpja.com");
          return http.get(
            new URL(endpoint.pathname, `http://127.0.0.1:${address.port}`).href,
            options,
          );
        },
      },
      undefined,
      2000,
      1,
    );
    const result = await processCsv(
      `CNPJ;EMPRESA\n${requested};Empresa sintética\n`,
      adapter,
    );
    return readCsv(result.outputCsv).rows;
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

it("não associa ao CNPJ consultado os dados de outra empresa", async () => {
  expect(
    await runWithProviderBody(
      JSON.stringify({
        taxId: other,
        company: { simples: { optant: true }, simei: { optant: true } },
      }),
    ),
  ).toEqual([
    expect.objectContaining({
      cnpj_normalizado: requested,
      simples_nacional: "",
      simei: "",
      status: "PERMANENT_ERROR",
    }),
  ]);
});

it("não copia texto da resposta inválida do provider para a planilha", async () => {
  const rows = await runWithProviderBody(marker);
  expect(rows[0]?.status).toBe("TEMPORARY_ERROR");
  expect(rows[0]?.mensagem).toBe("Falha na consulta ao provider");
  expect(JSON.stringify(rows)).not.toContain(marker);
});

it("grava a situação fiscal da empresa que corresponde à consulta", async () => {
  const rows = await runWithProviderBody(
    JSON.stringify({
      taxId: requested,
      company: { simples: { optant: true }, simei: { optant: false } },
    }),
  );
  expect(rows[0]).toMatchObject({
    cnpj_normalizado: requested,
    simples_nacional: "Sim",
    simei: "Não",
    status: "SUCCESS",
  });
});
