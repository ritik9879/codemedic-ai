# CodeMedic AI User Guide

Open `/dashboard` after signing in to view the operations workspace. The summary cards show total repairs, repair success rate, average security score, and project count. The model comparison section shows actual repair-model usage from persisted history.

Validation analytics report validation count, PASS rate, average score, statement coverage, and mutation score. Security analytics reports risk-level counts, findings, and sandbox violations. Project analytics reports projects, files, executions, failed executions, terminal sessions, and runtime uptime.

A `Operational` status indicates that the dashboard’s process-health signal is available. `Degraded` means one or more required checks failed; open the corresponding health endpoint to identify the failing component. Health responses intentionally expose readiness information without exposing secrets or internal stack traces.

Use the existing IDE, terminal, repair, validation, security, and project panels for development workflows. The operations dashboard is read-only: it summarizes persisted activity and does not alter source files, execute code, apply repairs, or change verdicts.
