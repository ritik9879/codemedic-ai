import { describe, expect, it } from "vitest";
import { analyzePythonImports } from "./pythonImports";
import { buildValidationEvidence } from "../validation/evidence";

describe("Python import capability reporting", () => {
  it("classifies supported standard-library imports", () => {
    const result = analyzePythonImports("import math\nimport json\nimport re\nfrom pathlib import Path");
    expect(result).toEqual(expect.objectContaining({ status: "SUPPORTED" }));
    expect(result.imports.every(item => item.status === "SUPPORTED")).toBe(true);
  });

  it("reports unavailable third-party imports explicitly", () => {
    const result = analyzePythonImports("import definitely_not_installed_package");
    expect(result.status).toBe("UNAVAILABLE_IMPORT");
    expect(result.imports[0]).toEqual(expect.objectContaining({ module: "definitely_not_installed_package", status: "UNAVAILABLE" }));
  });

  it("reports blocked imports separately", () => {
    const result = analyzePythonImports(`import subprocess\nimport os`);
    expect(result.status).toBe("BLOCKED_IMPORT");
    expect(result.imports.some(item => item.status === "BLOCKED")).toBe(true);
  });

  it("propagates import capability evidence into validation", async () => {
    const report = await buildValidationEvidence("python", [{ path: "main.py", content: `import math\nprint(math.sqrt(25))` }], "");
    expect(report.imports.status).toBe("SUPPORTED");
    expect(report.imports.report).toContain("math");
  });
});
