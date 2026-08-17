import { describe, expect, it } from "vitest";
import {
  CAPABILITY_CATEGORIES,
  LANGUAGE_CAPABILITIES,
  capabilityStatusLabel,
  isCapabilityFailure,
  type CapabilityCategory,
  type CapabilityStatus,
  type LanguageId,
} from "../shared/languageCapabilities";
import { analyzeSecurityReport } from "../server/security/analyzer";
import { buildValidationEvidence } from "../server/validation/evidence";

describe("language capability matrix", () => {
  const languages: LanguageId[] = ["python", "c", "cpp", "javascript", "typescript"];
  const statuses: CapabilityStatus[] = ["SUPPORTED", "PARTIALLY_SUPPORTED", "NOT_SUPPORTED"];

  it("covers every requested language and capability category", () => {
    expect(Object.keys(LANGUAGE_CAPABILITIES).sort()).toEqual(languages.sort());
    for (const language of languages) {
      const row = LANGUAGE_CAPABILITIES[language];
      expect(row.label).toBeTruthy();
      expect(row.extension).toBeTruthy();
      for (const category of CAPABILITY_CATEGORIES) {
        expect(CAPABILITY_CATEGORIES).toContain(category satisfies CapabilityCategory);
        expect(statuses).toContain(row.capabilities[category].status);
        expect(row.capabilities[category].detail.length).toBeGreaterThan(10);
      }
    }
  });

  it("uses the exact display labels and never treats unsupported as a failure", () => {
    expect(capabilityStatusLabel("SUPPORTED")).toBe("SUPPORTED");
    expect(capabilityStatusLabel("PARTIALLY_SUPPORTED")).toBe("PARTIALLY_SUPPORTED");
    expect(capabilityStatusLabel("NOT_SUPPORTED")).toBe("NOT_SUPPORTED");
    expect(isCapabilityFailure("SUPPORTED")).toBe(false);
    expect(isCapabilityFailure("PARTIALLY_SUPPORTED")).toBe(false);
    expect(isCapabilityFailure("NOT_SUPPORTED")).toBe(false);
  });

  it("does not convert partial security analysis into an unsupported failure", async () => {
    const report = await analyzeSecurityReport([{ path: "main.js", content: "console.log(eval('1 + 1'));" }], "javascript");
    expect(report.analysisStatus).toBe("PARTIALLY_SUPPORTED");
    expect(report.findings.some(finding => finding.rule === "PY-EVAL")).toBe(true);
  });

  it("marks unavailable advanced analysis explicitly instead of failing it", async () => {
    const evidence = await buildValidationEvidence("javascript", [{ path: "main.js", content: "console.log('ok');" }], "");
    expect(evidence.syntax.status).toBe("PASS");
    expect(evidence.execution.status).toBe("PASS");
    expect(evidence.testExecution.status).toBe("NOT_CONFIGURED");
    expect(evidence.coverage.status).toBe("NOT_CONFIGURED");
    expect(evidence.mutation.status).toBe("NOT_CONFIGURED");
  });

  it("records the intended truthful boundaries for the current engines", () => {
    expect(LANGUAGE_CAPABILITIES.python.capabilities.coverage.status).toBe("SUPPORTED");
    expect(LANGUAGE_CAPABILITIES.python.capabilities.mutation.status).toBe("SUPPORTED");
    expect(LANGUAGE_CAPABILITIES.c.capabilities.compile.status).toBe("SUPPORTED");
    expect(LANGUAGE_CAPABILITIES.cpp.capabilities.run.status).toBe("SUPPORTED");
    expect(LANGUAGE_CAPABILITIES.javascript.capabilities.run.status).toBe("SUPPORTED");
    expect(LANGUAGE_CAPABILITIES.typescript.capabilities.compile.status).toBe("SUPPORTED");
    expect(LANGUAGE_CAPABILITIES.javascript.capabilities.mutation.status).toBe("NOT_SUPPORTED");
    expect(LANGUAGE_CAPABILITIES.typescript.capabilities.mutation.status).toBe("NOT_SUPPORTED");
  });
});

for (const category of CAPABILITY_CATEGORIES) {
  describe(`matrix category: ${category}`, () => {
    it("has a non-empty explanation for every language", () => {
      for (const language of Object.keys(LANGUAGE_CAPABILITIES) as LanguageId[]) {
        expect(LANGUAGE_CAPABILITIES[language].capabilities[category].detail).toMatch(/\S/);
      }
    });
  });
}
