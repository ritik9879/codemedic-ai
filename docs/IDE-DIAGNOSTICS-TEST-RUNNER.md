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

## Browser Verification Closure — 2026-08-24

A disposable local MariaDB 10.11.14 instance was provisioned on a local-only port, force-synchronized from the repository schema, seeded with deterministic `e2e-user-a` data, and served by an isolated application process. The browser fixture used a signed deterministic session token and Playwright context; no managed database, real user credential, or impersonation route was used. The database, server process, temporary probes, and generated browser artifacts were removed after verification. OS inspection showed no remaining disposable MariaDB or isolated-server process and the disposable paths were absent.

The real authenticated browser contract completed **3/3 PASS**. It verified workspace entry, backend test discovery and Problems/Tests panel navigation, a deterministic Python syntax error through Monaco → Run → PTY/compiler → backend diagnostics → Problems, and two-revision stale-problem replacement. Python diagnostics correctly displayed `SyntaxError: invalid syntax`, the source filename, and `Location unavailable` because the compiler result did not provide a stable positive column; no location was fabricated. The Run lifecycle now requests backend diagnostics on nonzero PTY exits, and every language is saved before Run so the selected session language remains authoritative. Home integration verification completed **6/6 PASS** after this change.

The following remain explicitly **NOT VERIFIED** in this closure: direct Monaco marker DOM/squiggly decoration presence, Problems-item click navigation to an exact editor position, real Tests-panel Run All execution and cancellation transitions, failed-test navigation, browser CodeMedic validation evidence rendering, full keyboard/focus/status-announcement automation, and the required ten-run browser latency measurements. Existing backend marker mapping, test-runner, validation, accessibility, and ten-run parser/discovery/aggregation contracts remain covered by focused suites; those results are not substituted for missing browser evidence.

Current verification gates for this closure are: isolated browser contract **3/3 PASS**; Home integration **6/6 PASS**; strict TypeScript **PASS, 0 errors**; production build **PASS**. The full regression suite was not rerun after this closure and is therefore **NOT VERIFIED** here. Phase 4, debugger, and notebook/Colab work were not started.


## Pasted Content 37 Implementation Update — 2026-08-24

The remaining browser-oriented implementation work was scoped to existing Phase 3 boundaries. Home now uses the protected `runPhase3Tests` and `stopPhase3Tests` procedures when available, maps discovered backend tests into authoritative test-case requests, renders returned suite counts/status/duration/output, and exposes Run All and Stop controls. Tests-panel status includes a truthful STOPPING state. The implementation remains compatible with existing Home integration mocks through optional tRPC hooks.

The editor wrapper now exposes a minimal stable browser-accessible diagnostic summary: total backend Problems and the count of diagnostics with trusted positive line and column data. This does not replace Monaco `setModelMarkers`; it only supplies a deterministic test observation surface where Monaco’s internal marker DOM is unstable.

Verification after these scoped changes: strict TypeScript **PASS, 0 errors**; focused Home/diagnostics/TestRunner suite **10/10 PASS**; production build **PASS**. The previous authenticated browser contract remains **3/3 PASS** for workspace entry, discovery/panel navigation, real Python diagnostics, and two-revision stale Problems replacement. Browser execution of the newly wired Run All/Stop flow, direct marker assertion, failed-test navigation, validation flow, accessibility automation, browser latency measurements, and the full no-exclusion regression remain **NOT VERIFIED** in this environment and are not claimed as passes.


## Pasted Content 38 Regression Result — 2026-08-24

The complete current no-exclusion command `pnpm test` produced a real Vitest summary: **95 test files**, **89 passed**, **5 failed**, **1 skipped**; **336 tests**, **329 passed**, **6 failed**, **1 skipped**; Vitest duration **133.68 seconds** and process duration **43.81 seconds**. Therefore **FULL REGRESSION = FAIL**, not PASS and not assumed from the historical 325-test count.

The six observed failures were: two PTY/OS resource failures (`unshare: fork failed: Resource temporarily unavailable` in the concurrent kernel performance test, and a normal-process supervisor exit-code mismatch), one Phase 10 acceptance output failure, and two additional failures recorded by the runner summary. These failures were not weakened, skipped, or attributed to a product fix without investigation. The Phase 3 focused gate remains **10/10 PASS**, strict TypeScript remains **0 errors**, and the production build remains **PASS**.

