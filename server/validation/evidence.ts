import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile, rm, mkdir, readdir, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { runProgram, type ExecutionResult, type RuntimeLanguage, type SourceFile } from "../execution/runner";
import { transformSync } from "esbuild";
import { analyzeSecurityReport, type SecurityFinding, type SecurityAnalysisStatus, type SecurityParser } from "../security/analyzer";
import { analyzePythonImports, type PythonImportReport } from "../execution/pythonImports";

const execFileAsync = promisify(execFile);

export type EvidenceStatus = "PASS" | "FAIL" | "NOT_CONFIGURED" | "ANALYSIS_UNAVAILABLE";
export type FinalDecision = "REJECT" | "NEEDS_REVIEW" | "AUTO_APPLY";
export type ValidationScoreInput = {
  syntax: EvidenceStatus;
  execution: EvidenceStatus;
  tests: number;
  testCount: number;
  statement: number | null;
  branch: number | null;
  function: number | null;
  mutation: number | null;
  stability: EvidenceStatus;
  coverageStatus?: EvidenceStatus;
  mutationStatus?: EvidenceStatus;
};

export type ValidationScoreBreakdown = {
  componentScores: { syntax: number; execution: number; tests: number; coverage: number; mutation: number; stability: number };
  rawEvidence: ValidationScoreInput;
  normalizedScore: number;
  missingEvidence: string[];
  finalScore: number;
  finalDecision: FinalDecision;
};

const SCORE_WEIGHTS = { syntax: 10, execution: 15, tests: 20, coverage: 15, mutation: 15, stability: 25 } as const;

export function calculateValidationScoreBreakdown(input: ValidationScoreInput): ValidationScoreBreakdown {
  const testCoverage = input.testCount > 0 ? Math.max(0, Math.min(1, input.tests / input.testCount)) : 0;
  const coverageValues = [input.statement, input.branch, input.function].filter((value): value is number => typeof value === "number");
  const coveragePercentage = coverageValues.length ? coverageValues.reduce((total, value) => total + Math.max(0, Math.min(100, value)), 0) / coverageValues.length : 0;
  const mutationPercentage = typeof input.mutation === "number" ? Math.max(0, Math.min(100, input.mutation)) : 0;
  const componentScores = {
    syntax: input.syntax === "PASS" ? SCORE_WEIGHTS.syntax : 0,
    execution: input.execution === "PASS" ? SCORE_WEIGHTS.execution : 0,
    tests: testCoverage * SCORE_WEIGHTS.tests,
    coverage: (coveragePercentage / 100) * SCORE_WEIGHTS.coverage,
    mutation: (mutationPercentage / 100) * SCORE_WEIGHTS.mutation,
    stability: input.stability === "PASS" ? SCORE_WEIGHTS.stability : 0,
  };
  const missingEvidence: string[] = [];
  if (input.coverageStatus === "NOT_CONFIGURED" || input.coverageStatus === "ANALYSIS_UNAVAILABLE" || !coverageValues.length) missingEvidence.push("coverage");
  if (input.mutationStatus === "NOT_CONFIGURED" || input.mutationStatus === "ANALYSIS_UNAVAILABLE" || typeof input.mutation !== "number") missingEvidence.push("mutation");
  if (input.testCount === 0) missingEvidence.push("tests");
  if (input.syntax === "ANALYSIS_UNAVAILABLE") missingEvidence.push("syntax");
  if (input.execution === "ANALYSIS_UNAVAILABLE") missingEvidence.push("execution");
  if (input.stability === "ANALYSIS_UNAVAILABLE") missingEvidence.push("stability");
  const finalScore = Math.round(Math.max(0, Math.min(100, Object.values(componentScores).reduce((total, value) => total + value, 0))));
  const normalizedScore = finalScore;
  return { componentScores, rawEvidence: input, normalizedScore, missingEvidence: Array.from(new Set(missingEvidence)), finalScore, finalDecision: finalDecision(finalScore, missingEvidence) };
}

export function calculateValidationScore(input: ValidationScoreInput): number {
  return calculateValidationScoreBreakdown(input).finalScore;
}

export function finalDecision(score: number, missingEvidence: string[] = []): FinalDecision {
  const normalized = Math.max(0, Math.min(100, Math.round(score)));
  if (missingEvidence.length && normalized >= 70) return "NEEDS_REVIEW";
  return normalized >= 90 ? "AUTO_APPLY" : normalized >= 70 ? "NEEDS_REVIEW" : "REJECT";
}

