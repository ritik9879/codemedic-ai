# CodeMedic AI Installation Guide

## Requirements

CodeMedic AI requires Node.js 22, pnpm 10, Python 3, GCC, and G++. A MySQL-compatible database is required for persisted projects, repair history, validation evidence, security findings, execution history, and terminal sessions.

## Local development

Install dependencies with `pnpm install`, configure the platform-provided environment variables, and run `pnpm dev`. The development server selects an available port beginning at `PORT` or 3000. Run `pnpm check` for TypeScript verification and `pnpm test -- --run` for the complete Vitest suite.

## Docker Compose

For a local containerized environment, run `docker compose up --build`. The application container listens on port 3000 and the included MySQL service provides the local `DATABASE_URL`. The Compose database volume is named `codemedic_mysql` and should be backed up before destructive local experiments.

## Production build

The root Dockerfile installs Python and the C/C++ toolchains needed by the real compiler runner, installs all build dependencies, builds both the Vite frontend and bundled server, and starts `dist/index.js` with `NODE_ENV=production`. Production secrets must be injected by the hosting environment; do not commit `.env` files or secret literals.

## Verification

After starting the service, verify `/health`, `/compiler/health`, `/terminal/health`, `/llm/health`, `/validation/health`, `/security/health`, and `/metrics`. A component health response returns HTTP 200 when ready and HTTP 503 when degraded. The operations dashboard is available at `/dashboard` for authenticated users.