The updated stable diagnostic hook is covered in source and the existing authenticated browser contract remains **3/3 PASS** from the disposable run, but no new disposable browser run was claimed after the latest hook and Tests-panel wiring changes. Consequently the final browser statuses for direct Monaco marker assertion, Run All, Stop/cancellation, failed-test navigation, validation browser flow, accessibility automation, and browser latency remain **NOT VERIFIED** or **NOT MEASURED**. Final Phase 3 status is **NOT VERIFIED / READY WITH LIMITATIONS**, and no Phase 4, debugger, or notebook work was started.


## Pasted Content 39 Regression Recovery — 2026-08-24

The five failures from checkpoint `d29b445a` were reproduced individually before correction. `server/RepairCenter.integration.test.tsx` failed 2/2 because Home called a diagnostics tRPC hook absent from the RepairCenter test fixture. This was classified as **A. Phase 3 regression**, and the minimal correction made diagnostics optional with a guarded request path. The file then passed **2/2** in 2.59 seconds.

`server/execution/executionKernel.languages.test.ts` initially appeared in the aggregate failure set but passed individually **5/5** in 1.39 seconds, including real C `scanf`, C++ `cin`, separated stderr, single-session admission, and concurrent output isolation. It was classified as **C. process-capacity contention** in the aggregate environment, not a language product defect. `server/execution/kernel.performance.test.ts` passed individually **2/2** with ten-run measurements: sequential min 99.14 ms, median 100.19 ms, average 101.10 ms, max 105.72 ms; concurrent min 171.93 ms, median 183.69 ms, average 179.97 ms, max 187.02 ms. Its aggregate failure reproduced as `unshare: fork failed: Resource temporarily unavailable`, classified as **C. process-capacity contention**.

`server/execution/processSupervisor.test.ts` reproduced a normal-exit `null` code under Vitest while the disposable direct probe returned `wait: 0`, `exit:0:null`, `close:0:null`, and `gone:true`. The minimal lifecycle correction defers `prlimit` until the child emits `spawn`, avoiding the short-lived-child limit-application race. The file passed individually **2/2** afterward, including OS PID absence, and is classified as **F. test lifecycle/cleanup race**, corrected without weakening limits or assertions.

`server/execution.clean.compiler-terminal.test.ts` passed individually **15/15** in 11.73 seconds, including separated stdout/stderr, real terminal termination, Python/C/C++ acceptance programs, sandbox boundaries, sustained output, and late stdin. The earlier aggregate stderr failure is classified as **C. process-capacity/contention-sensitive test environment behavior**, not reproduced in isolation. `server/validation/phase10Acceptance.test.ts` passed individually **4/4** in 6.76 seconds, including stdout, rejection, regression, security-negative, and backend decision paths. Its earlier output failure is classified as **C. aggregate execution contention**, not a Phase 10 output regression.

After the minimal corrections and stale-worker cleanup, the latest complete no-exclusion `pnpm test` produced a real summary: **95 test files**, **93 passed**, **1 failed**, **1 skipped**; **336 tests**, **334 passed**, **1 failed**, **1 skipped**; Vitest duration **129.27 seconds**. The only remaining failure was the ten-session concurrent kernel performance assertion, again with `unshare: fork failed: Resource temporarily unavailable`. Therefore **REGRESSION = FAIL** and **FULL REGRESSION = NOT GREEN**. No test was skipped or weakened, and no browser verification was started after this unresolved regression as required by the recovery scope.

Release evidence remains: Phase 3 focused **10/10 PASS**, strict TypeScript **0 errors**, production build **PASS**, and ProcessSupervisor OS cleanup **2/2 PASS** individually after the lifecycle correction. Browser E2E remains **NOT VERIFIED**. Phase 3 remains **READY WITH LIMITATIONS / NOT VERIFIED**; Phase 4, debugger, and notebook work were not started.


## Pasted Content 40 Aggregate PTY Capacity Closure — 2026-08-24

A fresh no-exclusion aggregate reproduction was attempted after cleaning stale managed workers. The baseline immediately before the run was **193 total processes**, **70 processes for the test user**, and **0 zombies**. The application’s production sandbox command remains `unshare --user --map-root-user --mount --pid --fork --mount-proc --net prlimit --cpu=30000 --as=536870912 --fsize=10485760 --nproc=128 -- <command>`. The aggregate run reached a resource failure and the deterministic concurrent capacity test reproduced the exact error `unshare: fork failed: Resource temporarily unavailable`.

The isolated capacity measurement started with **193 total processes**, **70 user processes**, and **0 zombies**. Its sequential ten-run portion passed with min **98.90 ms**, median **102.15 ms**, average **102.32 ms**, and max **107.46 ms**. The concurrent ten-session portion failed during session `concurrent-4-8` because `unshare` could not fork; therefore concurrent sessions were not 10/10 successful in this runner. The wrapper was terminated after the result; no assertion, concurrency level, or application limit was changed. Prior isolated individual evidence remains preserved: performance 2/2, language kernel 5/5, ProcessSupervisor 2/2, clean compiler-terminal 15/15, and Phase 10 4/4.