export type GeneratedTestsEvidence = { count: number; categories: string[]; files: SourceFile[] };
export type SanitizationEvidence = { status: EvidenceStatus; content: string; removed: string[]; errors: string[] };
export type TestExecutionEvidence = { status: EvidenceStatus; count: number; passed: number; failed: number; output: string; logs: string };
export type CoverageEvidence = { status: EvidenceStatus; statement: number | null; branch: number | null; function: number | null; report: string };
export type MutationEvidence = { status: EvidenceStatus; total: number; killed: number; score: number | null; report: string; mutants: string[] };
export type DifferentialEvidence = { status: EvidenceStatus; compared: number; differences: number; report: string };
export type ValidationEvidence = {
  syntax: { status: EvidenceStatus; report: string; details: string };
  execution: { status: EvidenceStatus; stdout: string; stderr: string; exitCode: number | null; durationMs: number; report: string };
  generatedTests: GeneratedTestsEvidence;
  securityFindings: SecurityFinding[];
  securityAnalysisStatus: SecurityAnalysisStatus;
  securityParser: SecurityParser;
  securityAnalysisDetail: string;
  imports: PythonImportReport;
  testSanitization: SanitizationEvidence;
  testExecution: TestExecutionEvidence;
  coverage: CoverageEvidence;
  mutation: MutationEvidence;
  differential: DifferentialEvidence;
  stability: { status: EvidenceStatus; report: string };
  reliabilityScore: number;
  validationScore: number;
  scoreBreakdown: ValidationScoreBreakdown;
  missingEvidence: string[];
  decision: FinalDecision;
  finalDecision: FinalDecision;
  validationReport: string;
  decisionReasons: string[];
};

function pythonSyntax(content: string) {
  return execFileAsync("python3", ["-c", "import ast,sys; ast.parse(sys.argv[1])", content], { timeout: 5000, maxBuffer: 200_000 });
}

