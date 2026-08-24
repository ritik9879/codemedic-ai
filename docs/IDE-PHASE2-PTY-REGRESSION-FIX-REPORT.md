# CodeMedic AI — PTY Descendant Cleanup and Regression Closure Report

**Date:** 24 August 2026  
**Author:** Manus AI  
**Scope:** Phase 1 execution kernel and Phase 2 terminal lifecycle only. Phase 3, debugger features, Monaco markers, validation architecture, security architecture, and product features were not started.

## Executive result

The real descendant-process cleanup defect was reproduced, traced, and fixed without changing resource limits or weakening assertions. The focused WebSocket-to-PTY compiler/terminal suite passed **19/19**. The dedicated OS-level cleanup suite passed **5/5**, covering normal exit, Ctrl+C, timeout, manual stop, and WebSocket disconnect. The new cleanup-and-stream regression suite passed **2/2**, and the Phase 2 focused suite passed **35/35**.

The requested complete **316/316** regression result was **not obtained**. A broad run did not reach a Vitest summary because the existing parallel PTY/process-capacity contention remained, and the separate Groq credential check did not return within its bounded diagnostic. No full-suite PASS is claimed.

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
| New PTY closure suite | PASS | 2 tests passed. |
| Real compiler-terminal focused suite | PASS | 19 tests passed across the clean compiler-terminal and rebuilt terminal suites. |
| OS-level cleanup suite | PASS | 5 tests passed. |
| Phase 2 focused suite | PASS | 10 files, 35 tests passed. |
| Strict TypeScript | PASS | `pnpm exec tsc --noEmit` completed with no errors. |
| Production build | PASS | Vite frontend and esbuild server bundle completed; only the pre-existing large-chunk warning was emitted. |
| Desktop browser render | PASS | Authenticated 1280×720 preview rendered the frozen explorer, editor, terminal, diagnostics, and Repair Center. |
| Mobile browser render | PASS | Authenticated 390×844 preview retained the editor, terminal, controls, and compact scrolling layout. |
| Full regression | NOT VERIFIED | Serial and broad attempts did not reach a complete Vitest summary. No 316/316 claim is made. |

## Performance benchmark

A temporary ten-run benchmark was executed outside production code. The benchmark measured real WebSocket sessions and real PTY execution. The measured values were:

| Metric | Minimum | Median | Average | Maximum |
|---|---:|---:|---:|---:|
| Terminal startup latency | 40 ms | 46.5 ms | 45.9 ms | 52 ms |
| Time to first output | 40 ms | 46.5 ms | 45.9 ms | 52 ms |
| Input-to-output latency | 1 ms | 2 ms | 1.6 ms | 2 ms |
| Cleanup measurement | 10,080 ms | 10,094.5 ms | 10,093.5 ms | 10,099 ms |

The cleanup measurement did not meet the desired low-latency target; it included the 10-second runtime timeout in the temporary benchmark path. The dedicated OS cleanup suite nevertheless passed its absence assertions. The temporary benchmark and disposable harnesses were removed after measurement.

## Remaining limitations and non-claims

The complete 316-test regression was not verified. The broad environment still exhibits PTY/process-capacity contention when concurrent process-heavy tests are combined with the wider suite. The independent Groq credential check did not return within its current bounded diagnostic; an inherited earlier diagnostic recorded provider HTTP 403. This is external credential/provider evidence and is not a terminal/compiler code result.

The focused cleanup evidence verifies normal exit, Ctrl+C, timeout, manual stop, and WebSocket disconnect through actual process-table absence. It does not establish a universal guarantee for every possible hostile process tree or every kernel configuration. The implementation remains bounded by the existing sandbox and resource controls.

No client-side validation score or decision logic was added. No tests were weakened, skipped, or rewritten to hide failures. No Phase 3 or debugger work was started.

## References

[1]: ../server/execution/pty_service.py "PTY service lifecycle and process-group cleanup"
[2]: ../server/execution/pty_reaper.py "Namespace runtime reaper"
[3]: ../server/execution/compiler.ts "Compiler and interactive sandbox launch plans"
[4]: ../server/execution/terminal.ts "Terminal WebSocket gateway lifecycle"
[5]: ../server/execution.pty-regression-closure.test.ts "Focused stream and OS cleanup regressions"
[6]: ../server/execution/process.cleanup.os.test.ts "Real OS-level PTY process cleanup suite"
[7]: ../todo.md "Project verification checklist"
