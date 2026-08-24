# CodeMedic AI IDE Execution Kernel

## Scope

The execution kernel is the backend-only execution boundary for CodeMedic AI. It provides typed session admission, workspace isolation, compiler and runtime adapters, supervised process groups, event sequencing, bounded output, and terminal protocol validation. It does not build or own the IDE editor UI. The existing validation, security, repair, history, report, and export engines remain separate backend-authoritative systems.

## Architecture

| Boundary | Responsibility | Authority |
|---|---|---|
| `WorkspaceManager` | Creates session-scoped temporary workspaces, validates relative paths, limits files and file sizes, and performs idempotent cleanup. | Backend |
| `CompilerManager` | Adapts the existing real `compileProject` implementation and returns a typed compile result or launch plan. | Backend |
| `RuntimeManager` | Launches an existing compiler launch plan through the supervisor with a restricted environment. | Backend |
| `ProcessSupervisor` | Owns detached process groups, finite CPU/memory/process limits, termination escalation, wait handling, and PID absence checks. | Backend/OS |
| `PTYManager` | Owns the real WebSocket connection to the PTY service and exposes typed send/close boundaries. | Backend |
| `ExecutionSessionManager` | Enforces the session state machine and duplicate-start conflict behavior. | Backend |
| `ExecutionEventBus` | Assigns contiguous per-session sequence numbers and delivers session-scoped events. | Backend |
| `TerminalTransport` | Parses and rejects malformed client messages before they reach execution code. | Backend |
| `BoundedOutputBuffer` | Enforces a finite UTF-8 output budget and reports dropped bytes on overflow. | Backend |

The kernel composes these boundaries in `ExecutionKernel`. It reuses the existing compiler’s sandboxed launch plans rather than duplicating language compilation logic. The existing WebSocket terminal endpoint remains available through `registerCompilerTerminal`; the new kernel contracts are deliberately isolated so the next UI phase can adopt them without making the frontend authoritative.

## State Machine

A session begins in `IDLE`. A single admitted start moves it to `STARTING`, then to `RUNNING` or `WAITING_FOR_INPUT`. A stop request moves an active session to `STOPPING`. Terminal states are `EXITED`, `FAILED`, `TIMED_OUT`, and `CANCELLED`; no transition leaves a terminal state.

```text
IDLE -> STARTING -> RUNNING <-> WAITING_FOR_INPUT
                      |          |
                      v          v
                   STOPPING   STOPPING
                      |          |
                      +----> EXITED

STARTING/RUNNING/WAITING_FOR_INPUT -> FAILED | TIMED_OUT | CANCELLED
```

Every session carries `sessionId`, `workspaceId`, `projectId`, language, timestamps, PID when available, exit code, and termination reason. A second start for the same session ID is rejected with `SESSION_CONFLICT`.

## WebSocket Protocol

Client messages are uppercase commands. `START` carries the workspace, project, language, source files, and optional timeout. `INPUT` carries UTF-8 stdin data. `RESIZE` carries positive terminal dimensions. `INTERRUPT`, `EOF`, `STOP`, `RESTART`, and `PING` provide explicit lifecycle and control operations.

Server events are `STARTED`, `OUTPUT`, `ERROR`, `STATE`, `EXIT`, `ACK`, and `PONG`. Output events preserve `stdout` and `stderr` as separate streams. Every event has a contiguous, per-session sequence number and timestamp. Invalid JSON, unknown commands, invalid dimensions, malformed starts, and oversized input are rejected as `INVALID_REQUEST`.

## Session Lifecycle and Cleanup

The lifecycle is admission, compilation, process launch, stream attachment, input delivery, termination or normal exit, and workspace cleanup. Cleanup is idempotent. The supervisor first signals the detached process group, waits up to a bounded grace period, escalates to `SIGKILL` when necessary, and exposes an OS-level `isGone` check. The kernel also removes the compiled workspace after the process has been observed to exit.

Timeouts are enforced by a backend timer and the existing compiler/runtime resource controls. Large output is rejected once the finite output budget is exceeded rather than allowing unbounded memory growth. The frontend cannot declare a session exited, timed out, compiled, or successful; it only renders events received from the backend.

## Security Boundaries

Source paths are normalized and rejected when absolute, traversal-based, malformed, or duplicated. Runtime environments expose only a minimal `PATH`, a session workspace as `HOME`, and the existing network-disabled marker. Compilation and execution continue to use the existing sandbox launch plans and resource governance. The kernel does not expose host file paths through its protocol, does not accept arbitrary server commands, and does not read credentials or secrets.

Authentication and project authorization remain outside this kernel contract and continue to be enforced by the existing authenticated terminal route and protected backend procedures. Session and project identifiers are traceability metadata, not authorization grants.

## Resource Limits

The kernel applies finite source-file, input, output, timeout, CPU, memory, and process limits. Runtime-specific address-space ceilings allow Node and Java startup while retaining bounded execution. The concurrent benchmark uses ten independent sessions and verifies session-associated output; the test environment may still impose host-level process limits, so measured results are reported rather than converted into universal service-level guarantees.

## Failure Handling

Compilation failures produce a typed compile error and never launch a runtime process. Runtime errors remain separate from compilation errors. Timeout, manual stop, interrupt, disconnect, PTY failure, malformed protocol messages, resource exhaustion, and duplicate starts have distinct error/state boundaries. A failure is not converted into a PASS result, and missing evidence is not synthesized.

## Testing Strategy

Focused tests cover state transitions, duplicate-start conflicts, protocol validation, event sequencing, bounded output, workspace path and cleanup safety, real Python stdin/stdout, real C `scanf`, real C++ `cin`, separate stderr, compile failure, timeout, normal exit, manual process termination, PID absence, concurrent-session output isolation, and measured sequential/concurrent performance. Existing Phase 1–12 tests remain the regression baseline and must continue to pass before this kernel is checkpointed.

The test-only performance suite reports measured values from ten sequential runs and ten runs of ten concurrent sessions. The latest measured sequential startup-to-cleanup statistics were **min 21.77 ms, median 25.85 ms, average 26.89 ms, max 36.05 ms**. The latest measured concurrent-run statistics were **min 58.53 ms, median 67.15 ms, average 68.31 ms, max 89.00 ms**. All 100 concurrent sessions preserved output isolation. These measurements must not be used to claim VS Code-level reliability or a universal latency SLA. The next phase may build the IDE workspace/editor UI on top of these backend contracts.
