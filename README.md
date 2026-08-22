# CodeMedic AI

CodeMedic AI is an authenticated AI-assisted program repair workspace. It combines a multi-file IDE, real compiler and runtime execution, an interactive WebSocket/PTY terminal, repair proposals, independent validation, static security analysis, deterministic risk decisions, immutable validation snapshots, historical reports, and JSON/PDF exports.

> **Verification boundary:** The project has been verified with 266/266 tests, strict TypeScript with 0 errors, a successful production build, and an isolated two-context browser E2E matrix. The project is **READY WITH LIMITATIONS**, not unconditionally production-ready.

## Core capabilities

The workspace supports file editing and persistence, repair-only LLM proposals, Python/C/C++ compiler and runtime paths, interactive stdin/stdout/stderr, PTY process lifecycle management, independent validation, Python coverage and mutation analysis where supported, language-aware static security analysis, backend-authoritative scoring and decisioning, user-scoped history, immutable validation snapshots, report reopening, export audit records, and JSON/PDF report export.

## Architecture

The React frontend presents typed, read-only results and sends user actions through the tRPC API. The Express server owns authorization, persistence, repair orchestration, compilation, execution, terminal session management, validation evidence, security findings, scoring, risk, decision gates, historical snapshots, and exports. The terminal path is Browser → WebSocket endpoint → PTY service → isolated process. Historical reports and exports read persisted snapshots and do not rerun validation.

The backend remains authoritative for `ValidationRequest`, `ValidationResult`, `ValidationEvidence`, `ValidationDecisionResult`, score, risk, gates, and final decision. The frontend does not calculate or override those values.

## Supported languages

| Language | Compile/run | Validation | Coverage | Mutation | Security |
|---|---|---|---|---|---|
| Python | Supported | Supported | Supported through `coverage.py` where applicable | Supported deterministic Python operators | Supported AST and policy rules |
| C | Supported through compiler toolchain | Supported syntax/execution paths | Explicitly limited/unavailable where not verified | Explicitly limited/unavailable where not verified | Supported parser/toolchain rules where available |
| C++ | Supported through compiler toolchain | Supported syntax/execution paths | Explicitly limited/unavailable where not verified | Explicitly limited/unavailable where not verified | Supported parser/toolchain rules where available |
| JavaScript | Capability matrix status applies | Explicit status is returned | Explicitly limited/unavailable where not verified | Explicitly limited/unavailable where not verified | Parser-aware rules where available |
| TypeScript | Capability matrix status applies | Explicit status is returned | Explicitly limited/unavailable where not verified | Explicitly limited/unavailable where not verified | Parser-aware rules where available |
| Java | Capability matrix status applies | Explicit status is returned | Explicitly limited/unavailable where not verified | Explicitly limited/unavailable where not verified | Explicit status is returned where unsupported |

Unsupported analysis is represented as `NOT_AVAILABLE`, `NOT_SUPPORTED`, or another explicit unavailable/error state rather than a fabricated failure or PASS.

## Local setup

Use Node.js and pnpm versions compatible with the lockfile. Install dependencies with:

```bash
pnpm install --frozen-lockfile
```

Create a local environment file from the separately maintained environment template and provide deployment-specific values. Never commit real credentials. The server requires a database URL, session secret, OAuth application configuration, and built-in API configuration for connected features.

## Environment variables

| Variable category | Variables | Status |
|---|---|---|
| Runtime required | `DATABASE_URL`, `JWT_SECRET`, `VITE_APP_ID`, `OAUTH_SERVER_URL`, `OWNER_OPEN_ID` | Required |
| Server API | `BUILT_IN_FORGE_API_URL`, `BUILT_IN_FORGE_API_KEY` | Required for connected built-in services |
| Provider | `GROQ_API_KEY` | Optional/provider-dependent; required for Groq-backed repair or credential checks |
| Frontend/app | `VITE_OAUTH_PORTAL_URL`, `VITE_FRONTEND_FORGE_API_URL`, `VITE_FRONTEND_FORGE_API_KEY`, `VITE_APP_TITLE`, `VITE_APP_LOGO`, analytics variables | Optional/system-managed as applicable |
| Runtime | `NODE_ENV`, `PORT` | `NODE_ENV` selects mode; `PORT` is optional and defaults to 3000 |
| Isolated E2E only | `E2E_DATABASE_URL`, `E2E_BASE_URL`, `CODEMEDIC_E2E`, `E2E_COUNTER_FILE` | Test-only; never point at production |

