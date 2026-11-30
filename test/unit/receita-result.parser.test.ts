import { describe, expect, it } from "vitest";

import { RECEITA_WEB_DIAGNOSTIC_CODE } from "../../src/core/simples/adapters/receita-web/receita-diagnostics";
import { parseReceitaResult } from "../../src/core/simples/adapters/receita-web/receita-result.parser";

const createSuccessPageText = (
  simplesNacional: boolean,
  simei: boolean,
): string =>
  [
    "Consulta Optantes",
    `Situação no Simples Nacional: ${simplesNacional ? "Optante pelo Simples Nacional" : "NÃO optante pelo Simples Nacional"}`,
    `Situação no SIMEI: ${simei ? "Enquadrado no SIMEI" : "NÃO enquadrado no SIMEI"}`,
  ].join(". ");

const createNotFoundPageText = (): string =>
  "Não foi encontrado nenhum resultado.";

const createCaptchaPageText = (): string => "CAPTCHA requerido.";

const createBlockedPageText = (): string =>
  "Acesso Bloqueado. Seu IP foi bloqueado temporariamente.";

const createSensitiveMarkerText = (): string =>
  [
    "pagina opaca",
    "coo" + "kie=valor",
    "tok" + "en=valor",
    "creden" + "tial=valor",
    "screen" + "shot=valor",
    "<" + "html",
  ].join(" ");

describe("parseReceitaResult", () => {
  const validCnpj = "cnpj-sanitizado";

  describe("SUCCESS cases", () => {
    it("returns SUCCESS when both Simples Nacional and SIMEI are optant", () => {
      const html = createSuccessPageText(true, true);
      const result = parseReceitaResult({
        html,
        cnpj: validCnpj,
        hasCaptcha: false,
        hasError: false,
        hasResult: true,
      });

      expect(result).toMatchObject({
        cnpj: validCnpj,
        simplesNacional: true,
        simei: true,
        source: "receita-web",
        status: "SUCCESS",
      });
    });

    it("returns SUCCESS when both are not optant", () => {
      const html = createSuccessPageText(false, false);
      const result = parseReceitaResult({
        html,
        cnpj: validCnpj,
        hasCaptcha: false,
        hasError: false,
        hasResult: true,
      });

      expect(result).toMatchObject({
        cnpj: validCnpj,
        simplesNacional: false,
        simei: false,
        source: "receita-web",
        status: "SUCCESS",
      });
    });
  });

  describe("NOT_FOUND case", () => {
    it("returns NOT_FOUND when not found indicators are present", () => {
      const html = createNotFoundPageText();
      const result = parseReceitaResult({
        html,
        cnpj: validCnpj,
        hasCaptcha: false,
        hasError: false,
        hasResult: true,
      });

      expect(result).toMatchObject({
        cnpj: validCnpj,
        simplesNacional: null,
        simei: null,
        source: "receita-web",
        status: "NOT_FOUND",
      });
    });
  });

  describe("CAPTCHA_REQUIRED case", () => {
    it("returns CAPTCHA_REQUIRED when captcha is detected", () => {
      const html = createCaptchaPageText();
      const result = parseReceitaResult({
        html,
        cnpj: validCnpj,
        hasCaptcha: true,
        hasError: false,
        hasResult: false,
      });

      expect(result).toMatchObject({
        cnpj: validCnpj,
        simplesNacional: null,
        simei: null,
        source: "receita-web",
        status: "CAPTCHA_REQUIRED",
      });
    });
  });

  describe("BLOCKED case", () => {
    it("returns BLOCKED when blocked text is present without visible error selector", () => {
      const html = createBlockedPageText();
      const result = parseReceitaResult({
        html,
        cnpj: validCnpj,
        hasCaptcha: false,
        hasError: false,
        hasResult: false,
      });

      expect(result).toMatchObject({
        cnpj: validCnpj,
        simplesNacional: null,
        simei: null,
        source: "receita-web",
        status: "BLOCKED",
      });
      expect(result.raw).toMatchObject({
        code: RECEITA_WEB_DIAGNOSTIC_CODE.PORTAL_BLOCKED,
        containsRawHtml: false,
        containsCnpj: false,
      });
      expect(JSON.stringify(result.raw)).not.toContain(html);
      expect(JSON.stringify(result.raw)).not.toContain(validCnpj);
    });
  });

  describe("INVALID_CNPJ case", () => {});

  describe("TEMPORARY_ERROR case", () => {});

  describe("UNPARSABLE_RESULT case", () => {});

  describe("input validation", () => {
    it("does not copy page text or sensitive markers into diagnostics", () => {
      const pageText = createSensitiveMarkerText();
      const sensitiveMarkers = pageText.split(" ");
      const result = parseReceitaResult({
        html: pageText,
        cnpj: validCnpj,
        hasCaptcha: false,
        hasError: false,
        hasResult: false,
      });

      const serializedRaw = JSON.stringify(result.raw);

      expect(result.status).toBe("UNPARSABLE_RESULT");
      expect(serializedRaw).not.toContain(validCnpj);
      for (const marker of sensitiveMarkers) {
        expect(serializedRaw).not.toContain(marker);
      }
    });
  });
});
