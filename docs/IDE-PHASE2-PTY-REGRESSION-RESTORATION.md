# CodeMedic AI — IDE Phase 2 PTY Regression Restoration

**Date:** 24 August 2026  
**Starting checkpoint:** `7c8d7630`  
**Scope:** Restore and verify a disposable PTY test environment only. Phase 1 and Phase 2 production behavior were not intentionally changed. Phase 3 and debugger work were not started.

## Executive conclusion

A disposable test-only environment was created using a Linux user/PID namespace through `unshare`, with one Vitest worker and real WebSocket-to-PTY execution. Docker and Podman were unavailable. A disposable cgroup could not be created by the sandbox user, so no production process or resource limit was changed.

The concurrent performance failure was environmental in the original broad run and passed inside the disposable namespace. The sequential-input test did **not** produce a clean isolated PASS: the exact Vitest test remained incomplete and exceeded its bounded wrapper wait. A separate real diagnostic harness in the same isolated environment proved that the Python process received all three inputs, emitted the complete output, and exited with code `0`. This means the exact test’s failure path is not evidence that the runtime failed; it is evidence that the test itself does not complete cleanly when its single-chunk assertion is not satisfied and its failure path leaves resources open.

The OS-level manual-stop diagnostic exposed a separate real cleanup defect. After termination, the parent process exited with `-9`, while a descendant was observed as a zombie in the isolated process namespace. Therefore the broader regression cannot be called PASS. The final status is **READY WITH LIMITATIONS for Phase 2** and **NOT VERIFIED for the complete regression**.

## Required verification table

| Verification | Result | Evidence |
|---|---|---|
| Isolated PTY environment | PASS | Disposable `unshare --user --map-root-user --pid --fork --mount-proc` namespace; one Vitest worker; real WebSocket, Uvicorn PTY service, compiler/runtime processes; namespace teardown destroys descendants. Docker/Podman unavailable; cgroup creation denied. |
| Failure 1 reproduction | FAIL / reproduced as incomplete | Exact test: `server/execution.clean.compiler-terminal.test.ts > sequential prompt execution > delivers three prompt values before the extended timeout`. It emitted `connected`, `compiling`, and `start_requested`, then did not complete within the bounded reproduction window. |
| Failure 1 isolated result | FAIL / NOT PASS | The exact test remained incomplete inside the disposable namespace and exceeded its wrapper wait. A separate real diagnostic in the same namespace captured `stdin_delivered` three times, stdout `ritik 25 1.75`, stderr prompts, and exit code `0`. |
| Failure 2 reproduction | FAIL / reproduced in prior broad run | Exact test: `server/execution/kernel.performance.test.ts > execution kernel measured performance > measures ten concurrent-session runs and verifies output isolation`. The prior broad run attributed the failure to PTY/process-capacity contention. |
| Failure 2 isolated result | PASS | Exact test passed inside the disposable namespace: `1 passed, 1 skipped`; measured `min 52.522378 ms`, `median 59.315504 ms`, `average 60.482786 ms`, `max 80.486475 ms`; suite duration `994 ms`. |
| Phase 1 focused suite | FAIL / NOT VERIFIED | The isolated run did not complete. Visible completed portions included clean compiler `5/5` and clean WebSocket terminal `2/2`; the run later stopped around OS cleanup/manual-stop execution. No suite-level PASS is claimed. |
| Phase 2 focused suite | PASS | `15 test files passed; 35 tests passed; duration 4.84 s`. |
| Desktop browser | PASS | Authenticated 1280×720 preview showed explorer, editor tabs, Monaco editor, Run/Validate/Report controls, diagnostics tabs, terminal, and Repair Center. Relevant data requests returned HTTP 200. |
| Mobile browser | PASS | Authenticated 390×844 preview retained editor, terminal, diagnostics tabs, keyboard-accessible controls, and horizontally scrollable compact toolbar behavior. |
| Full regression | NOT VERIFIED | The isolated one-worker run did not reach a Vitest summary. It logged `MANUAL_STOP_PIDS=1796,1797,1798 ABSENT=false` and then exceeded the bounded wait. The earlier broad baseline was `314/316`, but no new complete total is claimed for this restoration attempt. |
| TypeScript | PASS | `pnpm exec tsc --noEmit` completed without errors. |
| Production build | PASS | Vite frontend build and server bundle completed successfully. A chunk-size warning was emitted; it was non-fatal. |

## Environment evidence

The sandbox had no `docker` or `podman` binary. `unshare` was available and the user/PID namespace probe succeeded. The cgroup v2 mount was visible, but creating a disposable child cgroup returned `Permission denied`; therefore the restoration did not alter `pids.max`, memory limits, CPU limits, or production configuration.

The test-only runner used the following properties: one Vitest worker, real production test modules, real compiler/runtime execution, a disposable PID/user namespace, and an enforced timeout. The temporary runner and diagnostic scripts were stored under `/tmp`, outside the project, and were not added to the deployed application.

## Failure 1: sequential input

The exact Vitest test sends `ritik\n`, `25\n`, and `1.75\n` after the `ready` event, then checks whether one stdout message contains `ritik 25 1.75`. The real PTY protocol is a stream, so output may arrive in more than one message. The separate diagnostic captured these actual messages:

```text
stdin_delivered
stdin_delivered
stdin_delivered
stdout: ritik\r\n25\r\n1.75\r\n
stderr: Enter your name: Enter your age: Enter your height in meters:
stdout: ritik 25 1.75\r\n
exit: code=0, timed_out=false
```

This diagnostic proves that the isolated runtime path accepted all three inputs and produced the expected complete output. The exact test itself did not complete because its assertion/cleanup path is not stream-accumulation-safe: when the expected text is split across messages, the assertion can fail before `socket.close()` and `server.close()` execute, leaving the test worker waiting on open resources. The expected output was not changed, and the production terminal was not patched during this restoration.

## Failure 2: concurrent benchmark

The concurrent benchmark passed in the disposable environment with ten independent ten-session runs. Its measured evidence was:

| Metric | Value |
|---|---:|
| Runs | 10 |
| Sessions per run | 10 |
| Minimum | 52.522378 ms |
| Median | 59.315504 ms |
| Average | 60.482786 ms |
| Maximum | 80.486475 ms |

This establishes that the original concurrent failure was environmental under the broader test load rather than reproduced by the isolated one-worker benchmark.

## Real OS cleanup finding

The manual-stop diagnostic started a real Python program with a real `sleep 30` child. After the child PID was observed, it sent the real terminal `terminate` message. The PTY service emitted `terminated`, then `timeout`, then `exit` with code `-9`. At the process-table observation point, the PTY parent was gone but a descendant was visible as `[python3] <defunct>` in the isolated namespace.

This is a real descendant-reaping limitation, not a claim about a callback. The current PTY service waits on the direct process PID, but a descendant killed with its parent can remain as a zombie until a namespace/subreaper reaps it. The finding is retained as a production terminal/process-lifecycle defect requiring a separately approved fix; it was not modified in this restoration task.

## Final status

| Area | Status |
|---|---|
| Phase 2 workspace/editor implementation | **READY WITH LIMITATIONS** |
| Isolated concurrent PTY benchmark | **PASS** |
| Exact sequential-input test | **NOT PASS; real runtime diagnostic PASS** |
| OS descendant cleanup | **FAIL / real defect observed** |
| Complete regression | **NOT VERIFIED** |
| Phase 3 / debugger work | **NOT STARTED** |

The restoration stops here as required. No Monaco markers, debugger features, mocked execution, skipped assertions, timeout inflation, expected-result changes, or production resource-limit changes were introduced.
