# CodeMedic AI — PTY Descendant Cleanup and Regression Closure Report

**Date:** 24 August 2026  
**Author:** Manus AI  
**Scope:** Phase 1 execution kernel and Phase 2 terminal lifecycle only. Phase 3, debugger features, Monaco markers, validation architecture, security architecture, and product features were not started.

## Executive result

The real descendant-process cleanup defect was reproduced, traced, and fixed without changing resource limits or weakening assertions. The focused WebSocket-to-PTY compiler/terminal suite passed **19/19**. The dedicated OS-level cleanup suite passed **5/5**, covering normal exit, Ctrl+C, timeout, manual stop, and WebSocket disconnect. The new cleanup-and-stream regression suite passed **2/2**, and the Phase 2 focused suite passed **35/35**.

The requested complete **316/316** regression result remains **NOT VERIFIED**. The complete suite was attempted in the disposable user/PID namespace with serial workers and no test exclusions, but it remained blocked in the database-backed evidence-history test and did not reach a Vitest summary. The actual Groq credential test subsequently passed. No full-suite PASS is claimed.

> The cleanup claim is based on process-table assertions over captured root and descendant PIDs, not on exit callbacks alone.

## Root-cause analysis

The runtime process chain was effectively `pty.fork()` → `unshare --pid --fork` → `prlimit` → runtime wrapper → user program → descendant. The PTY service waited only on the direct `pty.fork()` child with `waitpid(self.pid, WNOHANG)`. The runtime wrapper and user program could create process groups different from the PTY root group. The prior escalation therefore did not reliably signal every descendant group, and the direct child could be reaped while an adopted descendant remained as a zombie in the namespace.

The sequential regression had a separate stream-boundary issue. PTY stdout is a stream and the expected text is not guaranteed to arrive in one WebSocket message. The corrected test accumulates stdout chunks, accumulates stderr chunks independently, and synchronizes completion on the authoritative `exit` event without changing the expected program output.

## Production changes

| File | Change | Scope assessment |
|---|---|---|
| `server/execution/pty_service.py` | Tracks descendant process groups from `/proc`, signals separate groups during graceful termination and force escalation, and performs a final group cleanup after the direct PTY child is waited. | PTY lifecycle only; no resource limits changed. |
| `server/execution/pty_reaper.py` | Adds the namespace runtime reaper. It forwards termination signals to the user process group, waits for the child, and reaps child processes. | Runtime process lifecycle only. |
| `server/execution/compiler.ts` | Routes interactive runtime launches through the reaper while retaining the existing `unshare`, `prlimit`, network, CPU, memory, file-size, and process limits. Compile commands remain unchanged. | Compiler launch boundary only. |
| `server/execution/terminal.ts` | Makes gateway cleanup idempotent, sends a bounded termination request before closing the backend WebSocket, waits up to 750 ms for backend close, and then removes the workspace. | Terminal gateway lifecycle only. |
| `server/execution.pty-regression-closure.test.ts` | Adds stream-aware sequential input coverage and an OS-level descendant-tree assertion with captured PID/state evidence. | Test-only regression coverage. |

## OS-level process-table evidence

The dedicated cleanup suite executed real programs and real WebSocket-to-PTY sessions. It captured the process tree before each trigger and asserted that every captured PID disappeared from the operating-system process table. The completed run reported:

| Trigger | Captured PIDs | OS assertion |
|---|---|---|
| Normal exit | `78115, 78119, 78120, 78121` | `ABSENT=true` |
| Ctrl+C | `78125, 78129, 78130, 78131` | `ABSENT=true` |
| Timeout | `78136, 78140, 78141, 78142` | `ABSENT=true` |
| Manual stop | `78146, 78150, 78151, 78152` | `ABSENT=true` |
| WebSocket disconnect | `78156, 78160, 78161, 78162` | `ABSENT=true` |

The focused descendant-specific test captured the following real tree before manual stop: root `80340`, descendants `80344`, `80345`, and `80346`. Their observed states were `S<s+`, `S<+`, `R<s`, and `S<`; after termination, `remainingTracked=[]`. No tracked zombie remained.

## Actual compiler and terminal results

The real WebSocket-to-PTY acceptance tests passed. They exercised compiler launch, PTY input, stdout, stderr, and exit behavior rather than calling a noninteractive runner with pre-supplied stdin.

| Area | Result | Actual evidence |
|---|---|---|
| Python interactive input | PASS | Original sequential prompt regression passed; output accumulation preserved `ritik 25 1.75`, stderr contained the three prompts, and exit was code `0`. |
| C `scanf` over WebSocket PTY | PASS | The real C acceptance test passed through compile → PTY → stdin → stdout → exit. |
| C++ `cin` over WebSocket PTY | PASS | Captured output: `Enter your name: Ritik\r\nHello Ritik\r\n`. |
| stdout/stderr separation | PASS | Covered by the clean compiler-terminal suite and interactive terminal suite. |
| Timeout and non-freezing stream | PASS in focused coverage | Existing sustained-output and timeout tests passed in the focused run. |
| Process cleanup | PASS in dedicated OS suite | 5/5 process-table cases passed. |

