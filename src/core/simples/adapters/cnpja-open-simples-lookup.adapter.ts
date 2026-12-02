import { normalizeCnpj } from "../../cnpj/normalize-cnpj";
import type { HttpClient } from "../../infra/http-client";
import { FetchHttpClient } from "../../infra/http-client";
import { AbortError, RateLimiter } from "../../infra/rate-limiter";
import {
  CNPJA_OPEN_RATE_LIMIT_INTERVAL_MS,
  CNPJA_OPEN_REQUEST_TIMEOUT_MS,
} from "../cnpja-open.constants";
import type {
  SimplesLookupOptions,
  SimplesLookupPort,
} from "../simples-lookup.port";
import type { SimplesLookupResult } from "../simples-lookup.types";

type CnpjaOfficePayload = {
  taxId?: unknown;
  company?: {
    simples?: {
      optant?: unknown;
      since?: unknown;
    };
    simei?: {
      optant?: unknown;
      since?: unknown;
    };
  };
};

type WaitTurnPort = {
  waitTurn(signal?: AbortSignal): Promise<void>;
};

type RequestAbortContext = {
  signal: AbortSignal;
  clear: () => void;
  didTimeout: () => boolean;
};

export class CnpjaOpenSimplesLookupAdapter implements SimplesLookupPort {
  constructor(
    private readonly httpClient: HttpClient = new FetchHttpClient(),
    private readonly rateLimiter: WaitTurnPort = new RateLimiter(
      CNPJA_OPEN_RATE_LIMIT_INTERVAL_MS,
    ),
    private readonly requestTimeoutInMs: number = CNPJA_OPEN_REQUEST_TIMEOUT_MS,
    private readonly maxAttempts = 2,
  ) {}

  async lookup(
    cnpj: string,
    options: SimplesLookupOptions = {},
  ): Promise<SimplesLookupResult> {
    for (let attempt = 0; attempt < this.maxAttempts; attempt += 1) {
      await this.rateLimiter.waitTurn(options.signal);

      if (options.signal?.aborted) {
        throw new AbortError();
      }

      const requestAbortContext = createRequestAbortContext(
        options.signal,
        this.requestTimeoutInMs,
      );

      try {
        const response = await this.httpClient.get(
          `https://open.cnpja.com/office/${cnpj}`,
          { signal: requestAbortContext.signal },
        );

        if (response.status >= 400) {
          const errorResult = mapCnpjaResponseError(cnpj, response.status);

          if (
            errorResult.status === "TEMPORARY_ERROR" &&
            attempt < this.maxAttempts - 1
          ) {
            continue;
          }

          return errorResult;
        }

        const payload = (await response.json()) as CnpjaOfficePayload;
        const result = mapCnpjaOfficeResponse(payload);
        if (!result.cnpj || normalizeCnpj(result.cnpj) !== cnpj) {
          return {
            cnpj,
            simplesNacional: null,
            simei: null,
            source: "cnpja-open",
            status: "PERMANENT_ERROR",
            message:
              "A resposta do provider não corresponde ao CNPJ consultado",
          };
        }
        return { ...result, cnpj };
      } catch (error) {
        if (options.signal?.aborted) {
          throw new AbortError();
        }

        if (error instanceof AbortError) {
          throw error;
        }

        if (attempt < this.maxAttempts - 1) {
          continue;
        }

        return {
          cnpj,
          simplesNacional: null,
          simei: null,
          source: "cnpja-open",
          status: "TEMPORARY_ERROR",
          message: requestAbortContext.didTimeout()
            ? "Timeout na consulta ao provider"
            : "Falha na consulta ao provider",
        };
      } finally {
        requestAbortContext.clear();
      }
    }

    return {
      cnpj,
      simplesNacional: null,
      simei: null,
      source: "cnpja-open",
      status: "TEMPORARY_ERROR",
      message: "Falha temporaria apos retry",
    };
  }
}

export function mapCnpjaOfficeResponse(
  payload: CnpjaOfficePayload,
): SimplesLookupResult {
  const cnpj = typeof payload.taxId === "string" ? payload.taxId : "";
  const simplesOptant = payload.company?.simples?.optant;
  const simeiOptant = payload.company?.simei?.optant;

  if (typeof simplesOptant !== "boolean" || typeof simeiOptant !== "boolean") {
    return {
      cnpj,
      simplesNacional: null,
      simei: null,
      source: "cnpja-open",
      status: "PERMANENT_ERROR",
      message: "Payload inesperado do provider",
      raw: payload,
    };
  }

  return {
    cnpj,
    simplesNacional: simplesOptant,
    simei: simeiOptant,
    source: "cnpja-open",
    status: "SUCCESS",
    raw: payload,
  };
}

function createRequestAbortContext(
  parentSignal: AbortSignal | undefined,
  timeoutInMs: number,
): RequestAbortContext {
  const controller = new AbortController();
  let timedOut = false;

  const onParentAbort = () => {
    controller.abort();
  };

  if (parentSignal?.aborted) {
    controller.abort();
  } else {
    parentSignal?.addEventListener("abort", onParentAbort, { once: true });
  }

  const timeout = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutInMs);

  return {
    signal: controller.signal,
    clear() {
      clearTimeout(timeout);
      parentSignal?.removeEventListener("abort", onParentAbort);
    },
    didTimeout() {
      return timedOut;
    },
  };
}

export function mapCnpjaResponseError(
  cnpj: string,
  statusCode: number,
): SimplesLookupResult {
  if (statusCode === 404) {
    return {
      cnpj,
      simplesNacional: null,
      simei: null,
      source: "cnpja-open",
      status: "NOT_FOUND",
      message: "CNPJ nao encontrado",
    };
  }

  if (statusCode === 429 || statusCode >= 500) {
    return {
      cnpj,
      simplesNacional: null,
      simei: null,
      source: "cnpja-open",
      status: "TEMPORARY_ERROR",
      message: `Erro temporario do provider (${statusCode})`,
    };
  }

  return {
    cnpj,
    simplesNacional: null,
    simei: null,
    source: "cnpja-open",
    status: "PERMANENT_ERROR",
    message: `Erro permanente do provider (${statusCode})`,
  };
}
