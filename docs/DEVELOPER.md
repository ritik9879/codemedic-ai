# CodeMedic AI Developer Guide

Operations code lives under `server/operations`. Keep analytics aggregation pure and deterministic in `analytics.ts`; database reads belong in `analyticsService.ts`. New metrics must be derived from persisted records and scoped by the authenticated user. Do not add random, fixture, or placeholder values to production responses.

Health route registration belongs in `routes.ts`, while individual readiness checks belong in `healthService.ts`. Monitoring utilities belong in `monitoring.ts`. Structured logs should use uppercase levels, stable event names, ISO timestamps, and JSON-safe context. Error handlers should log diagnostic context server-side and return safe generic responses to clients.

Add unit tests for pure aggregation and monitoring utilities, integration tests for database-backed analytics and health routes, and rendered integration tests for dashboard sections. Run `pnpm check`, the focused Phase 8 tests, and `pnpm test -- --run` before checkpointing.

The Dockerfile is intentionally custom because the production image needs Python, GCC, and G++. Do not add secrets to it. Keep the server bound to `process.env.PORT`, preserve the full `pnpm run build` command, and ensure any runtime file copied into the image is committed outside excluded build output.

Do not modify the IDE, compiler, terminal, repair, validation, security, database schema, or workspace modules while extending Phase 8 operations. If a new dashboard metric requires a new persisted field, stop and scope that as a separate database phase rather than silently changing an earlier contract.
