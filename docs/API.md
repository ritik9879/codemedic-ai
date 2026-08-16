# CodeMedic AI API Guide

## Authentication

Feature procedures use Manus OAuth sessions. Protected procedures derive the user identity from the authenticated request context and constrain analytics to that user’s persisted records.

## Analytics

`operations.analytics` is an authenticated tRPC query. It returns repair totals and model usage, validation pass rate and quality averages, security risk distributions and findings, and project file, execution, failure, and terminal-session counts.

## Operational endpoints

| Endpoint | Purpose |
|---|---|
| `/health` | Aggregate application and database readiness |
| `/compiler/health` | Compiler component readiness |
| `/terminal/health` | Terminal component readiness |
| `/llm/health` | Groq configuration readiness |
| `/validation/health` | Validation component readiness |
| `/security/health` | Security component readiness |
| `/metrics` | Current process uptime, CPU usage, memory usage, and process metadata |

Health endpoints return JSON with `status`, `checks`, and `checkedAt`. Component failures return HTTP 503; successful readiness returns HTTP 200. Metrics are operational process data and are not user-generated analytics.

## Existing feature procedures

Project management, workspace execution, repair, validation, security, recovery, version comparison, and history procedures remain under their existing authenticated routers. Phase 8 consumes their persisted outputs and does not change their input or output contracts.