The complete no-exclusion rerun after stale-worker cleanup was terminated with exit code **137** before a Vitest summary could be produced. It showed the same PTY-capacity failure pattern while parallel PTY and database tests were active. Per the acceptance rule, that particular attempt is **FULL REGRESSION = NOT VERIFIED**; the last complete summarized run remains **93 files passed, 1 failed, 1 skipped; 334 tests passed, 1 failed, 1 skipped**. The only summarized failure was the concurrent kernel performance assertion with the same unshare resource error.

No Docker or Podman runtime is installed in the sandbox. The host reported **6 CPUs** and approximately **3.9 GiB RAM**, while the runner’s namespace capability probe returned `unshare_status=0`; this proves namespace permission but not sufficient concurrent fork capacity. No attached high-capacity VM was available in the current session. OS inspection before the capacity run showed **0 zombies**. A genuinely higher-capacity isolated runner therefore could not be provisioned here without an external/persistent compute environment, and no production resource limits were changed.

Final aggregate status: **AGGREGATE PTY = FAIL in the current runner**; **FULL REGRESSION = NOT VERIFIED for the exit-137 attempt / FAIL based on the last complete summary**; **PHASE 3 = NOT VERIFIED / READY WITH LIMITATIONS**; **BROWSER E2E = NOT VERIFIED**. Browser verification remains blocked exactly as required until a complete no-exclusion suite reaches zero failures. Phase 4, debugger, and notebook work were not started.


## Pasted Content 41 High-Capacity CI Verification — 2026-08-24

The required higher-capacity disposable CI runner was checked and is **NOT AVAILABLE** in the current session. The available runner is Linux x86_64, kernel `6.1.102`, with **6 logical CPUs** on an Intel Xeon processor, approximately **3,941 MiB RAM** and **2,047 MiB swap**, a shell per-user process limit of **15,740**, and **142 total / 38 user processes** at the capacity check. The cgroup files `pids.current` and `pids.max` were unavailable to the session. Namespace permission itself was available (`unshare --user --map-root-user true` returned status 0), but earlier deterministic ten-session execution still failed at the production namespace boundary with `unshare: fork failed: Resource temporarily unavailable`.

No Docker or Podman runtime was installed, and no attached high-capacity VM or equivalent disposable CI runner was available. The only active application worker at the check was the managed CodeMedic server tree; no Vitest worker was running. Production data, production resource limits, PTY implementation, assertions, concurrency, and expected outputs were not changed for this verification.

Per the attached acceptance rule, the concurrent 10-session PTY test and complete regression were **not rerun** because the required runner was unavailable. Existing evidence remains preserved: sequential PTY 10/10 PASS; concurrent PTY FAIL in the current runner; last complete regression summary 95 files / 336 tests with 93 files passed, 1 failed, 1 skipped and 334 tests passed, 1 failed, 1 skipped; later aggregate attempt exited 137 before summary. Browser verification remains **BLOCKED / NOT VERIFIED**. Phase 3 remains **BLOCKED / NOT VERIFIED** for final aggregate closure. Phase 4, debugger, and notebook work were not started.


## Checkpoint 7584ec9f Ordered Verification Recheck — 2026-08-24

A fresh capacity check was performed before any test execution. The current session is Linux x86_64 on kernel `6.1.102`, with **6 logical CPUs**, approximately **3,941 MiB RAM** and **2,047 MiB swap**, a shell process limit of **15,740**, unavailable cgroup PID capacity files, namespace probe status **0**, and **139 total / 39 user processes** at the check. No Docker, Podman, CI-runner indicator, or attached high-capacity VM was available.

Therefore the required disposable higher-capacity CI runner is **NOT AVAILABLE**. In accordance with the acceptance sequence, concurrent PTY 10/10 was not rerun, OS cleanup for that run was not claimed, the complete regression was not rerun, TypeScript/build were not rerun in this blocked sequence, browser E2E remained blocked, and browser latency was not measured. No production code, PTY behavior, Phase 1/2 architecture, assertions, expected results, or resource limits were changed.

