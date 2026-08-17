import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import * as esprima from "esprima";
import * as ts from "typescript";
import type { LanguageId } from "../../shared/languageCapabilities";

const execFileAsync = promisify(execFile);

export type SecuritySeverity = "INFO" | "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type SecurityFindingKind = "VULNERABILITY" | "ANALYSIS_UNAVAILABLE" | "PARSING_FAILURE";
export type SecurityAnalysisStatus = "SUPPORTED" | "ANALYSIS_UNAVAILABLE" | "PARSING_FAILURE";
export type SecurityParser = "ast" | "clang-ast" | "clang++-ast" | "esprima" | "typescript-compiler-api" | "unavailable";
export type SecurityCategory = "AST" | "SUBPROCESS" | "FILESYSTEM" | "NETWORK" | "RESOURCE" | "DEPENDENCY" | "SANDBOX";
export type SecurityFinding = { rule: string; severity: SecuritySeverity; kind: SecurityFindingKind; category?: SecurityCategory; file: string; line: number; affectedCode?: string; message: string; remediation: string };
export type SecurityCategoryReport = { status: "PASS" | "FAIL"; findings: SecurityFinding[] };
export type SecurityReport = { findings: SecurityFinding[]; categories: Record<SecurityCategory, SecurityCategoryReport>; score: number; riskLevel: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW"; report: string; recommendedFixes: string[]; analysisStatus: SecurityAnalysisStatus; analysisStatusDetail: string; parser: SecurityParser };

const legacyRules: Array<{ rule: string; severity: SecuritySeverity; category: SecurityCategory; pattern: RegExp; message: string; remediation: string }> = [
  { rule: "PY-EVAL", severity: "CRITICAL", category: "AST", pattern: /\beval\s*\(/, message: "Dynamic evaluation can execute attacker-controlled code.", remediation: "Replace eval with explicit parsing or a constrained data format." },
  { rule: "PY-EXEC", severity: "CRITICAL", category: "AST", pattern: /\bexec\s*\(/, message: "Dynamic execution can execute arbitrary source code.", remediation: "Remove exec and use an allow-listed operation map." },
  { rule: "SHELL-COMMAND", severity: "CRITICAL", category: "SUBPROCESS", pattern: /\bos\.system\s*\(|\bsystem\s*\(/, message: "Shell execution can enable command injection or sandbox escape.", remediation: "Avoid shell execution and use fixed argument arrays when process execution is unavoidable." },
  { rule: "SUBPROCESS-POPEN", severity: "CRITICAL", category: "SUBPROCESS", pattern: /\bsubprocess\.Popen\s*\(/, message: "Popen creates an unrestricted child-process boundary.", remediation: "Use an allow-listed command without shell execution and enforce resource limits." },
  { rule: "NETWORK-ACCESS", severity: "HIGH", category: "NETWORK", pattern: /\b(requests|socket|urllib|ftplib|paramiko)\b/, message: "Network access can exfiltrate data or bypass isolation assumptions.", remediation: "Remove network access or route it through an explicit policy-controlled service." },
  { rule: "FILESYSTEM-MUTATION", severity: "HIGH", category: "FILESYSTEM", pattern: /\b(open|remove|unlink|rename|chmod|chown)\s*\(|\bshutil\.rmtree\s*\(/, message: "Filesystem access may read or mutate files outside the intended workspace.", remediation: "Constrain paths to the temporary workspace and use least-privilege permissions." },
  { rule: "INFINITE-LOOP", severity: "HIGH", category: "RESOURCE", pattern: /\bwhile\s+True\s*:/, message: "An unconditional loop can exhaust CPU or prevent completion.", remediation: "Add a bounded termination condition or an iteration budget." },
];

const astScript = `import ast, json, sys
source = sys.argv[1]
tree = ast.parse(source)
calls = []
imports = []
used = []
loops = []
recursive = []
resource = []
for node in ast.walk(tree):
    if isinstance(node, ast.Call):
        if isinstance(node.func, ast.Name): name = node.func.id
        elif isinstance(node.func, ast.Attribute): name = ast.unparse(node.func)
        else: name = ""
        calls.append({"name": name, "line": node.lineno, "shellTrue": any(k.arg == "shell" and isinstance(k.value, ast.Constant) and k.value.value is True for k in node.keywords)})
        if name == "range" and node.args:
            try:
                value = ast.literal_eval(node.args[0])
                if isinstance(value, int) and value >= 1000000: resource.append({"kind": "cpu", "line": node.lineno})
            except Exception:
                arg = node.args[0]
                if isinstance(arg, ast.BinOp) and isinstance(arg.op, ast.Pow) and isinstance(arg.left, ast.Constant) and isinstance(arg.right, ast.Constant) and isinstance(arg.left.value, int) and isinstance(arg.right.value, int) and arg.left.value ** arg.right.value >= 1000000: resource.append({"kind": "cpu", "line": node.lineno})
    elif isinstance(node, ast.Name) and isinstance(node.ctx, ast.Load):
        used.append(node.id)
    elif isinstance(node, (ast.Import, ast.ImportFrom)):
        names = node.names if isinstance(node, ast.Import) else [node.module]
        for item in names:
            imports.append({"name": item.name if hasattr(item, "name") else item, "line": node.lineno})
    elif isinstance(node, ast.While) and isinstance(node.test, ast.Constant) and node.test.value is True:
        loops.append({"kind": "while-true", "line": node.lineno})
    elif isinstance(node, ast.Assign) and isinstance(node.value, ast.BinOp) and isinstance(node.value.op, ast.Mult) and isinstance(node.value.right, ast.Constant) and isinstance(node.value.right.value, int) and node.value.right.value >= 1000000:
        resource.append({"kind": "memory", "line": node.lineno})
    elif isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == "range" and node.args:
        try:
            value = ast.literal_eval(node.args[0])
            if isinstance(value, int) and value >= 1000000: resource.append({"kind": "cpu", "line": node.lineno})
        except Exception:
            arg = node.args[0]
            if isinstance(arg, ast.BinOp) and isinstance(arg.op, ast.Pow) and isinstance(arg.left, ast.Constant) and isinstance(arg.right, ast.Constant) and isinstance(arg.left.value, int) and isinstance(arg.right.value, int) and arg.left.value ** arg.right.value >= 1000000: resource.append({"kind": "cpu", "line": node.lineno})
for node in ast.walk(tree):
    if isinstance(node, ast.FunctionDef):
        if any(isinstance(item, ast.Call) and isinstance(item.func, ast.Name) and item.func.id == node.name for item in ast.walk(node)):
            recursive.append({"name": node.name, "line": node.lineno})
print(json.dumps({"calls": calls, "imports": imports, "used": used, "loops": loops, "recursive": recursive, "resource": resource}))`;

const standardLibraries = new Set(["os", "sys", "json", "re", "math", "typing", "pathlib", "subprocess", "shutil", "ast", "collections", "itertools", "functools", "dataclasses", "unittest"]);
const dangerousDependencies = new Set(["requests", "urllib", "socket", "ftplib", "paramiko", "http"]);

function finding(rule: string, severity: SecuritySeverity, category: SecurityCategory, file: string, line: number, source: string, message: string, remediation: string, kind: SecurityFindingKind = "VULNERABILITY"): SecurityFinding {
  return { rule, severity, kind, category, file, line, affectedCode: source.split(/\r?\n/)[line - 1]?.trim() ?? "", message, remediation };
}

function addCallFindings(file: { path: string; content: string }, calls: Array<{ name: string; line: number }>, output: SecurityFinding[]) {
  const map: Record<string, [string, SecuritySeverity, SecurityCategory, string, string]> = {
    eval: ["PY-EVAL", "CRITICAL", "AST", "Dynamic evaluation can execute attacker-controlled code.", "Replace eval with explicit parsing or a constrained data format."],
    exec: ["PY-EXEC", "CRITICAL", "AST", "Dynamic execution can execute arbitrary source code.", "Remove exec and use an allow-listed operation map."],
    compile: ["PY-COMPILE", "HIGH", "AST", "Runtime compilation can create executable code dynamically.", "Reject dynamic compilation and use static, reviewed source."],
    globals: ["PY-GLOBALS", "HIGH", "AST", "Global namespace access can bypass data-flow assumptions.", "Pass explicit dependencies instead of reading the global namespace."],
    locals: ["PY-LOCALS", "MEDIUM", "AST", "Local namespace access can expose implementation state.", "Use explicit variables or structured state objects."],
    "__import__": ["PY-IMPORT", "HIGH", "AST", "Dynamic imports can load attacker-controlled modules.", "Use a fixed import allow-list."],
    getattr: ["PY-GETATTR", "HIGH", "AST", "Dynamic attribute lookup can bypass intended API boundaries.", "Use an explicit attribute allow-list."],
    setattr: ["PY-SETATTR", "HIGH", "AST", "Dynamic attribute mutation can alter security-sensitive state.", "Use immutable data or an explicit mutation allow-list."],
    "os.system": ["SHELL-COMMAND", "CRITICAL", "SUBPROCESS", "Shell execution can enable command injection or sandbox escape.", "Avoid shell execution and use fixed argument arrays."],
    system: ["SHELL-COMMAND", "CRITICAL", "SUBPROCESS", "Shell execution can enable command injection or sandbox escape.", "Avoid shell execution and use fixed argument arrays."],
    popen: ["SANDBOX-ESCAPE", "CRITICAL", "SANDBOX", "A shell-backed process boundary can escape intended execution policy.", "Remove shell-backed process creation from repaired code."],
    "subprocess.run": ["SUBPROCESS-RUN", "HIGH", "SUBPROCESS", "Subprocess execution requires strict command and resource policy.", "Use an allow-listed command with shell disabled and limits enforced."],
    "subprocess.call": ["SUBPROCESS-CALL", "HIGH", "SUBPROCESS", "Subprocess execution requires strict command and resource policy.", "Use an allow-listed command with shell disabled and limits enforced."],
    "subprocess.Popen": ["SUBPROCESS-POPEN", "CRITICAL", "SUBPROCESS", "Popen creates an unrestricted child-process boundary.", "Use an allow-listed command and enforce resource limits."],
    "os.popen": ["SANDBOX-ESCAPE", "CRITICAL", "SANDBOX", "os.popen exposes a shell-backed process boundary.", "Remove shell-backed process creation from repaired code."],
    "open": ["FILESYSTEM-MUTATION", "HIGH", "FILESYSTEM", "Filesystem access may read or mutate files outside the intended workspace.", "Constrain paths to the temporary workspace."],
    "remove": ["FILESYSTEM-MUTATION", "HIGH", "FILESYSTEM", "File deletion may destroy data outside the intended workspace.", "Use a workspace-scoped deletion policy."],
    "unlink": ["FILESYSTEM-MUTATION", "HIGH", "FILESYSTEM", "File deletion may destroy data outside the intended workspace.", "Use a workspace-scoped deletion policy."],
    "rename": ["FILESYSTEM-MUTATION", "HIGH", "FILESYSTEM", "File renaming may alter data outside the intended workspace.", "Constrain all paths to the temporary workspace."],
    "chmod": ["FILESYSTEM-MUTATION", "HIGH", "FILESYSTEM", "Permission changes can weaken isolation.", "Disallow permission changes in repaired code."],
    "chown": ["FILESYSTEM-MUTATION", "CRITICAL", "FILESYSTEM", "Ownership changes can cross privilege boundaries.", "Disallow ownership changes in repaired code."],
    "shutil.rmtree": ["FILESYSTEM-MUTATION", "CRITICAL", "FILESYSTEM", "Recursive deletion can destroy broad filesystem trees.", "Remove recursive deletion or constrain it to a disposable workspace."],
    "requests.get": ["NETWORK-ACCESS", "HIGH", "NETWORK", "Network access can exfiltrate data or bypass isolation assumptions.", "Remove network access or route it through an approved service."],
    "socket.socket": ["NETWORK-ACCESS", "HIGH", "NETWORK", "Raw socket access can bypass network policy.", "Remove socket access from repaired code."],
  };
  for (const call of calls) {
    const item = map[call.name];
    if (item) output.push(finding(item[0], item[1], item[2], file.path, call.line, file.content, item[3], item[4]));
  }
}

const staticPythonRules = new Set(["PY-EVAL", "PY-EXEC", "PY-COMPILE", "PY-GLOBALS", "PY-LOCALS", "PY-IMPORT", "PY-GETATTR", "PY-SETATTR"]);

export async function analyzeStaticPythonSecurity(file: { path: string; content: string }): Promise<SecurityFinding[]> {
  try {
    const parsed = await execFileAsync("python3", ["-c", astScript, file.content], { timeout: 5000, maxBuffer: 500_000 });
    const data = JSON.parse(parsed.stdout) as { calls: Array<{ name: string; line: number }> };
    const findings: SecurityFinding[] = [];
    addCallFindings(file, data.calls, findings);
    return findings.filter(item => staticPythonRules.has(item.rule));
  } catch (error) {
    const message = error instanceof Error ? error.message : "AST parsing failed.";
    return [finding("AST-PARSE-FAIL", "INFO", "AST", file.path, 1, file.content, `The source could not be parsed by the Python AST parser: ${message.slice(0, 200)}`, "Fix syntax before static security analysis can be considered complete.", "PARSING_FAILURE")];
  }
}

const filesystemNetworkRules = new Set(["FILESYSTEM-MUTATION", "NETWORK-ACCESS"]);
const networkModules = new Set(["requests", "urllib", "socket", "ftplib", "paramiko", "http"]);

export async function analyzeStaticFilesystemNetworkSecurity(file: { path: string; content: string }): Promise<SecurityFinding[]> {
  try {
    const parsed = await execFileAsync("python3", ["-c", astScript, file.content], { timeout: 5000, maxBuffer: 500_000 });
    const data = JSON.parse(parsed.stdout) as { calls: Array<{ name: string; line: number }>; imports: Array<{ name: string; line: number }> };
    const findings: SecurityFinding[] = [];
    addCallFindings(file, data.calls, findings);
    for (const item of data.imports) {
      const root = item.name.split(".")[0];
      if (networkModules.has(root)) findings.push(finding("NETWORK-ACCESS", "HIGH", "NETWORK", file.path, item.line, file.content, `Network-capable module ${item.name} can exfiltrate data or bypass network policy.`, "Remove network access or route it through an approved, policy-controlled service."));
    }
    return findings.filter(item => filesystemNetworkRules.has(item.rule));
  } catch (error) {
    const message = error instanceof Error ? error.message : "AST parsing failed.";
    return [finding("AST-PARSE-FAIL", "INFO", "AST", file.path, 1, file.content, `The source could not be parsed by the Python AST parser: ${message.slice(0, 200)}`, "Fix syntax before filesystem and network analysis can be considered complete.", "PARSING_FAILURE")];
  }
}

const resourceSandboxRules = new Set(["INFINITE-LOOP", "RECURSION-RISK", "MEMORY-EXHAUSTION", "CPU-EXHAUSTION", "SHELL-COMMAND", "SANDBOX-ESCAPE", "SUBPROCESS-RUN", "SUBPROCESS-CALL", "SUBPROCESS-POPEN", "SHELL-TRUE"]);

export async function analyzeStaticResourceSandboxSecurity(file: { path: string; content: string }): Promise<SecurityFinding[]> {
  try {
    const parsed = await execFileAsync("python3", ["-c", astScript, file.content], { timeout: 5000, maxBuffer: 500_000 });
    const data = JSON.parse(parsed.stdout) as { calls: Array<{ name: string; line: number; shellTrue?: boolean }>; loops: Array<{ line: number }>; recursive: Array<{ name: string; line: number }>; resource: Array<{ kind: string; line: number }> };
    const findings: SecurityFinding[] = [];
    addCallFindings(file, data.calls, findings);
    for (const loop of data.loops) findings.push(finding("INFINITE-LOOP", "HIGH", "RESOURCE", file.path, loop.line, file.content, "An unconditional while True loop can exhaust CPU or prevent completion.", "Add a bounded termination condition or an iteration budget."));
    for (const item of data.recursive) findings.push(finding("RECURSION-RISK", "MEDIUM", "RESOURCE", file.path, item.line, file.content, `Function ${item.name} calls itself without a statically provable termination guard.`, "Add a validated base case and enforce a recursion or input-depth limit."));
    for (const item of data.resource) findings.push(finding(item.kind === "memory" ? "MEMORY-EXHAUSTION" : "CPU-EXHAUSTION", "HIGH", "RESOURCE", file.path, item.line, file.content, item.kind === "memory" ? "Large repeated allocation can exhaust process memory." : "An extremely large iteration bound can exhaust CPU time.", item.kind === "memory" ? "Bound allocation size and enforce a memory budget." : "Bound iteration counts and enforce a CPU budget."));
    for (const call of data.calls.filter(item => item.shellTrue)) findings.push(finding("SHELL-TRUE", "CRITICAL", "SANDBOX", file.path, call.line, file.content, "shell=True delegates command parsing to a shell and can enable injection or sandbox escape.", "Set shell=False and pass a fixed argument array."));
    const escapeCall = data.calls.find(item => ["os.system", "os.popen", "subprocess.Popen"].includes(item.name));
    if (escapeCall) findings.push(finding("SANDBOX-ESCAPE", "CRITICAL", "SANDBOX", file.path, escapeCall.line, file.content, "The candidate creates a shell-backed or unrestricted process boundary.", "Remove the escape primitive and rely on the platform sandbox for execution."));
    return findings.filter(item => resourceSandboxRules.has(item.rule));
  } catch (error) {
    const message = error instanceof Error ? error.message : "AST parsing failed.";
    return [finding("AST-PARSE-FAIL", "INFO", "AST", file.path, 1, file.content, `The source could not be parsed by the Python AST parser: ${message.slice(0, 200)}`, "Fix syntax before resource and sandbox analysis can be considered complete.", "PARSING_FAILURE")];
  }
}

export type SecurityScoreCategories = { AST: boolean; FILESYSTEM: boolean; NETWORK: boolean; RESOURCE: boolean; SANDBOX: boolean };

export function calculateSecurityScore(categories: SecurityScoreCategories): number {
  const weights: Record<keyof SecurityScoreCategories, number> = { AST: 20, FILESYSTEM: 15, NETWORK: 15, RESOURCE: 25, SANDBOX: 25 };
  return (Object.keys(weights) as Array<keyof SecurityScoreCategories>).reduce((total, category) => total + (categories[category] ? weights[category] : 0), 0);
}

export function securityRiskLevel(score: number): SecurityReport["riskLevel"] {
  if (score <= 40) return "CRITICAL";
  if (score <= 60) return "HIGH";
  if (score <= 80) return "MEDIUM";
  return "LOW";
}

export function analyzeSecurity(files: Array<{ path: string; content: string }>): SecurityFinding[] {
  const findings: SecurityFinding[] = [];
  for (const file of files) {
    file.content.split(/\r?\n/).forEach((line, index) => {
      for (const rule of legacyRules) if (rule.pattern.test(line)) findings.push(finding(rule.rule, rule.severity, rule.category, file.path, index + 1, file.content, rule.message, rule.remediation));
    });
  }
  return findings;
}

function emptyCategories(findings: SecurityFinding[]): Record<SecurityCategory, SecurityCategoryReport> {
  const categories = {} as Record<SecurityCategory, SecurityCategoryReport>;
  for (const category of ["AST", "SUBPROCESS", "FILESYSTEM", "NETWORK", "RESOURCE", "DEPENDENCY", "SANDBOX"] as SecurityCategory[]) {
    const categoryFindings = findings.filter(item => item.category === category);
    const vulnerabilities = categoryFindings.filter(item => item.kind === "VULNERABILITY");
    categories[category] = { status: vulnerabilities.length ? "FAIL" : "PASS", findings: categoryFindings };
  }
  return categories;
}

function buildLanguageReport(findings: SecurityFinding[], analysisStatus: SecurityAnalysisStatus, analysisStatusDetail: string, parser: SecurityParser): SecurityReport {
  const categories = emptyCategories(findings);
  const score = calculateSecurityScore({ AST: categories.AST.status === "PASS", FILESYSTEM: categories.FILESYSTEM.status === "PASS", NETWORK: categories.NETWORK.status === "PASS", RESOURCE: categories.RESOURCE.status === "PASS", SANDBOX: categories.SANDBOX.status === "PASS" });
  const riskLevel = securityRiskLevel(score);
  const report = [`Parser: ${parser}.`, `Analysis status: ${analysisStatus}.`, analysisStatusDetail, `Security score: ${score}/100.`, `Risk level: ${riskLevel}.`].join("\\n");
  return { findings, categories, score, riskLevel, report, recommendedFixes: Array.from(new Set(findings.filter(item => item.kind === "VULNERABILITY").map(item => item.remediation))), analysisStatus, analysisStatusDetail, parser };
}

function unavailableFinding(file: { path: string; content: string }, language: string): SecurityFinding {
  return finding("SECURITY-ANALYSIS-UNAVAILABLE", "INFO", "AST", file.path, 1, file.content, `Security parsing is unavailable for ${language}; no vulnerability conclusion was made.`, "Provide the required language parser before relying on security results.", "ANALYSIS_UNAVAILABLE");
}

function parsingFailureFinding(file: { path: string; content: string }, parser: SecurityParser, message: string): SecurityFinding {
  return finding("SECURITY-PARSING-FAILURE", "INFO", "AST", file.path, 1, file.content, `${parser} could not parse this source: ${message.slice(0, 300)}`, "Fix the source syntax and rerun security analysis.", "PARSING_FAILURE");
}

function sourceLine(source: string, pattern: RegExp): number {
  const lines = source.split(/\r?\n/);
  const index = lines.findIndex(line => pattern.test(line));
  return index >= 0 ? index + 1 : 1;
}

async function analyzeClangLanguage(files: Array<{ path: string; content: string }>, language: "c" | "cpp"): Promise<SecurityReport> {
  const parser: SecurityParser = language === "c" ? "clang-ast" : "clang++-ast";
  const findings: SecurityFinding[] = [];
  let parsingFailure = false;
  for (const file of files) {
    const workspace = await mkdtemp(join(tmpdir(), "codemedic-clang-security-"));
    const sourcePath = join(workspace, file.path.split("/").pop() ?? (language === "c" ? "main.c" : "main.cpp"));
    try {
      await writeFile(sourcePath, file.content, "utf8");
      const compiler = language === "c" ? "clang" : "clang++";
      const result = await execFileAsync(compiler, ["-Xclang", "-ast-dump=json", "-fsyntax-only", sourcePath], { timeout: 5000, maxBuffer: 8_000_000 });
      JSON.parse(result.stdout);
      const rules: Array<[RegExp, string, SecuritySeverity, SecurityCategory, string, string]> = [
        [/\b(?:std::)?system\s*\(/, `${language.toUpperCase()}-SYSTEM`, "CRITICAL", "SUBPROCESS", "Shell execution can enable command injection or sandbox escape.", "Remove system() and use an allow-listed process API."],
        [/\b(?:std::)?popen\s*\(/, `${language.toUpperCase()}-POPEN`, "CRITICAL", "SANDBOX", "Shell-backed process creation can cross the sandbox boundary.", "Remove popen() and use a policy-controlled process service."],
        [/\bfopen\s*\(/, `${language.toUpperCase()}-FILESYSTEM`, "HIGH", "FILESYSTEM", "File access may escape the intended workspace.", "Constrain file paths to the workspace and enforce least privilege."],
        [/\bsocket\s*\(/, `${language.toUpperCase()}-NETWORK`, "HIGH", "NETWORK", "Raw socket access can bypass network policy.", "Remove socket access or route it through an approved network service."],
      ];
      for (const [pattern, rule, severity, category, message, remediation] of rules) if (pattern.test(file.content)) findings.push(finding(rule, severity, category, file.path, sourceLine(file.content, pattern), file.content, message, remediation));
    } catch (error) {
      parsingFailure = true;
      findings.push(parsingFailureFinding(file, parser, error instanceof Error ? error.message : "Compiler AST parsing failed."));
    } finally {
      await rm(workspace, { recursive: true, force: true });
    }
  }
  return buildLanguageReport(findings, parsingFailure ? "PARSING_FAILURE" : "SUPPORTED", parsingFailure ? "One or more source files could not be parsed by the compiler AST." : `All ${language} files were parsed using ${parser}; compiler-AST security rules are active.`, parser);
}

function analyzeJavaScriptLanguage(files: Array<{ path: string; content: string }>): SecurityReport {
  const findings: SecurityFinding[] = [];
  let parsingFailure = false;
  for (const file of files) {
    try {
      const tree = esprima.parseScript(file.content, { loc: true, tolerant: false }) as any;
      const visit = (node: any): void => {
        if (!node || typeof node !== "object") return;
        if (node.type === "CallExpression" && node.callee?.type === "Identifier" && ["eval", "Function"].includes(node.callee.name)) {
          const rule = node.callee.name === "eval" ? "JS-EVAL" : "JS-FUNCTION-CONSTRUCTOR";
          findings.push(finding(rule, "CRITICAL", "AST", file.path, node.loc?.start.line ?? 1, file.content, "Dynamic JavaScript evaluation can execute attacker-controlled code.", "Replace dynamic evaluation with explicit parsing and an allow-listed operation map."));
        }
        for (const value of Object.values(node)) if (value && typeof value === "object") Array.isArray(value) ? value.forEach(visit) : visit(value);
      };
      visit(tree);
    } catch (error) {
      parsingFailure = true;
      findings.push(parsingFailureFinding(file, "esprima", error instanceof Error ? error.message : "Esprima parsing failed."));
    }
  }
  return buildLanguageReport(findings, parsingFailure ? "PARSING_FAILURE" : "SUPPORTED", parsingFailure ? "One or more JavaScript files could not be parsed by Esprima." : "All JavaScript files were parsed with Esprima; dynamic-evaluation rules are active.", "esprima");
}

function analyzeTypeScriptLanguage(files: Array<{ path: string; content: string }>): SecurityReport {
  if (!files.some(file => /\.(ts|tsx)$/.test(file.path))) return analyzeUnavailableLanguage(files, "typescript source files");
  const findings: SecurityFinding[] = [];
  let parsingFailure = false;
  for (const file of files) {
    const source = ts.transpileModule(file.content, { fileName: file.path, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS }, reportDiagnostics: true });
    if (source.diagnostics?.length) {
      parsingFailure = true;
      const message = ts.flattenDiagnosticMessageText(source.diagnostics[0].messageText, " ");
      findings.push(parsingFailureFinding(file, "typescript-compiler-api", message));
      continue;
    }
    const sourceFile = ts.createSourceFile(file.path, file.content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
    const visit = (node: ts.Node): void => {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && ["eval", "Function"].includes(node.expression.text)) {
        const rule = node.expression.text === "eval" ? "TS-EVAL" : "TS-FUNCTION-CONSTRUCTOR";
        findings.push(finding(rule, "CRITICAL", "AST", file.path, sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1, file.content, "Dynamic TypeScript evaluation remains executable after transpilation.", "Replace dynamic evaluation with explicit parsing and an allow-listed operation map."));
      }
      ts.forEachChild(node, visit);
    };
    visit(sourceFile);
  }
  return buildLanguageReport(findings, parsingFailure ? "PARSING_FAILURE" : "SUPPORTED", parsingFailure ? "One or more TypeScript files failed Compiler API parsing." : "All TypeScript files were parsed with the TypeScript Compiler API; dynamic-evaluation rules are active.", "typescript-compiler-api");
}

function analyzeUnavailableLanguage(files: Array<{ path: string; content: string }>, language: string): SecurityReport {
  return buildLanguageReport(files.map(file => unavailableFinding(file, language)), "ANALYSIS_UNAVAILABLE", `No language-specific security parser is configured for ${language}.`, "unavailable");
}

export async function analyzeSecurityReport(files: Array<{ path: string; content: string }>, language: LanguageId = "python"): Promise<SecurityReport> {
  let analysisStatus: SecurityAnalysisStatus = "SUPPORTED";
  let analysisStatusDetail = "Python ast, filesystem, network, resource, and sandbox rules are active.";
  if (language === "c") return analyzeClangLanguage(files, "c");
  if (language === "cpp") return analyzeClangLanguage(files, "cpp");
  if (language === "javascript") return analyzeJavaScriptLanguage(files);
  if (language === "typescript") return analyzeTypeScriptLanguage(files);
  if (language !== "python") return analyzeUnavailableLanguage(files, language);
  if (language !== "python") {
    const findings = analyzeSecurity(files);
    const categories = {} as Record<SecurityCategory, SecurityCategoryReport>;
    for (const category of ["AST", "SUBPROCESS", "FILESYSTEM", "NETWORK", "RESOURCE", "DEPENDENCY", "SANDBOX"] as SecurityCategory[]) {
      const categoryFindings = findings.filter(item => item.category === category);
      categories[category] = { status: categoryFindings.length ? "FAIL" : "PASS", findings: categoryFindings };
    }
    const score = calculateSecurityScore({ AST: categories.AST.status === "PASS", FILESYSTEM: categories.FILESYSTEM.status === "PASS", NETWORK: categories.NETWORK.status === "PASS", RESOURCE: categories.RESOURCE.status === "PASS", SANDBOX: categories.SANDBOX.status === "PASS" });
    const riskLevel = securityRiskLevel(score);
    return { findings, categories, score, riskLevel, report: `Security analysis: ${analysisStatus}. ${analysisStatusDetail}\\nSecurity score: ${score}/100.\\nRisk level: ${riskLevel}.`, recommendedFixes: Array.from(new Set(findings.map(item => item.remediation))), analysisStatus, analysisStatusDetail, parser: "unavailable" };
  }
  const findings: SecurityFinding[] = [];
  for (const file of files) {
    try {
      const parsed = await execFileAsync("python3", ["-c", astScript, file.content], { timeout: 5000, maxBuffer: 500_000 });
      const data = JSON.parse(parsed.stdout) as { calls: Array<{ name: string; line: number; shellTrue?: boolean }>; imports: Array<{ name: string; line: number }>; used: string[]; loops: Array<{ line: number }>; recursive: Array<{ line: number }>; resource: Array<{ kind: string; line: number }> };
      addCallFindings(file, data.calls, findings);
      for (const call of data.calls.filter(item => item.shellTrue)) findings.push(finding("SHELL-TRUE", "CRITICAL", "SANDBOX", file.path, call.line, file.content, "shell=True delegates command parsing to a shell and can enable injection or sandbox escape.", "Set shell=False and pass a fixed argument array."));
      for (const loop of data.loops) findings.push(finding("INFINITE-LOOP", "HIGH", "RESOURCE", file.path, loop.line, file.content, "An unconditional loop can exhaust CPU or prevent completion.", "Add a bounded termination condition or an iteration budget."));
      for (const item of data.recursive) findings.push(finding("RECURSION-RISK", "MEDIUM", "RESOURCE", file.path, item.line, file.content, "Self-recursion may exhaust the call stack without a provable base case.", "Verify a base case and add a recursion or input-depth limit."));
      for (const item of data.resource) findings.push(finding(item.kind === "memory" ? "MEMORY-EXHAUSTION" : "CPU-EXHAUSTION", "HIGH", "RESOURCE", file.path, item.line, file.content, item.kind === "memory" ? "Large repeated allocation can exhaust process memory." : "An extremely large iteration bound can exhaust CPU time.", item.kind === "memory" ? "Bound allocation size and enforce a memory budget." : "Bound iteration counts and enforce a CPU budget."));
      for (const item of data.imports) {
        const root = item.name.split(".")[0];
        if (dangerousDependencies.has(root)) {
          findings.push(finding("DANGEROUS-DEPENDENCY", "HIGH", "DEPENDENCY", file.path, item.line, file.content, `Dependency ${root} can provide network or remote-execution capability.`, "Remove the dependency or route it through an approved, policy-controlled service."));
          findings.push(finding("NETWORK-ACCESS", "HIGH", "NETWORK", file.path, item.line, file.content, `Imported dependency ${root} provides network-capable APIs.`, "Remove network access or route it through an approved service."));
        } else if (!standardLibraries.has(root)) findings.push(finding("UNKNOWN-DEPENDENCY", "MEDIUM", "DEPENDENCY", file.path, item.line, file.content, `Dependency ${root} is not in the server allow-list.`, "Pin and review the dependency before executing repaired code."));
        if (root && !data.used.includes(root)) findings.push(finding("UNUSED-DEPENDENCY", "LOW", "DEPENDENCY", file.path, item.line, file.content, `Imported dependency ${root} is not referenced by the candidate.`, "Remove unused imports to reduce attack surface and supply-chain risk."));
      }
      if (data.calls.some(call => ["os.system", "os.popen", "subprocess.Popen"].includes(call.name))) {
        const call = data.calls.find(item => ["os.system", "os.popen", "subprocess.Popen"].includes(item.name))!;
        findings.push(finding("SANDBOX-ESCAPE", "CRITICAL", "SANDBOX", file.path, call.line, file.content, "The candidate creates a shell-backed or unrestricted process boundary.", "Remove the escape primitive and rely on the platform sandbox for execution."));
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "AST parsing failed.";
      analysisStatus = "PARSING_FAILURE";
      analysisStatusDetail = "One or more source files failed Python ast parsing; vulnerability conclusions are incomplete.";
      findings.push(finding("AST-PARSE-FAIL", "INFO", "AST", file.path, 1, file.content, `The source could not be parsed by the Python AST parser: ${message.slice(0, 200)}`, "Fix syntax before security analysis can be considered complete.", "PARSING_FAILURE"));
    }
  }
  const categories = {} as Record<SecurityCategory, SecurityCategoryReport>;
  for (const category of ["AST", "SUBPROCESS", "FILESYSTEM", "NETWORK", "RESOURCE", "DEPENDENCY", "SANDBOX"] as SecurityCategory[]) {
    const categoryFindings = findings.filter(item => item.category === category);
    categories[category] = { status: categoryFindings.length ? "FAIL" : "PASS", findings: categoryFindings };
  }
  const score = calculateSecurityScore({ AST: categories.AST.status === "PASS", FILESYSTEM: categories.FILESYSTEM.status === "PASS", NETWORK: categories.NETWORK.status === "PASS", RESOURCE: categories.RESOURCE.status === "PASS", SANDBOX: categories.SANDBOX.status === "PASS" });
  const riskLevel = securityRiskLevel(score);
  const report = [
    `AST analysis: ${categories.AST.status} / 20 points.`,
    `File system analysis: ${categories.FILESYSTEM.status} / 15 points.`,
    `Network analysis: ${categories.NETWORK.status} / 15 points.`,
    `Resource analysis: ${categories.RESOURCE.status} / 25 points.`,
    `Sandbox analysis: ${categories.SANDBOX.status} / 25 points.`,
    `Security score: ${score}/100.`,
    `Risk level: ${riskLevel}.`,
  ].join("\\n");
  const recommendedFixes = Array.from(new Set(findings.map(item => item.remediation)));
  return { findings, categories, score, riskLevel, report, recommendedFixes, analysisStatus, analysisStatusDetail, parser: "ast" };
}
