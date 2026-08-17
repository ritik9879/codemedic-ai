import React from "react";
import { ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";

type BasicValidationResult = {
  syntax: { status: "PASS" | "FAIL"; report: string; stderr: string };
  execution: { status: "PASS" | "FAIL"; stdin: string; stdout: string; stderr: string; returnCode: number | null; durationMs: number; report: string };
  logs: string[];
};

export function BasicValidationPanel({ result }: { result?: BasicValidationResult | null }) {
  if (!result) return <div className="empty-state"><ShieldCheck size={24} /><strong>No basic validation result yet</strong><span>Run validation to check syntax and execution for the current program.</span></div>;
  const status = (value: "PASS" | "FAIL") => <Badge variant="outline" className={value === "PASS" ? "verdict-pass" : "verdict-reject"}>{value}</Badge>;
  return <div className="basic-validation-panel" role="region" aria-label="Basic validation result">
    <div className="evidence-head"><div><div className="result-section-heading">BASIC VALIDATION</div><h3>Deterministic result</h3></div><ShieldCheck size={20} className="basic-validation-icon" /></div>
    <div className="basic-validation-stages"><div className="basic-validation-stage"><div><strong>Syntax</strong><span>{result.syntax.report}</span></div>{status(result.syntax.status)}</div><div className="basic-validation-stage"><div><strong>Execution</strong><span>{result.execution.report}</span></div>{status(result.execution.status)}</div></div>
    <div className="basic-validation-meta"><span>Return code <strong>{result.execution.returnCode ?? "—"}</strong></span><span>Execution time <strong>{result.execution.durationMs} ms</strong></span><span>stdin <strong>{result.execution.stdin.length} bytes</strong></span></div>
    <div className="basic-validation-streams"><div className="evidence-block"><div className="result-section-heading">STDOUT</div><pre className="evidence-code">{result.execution.stdout || "No stdout captured."}</pre></div><div className="evidence-block"><div className="result-section-heading">STDERR</div><pre className="evidence-code">{result.execution.stderr || result.syntax.stderr || "No stderr captured."}</pre></div></div>
    <details className="evidence-details" open><summary>Execution logs</summary><pre>{result.logs.join("\n") || "No execution logs were produced."}</pre></details>
  </div>;
}
