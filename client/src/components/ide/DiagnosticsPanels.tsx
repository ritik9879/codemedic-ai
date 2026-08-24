import { AlertCircle, CheckCircle2, CircleHelp, Info, TerminalSquare } from "lucide-react";
import React from "react";
import type { Problem } from "@/lib/problemParser";

export type TestsPanelStatus = "idle" | "running" | "passed" | "failed";
export type DiagnosticsPanelsProps = { problems: Problem[]; output: string; testStatus: TestsPanelStatus; generatedTests: string[]; testOutput: string; debugLines: string[]; onOpenProblem: (problem: Problem) => void };
export type TestsPanelProps = { status: TestsPanelStatus; generatedTests: string[]; output: string };

function severityIcon(severity: Problem["severity"]) { if (severity === "error") return <AlertCircle size={14} aria-hidden="true" />; if (severity === "warning") return <CircleHelp size={14} aria-hidden="true" />; return <Info size={14} aria-hidden="true" />; }
function problemLabel(problem: Problem) { return problem.locationKnown && problem.file && problem.line && problem.column ? `${problem.file}:${problem.line}:${problem.column}` : "Location unavailable"; }

export function ProblemsPanel({ problems, onOpenProblem }: Pick<DiagnosticsPanelsProps, "problems" | "onOpenProblem">) {
  return <section className="diagnostics-panel" aria-label="Problems"><div className="diagnostics-heading"><strong>Problems</strong><span>{problems.length} item{problems.length === 1 ? "" : "s"}</span></div>{problems.length === 0 ? <p className="diagnostics-empty">No compiler or runtime problems reported.</p> : <div className="problem-list">{problems.map((problem, index) => <button type="button" className={`problem-row ${problem.severity}`} key={`${problem.source}:${problem.file ?? "unknown"}:${problem.line ?? "none"}:${index}`} onClick={() => onOpenProblem(problem)}><span className="problem-severity">{severityIcon(problem.severity)}<small>{problem.severity.toUpperCase()}</small></span><span className="problem-copy"><strong>{problem.message}</strong><small><span className="problem-location">{problemLabel(problem)}</span> · {problem.source}</small></span></button>)}</div>}</section>;
}

export function OutputPanel({ output }: Pick<DiagnosticsPanelsProps, "output">) { return <section className="diagnostics-panel" aria-label="Program output"><div className="diagnostics-heading"><strong>Output</strong><TerminalSquare size={14} aria-hidden="true" /></div><pre className="diagnostics-output">{output || "No program output yet."}</pre></section>; }

export function TestsPanel({ status, generatedTests, output }: TestsPanelProps) { const label = status === "running" ? "Running" : status === "passed" ? "Passed" : status === "failed" ? "Failed" : "Idle"; return <section className="diagnostics-panel" aria-label="Tests"><div className="diagnostics-heading"><strong>Tests</strong><span className={`diagnostics-status ${status}`}>{label}</span></div>{generatedTests.length === 0 ? <p className="diagnostics-empty">No generated tests returned by the backend.</p> : <div className="generated-test-list">{generatedTests.map(test => <code key={test}>{test}</code>)}</div>}<pre className="diagnostics-output">{output || "No test output yet."}</pre></section>; }

export function DebugConsolePanel({ lines }: { lines: string[] }) { return <section className="diagnostics-panel" aria-label="Debug Console"><div className="diagnostics-heading"><strong>Debug Console</strong><CheckCircle2 size={14} aria-hidden="true" /></div>{lines.length ? <div className="diagnostics-output debug-lines">{lines.map((line, index) => <code key={`${index}:${line}`}>{line}</code>)}</div> : <p className="diagnostics-empty">No debug events yet.</p>}</section>; }
