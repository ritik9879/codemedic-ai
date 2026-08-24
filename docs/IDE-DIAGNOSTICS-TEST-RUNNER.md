# CodeMedic AI Phase 3 Diagnostics and Test Runner

## Scope

This increment adds a typed diagnostics boundary and a reusable TestRunner adapter on top of the frozen Phase 1 compiler/runtime and Phase 2 workspace/editor. PTY behavior, compiler launch plans, repair scoring, validation scoring, security scoring, persistence schemas, and debugger/notebook work are outside this increment.

## Diagnostics contract

`server/diagnostics.ts` defines typed diagnostics with severity, source, code, path, line, column, related information, revision, and session identity. Python traceback locations and Clang-style C/C++ locations are parsed only when the source location is present. When a location cannot be trusted, the diagnostic uses `line: -1`, `column: -1`, and `filePath: null`; the UI does not invent a marker location.

`DiagnosticStore` replaces batches by workspace/file key and exposes revision-aware reads and explicit clearing. This prevents stale diagnostics from a prior revision from remaining visible in the current editor state.

The protected `workspace.diagnostics` procedure reuses the existing `compileProject` boundary for C/C++ and the existing `runProgram` boundary for Python runtime diagnostics. It validates the session owner before executing and accepts only the existing safe file-list input contract.

## TestRunner contract

`server/testRunner.ts` defines deterministic discovery status, typed test-case state, suite status, summaries, output, duration, and cancellation state. Discovery rejects unsafe paths, supports the existing language matrix, sorts results deterministically, and returns `UNSUPPORTED` or `NO_TESTS` rather than misclassifying unavailable analysis as failure.

The protected `workspace.discoverTests`, `workspace.runPhase3Tests`, and `workspace.stopPhase3Tests` procedures reuse existing backend test execution and suite aggregation. The browser receives backend-produced counts and statuses; it does not calculate validation scores or final decisions.

## Editor and panel behavior

The existing Monaco instance now receives a `codemedic` marker owner. Marker replacement clears stale markers when the current problem set or active path changes. Problems are grouped by file, filterable by severity, keyboard accessible, and navigable through the existing source-location handler. Unknown locations are displayed as `Location unavailable` and do not create a fabricated editor marker.

The existing Tests panel displays discovered tests, backend suite counts, status filters, individual result rows, output, and truthful empty states. The existing generated-test view remains available when no discovery result is present.

## Security and authority

All new procedures are protected tRPC procedures. Session ownership is checked for diagnostics. Files use the existing safe file-list schema and path validation. No arbitrary shell command, client-side score, client-side decision, production credential, or production database bypass was added.

## Evidence

The Phase 3 contract tests passed: diagnostics 4/4, TestRunner 4/4, Monaco marker mapping 2/2, and the combined frozen UI compatibility set 17/17. Strict TypeScript passed with zero errors. The production build passed. Desktop and 390px mobile browser renders passed, with successful authenticated `workspace.discoverTests` requests observed.

An isolated Playwright contract was added at `e2e/phase3.spec.ts`. It exercises authenticated browser navigation to the Problems and Tests regions and calls the real `workspace.discoverTests` procedure through the browser request context. The historical 4173 attempt was **1 skipped** because no disposable E2E server was provisioned. A second attempt against the active local server executed the real browser, but **failed before panel assertions**: the session cookie was not accepted by that server, the landing page remained unauthenticated, and the `Problems` control was not rendered. No browser PASS is claimed; this is an environment/authentication setup limitation, not evidence of a product behavior pass.

A disposable ten-run benchmark measured the implemented pure Phase 3 helpers. Results are milliseconds per invocation, collected outside production code:

| Measurement | Minimum | Median | Average | Maximum | Runs |
|---|---:|---:|---:|---:|---:|
| Python/compiler diagnostic parsing | 0.014 | 0.098 | 0.113 | 0.420 | 10 |
| Python test discovery | 0.014 | 0.028 | 1.220 | 11.588 | 10 |
| Suite-to-Phase-3 aggregation | 0.010 | 0.026 | 0.056 | 0.331 | 10 |

These measurements cover deterministic backend parsing, discovery, and aggregation only. They are not WebSocket, PTY, Monaco paint, or end-to-end terminal latency measurements. The temporary benchmark remained outside the repository and was not added to production code.

## Limitations

The current Home workflow still derives its Problems list from the existing terminal-output parser for the terminal error path; the new protected diagnostics procedure is available but not yet used as the sole source for every run lifecycle. Test cancellation records a backend cancellation state, while already-running legacy runtime execution remains governed by the frozen execution kernel. The Phase 3 browser contract is present, but browser execution is not a release PASS: the historical disposable-server attempt skipped, and the local-server attempt remained on the unauthenticated landing page after cookie injection. A separately provisioned E2E environment with a valid test session is required before claiming browser interaction coverage. Debugger and notebook mode remain out of scope. No claim is made for Monaco marker paint latency or WebSocket terminal latency from the helper benchmark.
