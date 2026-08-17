import React, { type ComponentProps, type ReactNode } from "react";
import { TerminalPanel as XtermTerminalPanel } from "@/components/TerminalPanel";

export type IDEPanelProps = { children: ReactNode };
export function IDEPanel({ children }: IDEPanelProps) { return <>{children}</>; }

export type TerminalPanelProps = ComponentProps<typeof XtermTerminalPanel>;
export function TerminalPanel(props: TerminalPanelProps) { return <XtermTerminalPanel {...props} />; }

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