Real values are supplied through the deployment environment or secret manager. They are not included in this repository package.

## Database setup

The project uses Drizzle ORM with a MySQL-compatible database. Migration files are in `drizzle/`. The actual configured database is selected through `DATABASE_URL`. Generate and apply migrations only against an intentional local or deployment database:

```bash
pnpm db:push
```

Do not point local setup or tests at a personal or production database unintentionally. Validation runs and export audits are application-layer append-only records. Database-level immutability is **NOT_AVAILABLE** in the connected TiDB Serverless provider because the prior trigger capability check was rejected.

## Development commands

```bash
pnpm dev
pnpm check
pnpm test -- --run
pnpm run build
pnpm start
```

The actual package scripts are `dev`, `check`, `test`, `build`, `start`, `format`, and `db:push`. `pnpm start` runs the compiled `dist/index.js` in production mode and expects the required runtime environment to be present.

## Testing

Run the complete regression suite with:

```bash
pnpm test -- --run
```

Run the focused compiler and terminal tests with:

```bash
pnpm vitest run server/execution.clean.compiler-terminal.test.ts server/execution/process.cleanup.os.test.ts server/execution/terminal.pty-path.test.ts
```

The isolated Phase 12 browser matrix uses the retained development-only Playwright configuration and requires a separately provisioned disposable MariaDB database and E2E server:

```bash
E2E_BASE_URL=http://127.0.0.1:4173 pnpm exec playwright test --config=playwright.phase12.config.ts
```

The E2E seed script is `server/e2e/seed.mjs` and fails closed for non-E2E database targets. Do not execute it against a production database.

## Production build and deployment

Build the client and bundled server with:

```bash
pnpm run build
```

Start the production bundle with:

```bash
pnpm start
```

The server reads `PORT` from the environment and defaults to 3000. CodeMedic AI is hosted through the project’s managed deployment environment. Configure secrets through the deployment secret manager, apply migrations to the intended deployment database, then run the compiled server with the required environment variables.

## Validation pipeline

The workflow is: write source → compile and run → inspect output → generate an LLM repair proposal → review original and repaired source separately → run independent backend validation → run security analysis → calculate deterministic score and risk → apply decision gates → persist an immutable report snapshot. The LLM does not validate code or calculate acceptance.

## Security model

Execution uses bounded processes, timeouts, process cleanup, network-disabled execution settings, input/output limits, and a PTY service for interactive sessions. Static analysis reports finding IDs, rule categories, severity, confidence, locations, evidence, remediation, unsupported rules, and parsing failures. Secret evidence is redacted. The application must be treated as application-level containment unless deployment isolation is independently verified.

## Terminal and compiler architecture

The terminal uses a WebSocket upgrade at `/api/terminal`, authenticates before accepting the connection, compiles the submitted project, launches the PTY service, streams typed events, forwards normalized input, handles termination, and cleans the launch plan. Python, C, and C++ compile/run acceptance paths are covered by real tests. Standalone WebSocket Ctrl+C/Ctrl+D control-key scenarios remain **NOT VERIFIED** in the final audit.

## Reports and exports

Validation reports are immutable read-only snapshots identified by backend-generated validation run IDs. Historical routes reopen persisted snapshots without rerunning validation. JSON and PDF exports represent the stored snapshot and produce append-only export audit records. Authorized users can reopen and export their own reports; cross-user and cross-project access is denied in the isolated E2E matrix.

## Known limitations

1. Standalone WebSocket Ctrl+C/Ctrl+D: **NOT VERIFIED**.
2. Database-level immutability: **NOT_AVAILABLE**.
3. Application-layer append-only validation and export-audit protection: **VERIFIED**.
4. Performance figures are local sandbox measurements, not production SLO guarantees.
5. Coverage, mutation, and security support vary by language and are reported explicitly when unavailable.

## Verification status

| Check | Result |
|---|---|
| Full regression | **266/266 PASS** |
| Strict TypeScript | **0 errors** |
| Production build | **PASS** |
| Isolated two-context browser matrix | **PASS — 1 test in 8.3 seconds** |
| Focused E2E safety/counter/export tests | **9/9 PASS** |
| Real OS cleanup suite | **5/5 PASS** |
| Terminal/compiler focused suite | **21/21 PASS** |
| Performance benchmark | **MEASURED — 10 runs per metric** |
| Overall | **READY WITH LIMITATIONS** |
