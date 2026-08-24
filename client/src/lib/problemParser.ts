import type { IdeLanguage } from "./ideModel";

export type ProblemSeverity = "error" | "warning" | "info" | "hint";
export type ProblemSource = "compiler" | "runtime";
export type Problem = {
  severity: ProblemSeverity;
  file: string | null;
  line: number | null;
  column: number | null;
  message: string;
  source: ProblemSource;
  locationKnown: boolean;
};

function severityFrom(value: string | undefined): ProblemSeverity {
  if (value === "warning") return "warning";
  if (value === "info") return "info";
  if (value === "hint") return "hint";
  return "error";
}

function compilerProblem(file: string, line: number, column: number, severity: string | undefined, message: string): Problem {
  return { severity: severityFrom(severity), file, line, column, message: message.trim(), source: "compiler", locationKnown: true };
}

function runtimeProblem(file: string, line: number, message: string): Problem {
  return { severity: "error", file, line, column: 1, message: message.trim(), source: "runtime", locationKnown: true };
}

function unknownProblem(output: string, source: ProblemSource): Problem {
  const message = output.split(/\r?\n/).map(line => line.trim()).filter(Boolean).pop() ?? "Unknown execution problem";
  return { severity: "error", file: null, line: null, column: null, message, source, locationKnown: false };
}

export function parseProblems(language: IdeLanguage, output: string): Problem[] {
  const text = output.trim();
  if (!text) return [];
  if (language === "python") {
    const pythonLocation = /File ["']([^"']+)["'], line (\d+)/g;
    let location: { file: string; line: number } | null = null;
    const pythonMatches = text.matchAll(pythonLocation);
    let pythonMatch = pythonMatches.next();
    while (!pythonMatch.done) {
      location = { file: pythonMatch.value[1], line: Number(pythonMatch.value[2]) };
      pythonMatch = pythonMatches.next();
    }
    if (location) return [runtimeProblem(location.file, location.line, text.split(/\r?\n/).map(line => line.trim()).filter(Boolean).pop() ?? text)];
  }

  const compilerLocation = /^(.*?):(\d+):(\d+):\s*(?:(error|warning|note|info):\s*)?(.*)$/gm;
  const compilerProblems: Problem[] = [];
  const compilerMatches = text.matchAll(compilerLocation);
  let compilerMatch = compilerMatches.next();
  while (!compilerMatch.done) {
    const match = compilerMatch.value;
    const severity = match[4] === "note" ? "info" : match[4];
    compilerProblems.push(compilerProblem(match[1], Number(match[2]), Number(match[3]), severity, match[5]));
    compilerMatch = compilerMatches.next();
  }
  if (compilerProblems.length > 0) return compilerProblems;

  if (language === "javascript" || language === "typescript") {
    const jsLocation = /(?:at )?(.*?):(\d+):(\d+)/.exec(text);
    if (jsLocation) return [compilerProblem(jsLocation[1], Number(jsLocation[2]), Number(jsLocation[3]), "error", text.split(/\r?\n/)[0])];
  }
  if (language === "java") {
    const javaLocation = /(?:^|\s)([^\s()]+\.java):(\d+):/.exec(text);
    if (javaLocation) return [compilerProblem(javaLocation[1], Number(javaLocation[2]), 1, "error", text.split(/\r?\n/).find(line => line.trim()) ?? text)];
  }
  return [unknownProblem(text, language === "python" ? "runtime" : "compiler")];
}
