import type { LanguageId } from "../shared/languageCapabilities";
import type { TestSuiteResult } from "./validation/testEngine";

export type Phase3TestStatus = "QUEUED" | "RUNNING" | "PASSED" | "FAILED" | "SKIPPED" | "ERROR" | "CANCELLED";
export type Phase3TestCase = { testId: string; suiteId: string; name: string; filePath: string | null; line: number; status: Phase3TestStatus; duration: number; message: string; output: string; error: string };
export type DiscoveryStatus = "SUPPORTED" | "UNSUPPORTED" | "NO_TESTS" | "DISCOVERY_ERROR";
export type TestDiscovery = { status: DiscoveryStatus; tests: Phase3TestCase[]; message?: string };
export type Phase3TestSuite = { suiteId: string; name: string; status: Phase3TestStatus; startedAt: number; endedAt: number; duration: number; total: number; passed: number; failed: number; skipped: number; tests: Phase3TestCase[] };
export type Cancellation = { runId: string; status: "CANCELLED" };

const SUPPORTED: ReadonlySet<LanguageId> = new Set<LanguageId>(["python", "c", "cpp", "javascript", "typescript", "java"]);
const TEST_FILE = /(^|\/)(test|tests)(\/|$)|\.(test|spec)\.(py|c|cc|cpp|cxx|js|mjs|cjs|ts|tsx|java)$/i;
const NAME_PATTERNS = [/\b(?:test|it)\s*\(\s*["'`]([^"'`]+)["'`]/g, /\bdef\s+(test_[A-Za-z0-9_]+)/g];
const cancellations = new Set<string>();
function safePath(path: string) { return path.replaceAll("\\", "/").replace(/^\/+/, "").split("/").every(part => part !== ".." && part !== "."); }
function statusFor(value: string): Phase3TestStatus { return value === "PASS" ? "PASSED" : value === "FAIL" ? "FAILED" : value === "TIMEOUT" ? "ERROR" : value === "ERROR" ? "ERROR" : value === "NOT_RUN" ? "SKIPPED" : "FAILED"; }
function testFromName(suiteId: string, filePath: string, name: string, index: number): Phase3TestCase { return { testId: `${suiteId}:${filePath}:${index}`, suiteId, name, filePath, line: -1, status: "QUEUED", duration: 0, message: "Discovered test", output: "", error: "" }; }

export function discoverTests(language: string, files: Array<{ path: string; content: string; language?: string }>): TestDiscovery {
  if (!SUPPORTED.has(language as LanguageId)) return { status: "UNSUPPORTED", tests: [], message: `Test discovery is not supported for ${language}.` };
  const suiteId = `discovery:${language}`;
  const tests = files.filter(file => safePath(file.path) && TEST_FILE.test(file.path)).flatMap(file => {
    const names = NAME_PATTERNS.flatMap(pattern => Array.from(file.content.matchAll(pattern)).map(match => match[1])).filter((name): name is string => Boolean(name));
    return (names.length ? names : [file.path.split("/").pop() ?? file.path]).map((name, index) => testFromName(suiteId, file.path, name, index));
  }).sort((a, b) => `${a.filePath}:${a.name}`.localeCompare(`${b.filePath}:${b.name}`));
  return tests.length ? { status: "SUPPORTED", tests } : { status: "NO_TESTS", tests: [], message: "No supported test files were found inside the workspace." };
}

export function mapSuiteToPhase3(suite: TestSuiteResult, name = "CodeMedic test suite"): Phase3TestSuite {
  const startedAt = suite.testResults.length ? Math.min(...suite.testResults.map(result => result.startTime)) : Date.now();
  const endedAt = suite.testResults.length ? Math.max(...suite.testResults.map(result => result.endTime)) : startedAt + suite.duration;
  return { suiteId: suite.suiteId, name, status: suite.errors || suite.timedOut ? "ERROR" : suite.failed ? "FAILED" : "PASSED", startedAt, endedAt, duration: suite.duration, total: suite.totalTests, passed: suite.passed, failed: suite.failed, skipped: suite.skipped, tests: suite.testResults.map(result => ({ testId: result.testCaseId, suiteId: suite.suiteId, name: result.testCaseId, filePath: null, line: -1, status: statusFor(result.status), duration: result.duration, message: result.status === "PASS" ? "Passed" : result.stderr || `${result.status} test`, output: result.stdout, error: result.stderr })) };
}

export function selectTestCase(tests: Phase3TestCase[], testId: string) { return tests.find(test => test.testId === testId); }
export function cancelTestRun(runId: string): Cancellation { cancellations.add(runId); return { runId, status: "CANCELLED" }; }
export function isTestRunCancelled(runId: string) { return cancellations.has(runId); }
export function clearTestCancellation(runId: string) { cancellations.delete(runId); }
