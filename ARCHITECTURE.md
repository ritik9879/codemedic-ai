# CodeMedic AI Architecture

## 1. Product boundary and design principles

CodeMedic AI is an authenticated development workspace rather than a conversational assistant. The primary interaction is a multi-file editing session in which a user runs code, submits a failure for repair, and receives a candidate only after independent validation and security analysis have completed.

The implementation follows five boundaries. The browser owns editor state and presentation. The application server owns authentication, authorization, orchestration, persistence, and process lifecycle. The repair adapter is the only boundary allowed to call a language model. The validator is deterministic and cannot call the language model. The security analyzer produces explicit severity-rated findings. The verdict engine consumes evidence from execution, validation, and security analysis and emits only `PASS`, `REVIEW`, or `REJECT`.

The current managed scaffold provides React 19, Tailwind 4, Express, tRPC, Manus OAuth, Drizzle ORM, and a MySQL-compatible database. The architecture therefore uses those facilities instead of introducing a separate REST layer or replacing the scaffold database without a migration requirement.

## 2. End-to-end flow

```text
Authenticated browser session
        |
        v
IDE state: files, active tab, language, stdin
        |
        +--> Save session ------------------------+
        |                                         |
        +--> Run source --> execution service --> database artifact
        |                         |
        |                         +--> stdout / stderr / exit code / timeout
        |
        +--> Repair request --> repair adapter --> candidate patch + explanation
                                      |
                                      v
                         independent validation pipeline
                                      |
                         security analysis + risk scoring
                                      |
                                      v
                   persisted result --> PASS / REVIEW / REJECT
                                      |
                                      v
                         history dashboard and diff view
```

A repair result is not returned to the user until validation, security analysis, and verdict calculation have completed. If any required stage fails, the server persists a failed or reviewable outcome and returns a structured error state rather than silently skipping the stage.

## 3. Proposed project structure

```text
/home/ubuntu/codemedic-ai/
├── ARCHITECTURE.md
├── todo.md
├── package.json
├── drizzle.config.ts
├── drizzle/
│   ├── schema.ts
│   └── migrations/
├── shared/
│   ├── _core/
│   ├── const.ts
│   └── types.ts
├── server/
│   ├── db.ts
│   ├── routers.ts
│   ├── auth.logout.test.ts
│   ├── execution/
│   │   ├── runner.ts
│   │   ├── language-runtimes.ts
│   │   └── runner.test.ts
│   ├── repair/
│   │   ├── orchestrator.ts
│   │   ├── prompt.ts
│   │   └── orchestrator.test.ts
│   ├── validation/
│   │   ├── pipeline.ts
│   │   ├── diff.ts
│   │   └── pipeline.test.ts
│   ├── security/
│   │   ├── analyzer.ts
│   │   └── analyzer.test.ts
│   ├── risk/
│   │   ├── score.ts
│   │   └── score.test.ts
│   └── _core/
├── client/
│   ├── index.html
│   └── src/
│       ├── App.tsx
│       ├── index.css
│       ├── lib/trpc.ts
│       ├── pages/
│       │   ├── Home.tsx
│       │   ├── Workspace.tsx
│       │   └── NotFound.tsx
│       └── components/
│           ├── CodeMedicShell.tsx
│           ├── FileExplorer.tsx
│           ├── MonacoEditor.tsx
│           ├── EditorTabs.tsx
│           ├── TerminalPanel.tsx
│           ├── RepairPanel.tsx
│           ├── DiffView.tsx
│           ├── SecurityFindings.tsx
│           ├── VerdictBadge.tsx
│           └── HistoryPanel.tsx
└── storage/
```

The structure separates feature orchestration from framework plumbing. The editor components remain presentation-focused, while execution, repair, validation, security, and risk modules are independently testable server units.

## 4. Data model

| Entity | Purpose | Ownership rule |
|---|---|---|
| `repair_sessions` | One user-visible IDE and repair attempt | Every row has `userId`; reads require the current user ID |
| `repair_files` | Versioned source files in a session | Access only through an owned session |
| `execution_runs` | Original or repaired execution evidence | References the owning session and records timeout, streams, and exit code |
| `repair_results` | Candidate source, explanation, diff, validation state, and verdict | References the owning session; one result may be superseded by a later attempt |
| `security_findings` | Severity-rated findings for a repaired candidate | References the result and is reachable only through an owned session |

Source content is stored as text because it is needed for history and diff rendering. Large generated artifacts should not be placed in database blobs; execution output is bounded before persistence. The server enforces maximum file size, file count, and total project size.

## 5. Backend design

### Authentication and authorization

Manus OAuth remains the identity provider. Protected tRPC procedures obtain `ctx.user`, and all session, file, run, result, and finding queries add an ownership predicate using `ctx.user.id`. The server never accepts a caller-supplied user ID as an authority field. Reopening history loads a session by both its identifier and the authenticated user identifier.

### Execution service

The execution service creates a temporary workspace, writes only validated file paths, selects an allow-listed runtime, and starts a child process with bounded environment variables and captured standard streams. It enforces a wall-clock timeout, kills the process tree on timeout, caps output size, removes the temporary workspace in a `finally` block, and persists normalized execution evidence. Unsupported languages and missing runtimes fail closed with a typed error.

