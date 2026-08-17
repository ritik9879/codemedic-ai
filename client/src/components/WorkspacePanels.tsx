import React, { type ComponentProps, type ReactNode } from "react";
import { TerminalPanel as XtermTerminalPanel } from "@/components/TerminalPanel";
import { Badge } from "@/components/ui/badge";
import { LANGUAGE_CAPABILITIES, type LanguageId } from "@shared/languageCapabilities";

export type IDEPanelProps = { children: ReactNode };
export function IDEPanel({ children }: IDEPanelProps) { return <>{children}</>; }

export type TerminalPanelProps = ComponentProps<typeof XtermTerminalPanel>;
export function TerminalPanel(props: TerminalPanelProps) { return <XtermTerminalPanel {...props} />; }

export type CompilerPanelProps = { language: LanguageId; status: string; output: string; onRun: () => void; disabled?: boolean };
export function CompilerPanel({ language, status, output, onRun, disabled }: CompilerPanelProps) {
  const capability = LANGUAGE_CAPABILITIES[language].capabilities;
  return <div className="evidence-panel"><div className="evidence-head"><div><div className="result-section-heading">COMPILER</div><h3>{LANGUAGE_CAPABILITIES[language].label}</h3></div><Badge variant="outline" className={capability.compile.status === "SUPPORTED" ? "verdict-pass" : "draft-badge"}>{capability.compile.status}</Badge></div><div className="evidence-block"><div className="result-section-heading">COMPILE SUPPORT</div><p>{capability.compile.detail}</p></div><div className="evidence-block"><div className="result-section-heading">RUNTIME STATUS</div><p>{status}</p><pre className="evidence-code">{output || "No compiler output yet."}</pre></div><button className="button" type="button" onClick={onRun} disabled={disabled}>{status === "running" ? "Running" : "Compile and run"}</button></div>;
}

export type AnalyticsPanelProps = { language: LanguageId; fileCount: number; sourceBytes: number; terminalStatus: string; validationScore?: number; securityScore?: number; workflowStatus?: string };
export function AnalyticsPanel({ language, fileCount, sourceBytes, terminalStatus, validationScore, securityScore, workflowStatus }: AnalyticsPanelProps) {
  const metrics = [["Language", LANGUAGE_CAPABILITIES[language].label], ["Files", String(fileCount)], ["Source size", `${sourceBytes} bytes`], ["Terminal", terminalStatus], ["Validation", validationScore === undefined ? "—" : `${validationScore}/100`], ["Security", securityScore === undefined ? "—" : `${securityScore}/100`], ["Workflow", workflowStatus ?? "idle"]] as const;
  return <div className="evidence-panel"><div className="result-section-heading">WORKSPACE ANALYTICS</div><div className="security-category-grid">{metrics.map(([label, value]) => <div className="security-category" key={label}><strong>{label}</strong><span>{value}</span></div>)}</div></div>;
}

export type RepairPanelProps = { children: ReactNode };
export function RepairPanel({ children }: RepairPanelProps) { return <>{children}</>; }

export type ValidationPanelProps = { children: ReactNode };
export function ValidationPanel({ children }: ValidationPanelProps) { return <>{children}</>; }

export type SecurityPanelProps = { children: ReactNode };
export function SecurityPanel({ children }: SecurityPanelProps) { return <>{children}</>; }

export type HistoryPanelProps = { children: ReactNode };
export function HistoryPanel({ children }: HistoryPanelProps) { return <>{children}</>; }

export type ReportPanelProps = { children: ReactNode };
export function ReportPanel({ children }: ReportPanelProps) { return <>{children}</>; }
