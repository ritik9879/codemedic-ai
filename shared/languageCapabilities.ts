export const CAPABILITY_CATEGORIES = [
  "compile",
  "run",
  "syntaxValidation",
  "testGeneration",
  "coverage",
  "mutation",
  "security",
] as const;

export type CapabilityCategory = (typeof CAPABILITY_CATEGORIES)[number];
export type CapabilityStatus = "SUPPORTED" | "PARTIALLY_SUPPORTED" | "NOT_SUPPORTED";
export type LanguageId = "python" | "c" | "cpp" | "javascript" | "typescript" | "java";

export type Capability = {
  status: CapabilityStatus;
  detail: string;
};

export type LanguageCapability = {
  label: string;
  extension: string;
  capabilities: Record<CapabilityCategory, Capability>;
};

const supported = (detail: string): Capability => ({ status: "SUPPORTED", detail });
const partial = (detail: string): Capability => ({ status: "PARTIALLY_SUPPORTED", detail });
const unavailable = (detail: string): Capability => ({ status: "NOT_SUPPORTED", detail });

export const LANGUAGE_CAPABILITIES: Record<LanguageId, LanguageCapability> = {
  python: {
    label: "Python",
    extension: ".py",
    capabilities: {
      compile: supported("Interpreted execution is prepared and launched through the sandbox runner."),
      run: supported("python3 runs with stdin, stdout, stderr, timeout, and process isolation."),
      syntaxValidation: supported("Python ast.parse validates every Python source file."),
      testGeneration: supported("Deterministic generated tests cover supported input/print entrypoints."),
      coverage: supported("coverage.py reports statement, branch, and function percentages."),
      mutation: supported("Deterministic mutation operators execute against Python candidates."),
      security: supported("Python AST, filesystem, network, resource, and sandbox rules are active."),
    },
  },
  c: {
    label: "C",
    extension: ".c",
    capabilities: {
      compile: supported("clang/gcc compiles C17 source files inside the execution sandbox."),
      run: supported("Compiled C programs run with interactive stdin/stdout/stderr and limits."),
      syntaxValidation: supported("clang -fsyntax-only validates C source files."),
      testGeneration: partial("The execution and test evidence contracts are available, but automatic C test synthesis is not enabled."),
      coverage: partial("C execution is supported; language-specific coverage instrumentation is not enabled."),
      mutation: unavailable("No deterministic C mutation executor is configured."),
      security: supported("clang emits a C AST for security rules covering process, filesystem, network, resource, and sandbox patterns."),
    },
  },
  cpp: {
    label: "C++",
    extension: ".cpp",
    capabilities: {
      compile: supported("clang++/g++ compiles C++20 source files inside the execution sandbox."),
      run: supported("Compiled C++ programs run with interactive stdin/stdout/stderr and limits."),
      syntaxValidation: supported("clang++ -fsyntax-only validates C++ source files."),
      testGeneration: partial("The execution and test evidence contracts are available, but automatic C++ test synthesis is not enabled."),
      coverage: partial("C++ execution is supported; language-specific coverage instrumentation is not enabled."),
      mutation: unavailable("No deterministic C++ mutation executor is configured."),
      security: supported("clang++ emits a C++ AST for security rules covering process, filesystem, network, resource, and sandbox patterns."),
    },
  },
  javascript: {
    label: "JavaScript",
    extension: ".js",
    capabilities: {
      compile: partial("JavaScript has no separate compile step; esbuild performs a syntax compilation check before Node.js execution."),
      run: supported("Node.js runs JavaScript with stdin, stdout, stderr, timeout, and process isolation."),
      syntaxValidation: supported("esbuild parses JavaScript using the configured Node.js target grammar."),
      testGeneration: partial("JavaScript execution is available, but automatic test synthesis is not enabled."),
      coverage: partial("JavaScript execution is available; a production coverage instrumenter is not configured."),
      mutation: unavailable("No deterministic JavaScript mutation executor is configured."),
      security: supported("Esprima parses JavaScript for security rules covering dynamic evaluation and executable boundaries."),
    },
  },
  typescript: {
    label: "TypeScript",
    extension: ".ts",
    capabilities: {
      compile: supported("esbuild transpiles TypeScript to an isolated JavaScript workspace before execution."),
      run: supported("Transpiled TypeScript runs on Node.js with stdin, stdout, stderr, timeout, and process isolation."),
      syntaxValidation: supported("esbuild validates TypeScript syntax before isolated execution; type-check-only analysis is not claimed."),
      testGeneration: partial("TypeScript execution is available, but automatic test synthesis is not enabled."),
      coverage: partial("TypeScript execution is available; source-map-aware coverage instrumentation is not configured."),
      mutation: unavailable("No deterministic TypeScript mutation executor is configured."),
      security: supported("The TypeScript Compiler API parses TypeScript for dynamic-evaluation and executable-boundary security rules."),
    },
  },
  java: {
    label: "Java",
    extension: ".java",
    capabilities: {
      compile: supported("javac compiles Java source files inside the execution sandbox."),
      run: supported("java runs compiled classes with stdin, stdout, stderr, timeout, and process isolation."),
      syntaxValidation: supported("javac compilation diagnostics validate Java source syntax."),
      testGeneration: partial("Java execution evidence is available, but automatic Java test synthesis is not enabled."),
      coverage: unavailable("No deterministic Java coverage agent is configured."),
      mutation: unavailable("No deterministic Java mutation executor is configured."),
      security: partial("Java source execution is supported; language-specific static security parsing is not configured."),
    },
  },
};

export function capabilityStatusLabel(status: CapabilityStatus): CapabilityStatus {
  return status;
}

export function isCapabilityFailure(_status: CapabilityStatus): false {
  return false;
}

export function getLanguageCapabilities(language: LanguageId): LanguageCapability {
  return LANGUAGE_CAPABILITIES[language];
}
