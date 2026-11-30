import { once } from "node:events";
import { createServer, type RequestListener } from "node:http";
import { expect, it } from "vitest";
import { FetchHttpClient } from "../../src/core/infra/http-client";
import { RateLimiter } from "../../src/core/infra/rate-limiter";
import { CnpjaOpenSimplesLookupAdapter } from "../../src/core/simples/adapters/cnpja-open-simples-lookup.adapter";

const cnpj = "11222333000181";

async function withProvider(
  respond: RequestListener,
  verify: (
    adapter: CnpjaOpenSimplesLookupAdapter,
    server: ReturnType<typeof createServer>,
  ) => Promise<void>,
  requestTimeout = 1000,
) {
  const server = createServer(respond);
  try {
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string")
      throw new Error("Loopback indisponível.");
    const http = new FetchHttpClient();
    const adapter = new CnpjaOpenSimplesLookupAdapter(
      {
        get(url, options) {
          const remote = new URL(url);
          expect(remote.origin).toBe("https://open.cnpja.com");
          return http.get(
            new URL(remote.pathname, `http://127.0.0.1:${address.port}`).href,
            options,
          );
        },
      },
      new RateLimiter(0),
      requestTimeout,
    );
    await verify(adapter, server);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

it("refaz uma consulta limitada pelo provedor e devolve a resposta fiscal", async () => {
  const missingStatus = "12345678000195";
  const notFound = "98765432000198";
  const requests: Array<{
    method: string | undefined;
    url: string | undefined;
  }> = [];
  await withProvider(
    (request, response) => {
      requests.push({ method: request.method, url: request.url });
      if (request.url === `/office/${notFound}`) {
        response.writeHead(404).end();
        return;
      }
      if (request.url === `/office/${missingStatus}`) {
        response
          .writeHead(200, { "Content-Type": "application/json" })
          .end(JSON.stringify({ taxId: missingStatus, company: {} }));
        return;
      }
      if (requests.length === 1) {
        response.writeHead(429).end();
        return;
      }
      response.writeHead(200, { "Content-Type": "application/json" }).end(
        JSON.stringify({
          taxId: cnpj,
          company: { simples: { optant: true }, simei: { optant: false } },
        }),
      );
    },
    async (adapter) => {
      expect(await adapter.lookup(cnpj)).toMatchObject({
        cnpj,
        status: "SUCCESS",
        simplesNacional: true,
        simei: false,
      });
      const request = { method: "GET", url: `/office/${cnpj}` };
      expect(requests).toEqual([request, request]);
      expect(await adapter.lookup(missingStatus)).toMatchObject({
        cnpj: missingStatus,
        status: "PERMANENT_ERROR",
        simplesNacional: null,
        simei: null,
      });
      expect(await adapter.lookup(notFound)).toMatchObject({
        cnpj: notFound,
        status: "NOT_FOUND",
        simplesNacional: null,
        simei: null,
      });
    },
  );
});

it("encerra as tentativas sem resposta com uma mensagem pública de timeout", async () => {
  let attempts = 0;
  await withProvider(
    () => {
      attempts += 1;
    },
    async (adapter) => {
      expect(await adapter.lookup(cnpj)).toMatchObject({
        cnpj,
        status: "TEMPORARY_ERROR",
        message: "Timeout na consulta ao provider",
      });
      expect(attempts).toBe(2);
    },
    150,
  );
});

it("cancela uma consulta já enviada e evita nova tentativa", async () => {
  let attempts = 0;
  await withProvider(
    () => {
      attempts += 1;
    },
    async (adapter, server) => {
      const controller = new AbortController();
      const requestStarted = once(server, "request");
      const pending = expect(
        adapter.lookup(cnpj, { signal: controller.signal }),
      ).rejects.toHaveProperty("name", "AbortError");
      await requestStarted;
      controller.abort();
      await pending;
      expect(attempts).toBe(1);
    },
  );
});
