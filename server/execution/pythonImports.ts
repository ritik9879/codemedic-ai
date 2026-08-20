export type PythonImportStatus = "SUPPORTED" | "UNAVAILABLE" | "BLOCKED";
export type PythonImport = { module: string; line: number; status: PythonImportStatus; detail: string };
export type PythonImportReport = { status: "SUPPORTED" | "UNAVAILABLE_IMPORT" | "BLOCKED_IMPORT"; imports: PythonImport[]; report: string };

const SUPPORTED_IMPORTS = new Set(["math", "json", "re", "pathlib", "sys", "typing", "dataclasses"]);
const BLOCKED_IMPORTS = new Set(["os", "subprocess", "socket", "ctypes", "multiprocessing", "resource", "pty"]);

function rootModule(value: string): string { return value.split(".")[0]; }

export function analyzePythonImports(source: string): PythonImportReport {
  const imports: PythonImport[] = [];
  source.split(/\r?\n/).forEach((line, index) => {
    const importMatch = line.match(/^\s*import\s+([^#]+)/);
    const fromMatch = line.match(/^\s*from\s+([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*)\s+import\s+/);
    const modules = importMatch ? importMatch[1].split(",").map(item => item.trim().split(/\s+as\s+/i)[0]) : fromMatch ? [fromMatch[1]] : [];
    for (const candidate of modules) {
      const module = rootModule(candidate);
      if (!module) continue;
      if (BLOCKED_IMPORTS.has(module)) imports.push({ module, line: index + 1, status: "BLOCKED", detail: `${module} is blocked by the sandbox import policy.` });
      else if (SUPPORTED_IMPORTS.has(module)) imports.push({ module, line: index + 1, status: "SUPPORTED", detail: `${module} is available in the controlled standard-library allow-list.` });
      else imports.push({ module, line: index + 1, status: "UNAVAILABLE", detail: `${module} is not available in the controlled runtime allow-list.` });
    }
  });
  const status = imports.some(item => item.status === "BLOCKED") ? "BLOCKED_IMPORT" : imports.some(item => item.status === "UNAVAILABLE") ? "UNAVAILABLE_IMPORT" : "SUPPORTED";
  const report = imports.length ? imports.map(item => `${item.status}: ${item.module} at line ${item.line} — ${item.detail}`).join("\n") : "No imports detected.";
  return { status, imports, report };
}