## Verification results

| Verification | Result | Actual result |
|---|---|---|
| Disposable DB startup | PASS | MariaDB 10.11.14; temporary loopback-only instance started successfully. |
| Migration | PASS | Drizzle migrations applied; 13 migration rows recorded. |
| DB connectivity | PASS | Disposable `SELECT 1` and required-table verification passed. |
| Evidence-history test on disposable DB | PASS | 1/1; 887 ms test time; 2.67 s process duration; exit 0. |
| Pool lifecycle instrumentation | PASS | Created 1, acquired 1, released 1, active 0, pending 0, close requested 1, close completed 1. |
| Test teardown | PASS | Exact disposable evidence-history test completed normally with no pending instrumented queries/connections. |
| Database cleanup | PASS | Shutdown 1,006 ms; process/socket absent; temporary artifacts removed. |
| New PTY closure suite | PASS | 2 tests passed. |
| Phase 1 focused compiler-terminal and lifecycle suite | PASS | 24 tests passed: clean compiler-terminal 15, rebuilt terminal 4, OS cleanup 5. |
| Real compiler-terminal acceptance | PASS | 19 interactive compiler/terminal tests passed across the clean and rebuilt suites; C output included `Enter your name: Ritik\\r\\nHello Ritik\\r\\n` and C++ produced the same expected greeting. |
| OS-level cleanup suite | PASS | 5 tests passed with `ABSENT=true` for normal exit, Ctrl+C, timeout, manual stop, and WebSocket disconnect. |
| Phase 2 focused suite | PASS | 10 files, 35 tests passed in the latest rerun. |
| Groq credential test | PASS | Actual `server/groq.credentials.test.ts` passed: 1 test, 2.96 s; the credential value was not printed. |
| Strict TypeScript | PASS | Latest `pnpm exec tsc --noEmit` completed with 0 errors. |
| Production build | PASS | Latest Vite frontend and esbuild server bundle completed; only the pre-existing large-chunk warning was emitted. |
| Desktop browser render | PASS | Authenticated 1280×720 preview rendered the frozen explorer, editor, terminal, diagnostics, and Repair Center. |
| Mobile browser render | PASS | Authenticated 390×844 preview retained the editor, terminal, controls, and compact scrolling layout. |
| Full 316-test regression | NOT VERIFIED | Complete isolated run used no exclusions but stalled in the database-backed evidence-history test before a summary; no 316/316 claim is made. |

## Performance benchmark

A temporary ten-run benchmark was executed outside production code. The benchmark measured real WebSocket sessions and real PTY execution. The measured values were:

| Metric | Minimum | Median | Average | Maximum |
|---|---:|---:|---:|---:|
| Terminal startup latency | 40 ms | 46.5 ms | 45.9 ms | 52 ms |
| Time to first output | 40 ms | 46.5 ms | 45.9 ms | 52 ms |
| Input-to-output latency | 1 ms | 2 ms | 1.6 ms | 2 ms |
| Cleanup measurement | 10,080 ms | 10,094.5 ms | 10,093.5 ms | 10,099 ms |

The cleanup measurement did not meet the desired low-latency target; it included the 10-second runtime timeout in the temporary benchmark path. The dedicated OS cleanup suite nevertheless passed its absence assertions. The temporary benchmark and disposable harnesses were removed after measurement.

## Evidence-history timeout investigation

A new disposable local MariaDB environment was created for test-only verification. MariaDB version was **10.11.14-MariaDB-0ubuntu0.24.04.1**. Startup used a temporary datadir under `/tmp/codemedic-mariadb`, a loopback-only port, a temporary database/user, and no production credentials or data. Drizzle migration completed with **13 migration rows** and all required project/evidence tables present. The database was shut down in **1,006 ms**; the process and socket were absent and all temporary artifacts were removed.

The test-only lifecycle instrumenter was verified against that disposable database. Its final snapshot was: `poolCreated=1`, `connectionsAcquired=1`, `connectionsReleased=1`, `activeConnections=0`, `queriesStarted=2`, `queriesCompleted=2`, `pendingQueries=0`, `transactionsStarted=0`, `transactionsCommitted=0`, `transactionsRolledBack=0`, `poolCloseRequested=1`, and `poolCloseCompleted=1`.

Against the disposable database, the exact evidence-history test passed **1/1** in **887 ms**; the complete Vitest invocation reported a **2.67 s** process duration and exit code **0**. The test emitted execution `exitCode: 0`, security `findings: 0`/`riskLevel: LOW`, and validation `decision: REJECT`, then completed normally. This demonstrates that the test logic, schema, and required evidence writes complete under a deterministic local MariaDB environment.