This is a defense-in-depth application-level runner, not a claim of complete kernel isolation. A production deployment should place execution in a separate worker or container profile with a read-only base image, dropped capabilities, no network, CPU and memory limits, and a queue. The managed single-process preview is suitable for validating the workflow but should not be treated as a hardened multi-tenant sandbox for hostile workloads.

### Repair adapter

The repair adapter receives the original files, language, error output, and user-selected model metadata. Its prompt explicitly limits the model to proposing code changes and an explanation. It returns a typed candidate containing repaired files, a unified diff, and explanation. The adapter has no authority to mark validation success or assign the final verdict. If the configured model cannot be called, the result is persisted as a failed repair attempt and no candidate is surfaced as valid.

### Independent validation pipeline

The validation pipeline accepts the candidate source and original execution context without receiving model-generated validation claims. It performs syntax checks, reruns the program, applies bounded deterministic checks, and records evidence. Any generated tests must be sanitized before execution; test content is treated as untrusted source and runs under the same limits as user code. Coverage, mutation, and differential checks are represented as evidence-producing stages and must fail closed when they cannot run rather than being silently counted as successful.

### Security analysis

The security analyzer is deterministic for the initial implementation and scans parsed or tokenized source for dangerous calls, network and filesystem access, shell execution, unbounded loops, and suspicious process-spawning patterns. Every finding contains a severity such as `LOW`, `MEDIUM`, `HIGH`, or `CRITICAL`, a file and line reference when available, a rule identifier, and a remediation message. A critical finding prevents `PASS`; the server may return `REVIEW` or `REJECT` according to the risk policy.

### Risk engine

The risk engine converts normalized evidence into a score and verdict. The exact labels are restricted to the required values. A candidate is `PASS` only when required validation stages complete successfully, no blocking security finding remains, and the score meets the configured pass threshold. Incomplete evidence or medium-risk findings produce `REVIEW`; failed execution, failed validation, or critical security findings produce `REJECT`.

| Evidence condition | Verdict |
|---|---|
| Validation complete, original failure resolved, no blocking finding, score meets threshold | `PASS` |
| Evidence incomplete, non-blocking findings, or score in the review range | `REVIEW` |
| Validation failure, unresolved original failure, timeout caused by candidate, or critical security risk | `REJECT` |

## 6. API surface

| Procedure | Access | Responsibility |
|---|---|---|
| `workspace.create` | Protected | Create an owned session with initial files |
| `workspace.get` | Protected | Load one owned session and its files |
| `workspace.save` | Protected | Persist bounded file changes and active file metadata |
| `workspace.listHistory` | Protected | List owned sessions with verdict summaries |
| `workspace.run` | Protected | Execute the current project and persist evidence |
| `workspace.repair` | Protected | Run repair, independent validation, security analysis, and verdict in sequence |
| `workspace.delete` | Protected | Delete an owned session and dependent artifacts |

The procedures return typed state suitable for loading, error, empty, and success UI states. Long-running repair requests should eventually move to a queued job model; the first implementation keeps the orchestration request bounded and exposes an explicit in-progress state in the UI.

## 7. Failure modes and recovery behavior

| Failure | Detection | Safe behavior |
|---|---|---|
| Unauthenticated request | Missing `ctx.user` | Reject with `UNAUTHORIZED`; never query by session ID alone |
| Cross-user session ID | Ownership query returns no row | Return not-found semantics without revealing whether another user owns it |
| Unsupported language/runtime | Allow-list lookup fails | Return a clear unsupported-runtime error and persist no false success |
| Infinite loop or hung input | Wall-clock timeout | Kill process tree, mark timed out, cap output, clean workspace |
| Excessive stdout/stderr | Byte counter exceeds limit | Truncate output and mark the run resource-limited |
| Compiler/interpreter missing | Spawn error | Record execution failure with actionable environment message |
| Malformed model output | Schema validation fails | Do not validate or display a candidate; persist repair failure |
| Model timeout or provider outage | Adapter timeout/error | Return retryable repair failure without changing source files |
| Patch does not apply | File/path/content mismatch | Reject candidate before validation and show a patch integrity error |
| Validation cannot complete | Stage timeout or infrastructure error | Emit `REVIEW` or `REJECT` according to whether evidence is missing or disproves the fix; never claim `PASS` |
| Security analyzer crash | Exception or parser failure | Fail closed to `REVIEW`, preserve the source, and expose analysis incomplete status |
| Database outage | Query or transaction error | Show recoverable error, avoid partial success, and do not lose ownership checks |
| Browser disconnect | Request cancellation or stale UI | Persist server-side result when possible; allow history reload to recover state |
| Temporary workspace cleanup failure | `finally` cleanup error | Log an operational error and alert; never reuse the workspace for another user |

## 8. Implementation sequence

The implementation will first establish the schema and protected procedures, then build the workspace UI, then add execution and repair orchestration, and finally add verification and visual polish. Unit tests will cover ownership boundaries, timeout normalization, diff generation, independent validation ordering, security severity mapping, and exact verdict labels. The final verification pass will run type checking, tests, and responsive screenshots before a single initial delivery checkpoint is saved.