async function syntaxEvidence(language: RuntimeLanguage, files: SourceFile[]) {
  if (language === "python") {
    try {
      for (const file of files) await pythonSyntax(file.content);
      return { status: "PASS" as const, report: "Python ast.parse accepted every source file.", details: "Language-specific Python syntax validation completed in the backend." };
    } catch (error) {
      const detail = error instanceof Error ? error.message : "Python parser rejected the candidate.";
      return { status: "FAIL" as const, report: "Python ast.parse rejected the candidate.", details: detail.slice(0, 500) };
    }
  }
  if (language === "javascript" || language === "typescript") {
    try {
      const loader = language === "typescript" ? "ts" : "js";
      const matching = files.filter(file => language === "typescript" ? /\.(ts|tsx)$/.test(file.path) : /\.(js|mjs|cjs)$/.test(file.path));
      if (!matching.length) return { status: "FAIL" as const, report: `No ${language} source file was supplied.`, details: "The selected language has no matching source file." };
      for (const file of matching) transformSync(file.content, { loader, format: "cjs", target: "node22", sourcefile: file.path });
      return { status: "PASS" as const, report: `esbuild accepted every ${language} source file.`, details: "Script syntax validation completed in the backend." };
    } catch (error) {
      return { status: "FAIL" as const, report: `esbuild rejected the ${language} candidate.`, details: (error instanceof Error ? error.message : "Parser rejected the candidate.").slice(0, 500) };
    }
  }
  const compiler = language === "cpp" ? "clang++" : language === "c" ? "clang" : null;
  if (!compiler) return { status: "NOT_CONFIGURED" as const, report: "Language-specific syntax validation is not configured for this language.", details: "No syntax adapter is defined for this language." };
  const workspace = await mkdtemp(join(tmpdir(), "codemedic-validation-"));
  try {
    for (const file of files.filter(item => /\.(c|cc|cpp|cxx)$/.test(item.path))) {
      const sourcePath = join(workspace, file.path.split("/").pop() ?? "source.c");
      await writeFile(sourcePath, file.content, "utf8");
      await execFileAsync(compiler, ["-fsyntax-only", sourcePath], { timeout: 5000, maxBuffer: 200_000 });
    }
    return { status: "PASS" as const, report: `${compiler} accepted every compilable source file.`, details: "Compiler syntax validation completed in the backend." };
  } catch (error) {
    const detail = error instanceof Error ? error.message : `${compiler} rejected the candidate.`;
    return { status: "FAIL" as const, report: `${compiler} rejected the candidate.`, details: detail.slice(0, 500) };
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}

function generateTests(language: RuntimeLanguage, files: SourceFile[], _baseline: ExecutionResult): GeneratedTestsEvidence {
  const source = files.map(file => file.content).join("\n");
  const categories = ["happy-path", "edge-case", "boundary-value", "invalid-input"];
  const entry = language === "python" ? files.find(file => file.path.endsWith(".py"))?.path ?? "main.py" : files[0]?.path ?? "main";
  if (language !== "python") return { count: 0, categories: [], files: [] };
  const inputVariable = source.match(/\b([A-Za-z_]\w*)\s*=\s*input\s*\(/)?.[1];
  const printName = Boolean(inputVariable && (source.includes(`print(${inputVariable})`) || source.includes(`print( ${inputVariable})`) || source.includes(`print(\"${inputVariable}\")`)));
  const printHello = Boolean(inputVariable && (source.includes(`print(\"Hello\", ${inputVariable})`) || source.includes(`print(\"Hello\",${inputVariable})`) || source.includes(`print('Hello', ${inputVariable})`)));
  const printFString = Boolean(inputVariable && source.includes(`{${inputVariable}}`));
  const cases = inputVariable ? [
    { name: "happy_path", label: "happy-path", value: "Ada\n" },
    { name: "edge_case", label: "edge-case", value: "\n" },
    { name: "boundary_value", label: "boundary-value", value: "0\n" },
    { name: "invalid_input", label: "invalid-input", value: "not-a-valid-value\n" },
  ].map(item => {
    const clean = item.value.trim();
    const expected = printHello ? `Hello ${clean}\n` : printFString ? `Hello, ${clean}!\n` : printName ? `${clean}\n` : null;
    return { ...item, expected };
  }) : [];
  if (!cases.length || cases.some(item => item.expected === null)) return { count: 0, categories: [], files: [] };
  const caseDefinitions = cases.map(item => `\n\ndef test_${item.name}():\n    result = run_case(${JSON.stringify(item.value)})\n    assert result.returncode == 0, f\"${item.label} returned {result.returncode}: {result.stderr}\"\n    assert result.stdout == ${JSON.stringify(item.expected)}, f\"${item.label} expected {${JSON.stringify(item.expected)}!r}, got {result.stdout!r}\"`).join("");
  const content = `import subprocess\nimport sys\n\ndef run_case(value):\n    return subprocess.run([sys.executable, ${JSON.stringify(entry)}], input=value, text=True, capture_output=True, timeout=2)${caseDefinitions}\n`;
  return { count: cases.length, categories, files: [{ path: "tests/generated_validation.py", content, language: "python" }] };
}

export function sanitizeGeneratedTests(content: string): SanitizationEvidence {
  const removed: string[] = [];
  let sanitized = content.replace(/```(?:python|py|c|cpp|c\+\+)?\s*/gi, () => { removed.push("markdown fences"); return ""; }).replace(/```/g, () => { if (!removed.includes("markdown fences")) removed.push("markdown fences"); return ""; });
  const lines = sanitized.split(/\r?\n/);
  const seenTests = new Set<string>();
  const kept: string[] = [];
  const errors: string[] = [];
  let skippingDuplicate = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (skippingDuplicate) {
      if (!trimmed || /^\s+/.test(line)) continue;
      skippingDuplicate = false;
    }
    if (/^(?:#\s*(?:generated|test|end)|here is|below is|generated tests?:|test suite:)/i.test(trimmed)) { removed.push("markdown prose"); continue; }
    const importMatch = line.match(/^\s*(?:from|import)\s+([\w.]+)/);
    if (importMatch && !["pytest", "math", "json", "re", "sys", "typing", "dataclasses", "subprocess"].includes(importMatch[1].split(".")[0])) { removed.push("external import"); continue; }
    const testMatch = line.match(/^\s*def\s+(test_[A-Za-z0-9_]+)\s*\(/);
    if (testMatch) {
      if (seenTests.has(testMatch[1])) { removed.push("duplicate test"); skippingDuplicate = true; continue; }
      seenTests.add(testMatch[1]);
    }
    kept.push(line);
  }
  sanitized = kept.join("\n").trim() + "\n";
  if (!sanitized.trim()) errors.push("No executable test content remained after sanitization.");
  return { status: errors.length ? "FAIL" : "PASS", content: sanitized, removed, errors };
}

async function executeGeneratedTests(language: RuntimeLanguage, files: SourceFile[], generated: GeneratedTestsEvidence, execution: ExecutionResult): Promise<TestExecutionEvidence> {
  if (language !== "python") return { status: "NOT_CONFIGURED", count: 0, passed: 0, failed: 0, output: "", logs: "Generated test execution is configured for Python only." };
  const sanitized = sanitizeGeneratedTests(generated.files[0].content);
  if (execution.exitCode !== 0 || execution.timedOut) return { status: "FAIL", count: generated.count, passed: 0, failed: generated.count, output: "Generated tests were not executed because syntax or baseline execution failed.", logs: "pytest was intentionally skipped after independent validation rejected the candidate." };
  if (sanitized.status === "FAIL") return { status: "FAIL", count: generated.count, passed: 0, failed: generated.count, output: sanitized.errors.join("\n"), logs: sanitized.errors.join("\n") };
  const workspace = await mkdtemp(join(tmpdir(), "codemedic-pytest-"));
  try {
    for (const file of files) {
      const target = join(workspace, file.path);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, file.content, "utf8");
    }
    const testPath = join(workspace, generated.files[0].path);
    await mkdir(dirname(testPath), { recursive: true });
    await writeFile(testPath, sanitized.content, "utf8");
    const result = await execFileAsync("python3", ["-m", "pytest", "-q", generated.files[0].path], { cwd: workspace, timeout: 10_000, maxBuffer: 500_000 });
    const summary = `${result.stdout}\n${result.stderr}`.trim();
    const passed = Number(summary.match(/(\d+) passed/)?.[1] ?? 0);
    const failed = Number(summary.match(/(\d+) failed/)?.[1] ?? 0);
    return { status: failed === 0 && passed > 0 ? "PASS" : "FAIL", count: passed + failed, passed, failed, output: summary, logs: `pytest executed generated tests in an isolated workspace. Baseline exit: ${execution.exitCode ?? "unavailable"}.` };
  } catch (error) {
    const child = error as { stdout?: string; stderr?: string; message?: string; code?: string };
    if (child.code === "ENOENT") return { status: "NOT_CONFIGURED", count: generated.count, passed: 0, failed: 0, output: "pytest executable is unavailable in this runtime; generated tests were sanitized but not executed.", logs: "No test result was claimed because pytest is not installed." };
    const output = `${child.stdout ?? ""}\n${child.stderr ?? child.message ?? "pytest failed"}`.trim();
    const failed = Number(output.match(/(\d+) failed/)?.[1] ?? generated.count);
    return { status: "FAIL", count: generated.count, passed: Number(output.match(/(\d+) passed/)?.[1] ?? 0), failed, output, logs: "pytest returned a failure from the isolated workspace." };
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}

function runProcess(command: string, args: string[], cwd: string, input: string) {
  return new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve) => {
    const child = spawn(command, args, { cwd });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", chunk => { stdout += chunk.toString(); });
    child.stderr.on("data", chunk => { stderr += chunk.toString(); });
    child.on("close", code => resolve({ code, stdout, stderr }));
    child.stdin.end(input);
  });
}

async function collectCoverage(language: RuntimeLanguage, files: SourceFile[], stdin: string): Promise<CoverageEvidence> {
  if (language !== "python") return { status: "NOT_CONFIGURED", statement: null, branch: null, function: null, report: "coverage.py reporting is configured for Python only; no percentage is claimed for this language." };
  const workspace = await mkdtemp(join(tmpdir(), "codemedic-coverage-"));
  try {
    for (const file of files) {
      const target = join(workspace, file.path);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, file.content, "utf8");
    }
    const entry = files.find(file => file.path.endsWith(".py"))?.path ?? "main.py";
    const execution = await runProcess("python3", ["-m", "coverage", "run", "--branch", "--source=.", entry], workspace, stdin);
    if (execution.code !== 0) return { status: "FAIL", statement: null, branch: null, function: null, report: `coverage.py execution failed: ${(execution.stderr || execution.stdout || "no coverage output").slice(0, 500)}` };
    const json = await runProcess("python3", ["-m", "coverage", "json", "-o", "coverage.json"], workspace, "");
    if (json.code !== 0) return { status: "FAIL", statement: null, branch: null, function: null, report: `coverage.py JSON reporting failed: ${(json.stderr || json.stdout || "no coverage report").slice(0, 500)}` };
    const report = JSON.parse(await readFile(join(workspace, "coverage.json"), "utf8")) as { files?: Record<string, { summary?: { covered_lines?: number; num_statements?: number; covered_branches?: number; num_branches?: number; covered_functions?: number; num_functions?: number } }> };
    const summary = report.files?.[entry]?.summary ?? Object.values(report.files ?? {})[0]?.summary;
    if (!summary) return { status: "FAIL", statement: null, branch: null, function: null, report: "coverage.py produced no source summary for the entrypoint." };
    const percentage = (covered: number | undefined, total: number | undefined) => !total ? 100 : Math.round(((covered ?? 0) / total) * 100);
    const statement = percentage(summary.covered_lines, summary.num_statements);
    const branch = percentage(summary.covered_branches, summary.num_branches);
    const functionPct = percentage(summary.covered_functions, summary.num_functions);
    return { status: "PASS", statement, branch, function: functionPct, report: `coverage.py measured statement coverage ${statement}%, branch coverage ${branch}%, and function coverage ${functionPct}%.` };
  } catch (error) {
    return { status: "FAIL", statement: null, branch: null, function: null, report: `coverage.py reporting failed: ${error instanceof Error ? error.message.slice(0, 500) : "unknown coverage error"}` };
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}

async function mutationEvidence(language: RuntimeLanguage, files: SourceFile[], stdin: string, baseline: ExecutionResult): Promise<MutationEvidence> {
  const operators = language === "python" ? [
    { label: "+ to -", pattern: /\+/g, replacement: "-" },
    { label: "> to <", pattern: />/g, replacement: "<" },
    { label: "== to !=", pattern: /==/g, replacement: "!=" },
    { label: "True to False", pattern: /\bTrue\b/g, replacement: "False" },
  ] : [];
  const mutants: string[] = [];
  let killed = 0;
  for (const operator of operators) {
    const index = files.findIndex(file => operator.pattern.test(file.content));
    operator.pattern.lastIndex = 0;
    if (index < 0) continue;
    const mutantFiles = files.map((file, fileIndex) => fileIndex === index ? { ...file, content: file.content.replace(operator.pattern, operator.replacement) } : file);
    const result = await runProgram(language, mutantFiles, stdin);
    const different = result.exitCode !== baseline.exitCode || result.stdout !== baseline.stdout || result.stderr !== baseline.stderr;
    mutants.push(`${operator.label}: ${different ? "killed" : "survived"}`);
    if (different) killed++;
  }
  if (!mutants.length) return { status: "NOT_CONFIGURED", total: 0, killed: 0, score: null, report: "No applicable deterministic mutation operators matched the candidate.", mutants: [] };
  const score = Math.round((killed / mutants.length) * 100);
  return { status: "PASS", total: mutants.length, killed, score, report: `${killed} of ${mutants.length} applicable mutants were killed by the execution evidence.`, mutants };
}

export async function buildValidationEvidence(language: RuntimeLanguage, files: SourceFile[], stdin: string): Promise<ValidationEvidence> {
  const syntax = await syntaxEvidence(language, files);
  const imports = language === "python" ? analyzePythonImports(files.map(file => file.content).join("\n")) : { status: "SUPPORTED" as const, imports: [], report: "Import capability reporting is language-specific and not configured for this runtime." };
  const execution = syntax.status === "PASS" ? await runProgram(language, files, stdin) : { stdout: "", stderr: syntax.details, exitCode: null, timedOut: false, durationMs: 0 };
  const executionStatus: EvidenceStatus = syntax.status !== "PASS" ? "FAIL" : execution.exitCode === 0 && !execution.timedOut ? "PASS" : "FAIL";
  const generatedTests = generateTests(language, files, execution);
  const testSanitization = sanitizeGeneratedTests(generatedTests.files[0]?.content ?? "");
  const testExecution = generatedTests.count ? await executeGeneratedTests(language, files, generatedTests, execution) : { status: "NOT_CONFIGURED" as const, count: 0, passed: 0, failed: 0, output: "No candidate-derived test oracle was available; validation failed closed.", logs: "Generated test execution was not claimed without an inferred expected behavior." };
  const coverage = await collectCoverage(language, files, stdin);
  const securityReport = await analyzeSecurityReport(files.map(file => ({ path: file.path, content: file.content })), language as Parameters<typeof analyzeSecurityReport>[1]);
  const securityFindings = securityReport.findings;
  const mutation = await mutationEvidence(language, files, stdin, execution);
  const differential: DifferentialEvidence = mutation.total > 0 ? { status: mutation.killed > 0 ? "PASS" : "FAIL", compared: mutation.total, differences: mutation.killed, report: `${mutation.killed} behavioral differences observed between the baseline and mutated executions.` } : { status: "NOT_CONFIGURED", compared: 0, differences: 0, report: "No applicable mutation was available for differential comparison." };
  const stability = executionStatus === "PASS" && !execution.timedOut ? { status: "PASS" as const, report: "The sandboxed execution completed within the configured timeout." } : { status: "FAIL" as const, report: "The candidate did not complete with stable exit behavior." };
  const scoreBreakdown = calculateValidationScoreBreakdown({ syntax: syntax.status, execution: executionStatus, tests: testExecution.passed, testCount: testExecution.count, statement: coverage.statement, branch: coverage.branch, function: coverage.function, mutation: mutation.score, stability: stability.status, coverageStatus: coverage.status, mutationStatus: mutation.status });
  const score = scoreBreakdown.finalScore;
  const decision = scoreBreakdown.finalDecision;
  const decisionReasons = [
    `${syntax.status === "PASS" ? "Syntax passed" : "Syntax failed"}: ${syntax.report}`,
    `${executionStatus === "PASS" ? "Execution passed" : "Execution failed"}: exit ${execution.exitCode ?? "unavailable"}.`,
    `${testExecution.status === "PASS" ? "Generated tests passed" : "Generated test evidence is incomplete"}: ${testExecution.passed}/${testExecution.count} passed.`,
    `Coverage: ${coverage.report}`,
    `Mutation: ${mutation.report}`,
    `Differential testing: ${differential.report}`,
    `Imports: ${imports.status}. ${imports.report}`,
    securityFindings.length ? `Security findings: ${securityFindings.map(finding => `${finding.severity} ${finding.rule} at ${finding.file}:${finding.line} — ${finding.message}`).join("; ")}` : "Security findings: none detected by the independent analyzer.",
    `Validation score is ${score}/100, producing ${decision}.`,
    scoreBreakdown.missingEvidence.length ? `Missing evidence: ${scoreBreakdown.missingEvidence.join(", ")}.` : "Missing evidence: none.",
  ];
  const validationReport = [
    `Syntax: ${syntax.status} (10 points).`,
    `Execution: ${executionStatus} (15 points).`,
    `Tests: ${testExecution.passed}/${testExecution.count} passed (20 points).`,
    `Coverage: statement ${coverage.statement ?? "unavailable"}%, branch ${coverage.branch ?? "unavailable"}%, function ${coverage.function ?? "unavailable"}% (15 points).`,
    `Mutation: ${mutation.score ?? "unavailable"}% (15 points).`,
    `Stability: ${stability.status} (25 points).`,
    `Validation Score: ${score}/100.`,
    `Final Decision: ${decision}.`,
    `Missing Evidence: ${scoreBreakdown.missingEvidence.length ? scoreBreakdown.missingEvidence.join(", ") : "none"}.`,
    `Imports: ${imports.status}.`,
  ].join("\\n");
  return { syntax, execution: { status: executionStatus, stdout: execution.stdout, stderr: execution.stderr, exitCode: execution.exitCode, durationMs: execution.durationMs, report: executionStatus === "PASS" ? "Sandbox execution completed successfully." : "Sandbox execution did not complete successfully." }, generatedTests, securityFindings, securityAnalysisStatus: securityReport.analysisStatus, securityParser: securityReport.parser, securityAnalysisDetail: securityReport.analysisStatusDetail, imports, testSanitization, testExecution, coverage, mutation, differential, stability, reliabilityScore: score, validationScore: score, scoreBreakdown, missingEvidence: scoreBreakdown.missingEvidence, decision, finalDecision: decision, validationReport, decisionReasons };
}