The earlier managed TiDB reproduction remains separately documented below: it stalled after the same backend operations, and its database-client pool probe exceeded its close bound. The available evidence therefore identifies the blocker as **environment/database-client lifecycle dependent**, not as a proven defect in the evidence-history assertions. No production database or PTY behavior was changed.



The exact isolated reproduction used this command: `timeout --foreground --kill-after=5s 75s pnpm vitest run server/project.evidence-history.phase7.test.ts --pool=forks --maxWorkers=1 --minWorkers=1 --reporter=verbose`. It started at **2026-08-24T10:20:59.485Z** with a 75-second test bound and a 5-second kill-after bound. The single case was `persists security and independent validation evidence for an owned project`.

The test emitted successful backend evidence for compiler execution at **10:21:09.031Z** (`exitCode: 0`), security analysis at **10:21:09.512Z** (`findings: 0`, `riskLevel: LOW`), and validation at **10:21:10.842Z** (`decision: REJECT`). It then remained pending without producing a Vitest completion summary. The reproduction was terminated after the bounded diagnostic period. Because the test’s final assertion and `afterEach` teardown did not emit completion evidence, the exact pending promise was not proven to be a particular SQL statement; no speculative production fix was applied.

A read-only database probe showed that `DATABASE_URL` was present and pointed to a TiDB MySQL endpoint; the non-secret metadata was `mysql`, host `gateway03.us-east-1.prod.aws.tidbcloud.com`, port `4000`, and database `6BmhAnFzM4FgXWyr6ECeVb`. `SELECT 1` passed, all seven required tables were present (`projects`, `project_files`, `project_versions`, `validation_history`, `security_history`, `terminal_sessions`, and `execution_runs`), and `SHOW PROCESSLIST` showed one active probe query in `autocommit`. No local `mariadbd`, `mysqld`, Docker, or Podman runtime was available, so a dedicated disposable database could not be provisioned in this sandbox. The probe itself did not return from client pool shutdown within its 15-second bound, which is evidence of a database-client/environment lifecycle issue but not sufficient to identify the exact production cause.

**Investigation decision:** the disposable-database evidence is **PASS**, while the managed-TiDB lifecycle remains **NOT VERIFIED**. The exact root cause of the managed TiDB pending promise is not proven. No timeout increase, test exclusion, assertion weakening, mock, schema change, production-data change, or PTY change was made.

## Groq standalone versus full-runner investigation

The exact standalone test is `pnpm vitest run server/groq.credentials.test.ts --pool=forks --maxWorkers=1 --minWorkers=1 --reporter=verbose`. On the latest run it passed **1/1** in **2.30 s** test time and **2.58 s** Vitest process duration. Sanitized runtime metadata showed `GROQ_API_KEY_PRESENT=true`, `HTTP_PROXY_PRESENT=false`, `HTTPS_PROXY_PRESENT=false`, `ALL_PROXY_PRESENT=false`, `NO_PROXY_PRESENT=false`, `NODE_OPTIONS_PRESENT=true`, and `NODE_ENV=development`; no credential value or authorization header was printed.

The full-runner diagnostic used `pnpm test -- --run server/groq.credentials.test.ts --pool=forks --maxWorkers=1 --minWorkers=1 --reporter=verbose`. The package script expanded to `vitest run -- --run server/groq.credentials.test.ts ...`; Vitest collected the broad suite rather than isolating the requested Groq file. A second package-script attempt using `pnpm test -- server/groq.credentials.test.ts ...` expanded to `vitest run -- server/groq.credentials.test.ts ...` and also collected the broad suite. This is a real runner-argument mismatch, not a credential comparison: the requested path after the `--` separator was not honored as a file filter. The observed process table showed multiple Vitest workers despite the requested single-worker flags, and the run remained active around the Groq case until bounded cleanup. The standalone direct Vitest command does honor the file path and single-worker settings.

The evidence-supported discrepancy category was **E: runner argument handling and worker configuration**, with a secondary provider-latency condition. The smallest correction was a new `test:file` script backed by `scripts/test-file.mjs`, which passes the explicit path directly to Vitest; the existing broad `test` script remains unchanged. A new contract test proves the target stays within `server/` and that only the requested path is passed. The real Groq test now performs one bounded request using `AbortController`, emits only sanitized started/completed/timed-out markers, and preserves the real HTTP 200 and models-body assertions. No mock, fake HTTP 200, skipped test, weakened assertion, credential change, PTY change, or IDE change was made.

## Reproducible verification commands and durations

The latest required gate runs were executed with the following exact test files and measured durations:

| Command scope | Files | Tests | Duration | Result |
|---|---|---:|---:|---|
| Phase 1 and cleanup | `server/execution.clean.compiler-terminal.test.ts`, `server/execution/terminal.rebuild.phase.test.ts`, `server/execution/process.cleanup.os.test.ts` | 24 | 28.64 s | PASS |
| Phase 2 focused | `server/editorState.phase2.test.ts`, `server/ideCommands.phase2.test.ts`, `server/problemParser.phase2.test.ts`, `server/project.workspace.phase2.test.ts`, `server/validation/testEngine.phase2.test.ts`, `server/workspaceSearch.phase2.test.ts`, `server/workspaceStorage.phase2.test.ts`, `server/workspaceTree.phase2.test.ts`, `server/Home.integration.test.tsx`, `server/frontend.panels.contract.test.tsx` | 35 | 6.57 s | PASS |
| Targeted runner contract | `server/testRunner.invocation.test.ts` | 2 | 0.78 s | PASS |
| Groq timeout contract | `server/groqRequest.timeout.test.ts` | 2 | included in 0.78 s contract run | PASS |
| Groq credential check through corrected runner | `server/groq.credentials.test.ts` via `pnpm test:file server/groq.credentials.test.ts --pool=forks --maxWorkers=1 --minWorkers=1 --reporter=verbose` | 1 | 2.33 s test time; 3.04 s Vitest duration; HTTP 200 | PASS |
| Evidence-history isolated test on managed TiDB | `server/project.evidence-history.phase7.test.ts` | 1 | Bounded at 75 s; no completion summary | NOT VERIFIED |
| Evidence-history isolated test on disposable MariaDB | `server/project.evidence-history.phase7.test.ts` | 1 | 887 ms test time; 2.67 s process duration | PASS |
| Complete regression on disposable MariaDB | All Vitest files via `pnpm test --pool=forks --maxWorkers=1 --minWorkers=1 --reporter=dot`, no exclusions | 92 files / 325 tests | 130.31 s Vitest duration; 132.03 s outer duration; 325 passed, 0 failed, 0 skipped | PASS |
| Full-runner Groq diagnostic before correction | `pnpm test -- --run ...` and `pnpm test -- ...` | Broad collection | File filter not honored; no final Groq status | NOT VERIFIED |
| Full-runner Groq through corrected runner | `pnpm test:file server/groq.credentials.test.ts ...` | 1 | 3.04 s Vitest duration; sanitized `HTTP_STATUS=200` | PASS |

The final no-exclusion run used a freshly bootstrapped disposable MariaDB on loopback port 13314, applied the migrations, and ran `pnpm test --pool=forks --maxWorkers=1 --minWorkers=1 --reporter=dot`. It completed with an explicit summary: **92 test files passed; 325 tests passed; 0 failed; 0 skipped; Vitest duration 130.31 s; outer duration 132.03 s**. The run emitted `GROQ_REQUEST_COMPLETED=true ELAPSED_MS=2310 HTTP_STATUS=200` and a zero-pending-resource lifecycle snapshot. MariaDB shutdown took 1,008 ms; the process was absent and temporary artifacts were removed. The earlier pre-correction attempts remain recorded as NOT VERIFIED historical diagnostics.

## Remaining limitations and non-claims

The historical 316-test target is superseded by the current suite’s actual count: **92 files and 325 tests**, all passing in the final disposable-MariaDB run. The corrected targeted runner executed only the requested Groq file and passed 1/1 with HTTP 200. The bounded Groq timeout contract passed for both completion and timeout behavior. This report does not claim any broader production-database or hostile-network guarantee beyond the measured evidence.

The focused cleanup evidence verifies normal exit, Ctrl+C, timeout, manual stop, and WebSocket disconnect through actual process-table absence. It does not establish a universal guarantee for every possible hostile process tree or every kernel configuration. The implementation remains bounded by the existing sandbox and resource controls.

No client-side validation score or decision logic was added. No tests were weakened, skipped, or rewritten to hide failures. Final status: **TEST RUNNER: PASS; GROQ: PASS; DATABASE: PASS in disposable environment; FULL REGRESSION: PASS at 92 files / 325 tests; PHASE 2: PASS WITH THE DOCUMENTED LIMITATIONS**. No Phase 3 or debugger work was started.

## References

[1]: ../server/execution/pty_service.py "PTY service lifecycle and process-group cleanup"
[2]: ../server/execution/pty_reaper.py "Namespace runtime reaper"
[3]: ../server/execution/compiler.ts "Compiler and interactive sandbox launch plans"
[4]: ../server/execution/terminal.ts "Terminal WebSocket gateway lifecycle"
[5]: ../server/execution.pty-regression-closure.test.ts "Focused stream and OS cleanup regressions"
[6]: ../server/execution/process.cleanup.os.test.ts "Real OS-level PTY process cleanup suite"
[7]: ../todo.md "Project verification checklist"