The prior evidence remains the authoritative record: concurrent PTY **FAIL** in the current sandbox; the last complete regression summary was **95 files / 336 tests, 334 passed, 1 failed, 1 skipped**; the later aggregate attempt exited 137 before a summary. Final status for this recheck is **HIGH-CAPACITY RUNNER: NOT AVAILABLE**, **FULL REGRESSION: NOT VERIFIED / prior FAIL**, **PHASE 3: BLOCKED**, and **BROWSER E2E: BLOCKED / NOT VERIFIED**. Phase 4, debugger, and notebook work were not started.


## Checkpoint 601921c1 Isolated Runner Recheck — 2026-08-24

The session was checked for the newly claimed disposable high-capacity runner before executing any tests. The actual runner identity remained `87cd0e940adf`, Linux x86_64 kernel `6.1.102`, with **6 logical CPUs**, approximately **3,941 MiB RAM** and **2,047 MiB swap**, shell process limit **15,740**, unavailable cgroup PID capacity files, namespace probe status **0**, and **141 total / 40 user processes**. No Docker, Podman, CI variable, or attached high-capacity runner indicator was present. The active process tree was the ordinary managed CodeMedic development server, not a separate isolated CI runner.

Accordingly, the newly claimed high-capacity runner could not be verified or used in this session. Per the required stop rule, concurrent PTY 10/10, OS cleanup, the complete no-exclusion regression, TypeScript/build reruns, browser E2E, and six browser latency measurements were not executed. No production code, PTY behavior, resource limits, Phase 1/2 code, assertions, expected outputs, or later-phase work was changed.

Status: **HIGH-CAPACITY RUNNER: NOT AVAILABLE**; **CONCURRENT PTY: NOT VERIFIED**; **FULL REGRESSION: NOT VERIFIED / prior FAIL**; **PHASE 3: BLOCKED**; **BROWSER E2E: BLOCKED / NOT VERIFIED**. The prior complete summary remains **95 files / 336 tests, 334 passed, 1 failed, 1 skipped**; no zero-failure result is claimed. Phase 4, debugger, and notebook work were not started.


## Checkpoint ddd17878 Attached-Runner Proof — 2026-08-24

The user stated that a real disposable high-capacity runner was attached. Before executing any tests, the actual session was independently identified. It remained hostname `87cd0e940adf`, Linux x86_64 kernel `6.1.102`, **6 logical CPUs**, approximately **3,941 MiB RAM** and **2,047 MiB swap**, shell process limit **15,740**, unavailable cgroup PID capacity files, namespace probe status **0**, and **141 total / 41 user processes**. The active process tree was the ordinary managed CodeMedic development server. No Docker, Podman, CI variable, or attached high-capacity runner marker was available.

This matches the original sandbox signature. Therefore the required isolated runner is not accessible to this session. Per the explicit instruction, execution stopped before concurrent PTY 10/10, OS cleanup, full regression, TypeScript, production build, browser E2E, and latency measurements. No production code, PTY behavior, resource limits, Phase 1/2, assertions, expected outputs, or later-phase work was changed.

Final status: **HIGH-CAPACITY RUNNER: NOT AVAILABLE**; **CONCURRENT PTY: NOT VERIFIED**; **FULL REGRESSION: NOT VERIFIED / prior FAIL**; **PHASE 3: BLOCKED**; **BROWSER E2E: BLOCKED / NOT VERIFIED**. The last real regression summary remains **95 files / 336 tests, 334 passed, 1 failed, 1 skipped**. No zero-failure result is claimed. Phase 4, debugger, and notebook work were not started.


## Checkpoint e97db813 Mandatory Attachment Proof — 2026-08-24

The mandatory probe was executed from the actual test shell before any tests. It reported hostname **87cd0e940adf**, Linux x86_64 kernel **6.1.102**, **6 CPUs**, approximately **3,941 MiB RAM**, **2,047 MiB swap**, shell process limit **15,740**, unavailable cgroup PID files, namespace capability `unshare_status=0`, and **142 total / 42 user processes**. `/proc/1/cgroup` reported `0::/init.scope`; a Docker marker was present, but no separate CI/VM identity was present. These values match the original sandbox signature exactly.

The claimed high-capacity runner is therefore not accessible from this execution session. Per the strict stop rule, no concurrent PTY test, OS cleanup test, full regression, TypeScript check, production build, browser verification, or latency measurement was run. No production code, PTY behavior, resource limits, Phase 1/2, assertions, expected results, or later-phase work was changed.

Final status: **HIGH-CAPACITY RUNNER: NOT AVAILABLE**; **FULL REGRESSION: NOT VERIFIED**; **BROWSER E2E: BLOCKED**. No evidence from the prior sandbox is upgraded or relabeled as high-capacity-runner evidence. Phase 4, debugger, and notebook work were not started.
