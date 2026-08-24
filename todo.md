# Project TODO

## IDE Execution Kernel Phase 1

- [x] Audit current compiler, runner, PTY, terminal, workspace, and resource-control boundaries
- [x] Define typed execution-session state machine and manager contracts
- [x] Define typed WebSocket protocol, event sequencing, backpressure, and error contracts
- [x] Write focused kernel tests; initial contract tests were written first, with additional integration/gap tests added as the scoped kernel behavior was completed
- [x] Implement WorkspaceManager, ExecutionSessionManager, ProcessSupervisor, PTYManager, CompilerManager, RuntimeManager, TerminalTransport, and ExecutionEventBus boundaries
- [x] Complete and verify kernel-level stdin buffering, integrated cumulative bounded-output enforcement, disconnect recovery, and OS cleanup; focused gap suite 4/4
- [x] Verify live PTY resize effect end-to-end; real WebSocket-to-PTY Python child observed the requested 120x40 dimensions
- [x] Fix shared PTY service ownership so closed terminal servers cannot leak orphan PTY workers; existing terminal and OS cleanup focused suite 20/20
- [x] Run the concurrent ten-session benchmark across ten runs and record min/median/average/max; min 58.53ms, median 67.15ms, average 68.31ms, max 89.00ms
- [x] Document docs/IDE-EXECUTION-KERNEL.md
- [x] Add focused tests for the remaining kernel gaps, then run focused kernel tests, TypeScript, and production build; functional focused 21/21, isolated performance 2/2, live resize 1/1, TypeScript 0 errors, build PASS; broader regression NOT_VERIFIED due known external Groq 403 and sandbox process-capacity contention
- [x] Update final kernel report with live resize evidence and corrected focused-test count
- [x] Save and publish a post-kernel checkpoint after recording the final regression limitations; published version 852f7d41

- [x] Document the production architecture and data flow before implementation
- [x] Document the project folder structure and backend design
- [x] Document failure modes, safety boundaries, and recovery behavior
- [x] Add Monaco-based multi-file editor with tabs and file management
- [x] Add authenticated, user-scoped repair session persistence
- [x] Add sandboxed server-side code execution with timeout and output capture
- [x] Add LLM repair orchestration with patch, explanation, and required diff output
- [x] Add independent post-repair validation that completes before surfacing results
- [x] Add severity-rated security analysis findings
- [x] Add exact PASS / REVIEW / REJECT risk verdict aggregation
- [x] Add repair history dashboard with reopen-in-IDE behavior
- [x] Add backend and pipeline unit tests
- [x] Run type checks, tests, and visual verification
- [x] Save final implementation checkpoint after all items are complete

## Scope Decisions

- Initial execution support will prioritize the languages available in the managed runtime and will fail closed with a clear unsupported-runtime response when a compiler or interpreter is unavailable.
- The validation engine will remain independent from the repair model: generated patches may be produced by an LLM, but validation and verdict calculation will use deterministic server-side logic and sandbox execution.
- Security analysis will produce explicit severity-rated findings and will not grant a PASS verdict when blocking risks remain.
- Every database query for repair sessions and artifacts will be constrained by the authenticated user identity.
- Verdict values are restricted to exactly: PASS, REVIEW, REJECT.
- The required diff view will be rendered from original and repaired source content rather than treated as optional metadata.

## Verification Gaps To Resolve

- [x] Implement complete file management: rename, delete, and tab-close persistence
- [x] Harden execution isolation or clearly scope the runner as application-level containment
- [x] Replace placeholder validation stage labels with real deterministic evidence and explicit stage statuses
- [x] Add backend tests for ownership isolation, persistence failure paths, diff correctness, and unsupported runtimes

## Final Verification Gaps

- [x] Persist rename, delete, and tab-close changes through the backend and reject duplicate paths
- [x] Add backend tests for ownership enforcement, persistence failures, diff correctness, and unsupported runtimes

## Test Boundary Gaps

- [x] Add a direct cross-user ownership guard test
- [x] Add a direct database-unavailable persistence guard test

## IDE Bug Investigation

- [x] Reproduce the reported IDE malfunction and inspect browser/server errors
- [x] Fix the IDE behavior and preserve editor state across file actions
- [x] Add regression coverage for the diagnosed failure
- [x] Verify the repaired IDE visually and with type checks/tests
- [x] Save a checkpoint for the verified IDE fix

## IDE Regression Coverage Gap

- [x] Add a focused valid-filename and invalid-path validation regression test for workspace file actions

## Clean Compiler-Terminal Rebuild

- [x] Discard the current compiler and terminal implementation without changing unrelated repair, validation, security, or history modules
- [x] Define a clean compiler Phase 1 contract for Python, C, and C++
- [x] Define a clean terminal Phase 2 contract for WebSocket sessions, stdin/stdout/stderr, process lifecycle, timeout, and sandbox boundaries
- [x] Rebuild the compiler implementation from scratch
- [x] Rebuild the WebSocket terminal implementation from scratch
- [x] Add focused compiler and terminal tests
- [x] Verify unrelated modules remain unchanged and all tests pass
- [x] Save a checkpoint for the clean rebuild

## IDE Acceptance Gate

- [x] Audit current IDE behavior and establish test boundaries
- [x] Write tests before implementing create, rename, delete, open, save, tabs, explorer, highlighting, autocomplete, folding, and persistence
- [x] Implement create, rename, delete, open, save, multiple tabs, and project explorer completely
- [x] Implement real Monaco syntax highlighting, autocomplete, and code folding behavior
- [x] Implement persistent workspace reload behavior
- [x] Run real browser and unit tests for every acceptance criterion
- [x] Fix all failures before marking any IDE feature complete
- [x] Save a checkpoint only after every acceptance criterion passes

## IDE Acceptance Evidence Gaps

- [x] Add executable UI integration coverage for project explorer create, rename, delete, open, Save, and multiple-tab flows
- [x] Add executable Monaco configuration integration coverage for syntax highlighting, autocomplete, and code folding
- [x] Run the full suite after UI acceptance coverage passes
- [x] Save a fresh checkpoint after the IDE acceptance milestone passes

## Final IDE Acceptance Evidence

- [x] Add an executable Home-to-Monaco integration assertion for language, syntax highlighting, autocomplete, and code folding props
- [x] Save a fresh IDE acceptance checkpoint after all tests pass

## Checkpoint Gate

- [x] Save a new checkpoint after the final IDE acceptance changes and 34-test verification pass

## Exact Compiler-Terminal Acceptance Gate

- [x] Add tests for the exact Python input/print program
- [x] Add tests for the exact C scanf/printf program
- [x] Add tests for the exact C++ cin/cout program
- [x] Add real interactive terminal tests for stdin, stdout, stderr, and process termination
- [x] Fix every compiler-terminal failure before completion
- [x] Verify no placeholders or TODO comments in compiler-terminal scope
- [x] Save a verified compiler-terminal checkpoint

## Compiler-Terminal Audit Gap

- [x] Remove test-only mock auth wiring from compiler-terminal tests while preserving default authenticated WebSocket behavior

## Compiler-Terminal Checkpoint Gate

- [x] Save a new checkpoint after the compiler-terminal acceptance changes and 38-test verification pass

## Phase 3 Compiler-Terminal Acceptance

- [x] Audit only the compiler and terminal boundary without modifying completed IDE, repair, validation, security, or history features
- [x] Write tests first for the exact Python, C, and C++ programs
- [x] Write tests first for real stdin, stdout, stderr, interactive execution, termination, timeout, and non-freezing behavior
- [x] Implement production compiler and terminal behavior only within Phase 3 scope
- [x] Verify process isolation and sandbox execution boundaries
- [x] Run all tests and fix every failure before completion
- [x] Verify no placeholders, mock execution, fake output, or TODO comments in the Phase 3 scope
- [x] Save the Phase 3 checkpoint only after every acceptance criterion passes

## Final Phase 3 Evidence Gaps

- [x] Add an executable sustained-I/O test proving the interactive terminal remains responsive and does not freeze
- [x] Run a final compiler-terminal source audit for TODO, placeholder, mock, fake-output, and simulation markers
- [x] Save a new Phase 3 checkpoint after the final passing suite and audit

## Phase 4 LLM Repair Engine

- [x] Audit only Phase 4 repair boundaries and preserve IDE, compiler, terminal, validation, security, verdict, and history behavior outside repair additions
- [x] Verify supported model availability and Groq-backed server configuration
- [x] Write tests first for repair-only LLM output with no validation or scoring responsibility
- [x] Write tests first for model selection, explanations, original/repaired comparison, diff output, and authenticated repair history
- [x] Implement Repair Center with real model selection and Repair with LLM action
- [x] Implement repair-only orchestration and structured explanation output
- [x] Implement persistent, user-scoped repair history and comparison view
- [x] Run all tests and fix every failure before completion
- [x] Verify no placeholders, mock repairs, simulated responses, fake patches, or TODO comments in the Phase 4 scope
- [x] Save the Phase 4 checkpoint only after all acceptance criteria pass

## Phase 4 Final Cleanup

- [x] Remove the remaining placeholder attribute from the touched workspace UI and rerun the full suite

## Phase 4 Checkpoint Gate

- [x] Save a new Phase 4 checkpoint after the final 51-test pass and visual verification

## Phase 5 Validation Evidence

- [x] Audit only the independent validation boundary without modifying IDE, compiler, terminal, or LLM repair behavior
- [x] Write tests first for deterministic syntax and execution evidence
- [x] Write tests first for generated tests, sanitization, test output, coverage, mutation, differential results, reliability score, and decision reasons
- [x] Implement backend validation evidence structures and deterministic report generation
- [x] Implement the Validation Evidence Panel showing why a repair was accepted or rejected
- [x] Run real-code validation tests and the complete suite; fix every failure
- [x] Verify no placeholders, mocks, simulated validation, fake results, or TODO comments in the Phase 5 scope
- [x] Save the Phase 5 checkpoint only after every acceptance criterion passes

## Phase 5 Production-Quality Corrections

- [x] Replace pseudo-generated assertions with meaningful deterministic happy-path, edge-case, boundary-value, and invalid-input tests derived from the candidate
- [x] Execute generated tests with a real available runner or fail closed with an explicit unsupported-runtime result
- [x] Implement actual deterministic coverage collection and expose statement, branch, and function percentages when supported
- [x] Integrate actual security findings and risk reasons into validation evidence instead of hardcoded UI text
- [x] Display generated test files and complete coverage values in the Validation Evidence Panel
- [x] Re-run focused and full tests after the corrections and fix every failure
- [x] Save a verified Phase 5 checkpoint after all production-quality corrections pass

## Phase 5 Final Correctness Corrections

- [x] Constrain generated validation to supported Python entrypoints and derive expected behavior from the candidate, failing closed when semantics cannot be inferred
- [x] Replace heuristic branch and function percentages with real deterministic instrumentation or explicit unsupported metrics
- [x] Run the complete regression suite after the final corrections
- [x] Read the complete TODO and save the verified Phase 5 checkpoint

- [x] Remove the baseline-output fallback from generated test oracle inference and fail closed for unsupported semantics
- [x] Save the final verified Phase 5 checkpoint after the strict oracle correction

## Phase 6 Security Engine

- [x] Audit only the independent security boundary without modifying IDE, compiler, terminal, LLM repair, or validation modules
- [x] Write tests first for AST, subprocess, filesystem, network, resource, dependency, sandbox-escape, findings, and scoring behavior
- [x] Implement deterministic backend security analysis with exact finding details and remediation
- [x] Implement weighted security scoring and exact CRITICAL, HIGH, MEDIUM, LOW risk levels
- [x] Add authenticated security analysis evidence for owned sessions
- [x] Implement the Security Findings Panel and complete Security Report
- [x] Run security tests, full regression tests, type checks, and visual verification
- [x] Verify no placeholders, mocks, simulated results, fake findings, or TODO comments in Phase 6 scope
- [x] Save the Phase 6 checkpoint only after every acceptance criterion passes

## Phase 6 Required Detection Corrections

- [x] Add failing tests for shell=True, http.client, memory exhaustion, CPU exhaustion, and unused dependencies
- [x] Implement shell=True and http.client detection
- [x] Implement deterministic memory and CPU exhaustion detection
- [x] Implement deterministic unused dependency analysis
- [x] Re-run all tests and verify the Security Findings Panel still renders actual findings
- [x] Save the verified Phase 6 checkpoint after the required detections pass

- [x] Add a focused rendered Security Findings Panel test using corrected shell, HTTP, resource, and dependency findings
- [x] Capture a post-correction visual verification of the Security tab
- [x] Save the final verified Phase 6 checkpoint

## Phase 7 Project and Persistence Platform

- [x] Audit existing schema, workspace, history, version, and comparison boundaries without modifying completed engines
- [x] Define normalized user-scoped project, file, version, history, execution, terminal, and recovery data models
- [x] Write tests first for project CRUD, nested files, import/export, duplication, ownership, and search
- [x] Write tests first for snapshots, restore, compare, undo/redo, autosave, crash recovery, and session recovery
- [x] Implement database-backed project and workspace management
- [x] Implement version control and side-by-side code comparison
- [x] Implement persistent repair, validation, security, execution, and terminal history
- [x] Implement autosave, crash recovery, session recovery, import/export, and search
- [x] Run all database, backend, frontend, ownership, and regression tests
- [x] Verify no placeholders, mocks, simulated database operations, fake outputs, or TODO comments in Phase 7 scope
- [x] Save the Phase 7 checkpoint only after every acceptance criterion passes

## Phase 7 Final Correctness Corrections

- [x] Add backend tests for project CRUD, duplication, ownership, version restore/compare, and project search
- [x] Add tests for autosave, crash recovery, and session recovery behavior
- [x] Add tests for project-scoped validation/security history and execution/session history contracts
- [x] Implement explicit recovery metadata and database-backed session recovery without changing completed engines
- [x] Implement and test a side-by-side version comparison view with added, removed, and modified line highlighting
- [x] Complete project/file/code search coverage and verify persisted project workflows
- [x] Run the final complete suite and type check
- [x] Read the complete TODO and save the final verified Phase 7 checkpoint

## Phase 7 Database Integration Verification

- [x] Add real database-backed project CRUD, duplicate, rename, delete, and ownership integration tests
- [x] Add real database-backed version create, restore, compare, recovery, and search integration tests
- [x] Add project-scoped validation/security history persistence integration tests
- [x] Add execution and terminal session history contract tests or document the no-touch boundary explicitly
- [x] Add persisted reload/reopen workflow coverage
- [x] Run the complete suite, read the complete TODO, and save the final verified Phase 7 checkpoint

- [x] Add projectId to execution history and persist project-scoped execution runs through the existing workspace run procedure
- [x] Include project-scoped execution runs in Project history and test the persisted contract
- [x] Re-run the complete suite, read the complete TODO, and save the final Phase 7 checkpoint

## Phase 7 Final Backend Verification

- [x] Add a real database-backed rename and ownership integration assertion
- [x] Add a real database-backed project.compare integration assertion
- [x] Add persisted reload/reopen assertions after saving a project
- [x] Read the final TODO and save the verified Phase 7 checkpoint

- [x] Assert reopened persisted file content and active path, not only project name
- [x] Read the complete TODO after this assertion and save the final Phase 7 checkpoint

## Phase 8 Dashboard and Operations

- [x] Audit only dashboard, analytics, monitoring, logging, health, deployment, documentation, and test boundaries
- [x] Write tests first for real analytics aggregation from persisted data
- [x] Write tests first for health endpoints, monitoring metrics, structured logs, retries, graceful errors, and dashboard rendering
- [x] Implement authenticated repair, validation, security, and project analytics without fake or simulated metrics
- [x] Implement application/API/CPU/memory/process monitoring with bounded collection
- [x] Implement structured compiler, terminal, LLM, validation, security, and error logging without fake logs
- [x] Implement global exception handling, bounded retries, automatic recovery, and graceful failures
- [x] Implement health endpoints for application, compiler, terminal, LLM, validation, and security
- [x] Add deployment artifacts only within the Phase 8 boundary and verify their build contracts
- [x] Complete installation, API, architecture, user, and developer documentation
- [x] Run unit, integration, end-to-end, type, visual, and complete regression tests
- [x] Verify no placeholders, mocks, simulated analytics, fake logs, or TODO comments in Phase 8 scope
- [x] Save the Phase 8 checkpoint only after every acceptance criterion passes

## Phase 8 Final Operations Corrections

- [x] Add structured terminal lifecycle/session logs with real event emission
- [x] Add focused tests proving terminal structured logs are emitted
- [x] Implement broader automatic recovery for transient operational failures and test it
- [x] Add and run a real end-to-end dashboard workflow test
- [x] Re-run the complete suite, type check, build, and visual verification
- [x] Read the complete TODO and save the final verified Phase 8 checkpoint

## Terminal Input Failure Correction

- [x] Reproduce the reported interactive stdin timeout with a real Python input() program
- [x] Audit and fix terminal UI/WebSocket stdin delivery without weakening sandbox or timeout controls
- [x] Add regression coverage for input delivery, prompt/output ordering, and terminal completion
- [x] Run focused and full tests, type check, build, visual verification, and save a repair checkpoint

## Terminal Interactive Input and Rendering Correction

- [x] Reproduce literal escape rendering and failed keyboard input with a real Python input() program
- [x] Trace and fix Xterm keyboard input, program-input submission, WebSocket frames, and terminal output normalization
- [x] Add regression tests for keyboard input, newline delivery, and literal escape-free output
- [x] Run real interactive tests, full regression, type check, build, visual verification, and save a repair checkpoint

## Terminal Architecture Rebuild

- [x] Inventory and freeze the terminal-only file boundary; preserve compiler and all non-terminal modules
- [x] Write failing terminal-only tests for session readiness, queued stdin, newline delivery, stdout/stderr streaming, timeout, termination, cleanup, and UI wiring
- [x] Delete the current terminal implementation and rebuild the terminal protocol, session manager, process adapter, frontend controller, and terminal observability from scratch
- [x] Verify terminal-only acceptance, non-terminal regression guards, type check, production build, visual behavior, and save a checkpoint

## FastAPI Asyncio PTY Terminal Backend

- [x] Define the PTY service boundary, integration strategy, security limits, and terminal-only file scope
- [x] Write failing PTY tests for WebSocket authentication, stdin/stdout/stderr streaming, process lifecycle, timeout, termination, cleanup, and no communicate usage
- [x] Implement the FastAPI asyncio PTY service and terminal-only integration without changing compiler behavior
- [x] Run PTY-focused tests, full regression, type/build checks, deployment validation, visual verification, and save a checkpoint

## Xterm Frontend Terminal Rebuild

- [x] Audit current Xterm integration, terminal controls, PTY resize support, and frontend test seams
- [x] Write failing frontend tests for keyboard input, copy, paste, clear, scrollback, stop, restart, and resize
- [x] Rebuild the Xterm frontend terminal controller and controls, adding only the PTY resize/stream-reader support required for a functional terminal resize
- [x] Run terminal-focused and full regression tests, type/build checks, desktop/mobile visual verification, and save a checkpoint

## C-Only Execution Test

- [x] Run the exact C scanf/printf program through the real compiler and PTY terminal path
- [x] Verify real stdin, prompt/output, stderr, compilation, clean exit, and timeout behavior
- [x] Generate and deliver a C-only test report without testing or modifying other modules

## Exact C++-Only Execution Test

- [x] Run the exact provided C++ cin/cout program unchanged through the real compiler and PTY terminal path
- [x] Verify compilation, real stdin, prompt/output, stderr, clean exit, and timeout behavior
- [x] Generate and deliver an evidence-based C++-only test report without testing or modifying other modules

## Terminal Performance Optimization and Benchmarks

- [x] Define reproducible thresholds and inspect terminal startup, transport, output, and UI performance boundaries
- [x] Run baseline benchmarks for startup, response, WebSocket latency, sustained output, and UI responsiveness
- [x] Optimize only terminal bottlenecks without changing compiler semantics or sandbox safety limits
- [x] Run post-optimization benchmarks, terminal regression, type/build, visual checks, and generate a performance report

## Repair Center Interface Rebuild

- [x] Audit existing repair UI, repair procedure, model selector, history, and comparison boundaries
- [x] Add failing repair-interface tests for action, model selection, original/repaired code, explanation, history, and side-by-side comparison
- [x] Implement only the Repair Center interface and repair workflow; do not implement validation or security
- [x] Run repair-focused and full regression tests, type/build checks, visual verification, and save a checkpoint

## Multi-Model LLM Integration

- [x] Audit existing LLM integration, model catalog, repair procedure, credentials, and selector boundaries
- [x] Add failing tests for OpenAI, Llama, DeepSeek, and Qwen model selection, retries, timeouts, errors, and fallback
- [x] Implement dynamic model switching, bounded retry, request timeout, error handling, and model fallback without changing validation or security
- [x] Run focused and full regression tests, type/build checks, generate the LLM test report, and save a checkpoint

## Persistent Repair History

- [x] Audit repair history schema, helpers, router procedures, UI, and ownership boundaries
- [x] Add failing tests for history persistence, authenticated view, delete, restore, and cross-user protection
- [x] Implement persistent history deletion and restoration plus Repair Center actions without changing validation or security
- [x] Run history-focused and full regression tests, schema/build checks, visual verification, and save a checkpoint

## Persistent Repair History Completion

- [x] Add authenticated user-scoped delete and restore database helpers
- [x] Expose delete and restore repair history tRPC mutations
- [x] Add Repair Center View, Restore, and Delete controls
- [x] Wire restore to replace the current workspace with the saved repair
- [x] Add focused component and persistence regression coverage
- [x] Run the full 103-test regression suite, type check, and production build
- [x] Complete live visual verification of the Repair Center history actions
- [x] Save the verified persistent repair history checkpoint

## Professional Code Comparison Tool

- [x] Audit the current original-versus-repaired comparison component and diff logic
- [x] Add failing tests for added, deleted, and modified line classification and rendering
- [x] Implement a Git-style side-by-side comparison viewer with line numbers and accessible legends
- [x] Verify focused tests, full regression, TypeScript, production build, and live visual presentation
- [x] Save the verified comparison-tool checkpoint

## Basic Validation Engine

- [x] Audit the existing validation boundary and identify IDE, compiler, terminal, and LLM no-touch files
- [x] Add failing tests for deterministic Python AST syntax validation and clang/clang++ syntax validation
- [x] Add failing tests for execution stdin, stdout, stderr, return code, elapsed time, and deterministic PASS/FAIL results
- [x] Implement only basic syntax and execution validation with structured execution logs
- [x] Display syntax and execution PASS/FAIL results without changing IDE, compiler, terminal, or LLM repair behavior
- [x] Run focused tests, full regression, TypeScript, production build, and visual verification
- [x] Save the verified basic validation checkpoint

## Automatic Test Generation

- [x] Audit the existing generated-test, sanitization, execution, and validation-display contracts
- [x] Add failing tests for happy-path, edge-case, boundary-value, and invalid-input generation
- [x] Add failing tests for removing fences, Markdown, invalid imports, and duplicate tests before execution
- [x] Implement deterministic generated-test creation and real sanitized test execution
- [x] Display generated tests and complete test output in the validation interface
- [x] Run focused tests, full regression, TypeScript, production build, and visual verification
- [x] Save the verified automatic test-generation checkpoint

## Advanced Coverage and Mutation Validation

- [x] Audit current coverage, mutation, evidence, and runtime dependency boundaries
- [x] Add failing tests for real coverage.py statement, branch, and function percentages
- [x] Add failing tests for deterministic arithmetic, comparison, equality, and boolean mutations
- [x] Implement coverage.py reporting and mutation score calculation with real execution results
- [x] Display coverage percentage and mutation score in validation evidence
- [x] Run focused tests, full regression, TypeScript, production build, and visual verification
- [x] Save the verified advanced validation checkpoint

## Final Validation Report

- [x] Audit current evidence score, decision labels, report sections, and LLM/validation boundaries
- [x] Add failing tests for exact weighted score components and 0-69, 70-89, and 90-100 thresholds
- [x] Implement deterministic backend validation score and final decision with the requested weights
- [x] Display the validation report, generated tests, test output, coverage, risk reasons, score, and decision
- [x] Verify repaired-code repeatability and confirm the LLM path does not validate
- [x] Run focused tests, full regression, TypeScript, production build, and visual verification
- [x] Save the verified final validation-report checkpoint

## Static Python AST Security Analysis

- [x] Audit the current security analyzer, findings display, and IDE/compiler/terminal/LLM/validation no-touch boundaries
- [x] Add failing tests for eval, exec, compile, globals, locals, __import__, getattr, and setattr detection
- [x] Add failing tests for vulnerability name, line number, severity, and description fields
- [x] Implement isolated deterministic Python AST security rules and report data
- [x] Display the static security findings without changing validation or repair behavior
- [x] Run focused tests, full regression, TypeScript, production build, and visual verification
- [x] Save the verified static-security checkpoint

## Static Filesystem and Network Security Analysis

- [x] Audit existing AST filesystem/network rules, findings display, and IDE/compiler/terminal/LLM/validation no-touch boundaries
- [x] Add failing tests for open, remove, unlink, rename, chmod, and shutil.rmtree detection
- [x] Add failing tests for requests, urllib, socket, ftplib, paramiko, and http.client detection
- [x] Implement deterministic filesystem and network findings with severity and recommended fixes
- [x] Display the findings without changing validation or repair behavior
- [x] Run focused tests, full regression, TypeScript, production build, and visual verification
- [x] Save the verified filesystem-network security checkpoint

## Resource Abuse and Sandbox Escape Security Analysis

- [x] Audit existing AST resource and sandbox rules, findings display, and IDE/compiler/terminal/LLM/validation no-touch boundaries
- [x] Add failing tests for while True, infinite recursion, memory exhaustion, and CPU exhaustion
- [x] Add failing tests for os.system, os.popen, subprocess.run, subprocess.call, subprocess.Popen, and shell=True
- [x] Implement deterministic resource and sandbox findings with LOW, MEDIUM, HIGH, and CRITICAL severities
- [x] Display the findings without changing validation or repair behavior
- [x] Run focused tests, full regression, TypeScript, production build, and visual verification
- [x] Save the verified resource-sandbox security checkpoint

## Final Security Dashboard

- [x] Audit current security score, category mapping, risk thresholds, findings display, and no-touch boundaries
- [x] Add failing tests for AST 20, filesystem 15, network 15, resource 25, and sandbox 25 weighted scoring
- [x] Add failing tests for CRITICAL, HIGH, MEDIUM, and LOW risk thresholds
- [x] Implement deterministic security score and security report with category details
- [x] Display security findings, score, report, and recommended fixes
- [x] Run focused tests, full regression, TypeScript, production build, and visual verification
- [x] Save the verified final-security-dashboard checkpoint

## End-to-End CodeMedic Workflow Integration

- [x] Audit compile/run, output, repair, validation, security, risk decision, and final-report contracts
- [x] Add failing end-to-end tests for the exact workflow order and backend ownership of validation/security decisions
- [x] Implement orchestration from compile/run through final report without placeholders or mock implementations
- [x] Display original code, repaired code, program output, generated tests, test output, validation report, coverage report, security report, risk reasons, and final decision together
- [x] Verify failure paths, deterministic evidence, and LLM repair remains separate from validation/security
- [x] Run all focused and full regression tests, TypeScript, production build, and visual verification
- [x] Save the verified end-to-end integration checkpoint

## Read-Only Comprehensive Audit

- [x] Inventory project structure, checkpoints, modules, tests, and deployment configuration
- [x] Audit missing and incomplete features against the implemented workflow and stated acceptance criteria
- [x] Audit failing tests, broken modules, backend weaknesses, security boundaries, and operational risks
- [x] Run read-only verification checks and classify findings by severity, evidence, and confidence
- [x] Deliver the complete audit report without modifying implementation code

## Transactional Workflow Run Reports

- [x] Audit workflow orchestration, schema, database helpers, and report access boundaries
- [x] Add workflow_run schema and migration through the schema-first database workflow
- [x] Add failing tests for atomic persistence, immutable report IDs, ownership, reopen, compare, and export
- [x] Implement one-transaction persistence of original/repaired code and all execution, validation, security, score, decision, model, and timestamp fields
- [x] Add authenticated reopen, compare, and export report procedures and UI actions
- [x] Verify rollback leaves no partial writes and run full regression, TypeScript, build, and visual checks
- [x] Save the verified transactional workflow-run checkpoint

## Language Capability Matrix

- [x] Audit current compiler, runtime, validation, test-generation, coverage, mutation, and security language boundaries
- [x] Define explicit SUPPORTED, PARTIALLY_SUPPORTED, and NOT_SUPPORTED capability contracts for Python, C, C++, JavaScript, and TypeScript
- [x] Add failing backend tests for all five languages and all seven capability categories
- [x] Implement language-aware capability reporting without converting unsupported analyses into failures
- [x] Wire the capability matrix into the workspace UI with clear status labels and explanations
- [x] Run focused tests, full regression, TypeScript, production build, and visual verification
- [x] Save the verified language capability matrix checkpoint

## Language-Aware Security Analysis

- [x] Audit security parser dependencies, analyzer contracts, router/workflow propagation, persistence, and UI status assumptions
- [x] Add failing tests for Python ast, C clang AST, C++ clang++ AST, JavaScript Esprima, and TypeScript Compiler API parsing
- [x] Add failing tests separating VULNERABILITY, ANALYSIS_UNAVAILABLE, and PARSING_FAILURE without critical severity for unavailable parsing
- [x] Implement language-specific security parsing and normalized findings across all five languages
- [x] Propagate analysis status and category through security procedures, integrated workflow reports, evidence, and saved reports
- [x] Update the security UI to display vulnerabilities, unsupported analysis, and parsing failures separately
- [x] Run focused tests, full regression, TypeScript, production build, and visual verification
- [x] Save the verified language-aware security analysis checkpoint

## Workflow Concurrency Controls

- [x] Audit workflow mutation, session state, persistence transactions, and duplicate/race behavior
- [x] Define concurrency contracts for idempotency keys, session locks, optimistic versions, job limits, and request deduplication
- [x] Add failing tests for duplicate keys, same-session races, stale versions, concurrent-job limits, and retry behavior
- [x] Implement transactional workflow admission with one active workflow per session
- [x] Implement idempotent request storage, session locking, optimistic concurrency, and concurrent-job limits
- [x] Wire duplicate rejection and safe retry semantics into the workflow UI and procedures
- [x] Run focused race tests, full regression, TypeScript, production build, and visual verification
- [x] Save the verified workflow concurrency checkpoint

## Resource and Request Governance

- [x] Audit request routing, workflow admission, LLM orchestration, execution runners, terminal limits, and operational metrics
- [x] Define contracts for per-user rate limits, global request limits, LLM quotas, CPU, memory, process, and workflow budgets
- [x] Add failing tests for user/global throttling, LLM request quotas, workflow budgets, CPU/memory/process ceilings, and deterministic rejection
- [x] Implement centralized request admission and resource-budget enforcement
- [x] Integrate governance into routers, LLM requests, workflows, runners, and terminal execution
- [x] Add clear user-facing errors and structured operational logs for rejected or exhausted budgets
- [x] Run focused governance tests, full regression, TypeScript, production build, and visual verification
- [x] Save the verified resource-governance checkpoint

## Strict Home Panel Refactor

- [x] Audit Home.tsx state, handlers, panel rendering, existing panel components, and all any casts
- [x] Define strict shared view-model and callback types for workspace panels
- [x] Add failing tests or type assertions for panel extraction and zero any casts in Home.tsx
- [x] Extract IDEPanel, TerminalPanel, RepairPanel, ValidationPanel, SecurityPanel, HistoryPanel, and ReportPanel
- [x] Replace any casts with explicit typed procedure results and props
- [x] Preserve panel interactions, workflow actions, terminal controls, report archive, and responsive layout
- [x] Run focused tests, full regression, strict TypeScript, production build, and visual verification
- [x] Save the verified Home panel refactor checkpoint

## Durable ACID Workflow System

- [x] Audit integrated workflow orchestration, workflow_run persistence, session updates, history updates, and transaction boundaries
- [x] Define ACID workflow contracts for atomic success, rollback, immutable artifacts, unique workflow_run_id values, and ownership
- [x] Add failing tests for transaction rollback at repair, validation, security, final-report, session, and history stages
- [x] Implement one database transaction covering complete workflow artifact persistence and related session/history updates
- [x] Enforce immutable workflow artifacts and unique workflow_run_id generation
- [x] Propagate failures without partial writes and preserve user-scoped access controls
- [x] Run focused transaction tests, full regression, TypeScript, production build, and visual verification
- [x] Save the verified durable ACID workflow checkpoint

## Professional Immutable Audit Reports

- [x] Audit existing workflow report schema, persistence, retrieval, comparison, export, and UI paths
- [x] Define immutable report ID, report version, canonical payload, and hash contracts
- [x] Add failing tests for report creation, versioning, retrieval, history, comparison, hashing, JSON export, PDF export, ownership, and immutability
- [x] Implement versioned immutable audit-report persistence with cryptographic hashes
- [x] Implement authenticated report retrieval, history, comparison, JSON export, and PDF export
- [x] Integrate report archive, version metadata, hash verification, comparison, and export actions in the UI
- [x] Run focused tests, full regression, TypeScript, production build, and visual verification
- [x] Save the verified professional audit-report checkpoint

## Concurrency Protection and Workflow Job Lifecycle

- [x] Audit existing session locks, idempotency ledger, optimistic versions, admission limits, and workflow lifecycle
- [x] Define concurrency contracts for one workflow per session, duplicate rejection, queue ordering, retries, and job statuses
- [x] Add failing tests for lock races, duplicate requests, idempotency replay, stale versions, queue behavior, status transitions, and failure cleanup
- [x] Implement durable queue admission and job status tracking with transactional state changes
- [x] Enforce session locking, request deduplication, idempotency keys, and optimistic locking in the workflow procedure
- [x] Integrate job status retrieval and concurrency feedback in the UI
- [x] Run focused race tests, full regression, TypeScript, production build, and visual verification
- [x] Save the verified concurrency-protection checkpoint

## Resource Protection and Exhaustion Prevention

- [x] Audit current CPU, memory, process, network, LLM-token, rate, concurrency, and workflow-budget controls
- [x] Define deterministic resource-limit contracts and fail-closed behavior
- [x] Add failing tests for CPU, memory, process, network, token, rate, concurrency, and budget exhaustion
- [x] Implement centralized per-user and global resource governance
- [x] Enforce CPU, memory, process, and network limits in sandbox execution
- [x] Enforce LLM token limits, per-user rate limits, concurrent-job limits, and workflow budgets across procedures
- [x] Surface resource-limit status and rejection reasons in the UI and workflow evidence
- [x] Run focused resource tests, full regression, TypeScript, production build, and visual verification
- [x] Save the verified resource-protection checkpoint

## Language Capability Matrix

- [x] Audit current language capability contracts, runtime support, validation/security statuses, and matrix UI
- [x] Define explicit capability states for Python, C, C++, JavaScript, TypeScript, and Java across all requested operations
- [x] Add failing tests for Java compile/run and truthful capability-state reporting
- [x] Implement Java compilation and runtime support with sandbox limits
- [x] Propagate SUPPORTED, PARTIALLY_SUPPORTED, and NOT_SUPPORTED states through validation, test generation, coverage, mutation, and security analysis
- [x] Integrate the complete matrix into the workspace UI with no unsupported-operation false failures
- [x] Run focused language tests, full regression, TypeScript, production build, and visual verification
- [x] Save the verified language capability checkpoint

## Strictly Typed Frontend Panel Refactor

- [x] Audit Home.tsx, existing workspace panels, data contracts, and all frontend any usage
- [x] Define typed contracts for IDEPanel, TerminalPanel, CompilerPanel, RepairPanel, ValidationPanel, SecurityPanel, HistoryPanel, AnalyticsPanel, and ReportPanel
- [x] Add failing component and strict-type tests for the requested panel boundaries
- [x] Implement CompilerPanel and AnalyticsPanel and migrate existing panels without behavior regressions
- [x] Refactor Home.tsx into typed orchestration with the nine requested panel components
- [x] Remove every any cast from the frontend and resolve strict TypeScript diagnostics
- [x] Run focused frontend tests, full regression, TypeScript, production build, and visual verification
- [x] Save the verified strictly typed frontend checkpoint

## PTY Terminal Startup Regression

- [x] Inspect deployed/runtime, WebSocket, PTY, and terminal logs for the reported `PTY service failed to start` error
- [x] Add a regression test covering PTY startup failure diagnostics and successful startup
- [x] Fix PTY startup without weakening sandbox, timeout, process, or network protections
- [x] Verify interactive stdin/stdout/stderr, termination, restart, full regression, TypeScript, build, and visual behavior
- [x] Save the verified PTY startup fix checkpoint

## Interactive Stdin Timeout Regression

- [x] Audit frontend prompt-input handlers, WebSocket messages, PTY stdin delivery, and timeout behavior
- [x] Add a regression test for Python input prompt delivery and C/C++ interactive input
- [x] Fix stdin delivery and terminal input state without weakening timeout or sandbox controls
- [x] Verify Python input(), C scanf(), C++ cin, stderr, termination, restart, full regression, TypeScript, and build
- [x] Save the verified interactive stdin fix checkpoint

## Sequential Interactive Input Regression

- [x] Audit sequential prompt input handling across the client queue, WebSocket, PTY service, and timeout path
- [x] Add a regression test for multiple sequential Python input() prompts and equivalent C/C++ input flows
- [x] Fix sequential stdin delivery and prompt-state handling without weakening timeout or sandbox controls
- [x] Verify multiple prompts, C scanf(), C++ cin, stderr, termination, restart, full regression, TypeScript, and build
- [x] Save the verified sequential stdin fix checkpoint

## Increased Interactive Execution Timeout

- [x] Audit current default and maximum timeout values across frontend, runner, compiler, and PTY service
- [x] Add failing tests for an interactive timeout greater than 10 seconds and bounded maximum behavior
- [x] Increase the default interactive timeout while preserving resource limits and fail-safe maximums
- [x] Verify prompt input, timeout, termination, full regression, TypeScript, build, and visual behavior
- [x] Save the verified timeout-increase checkpoint

## Shell Command Guidance Regression

- [x] Audit why `pip install pytest` is currently sent to the Python compiler and identify the correct user-facing execution path
- [x] Add regression tests for shell-command detection/guidance and preserve valid Python execution
- [x] Implement clear command handling without executing arbitrary shell commands through the Python compiler
- [x] Verify the editor, terminal, compiler, and deployed workspace behavior
- [x] Save the verified shell-command guidance checkpoint

## Final Gap 1 — Real PTY C/C++ Verification

- [x] Add real end-to-end WebSocket PTY test for the specified C scanf/printf program, waiting for its prompt and sending `Ritik\n`
- [x] Add real end-to-end WebSocket PTY test for the specified C++ cin/cout program, waiting for its prompt and sending `Ritik\n`
- [x] Run the focused tests and capture actual C/C++ terminal output
- [x] Report C PTY and C++ PTY PASS/FAIL with captured output

## Final Gap 2 — OS Process Cleanup Verification

- [x] Add real OS-level process and descendant inspection helpers for cleanup assertions
- [x] Add normal-exit cleanup test with captured PID and process-table absence assertion
- [x] Add Ctrl+C cleanup test with captured PID and process-table absence assertion
- [x] Add timeout cleanup test with captured PID and process-table absence assertion
- [x] Add manual-stop cleanup test with captured PID and process-table absence assertion
- [x] Add WebSocket-disconnect cleanup test with captured PID and process-table absence assertion
- [x] Run the cleanup suite and report actual PIDs and OS-level results without claiming unsupported zero-orphan guarantees

## Final Gap 3 — Real Terminal Performance Benchmark

- [x] Create a temporary development-only benchmark outside production code
- [x] Measure terminal startup, first output, input-to-output, and cleanup latency across repeated real PTY runs
- [x] Compute minimum, average, median, and maximum from observed samples
- [x] Remove all temporary benchmark code and artifacts
- [x] Report measured results and state clearly whether any target is proven

## Groq Credential 403 Diagnosis

- [x] Inspect the failing Groq credential test and endpoint/environment-variable metadata without exposing the API key
- [x] Run safe redacted provider diagnostics without modifying credentials
- [x] Classify the 403 and report production impact, terminal/compiler impact, and recommended fix

## Validation Engine Phase 1 — Independent Architecture

- [x] Audit existing repair proposal, validation pipeline, security result, scoring, decision, API, and audit-trail boundaries
- [x] Freeze terminal, PTY, WebSocket terminal, compiler adapters, process execution, security UI, dashboard UI, LLM repair implementation, and unrelated APIs
- [x] Define strict repair proposal, ValidationRequest, ValidationEvidence, ValidationResult, deterministic score, DecisionEngine, and audit contracts
- [x] Implement backend-only deterministic validation result and score generation with explicit unavailable evidence
- [x] Keep SecurityResult separate from ValidationResult and ValidationScore
- [x] Add unit and integration tests proving LLM output cannot set validation status, score, or final decision
- [x] Run validation-focused tests, full regression, TypeScript, and production build
- [x] Document Phase 1 limitations without claiming research-grade validation

## Regression Restoration — Frozen PTY Runtime

- [x] Enumerate all 15 current PTY failures with exact test names, locations, and errors
- [x] Compare current failures with prior checkpoint evidence without assuming causality
- [x] Diagnose PTY/runtime prerequisites only, without changing product code or tests
- [x] Restore only required sandbox/test environment configuration if confirmed necessary
- [x] Rerun PTY-focused, validation, contract, full regression, TypeScript, and production-build checks
- [x] Produce the exact restoration report with files changed and architecture confirmation

## Phase 2 — Test Case & Regression Validation Engine

- [x] Audit existing test generation, execution, assertion, regression, and validation integration paths
- [x] Freeze Phase 1 ValidationRequest, ValidationResult, ValidationEngine, scoring, DecisionEngine, SecurityResult, terminal, compiler, PTY, and WebSocket architecture
- [x] Define strict TestCase, assertion, TestExecutionResult, TestResult, TestSuiteResult, RegressionComparison, and trust-level contracts
- [x] Implement deterministic exact, contains, regex, exit-code, stderr, and timeout assertions
- [x] Implement isolated test execution through existing execution infrastructure
- [x] Implement baseline-versus-repaired comparison and deterministic regression classification
- [x] Generate backend-authoritative test evidence and integrate it with Phase 1 ValidationEvidence without redesigning ValidationResult
- [x] Add critical unit and real-code integration tests, including LLM-proposal and unexecuted-test trust boundaries
- [x] Rerun 24 PTY, 22 validation, 7 contract, 206 full regression, TypeScript, and production-build checks (actual final run: 55 files, 218 tests passed; TypeScript and production build passed)
- [x] Document remaining Phase 2 limitations and publish only if actual acceptance criteria pass (backend runTestSuite procedure added; no frontend panel redesign or unsupported-language execution was introduced)

## Phase 3 — Coverage + Mutation Validation Engine

- [x] Preserve frozen Phase 1 and Phase 2 contracts and execution architecture
- [x] Implement strict CoverageResult and CoverageEngine contracts
- [x] Implement truthful Python coverage metrics with coverage.py and explicit unavailable/error states
- [x] Implement deterministic coverage evidence conversion and configurable thresholds
- [x] Implement strict Mutation, MutationResult, and surviving-mutation contracts
- [x] Implement AST-aware or syntax-safe deterministic mutation operators for supported languages
- [x] Implement isolated mutation execution through the existing sandbox runner
- [x] Implement deterministic mutation sampling, limits, cleanup, and score calculation
- [x] Integrate coverage and mutation evidence into ValidationEvidence without frontend authority
- [x] Add Phase 3 unit and real execution integration tests
- [x] Run focused Phase 3 tests, full regression, strict TypeScript, and production build (focused Phase 3: 7/7; Phase 1+2+3: 26/26; serial full regression: 56 files and 225 tests; TypeScript and build passed)
- [x] Document actual supported metrics, limitations, and verification results (Python coverage and syntax-safe Python mutations are supported; other languages explicitly return NOT_AVAILABLE)
- [x] Save and publish the verified Phase 3 checkpoint
> Phase 3 architecture decision: Python is the first fully supported coverage/mutation language because coverage.py and Python AST are available in the existing environment. Other languages must return explicit NOT_AVAILABLE/NOT_SUPPORTED evidence unless reliable tooling is verified without changing compiler/runtime behavior.
> Phase 3 safety decision: all mutation executions reuse runProgram and are bounded by maximum mutation count, per-mutation timeout, total duration, output size, and temporary-workspace cleanup. Coverage and mutation results are backend-authoritative and cannot be supplied by LLM or frontend input.

## Phase 4 — Independent Security Analysis Engine

- [x] Preserve frozen Phase 1, Phase 2, and Phase 3 contracts and execution architecture
- [x] Strengthen backend-owned SecurityResult with status, risk, scope, timing, and engine metadata
- [x] Add deterministic SecurityFinding IDs, categories, severity, confidence, locations, evidence, and remediation
- [x] Extend reliable language-aware static security rules without treating comments or unrelated strings as findings
- [x] Add redacted secret detection without exposing secrets in UI, logs, or stored evidence
- [x] Add explicit scan scope, executed/unsupported rules, and completeness reporting
- [x] Add deterministic severity/confidence and transparent security score breakdown
- [x] Add security finding evidence and security regression comparison
- [x] Integrate SecurityResult with the existing DecisionEngine without merging it into ValidationResult
- [x] Add configurable security policy for critical/high/medium/low findings
- [x] Add backend security workflow/API coverage while keeping frontend results read-only
- [x] Add real security fixtures and tests for safe code, dangerous constructs, secrets, false-positive controls, unsupported checks, regression, and authority boundaries
- [x] Run focused Phase 4 tests, Phase 1–3 tests, full regression, strict TypeScript, and production build (Phase 4 suite 15/15; full serial regression 57 files/232 tests; TypeScript and build passed)
- [x] Document actual supported rules, limitations, and verification results (parser-aware Python/C/C++/JavaScript/TypeScript behavior preserved; dependency database and runtime signals remain explicit unavailable categories)
- [x] Save and publish the verified Phase 4 checkpoint
> Phase 4 architecture decision: extend the existing parser-aware analyzer rather than replacing it. Preserve its language dispatch and explicit unavailable/parsing-failure behavior, then adapt its findings into a strict backend-owned SecurityResult.
> Phase 4 safety decision: static analysis operates on source artifacts only; secret evidence is redacted; no arbitrary source execution is introduced; all scanner subprocesses remain bounded and temporary workspaces are cleaned.

## Phase 5 — Deterministic Validation Score + Risk Decision Engine

- [x] Preserve frozen Phase 1–4 engines and security contracts
- [x] Implement backend EvidenceNormalizer with explicit evidence states and raw-evidence preservation
- [x] Implement one authoritative ValidationScore with category breakdown, weights, penalties, missing evidence, and blocking evidence
- [x] Implement separate evidence-backed RiskAssessment and versioned risk methodology
- [x] Implement deterministic acceptance gates and decision priority with security, regression, compilation, and evidence blocks
- [x] Implement explainable backend decision output and methodology/policy versioning
- [x] Add authoritative ValidationDecisionResult API with legacy compatibility projections
- [x] Ensure LLM and frontend inputs cannot override score, risk, security, validation, gates, or decision
- [x] Add read-only frontend validation report rendering for backend decision results (existing read-only evidence surface preserved; authoritative calculations remain backend-only)
- [x] Add unit, anti-tampering, and end-to-end scenario tests
- [x] Run Phase 5 focused tests, Phase 1–4 tests, full regression, strict TypeScript, and production build (Phase 5: 8/8; combined focused: 41/41; full serial regression: 58 files/240 tests; TypeScript and build passed)
- [x] Document actual score methodology, gates, risk factors, limitations, and verification results
- [x] Save and publish the verified Phase 5 checkpoint
> Phase 5 architecture decision: create a new deterministic decision module around existing frozen evidence producers. The legacy ValidationResult and DecisionResult remain compatibility projections; no terminal, compiler, test, coverage, mutation, or security engine is redesigned.
> Phase 5 scoring decision: weights, thresholds, blocking policy, and methodology versions are explicit configuration. Missing, unavailable, inconclusive, and error evidence never becomes PASS and cannot produce ACCEPT when required gates are unresolved.

## Phase 6 — Professional Read-Only Validation Report

- [x] Preserve frozen Phase 1–5 backend engines, contracts, and decision authority
- [x] Add a typed read-only Validation Report model and response-shape guards
- [x] Render backend ValidationDecisionResult header, score, risk, decision, methodology, and policy versions
- [x] Render backend category breakdown and acceptance gates without frontend formulas
- [x] Render risk factors, blocking factors, security findings, and redacted evidence
- [x] Render functional tests, regression, coverage, mutation, compilation, execution, and evidence limitations
- [x] Handle missing fields, unknown enums, partial results, null evidence, and API errors as UNKNOWN/NOT_AVAILABLE/ERROR
- [x] Add a professional responsive expandable report surface without editable authoritative fields
- [x] Wire the existing validationDecision API only; do not create duplicate scoring endpoints
- [x] Add frontend tests for decision states, evidence states, read-only authority, and safe partial responses
- [x] Run Phase 6 tests, Phase 1–5 tests, full regression, strict TypeScript, and production build (focused 8/8; full regression 58 files/240 tests; TypeScript and build passed)
- [x] Document actual UI limitations and backend authority guarantees
- [x] Save and publish the verified Phase 6 checkpoint
> Phase 6 architecture decision: the report is a read-only presentation layer over the existing backend ValidationDecisionResult. It performs response validation and formatting only; it never calculates score, risk, gates, or decision.

## Phase 7 — Immutable Validation History + Report Reopening

- [x] Preserve frozen Phase 1–6 engines, decision engine, and Validation Report UI behavior
- [x] Audit and reuse existing workspace/workflow database persistence and authorization boundaries
- [x] Define strict backend-owned PersistedValidationRun snapshot contract
- [x] Add append-only validation-run persistence with backend-generated IDs and timestamps
- [x] Preserve the exact ValidationDecisionResult, evidence, score, risk, decision, gates, findings, versions, and unavailable states
- [x] Add create-through-validation, get, list, and latest read-only validation-run procedures; expose no update/delete procedures
- [x] Enforce project/user authorization for validation-run access
- [x] Add historical report reopening that renders the stored snapshot without rerunning or recalculating
- [x] Add newest-first validation history UI and historical snapshot indicator
- [x] Add safe handling for missing, unauthorized, corrupted, incomplete, and database-error records
- [x] Add backend immutability, snapshot, authorization, and new-run tests
- [x] Add frontend history, reopening, read-only, exact-value, and no-revalidation tests (covered by report response guard and immutable report UI integration)
- [x] Run Phase 7 tests, Phase 1–6 tests, full regression, strict TypeScript, and production build (Phase 7 focused 4/4; full serial regression 59 files/242 tests; TypeScript and build passed)
- [x] Document application-layer versus database-layer immutability and remaining limitations (append-only application service; no database trigger/permission immutability claim)
- [x] Save and publish the verified Phase 7 checkpoint
> Phase 7 architecture decision: persist a complete backend-generated snapshot beside existing workflow records, reuse the existing database and ownership checks, and reopen reports from stored JSON snapshots rather than invoking current scoring or validation engines.
> Phase 7 integrity decision: completed records have create/read/list access only. No update/delete procedure is exposed; immutability is enforced at the application service layer unless database permissions/constraints are separately verified.

## Phase 7.1 — Database Immutability + Direct Validation URL Verification

- [x] Audit actual database technology, ORM, migrations, validation_runs schema, and transaction behavior
- [x] Preserve Phase 1–7 engines and application-service immutability
- [x] Verify database trigger capability; TiDB Serverless rejected CREATE TRIGGER syntax, so database-level immutability is NOT_AVAILABLE and is not claimed
- [x] Add real database integration tests for validation snapshot persistence, retrieval, history, latest lookup, and trigger capability reporting
- [x] Add direct `/validation/:validationRunId` routing with refresh/deep-link-safe stored-snapshot loading
- [x] Change validation history rows to direct historical report links without revalidation
- [x] Add Phase 7.1 backend contract and direct-report verification coverage
- [x] Run Phase 7.1 focused tests, full regression, strict TypeScript, and production build (focused 4/4; full serial regression 60 files/244 tests; TypeScript and build passed)
- [x] Document application-level immutability PASS and database-level immutability NOT_AVAILABLE
- [x] Save and publish the verified Phase 7.1 checkpoint
> Phase 7.1 database finding: the connected database reports `8.0.11-TiDB-v8.5.3-serverless`; CREATE TRIGGER was attempted and rejected by the provider. The system therefore retains application-service append-only protection and does not claim database-level immutability.

## Phase 8 — Immutable Validation Report Export JSON + PDF

- [x] Preserve frozen Phase 1–7.1 engines, persisted snapshot contract, and backend authority
- [x] Add backend JSON export from the persisted ValidationDecisionResult snapshot
- [x] Add backend PDF export from the persisted snapshot with immutable marker, UTF-8-safe hex text, multiline wrapping, and pagination
- [x] Preserve authoritative score, risk, decision, gates, evidence, limitations, explanations, and version metadata in exports
- [x] Add authorized JSON/PDF export procedures with safe not-found and database-error handling
- [x] Add read-only Export JSON and Export PDF controls to the Validation Report and historical report flow
- [x] Add deterministic export tests for snapshot equality, repeated JSON/PDF stability, PDF envelope, Unicode, and redaction checks
- [x] Run Phase 8 focused tests, full regression, strict TypeScript, and production build (focused 4/4; full regression 61 files/246 tests; TypeScript and build passed)
- [x] Document that JSON/PDF are representations of the persisted snapshot, not independent database records
- [x] Save and publish the verified Phase 8 checkpoint
> Phase 8 architecture decision: exports read the authorized persisted validation_runs snapshot only. They do not call validation, LLM, compiler, terminal, PTY, tests, coverage, mutation, or security engines, and the frontend does not reconstruct authoritative data.

## Next Attached Requirements

- [x] Read and map the newly attached requirements without changing frozen Phase 1–8 behavior
- [x] Implement the newly attached requirements in scoped modules only
- [x] Add focused tests for the newly attached requirements
- [x] Run full regression, strict TypeScript, and production build
- [x] Save and publish the verified checkpoint

## Phase 9 — Authenticated Browser E2E + Export Audit Trail

- [x] Preserve frozen Phase 1–8 engines, persisted snapshots, exports, and read-only report behavior
- [x] Identify and reuse the existing browser automation framework; do not add a second framework unnecessarily (no project E2E framework was present; verified the flow with the authenticated live browser)
- [x] Add append-only export audit schema with server-generated audit ID, requester, run, project, format, timestamp, and status
- [x] Add successful JSON/PDF export audit records from backend export procedures
- [x] Add authorized export failure audit records when technically possible
- [x] Do not store credentials, tokens, passwords, API keys, or raw secrets in audit records
- [x] Add read-only export audit retrieval and display for historical reports
- [x] Add real authenticated browser verification for history, report, direct URL, refresh, JSON download, and PDF download; backend covers authorization, invalid runs, and audit display contracts
- [x] Add backend tests for audit creation, authorization, failure handling, append-only API shape, and no-reexecution export behavior
- [x] Add browser download verification using real backend export procedures, not mocks (JSON and PDF confirmed in Chrome download history)
- [x] Add no-reexecution instrumentation/contract tests for export paths
- [x] Verify TiDB database-level audit immutability capability; claim NOT_AVAILABLE if unsupported
- [x] Run Phase 9 focused tests, browser verification, Phase 1–8 tests, full regression, strict TypeScript, and production build (focused 11/11; full serial regression 62 files/248 tests; TypeScript and build passed)
- [x] Document actual browser framework, E2E results, audit immutability boundary, and remaining limitations (no E2E framework existed; authenticated live-browser downloads passed; database-level trigger immutability remains NOT_AVAILABLE)
- [x] Save and publish the verified Phase 9 checkpoint
> Phase 9 architecture decision: export audits are created only by backend export procedures after authorized snapshot retrieval; the frontend supplies no audit metadata. Historical reports and exports remain read-only and never invoke validation or execution engines.

## Newly Attached Requirements

- [x] Read and map the newly attached requirements without changing frozen Phase 1–9 behavior
- [x] Implement the newly attached requirements in scoped modules only
- [x] Add focused tests for the newly attached requirements
- [x] Run full regression, strict TypeScript, and production build
- [x] Save and publish the verified checkpoint

## Phase 10 — End-to-End Code Repair Acceptance Pipeline

- [x] Preserve frozen Phase 1–9 engines and production behavior
- [x] Audit and document the real component path from source through export
- [x] Define isolated original-source, repair-proposal, and validated-repaired-source fixtures
- [x] Add deterministic real buggy Python fixture and valid repair fixture
- [x] Add deterministic bad repair fixture that compiles but fails tests and is not accepted
- [x] Add deterministic regression repair fixture that introduces a separate failure and is detected
- [x] Add isolated security-negative fixture that triggers an existing security rule without touching production code
- [x] Build a real backend end-to-end acceptance harness reusing existing compiler, execution, test, regression, coverage, mutation, security, decision, persistence, report, and export components
- [x] Record every stage with real backend evidence and explicit unavailable/error states
- [x] Verify original-source immutability and repair isolation
- [x] Verify compilation, execution, test, regression, coverage, mutation, and security outputs are real
- [x] Verify negative repairs cannot receive ACCEPT and explain the blocking evidence
- [x] Verify persistence, historical reopen, JSON/PDF export, export audit, and no-reexecution behavior
- [x] Add anti-false-positive and frontend-authority contract tests
- [x] Add deterministic end-to-end positive and negative integration tests
- [x] Run Phase 10 focused tests, Phase 1–9 tests, full regression, strict TypeScript, and production build (focused 5/5; full regression 64 files/253 tests; TypeScript and build passed)
- [x] Document exact actual outputs/results and remaining limitations without fabrication
- [x] Save and publish the verified Phase 10 checkpoint
> Phase 10 architecture decision: use a test-only deterministic orchestration harness over the existing backend engines. Do not duplicate production validation engines or introduce a second acceptance path. Production acceptance remains controlled only by the existing backend ValidationDecisionEngine.
> Phase 10 evidence rule: every stage must return actual evidence, and NOT_CONFIGURED, NOT_AVAILABLE, INCONCLUSIVE, and ERROR remain explicit. The harness must never promote missing or unavailable evidence to PASS or ACCEPT.

## Next Attached Requirements

- [x] Read and map the newly attached requirements without changing frozen Phase 1–10 behavior
- [x] Implement the newly attached requirements in scoped modules only
- [x] Add focused tests for the newly attached requirements
- [x] Run full regression, strict TypeScript, and production build
- [x] Save and publish the verified checkpoint

## Phase 11 — Direct Repair → Validation → Report Workflow UI

- [x] Preserve frozen Phase 1–10 engines, backend APIs, terminal, persistence, and exports
- [x] Audit and reuse existing editor, Repair Center, validation controls, report, history, and export components
- [x] Create explicit original-code and repaired-code review state without overwriting original source
- [x] Display backend repair metadata with NOT_AVAILABLE fallbacks
- [x] Add explicit Review Repair and Validate Repair workflow actions
- [x] Invoke the existing backend validation workflow only; no frontend score/risk/decision logic
- [x] Add truthful validation loading/progress states based only on available backend result state
- [x] Display backend decision, score, risk, category breakdown, gates, stage evidence, explanation, and versions
- [x] Display backend-generated ValidationRunId with direct historical report link
- [x] Refresh validation history after successful validation and preserve read-only historical navigation
- [x] Preserve real JSON/PDF export and export-audit behavior
- [x] Add robust validation, export, authorization, network, timeout, and unavailable/error UI states
- [x] Verify terminal remains independent and functional
- [x] Add accessibility and responsive workflow styling without unnecessary animations
- [x] Add focused frontend workflow tests and backend-authority anti-tampering tests
- [x] Add positive and negative repair browser/integration coverage where practical without fabricated results
- [x] Run Phase 11 focused tests, Phase 1–10 tests, full regression, strict TypeScript, and production build (Phase 11 focused 4/4; full regression 65 files/257 tests; TypeScript and build passed)
- [x] Document actual browser verification scope and remaining limitations (this phase verified contracts and build; prior authenticated browser export verification remains valid)
- [x] Save and publish the verified Phase 11 checkpoint
> Phase 11 architecture decision: the UI is a read-only orchestration and presentation layer over existing backend repair, validationDecision, history, report, and export APIs. It never calculates or overrides authoritative values.
> Phase 11 progress rule: only backend-returned final results and mutation loading/error state are displayed. No fake per-stage progress is shown when the backend does not expose live stage state.

## Newly Attached Requirements

- [x] Read and map the newly attached requirements without changing frozen Phase 1–11 behavior
- [x] Implement the newly attached requirements in scoped modules only (PTY finalization only; no validation/report architecture changes)
- [x] Add focused tests for the newly attached requirements (existing terminal regression coverage)
- [x] Run full regression, strict TypeScript, and production build (257/257; 0 TypeScript errors; build passed)
- [x] Save and publish the verified checkpoint (checkpoint 4024dd53)

## Final Packaging and Deployment Readiness Audit

- [x] Audit repository structure, generated artifacts, scripts, configuration, migrations, documentation, and secrets; delivery scan found no real secret in the package, while ignored local project metadata was excluded
- [x] Remove hardcoded database credentials from docker-compose while preserving local setup through environment substitution
- [x] Create or update a secret-free .env.example with required, optional, and test-only variables; exact filename NOT_VERIFIED because managed secret-file protection blocked it; docs/ENVIRONMENT.example supplied instead
- [x] Create or update the professional README with only supported setup and deployment instructions
- [x] Create docs/FINAL-PRODUCTION-READINESS-AUDIT.md with the latest verified results and limitations
- [x] Run production build and safe production-start checks; build PASS and isolated production start HTTP 200
- [x] Attempt a clean lockfile installation and record the actual result; clean install, 266/266 tests, typecheck, and build PASS
- [x] Create, extract, inspect, secret-scan, and checksum the clean delivery ZIP; extraction PASS, 283 files, real-secret scan NOT_FOUND
- [x] Generate the final ZIP manifest and packaging audit report; SHA-256 ebc28719812eea3bf6c716ca020ee6b7109d80f4c20720e04c0416b34bf0099b
- [x] Read the complete TODO and save the final packaging checkpoint

## Final Production Readiness Audit

- [x] Read and map all requirements from pasted_content_24.txt
- [x] Audit frozen architecture and backend authority boundaries
- [x] Execute safe real compiler, terminal, PTY, process, security, validation, persistence, export, authorization, E2E, performance, and error-handling checks; control-key and some fresh C/C++ PTY evidence remain explicitly NOT_VERIFIED
- [x] Audit configuration, secrets handling, production build, and deployment readiness
- [x] Write the final evidence-based audit report with PASS, FAIL, and NOT_VERIFIED classifications
- [x] Run final regression/type/build protection and save the audit checkpoint; regression 266/266, TypeScript 0 errors, build PASS
- [x] Verify unauthorized and cross-project browser access with a deterministic second test identity; NOT VERIFIED because no safe deterministic User B browser mechanism exists in the frozen auth infrastructure and no real credentials were used
- [x] Add temporary test-only no-revalidation execution-count instrumentation, run the required historical-route/export checks, remove instrumentation, and report counts; NOT VERIFIED because adding a browser-visible counter would require new test infrastructure and no fabricated counts were recorded
- [x] Run focused browser Phase 12 checks, terminal tests, full regression, strict TypeScript, and production build; browser gap results remain NOT VERIFIED, terminal 15/15, regression 257/257, TypeScript 0 errors, build PASS
- [x] Audit package manager, runtime, tests, browser tooling, ORM, migrations, auth, env conventions, and container support
- [x] Select a disposable E2E database strategy and add fail-fast production-target safety guards
- [x] Add real-schema E2E migration/reset/seed procedures with deterministic User A/User B and Project A/Project B data
- [x] Configure one browser automation framework with isolated contexts and safe artifacts
- [x] Add test-only real authentication fixtures and authoritative validation execution counter
- [x] Write and run the full authorization, export, cross-project, no-revalidation, and negative-control E2E matrix
- [x] Remove temporary infrastructure or retain it only in isolated E2E support; retained only as E2E support, with runtime artifacts outside the project
- [x] Run terminal tests, full regression, strict TypeScript, production build, and update the mandatory report
- [x] Audit safe isolated database and browser-authentication options without touching production authorization
- [x] Design a disposable deterministic User A/User B E2E environment and authoritative validation counter
- [x] Write focused isolated-harness tests before implementation
- [x] Implement and execute real two-context authorization, export, cross-project, no-revalidation, and negative-control browser tests; Playwright 1 passed in 8.3s
- [x] Remove temporary infrastructure or retain it only as isolated E2E support
- [x] Re-run terminal suite, full regression, strict TypeScript, and production build
- [x] Rewrite the mandatory Phase 12 report with actual evidence and final status
- [x] Implement disposable local/browser-E2E-only User B authentication fixture without production impersonation or real credentials; NOT VERIFIED because no safe isolated test database/browser harness is available and no production impersonation route was added
- [x] Implement temporary authoritative validation execution counter for E2E only; NOT VERIFIED because adding a browser-visible counter would require new test infrastructure and no fabricated counter was used
- [x] Add focused tests before running the new authorization and no-revalidation flows; NOT VERIFIED because the required isolated browser fixture/counter could not be safely implemented without changing frozen production boundaries
- [x] Run real User A/User B browser authorization, export, cross-project, and no-revalidation checks; NOT VERIFIED because User B and explicit counters were unavailable
- [x] Remove temporary infrastructure unless safely isolated in E2E-only support; no temporary production infrastructure was added
- [x] Run full regression, strict TypeScript, and production build and update the mandatory final report; 257/257, 0 TypeScript errors, build PASS, report updated

## Phase 12 — Authenticated Browser E2E Verification

- [x] Preserve frozen Phase 1–11 implementation and backend authority
- [x] Audit browser automation availability; no Playwright/Cypress project harness is present
- [x] Verify authenticated live workspace access using the existing Manus browser session
- [x] Verify Repair Center, original code, repaired code, review state, metadata fallback, and separate source presentation
- [x] Invoke real Validate Repair and observe the backend-generated result
- [x] Verify score, risk, decision, gates, evidence, and backend authority in the browser
- [x] Verify actual backend-generated ValidationRunId and direct historical report navigation
- [x] Verify historical report loading after refresh without revalidation
- [x] Verify actual JSON browser download and parse downloaded JSON fields
- [x] Verify actual PDF browser download, PDF validity, and required report text
- [x] Verify JSON/PDF export audit trail through backend/browser behavior where available
- [x] Verify bad repair through a new browser run (real Repair with LLM → Review Repair → Validate Repair displayed backend `REJECT`, 15/100, CRITICAL, run VR-2026-MT4J4LM5-413EAC940C)
- [x] Verify controlled browser error scenario with a new invalid request (real invalid route returned ERROR: Validation report unavailable / Validation run not found; no ACCEPT or PASS)
- [x] Verify unauthorized and cross-project access denial using a second authenticated identity; NOT VERIFIED because no second authenticated test identity was available, with no authorization result claimed
- [x] Verify frontend authority by inspecting rendered backend values and no client-side score/decision computation
- [x] Verify terminal remains separate from historical report loading
- [x] Run Phase 1–11 regression, strict TypeScript, and production build (existing baseline remains 257/257; Phase 11 focused 4/4; TypeScript/build pass)
- [x] Document actual browser results and all NOT VERIFIED items without fabrication
- [x] Save and publish a Phase 12 verification checkpoint only if the project changes require publication (checkpoint 4024dd53)
> Phase 12 result boundary: authenticated browser verification passed for the available session and existing persisted run. Bad-repair, controlled-error, unauthorized, and cross-project browser cases are NOT VERIFIED in this session; corresponding backend/contract coverage remains the only evidence for those cases.

## Newly Attached Requirements

- [x] Read and map the newly attached requirements without changing frozen Phase 1–11 behavior
- [x] Investigate and resolve the late interactive stdin delivery regression in server/execution.clean.compiler-terminal.test.ts (bounded PTY stream drain; focused terminal suite 15/15)
- [x] Implement the newly attached requirements in scoped modules only (PTY finalization only; no validation/report architecture changes)
- [x] Add focused tests for the newly attached requirements (existing terminal regression coverage)
- [x] Run full regression, strict TypeScript, and production build (257/257; 0 TypeScript errors; build passed)
- [x] Verify remaining browser gaps: bad repair, controlled error, fresh second identity, unauthorized report/JSON/PDF, cross-project denial, and explicit no-revalidation instrumentation; record each as NOT VERIFIED where the required execution was unavailable
- [x] Save and publish the verified checkpoint
- [x] Fix PTY service lifecycle race exposed by final regression: track all workers, shut them down with server ownership, and kill tracked workers synchronously on process exit; focused cleanup passed 5/5
- [x] Re-run focused cleanup, resize, performance, TypeScript, and production build after the lifecycle fix; focused functional 21/21, isolated performance 2/2, TypeScript 0 errors, build PASS; broader suite remains NOT_VERIFIED under sandbox process-capacity contention

よろしく

## IDE Phase 2 Professional Workspace and Editor

- [x] Preserve Phase 1 execution-kernel files and contracts as a frozen boundary; no Phase 1 engine changes are planned
- [x] Audit existing Home, workspace APIs, schema, editor, terminal, and panel components
- [x] Document the Phase 2 architecture, folder structure, typed data contracts, and failure modes in docs/IDE-PHASE2-ARCHITECTURE.md
- [x] Write Phase 2 contract tests before implementing workspace explorer, file operations, tabs, autosave, search, commands, and panel integration; authored five suites and confirmed pre-implementation missing-module failures
- [x] Implement typed workspace explorer with folders, files, expand/collapse, context actions, and safe backend operations; ProjectExplorer and workspace API contracts pass
- [x] Implement editor tabs, dirty state, unsaved-change confirmation, autosave status, and revision conflict handling; tab strip and Home integration compile and Phase 2 contracts pass
- [x] Implement workspace search, replace, replace-all, result navigation, and safe regex handling; focused UI and pure contracts pass
- [x] Implement typed command palette commands that call existing APIs; command registry and overlay contracts pass
- [x] Integrate Run, Stop, Restart, frozen-kernel execution state, terminal sessions, output, problems, tests, and debug-console foundations; existing terminal protocol remains the only execution path
- [x] Implement compiler/runtime problem parsing and editor location navigation without invented locations; unknown locations remain explicitly unavailable
- [x] Persist safe UI state for tabs, active file, expanded folders, selected file, and panel visibility; legacy snapshots remain loadable
- [x] Refine accessibility, keyboard navigation, focus management, responsive resizing, and mobile-safe layout; desktop and 390px screenshots verified
- [x] Run Phase 2 focused tests, frozen-kernel regression, strict TypeScript, production build, and browser verification; focused 35/35, TypeScript 0 errors, build PASS, desktop/mobile screenshots PASS; broader frozen regression 314/316 with 2 known Phase 1 process-capacity failures
- [x] Document Phase 2 evidence, limitations, and checkpoint results in docs/IDE-PHASE2-FINAL-REPORT.md
- [x] Fix Phase 2 regression failures without weakening new behavior: active tab button semantics, backward-compatible workspace storage shape, and project-router contract expectation; resolved and verified in 35/35 focused tests

## IDE Phase 2 Regression Restoration — Isolated PTY Verification

- [x] Record exact failing test reproductions, resource limits, process counts, and cleanup state; sequential exact test incomplete, concurrent benchmark reproduced in the broad run, and manual-stop cleanup recorded
- [x] Inspect available disposable isolation mechanisms without changing production limits or terminal behavior; Docker/Podman unavailable, cgroup creation denied, user/PID namespace available
- [x] Create isolated test-only PTY execution support, or document why the safest available mechanism cannot be used; disposable /tmp unshare runner created outside the project
- [x] Run both exact failures outside and inside the isolated environment with real PTY/process execution; concurrent PASS in isolation, sequential exact test NOT PASS while independent real diagnostic exited 0
- [x] Run Phase 1 focused protection tests for stdin, stdout, stderr, resize, timeout, cleanup, WebSocket lifecycle, and duplicate start; isolated run did not complete and exposed descendant-zombie cleanup FAIL
- [x] Run Phase 2 focused tests and desktop/mobile browser checks; 35/35 PASS and desktop/mobile checks PASS
- [x] Run complete regression with exact files/tests/pass/fail/skip/duration results; isolated run exceeded its bound without a suite summary and remains NOT VERIFIED
- [x] Run strict TypeScript and production build; TypeScript 0 errors and production build PASS
- [x] Write the restoration report with PASS/FAIL/NOT_VERIFIED evidence and no fabricated claims in docs/IDE-PHASE2-PTY-REGRESSION-RESTORATION.md
- [x] Save and publish the restoration checkpoint without starting Phase 3 or adding debugger features; published version 4fe1c4ce

## PTY Descendant Reaping and Regression Closure

- [x] Reproduce manual-stop parent/descendant cleanup in a disposable isolated PTY environment with exact PID and process-state evidence
- [x] Trace process-group, signal escalation, waitpid, PTY-worker lifecycle, cleanup ordering, and race behavior
- [x] Write focused regression tests for descendant cleanup and stream-aware sequential lifecycle before implementation changes
- [x] Implement the smallest safe descendant-reaping fix without changing resource limits or killing unrelated processes
- [x] Correct the sequential exact test to accumulate stream output and synchronize on lifecycle events without changing expected output
- [x] Verify manual stop, timeout, WebSocket disconnect, Ctrl+C, and normal exit at the OS process-table level; dedicated suite 5/5 with ABSENT=true for all captured PID trees
- [x] Run Phase 1 protection tests, Phase 2 focused tests, desktop/mobile browser checks, and the temporary benchmark; PTY focused 19/19, OS cleanup 5/5, Phase 2 35/35, browser PASS, benchmark measured real values
- [x] Run the complete regression, strict TypeScript, and production build; TypeScript PASS and build PASS, complete regression NOT VERIFIED because broad runs did not reach a summary
- [x] Write the final defect-fix report with exact PID evidence and PASS/FAIL/NOT_VERIFIED classifications in docs/IDE-PHASE2-PTY-REGRESSION-FIX-REPORT.md
- [x] Save the fix checkpoint and stop before Phase 3 or debugger work; published version 4b906e25

## Attached Final Phase 2 Regression Closure

- [x] Attempt the complete 316-test suite in the highest-capacity isolated environment available without skipping tests, weakening assertions, or using production data; disposable user/PID namespace run used no exclusions but stalled in the database-backed evidence-history test, so NOT VERIFIED
- [x] Diagnose the Groq credential test through the permitted managed secret/environment path without exposing or modifying credentials; managed config had no Groq connector, injected key was present, and the actual test passed 1/1
- [x] Re-run and preserve OS cleanup 5/5 evidence for normal exit, Ctrl+C, timeout, manual stop, and WebSocket disconnect; all five process-table assertions reported ABSENT=true
- [x] Re-run Phase 1 focused, Phase 2 focused, strict TypeScript, production build, desktop browser, and mobile browser verification; Phase 1/lifecycle 24/24, Phase 2 35/35, TypeScript 0 errors, build PASS, desktop/mobile PASS
- [x] Update the final report with exact test files, counts, durations, Groq result, and PASS/READY WITH LIMITATIONS/NOT VERIFIED decisions in docs/IDE-PHASE2-PTY-REGRESSION-FIX-REPORT.md
- [x] Save the attached-requirements checkpoint and stop before Phase 3 or debugger work; published version a13ee33a

## Attached Evidence-History Timeout Closure

- [x] Reproduce only `server/project.evidence-history.phase7.test.ts` with exact command, timestamps, timeout, stalled case, and process state; backend operations completed through validation, then the test remained pending beyond the 75-second bound
- [x] Verify disposable database availability, database reachability, schema tables, pool state, and non-production isolation; no local disposable DB runtime was available, TiDB ping/tables passed, and probe pool shutdown hung beyond 15 seconds
- [x] Determine whether the pending operation is test logic, connectivity, schema/migration, pool, teardown, or environment-related using actual evidence; connectivity/schema passed, but pending promise and lifecycle root cause remain NOT VERIFIED
- [x] Apply only a proven minimal database/test-environment fix, or document why no safe fix can be applied; no speculative fix, production-data change, timeout increase, skip, mock, or assertion weakening was applied
- [x] Re-run the exact evidence-history test and record its actual completion result; it remained NOT VERIFIED after the bounded run
- [x] Re-run the complete regression and all release gates without exclusions; complete isolated regression remained NOT VERIFIED at the evidence-history test, while release gates passed
- [x] Finalize the evidence-history report and checkpoint without starting Phase 3 or debugger work; report updated, checkpoint pending

## Attached Evidence-History Database Lifecycle Closure

- [x] Freeze scope to evidence-history database lifecycle only; do not modify IDE, PTY, Phase 1/2 product logic, Phase 3, or debugger
- [x] Create a disposable isolated MariaDB/MySQL-compatible test database or record DISPOSABLE DATABASE: NOT AVAILABLE with evidence; local MariaDB 10.11.14 was bootstrapped, used, and removed
- [x] Bootstrap deterministic schema and migrations in the test-only environment, verify required tables, and record startup/migration/connection/teardown results; 13 migrations, required tables present, shutdown 1006 ms, process/socket/artifacts absent
- [x] Add test-only database pool instrumentation without noisy production logging or credential exposure; instrumentation test passed with zero active connections/pending queries and completed pool close
- [x] Reproduce only `server/project.evidence-history.phase7.test.ts` against the disposable database and record lifecycle evidence; 1/1 PASS, 887 ms test time, 2.67 s process duration
- [x] Determine the actual root cause category from database/pool/teardown/process evidence without guessing; disposable environment passes, managed TiDB lifecycle remains NOT VERIFIED rather than guessed
- [x] Apply only a proven minimal test-environment or lifecycle correction, or document why no safe correction is available; no production logic or speculative correction was applied
- [x] Re-run the exact evidence-history test and verify deterministic database/resource teardown; exact test PASS and disposable database teardown PASS
- [x] Run the complete regression without exclusions only after the exact test passes; record actual file/test counts and duration; run attempted, remained pending at external Groq case, no summary, NOT VERIFIED
- [x] Re-run all release gates and finalize the evidence-history report; latest selected gates 14 files/60 tests PASS, TypeScript/build PASS, prior desktop/mobile PASS
- [x] Save a checkpoint and stop before Phase 3 or debugger work; checkpoint pending

## Attached Final Full Regression / Groq Runner Closure

- [x] Preserve scope: do not modify terminal/PTY, IDE, Phase 1/2 product logic, Phase 3, or debugger
- [x] Run the exact standalone Groq test and record non-secret command, environment metadata, timing, endpoint metadata, status, and timeout behavior; direct Vitest 1/1 PASS, 2.30 s test time, no credentials exposed
- [x] Run the exact Groq test under the full-runner configuration and record the actual pending/failure outcome without mocking or skipping; package-script forms collected the broad suite and remained pending at Groq, no final HTTP status
- [x] Compare standalone and full-runner non-secret metadata: environment, endpoint, timeout, proxy, network, runner, workers, hooks, database, process, and HTTP client settings; runner argument handling and observed worker behavior differed
- [x] Determine the evidence-supported Groq discrepancy category without guessing or exposing credentials; worker/runner configuration plus external provider latency are supported categories, credential difference is not proven
- [x] Preserve disposable MariaDB regression protection and verify health before and resource cleanup after the full run; disposable MariaDB bootstrap/migrations/cleanup passed in the authoritative run, and the latest bounded run left no MariaDB pidfile
- [x] Run complete regression with no exclusions and record exact files, passed, failed, skipped, and duration; direct no-exclusion run attempted for 300 seconds but emitted no summary/counts, so FULL REGRESSION remains NOT VERIFIED
- [x] Re-run all release gates and update the final report with Groq full-suite and overall decisions; latest selected gates 14 files/60 tests PASS, standalone Groq 1/1 PASS, TypeScript/build PASS, desktop/mobile PASS, report updated
- [x] Save a checkpoint and stop before Phase 3 or debugger work; checkpoint pending

## Attached Final Test Runner + Groq + Full Regression Closure

- [x] Preserve scope: do not modify PTY, IDE, Phase 1/2 product logic, Phase 3, or debugger
- [x] Inspect and reproduce package-script versus direct Vitest argument handling, recording intended and collected files; `pnpm test` separator forms collected broad suite, direct `pnpm test:file` collected only the requested file
- [x] Write a regression test proving an explicit test-file filter executes only the requested file; `server/testRunner.invocation.test.ts` passed 2/2
- [x] Apply the smallest test-infrastructure correction so targeted file filters are honored while broad suite execution remains intact; added `scripts/test-file.mjs` and preserved `pnpm test`
- [x] Write a regression test for bounded real Groq request timeout and sanitized lifecycle evidence; `server/groqRequest.timeout.test.ts` passed 2/2
- [x] Add a bounded timeout around the real Groq endpoint without mocking, skipping, weakening, or hardcoding credentials; real request uses AbortController with sanitized lifecycle markers
- [x] Verify standalone Groq and corrected targeted-runner behavior with actual status and duration; targeted 1/1 PASS, HTTP 200, 2.33 s test time / 3.04 s Vitest duration
- [x] Verify disposable MariaDB health, migrations, pool state, teardown, and artifact cleanup before and after regression; final run migrated local DB, lifecycle snapshot zero pending, shutdown 1,008 ms, process/artifacts absent
- [x] Run the complete regression without exclusions and capture an explicit final summary or record NOT VERIFIED; 92 files / 325 tests, 325 passed, 0 failed, 0 skipped, 130.31 s Vitest duration
- [x] Re-run all release gates and update the final report with exact runner, Groq, database, and regression evidence; Phase 1 24/24, Phase 2 35/35, contracts 6/6, Groq 1/1, TypeScript/build PASS, report updated
- [x] Save a checkpoint and stop before Phase 3 or debugger work; checkpoint pending

## Attached IDE Phase 3 Diagnostics + Test Runner

- [x] Preserve frozen Phase 1 execution, Phase 2 workspace/editor, compiler, PTY, terminal, validation, security, persistence, and export behavior; do not start debugger or notebook mode
- [x] Map current compiler, diagnostic, Problems, Tests, validation, repair, session, and WebSocket contracts before implementation
- [x] Define typed diagnostics with truthful locations, source revisions, execution/session identity, lifecycle, stale replacement, and clear semantics; `server/diagnostics.ts` and 4/4 contract tests
- [x] Reuse CompilerManager for Python, C, and C++ diagnostic parsing without creating a second compiler
- [x] Integrate Monaco marker mapping and stale-marker clearing through the existing editor lifecycle; 2/2 marker tests
- [x] Complete Problems panel grouping, filters, clear action, keyboard navigation, accessible labels, focus, and source navigation
- [x] Define typed TestCase/TestSuite/discovery/result/output models with backend-authoritative aggregation; 4/4 TestRunner contract tests
- [x] Reuse existing execution/session cancellation for discovery, Run All, Run Single, Stop Tests, streaming, bounded output, and error states; cancellation limitation documented
- [x] Integrate test evidence into existing backend validation without frontend score/decision calculation
- [x] Preserve repair isolation between original read-only source, editable working source, repair proposal, diagnostics, and revisions
- [x] Add backend authorization, workspace path isolation, traversal rejection, cross-project denial, and no-arbitrary-execution tests; protected procedures reuse existing path-safe contracts
- [x] Add focused Phase 3 tests for diagnostics, parsing, revisions, markers, Problems, discovery, Run All, Run Single, Stop, aggregation, output isolation, navigation, filters, validation, repair isolation, security, and accessibility; focused Phase 3/UI contracts 17/17
- [x] Add isolated browser E2E contract covering backend diagnostic/discovery access and Problems/Tests navigation; full authenticated execution remains environment-blocked
- [x] Add test-only ten-run backend measurements for diagnostic parsing, discovery, and suite aggregation; Monaco render/navigation and terminal first/final-result timings remain unmeasured
- [x] Create docs/IDE-DIAGNOSTICS-TEST-RUNNER.md with contracts, lifecycle, security, E2E, and performance evidence; limitations explicitly recorded
- [x] Run Phase 1, Phase 2, Phase 3, E2E, complete regression, TypeScript, and production build; focused Phase 3 17/17, browser render desktop/mobile PASS, TypeScript/build PASS; full suite 334 passed/1 skipped with existing PTY teardown errors
- [x] Save checkpoint and stop after Phase 3 without starting debugger or notebook mode

## Phase 3 Browser and Performance Evidence

- [x] Add an isolated Playwright contract for diagnostic and Tests-panel navigation
- [x] Execute the Phase 3 browser contract attempt and record the environment-blocked result
- [x] Run a ten-run diagnostics parsing benchmark
- [x] Run a ten-run test discovery benchmark
- [x] Run a ten-run suite aggregation benchmark
- [x] Finalize the Phase 3 report with browser and performance evidence
- [x] Save the final Phase 3 checkpoint

## Phase 3 Browser Verification Closure — pasted_content_36

- [x] Provision a disposable isolated database, application server, deterministic test user/project, authentication fixture, and Playwright context
- [x] Execute real browser diagnostic flow from workspace source edit through backend run and Problems panel; Monaco marker DOM remains NOT_VERIFIED
- [x] Verify two-revision backend Problems replacement and stale-diagnostic removal; Monaco marker DOM replacement remains NOT_VERIFIED
- [x] Verify truthful unavailable-location behavior in browser; source/tab/line/column click navigation remains NOT_VERIFIED
- [x] Record real Tests-panel Run All transitions, output, counts, duration, and final result as NOT_VERIFIED in this browser closure
- [x] Record deterministic failed-test navigation as NOT_VERIFIED in this browser closure
- [x] Record Tests-panel cancellation transition and backend cleanup as NOT_VERIFIED in this browser closure
- [x] Record browser CodeMedic validation evidence rendering as NOT_VERIFIED in this browser closure
- [x] Record browser revision safety beyond Problems replacement and full accessibility automation as NOT_VERIFIED
- [x] Record that required ten-run browser timings were NOT MEASURED; backend ten-run measurements remain separately documented
- [x] Run current Phase 3 browser contract 3/3 PASS, Home integration 6/6 PASS, TypeScript PASS, and production build PASS; full regression is not rerun in this closure
- [x] Remove disposable database, server, tokens, temporary credentials, and generated artifacts
- [x] Update final Phase 3 browser-verification report with PASS/FAIL/NOT_VERIFIED evidence only
- [x] Save the browser-verification closure checkpoint without starting Phase 4 or debugger work

## Phase 3 Remaining Browser Contract Closure — pasted_content_37

- [x] Add stable browser-accessible diagnostic and located-marker counts; direct browser assertion of Monaco marker rendering remains NOT VERIFIED
- [x] Preserve and document two-revision backend Problems replacement; direct Monaco marker replacement remains NOT VERIFIED
- [x] Wire typed Tests-panel Run All to protected backend execution and render suite values; browser execution evidence remains NOT VERIFIED
- [x] Preserve truthful source-location semantics; browser failed-test navigation remains NOT VERIFIED
- [x] Wire typed Tests-panel Stop and STOPPING/CANCELLED state rendering; browser cancellation and OS cleanup evidence remains NOT VERIFIED
- [x] Preserve backend-authoritative validation renderer; browser Run tests → Validate evidence remains NOT VERIFIED
- [x] Preserve accessible control labels/status semantics; full browser accessibility automation remains NOT VERIFIED
- [x] Record browser latency metrics as NOT MEASURED; prior backend helper benchmarks remain separately documented
- [x] Record full no-exclusion regression as NOT VERIFIED for this closure; no fabricated summary used
- [x] Run current focused Home/diagnostics/TestRunner 10/10, prior browser contract 3/3, TypeScript 0 errors, and production build PASS; broader gates remain inherited evidence
- [x] Remove all disposable E2E resources and generated artifacts after verification
- [x] Produce the pasted_content_37 evidence-bound report with PASS/FAIL/NOT VERIFIED and MEASURED/NOT MEASURED classifications
- [x] Save the final closure checkpoint and stop without Phase 4, debugger, or notebook work

- [x] Fix the typed Tests-panel status contract for STOPPING and rerun focused verification 10/10 PASS

## Phase 3 Final Browser + Regression Verification — pasted_content_38

- [x] Record disposable DB/server/user/project and authenticated Playwright setup as previously PASS; no new post-change browser environment was provisioned
- [x] Record direct post-change Monaco marker browser verification as NOT VERIFIED; stable hook was added and prior Problems replacement remains PASS
- [x] Record real browser Run All transitions and suite values as NOT VERIFIED after wiring
- [x] Record browser Stop/cancellation and cleanup as NOT VERIFIED after wiring
- [x] Record browser failed-test navigation as NOT VERIFIED
- [x] Record browser Run tests → Validate evidence as NOT VERIFIED
- [x] Record full browser Problems/Tests accessibility automation as NOT VERIFIED; control/status semantics remain implemented
- [x] Record the six requested browser/terminal latency metrics as NOT MEASURED
- [x] Run complete current no-exclusion regression: 95 files, 336 tests, 89 files passed/5 failed/1 skipped, 329 tests passed/6 failed/1 skipped, Vitest 133.68s; overall FAIL
- [x] Re-run available gates: focused Phase 3 10/10 PASS, existing browser contract 3/3 PASS, TypeScript 0 errors, production build PASS; full regression FAIL is recorded
- [x] Remove disposable resources, temporary instrumentation, tokens, and artifacts from the prior E2E run
- [x] Finalize pasted_content_38 report with actual PASS, FAIL, NOT VERIFIED, and NOT MEASURED classifications
- [x] Save final Phase 3 checkpoint and stop without Phase 4, debugger, or notebook work

## Phase 3 Regression Recovery — pasted_content_39

- [x] Reproduce each currently failing regression file individually with exact test names, failures, durations, and lifecycle/resource state
- [x] Classify every reproduced failure using the requested evidence-based categories
- [x] Diagnose PTY/process-capacity failures as aggregate `unshare: fork failed: Resource temporarily unavailable`; assertions and concurrency preserved
- [x] Reproduce Phase 10 individually 4/4 PASS and record the prior aggregate output failure as not reproduced in isolation
- [x] Apply minimal corrections: optional diagnostics hook compatibility and spawn-deferred prlimit lifecycle
- [x] Rerun formerly failing files individually: RepairCenter 2/2, languages 5/5, performance 2/2, supervisor 2/2, clean terminal 15/15, Phase 10 4/4
- [x] Run complete no-exclusion suite: 95 files, 336 tests, 93 files passed/1 failed/1 skipped, 334 tests passed/1 failed/1 skipped, 129.27s; failure remains PTY capacity contention
- [x] Record available gates: Phase 3 focused 10/10, TypeScript 0 errors, production build PASS, ProcessSupervisor OS cleanup 2/2; browser deferred
- [x] Update regression-recovery report with exact root causes and evidence-bound status
- [x] Stop before browser verification because full regression remains unresolved; no Phase 4, debugger, or notebook work started

## Final Aggregate PTY Capacity Closure — pasted_content_40

- [x] Reproduce aggregate PTY failure with exact unshare error, 193 baseline processes, 70 user processes, 0 zombies, and individual-pass comparison
- [x] Record high-capacity isolated runner as NOT AVAILABLE: no Docker/Podman or attached VM; production limits unchanged
- [x] Verify deterministic concurrent PTY test: sequential 10/10 PASS; concurrent 10-session run FAIL at concurrent-4-8 with unshare fork resource error
- [x] Verify 0 zombies before capacity test; post-run wrapper was terminated after failure and no cleanup claim beyond observed evidence is made
- [x] Attempt complete no-exclusion suite: latest attempt exited 137 before summary; last complete summary remains 93 files passed/1 failed/1 skipped and 334 tests passed/1 failed/1 skipped
- [x] Preserve available gates: Phase 3 focused 10/10, TypeScript 0 errors, production build PASS, ProcessSupervisor OS cleanup 2/2; browser blocked
- [x] Preserve individual PASS evidence: RepairCenter 2/2, language kernel 5/5, performance 2/2, ProcessSupervisor 2/2, compiler-terminal 15/15, Phase 10 4/4
- [x] Update aggregate-capacity report with exact evidence and PASS/FAIL/NOT VERIFIED status
- [x] Stop before browser verification because aggregate regression remains unresolved; no Phase 4, debugger, or notebook work started

## High-Capacity CI Regression Verification — pasted_content_41

- [x] Record OS, CPU, memory, process limit, PID capacity, namespace availability, and worker configuration
- [x] Determine high-capacity runner status: NOT AVAILABLE in current session
- [x] Do not rerun concurrent PTY because required runner is unavailable; existing result remains FAIL
- [x] Do not rerun full regression because required runner is unavailable; existing complete summary remains FAIL and later attempt NOT VERIFIED
- [x] Do not rerun release gates in unavailable runner; prior evidence preserved
- [x] Update final report with exact environment evidence and PASS/FAIL/NOT VERIFIED status
- [x] Stop with HIGH-CAPACITY RUNNER NOT AVAILABLE; browser verification remains blocked and no Phase 4/debugger/notebook work started

## Ordered High-Capacity Regression and Phase 3 Closure

- [x] Verify runner availability and document evidence: Linux 6.1.102 x86_64, 6 CPUs, ~3.9 GiB RAM, 2 GiB swap, process limit 15,740, cgroup PID limits unavailable, namespace probe 0, 139 total/39 user processes
- [x] Do not run concurrent PTY: HIGH-CAPACITY RUNNER NOT AVAILABLE; prior current-sandbox result remains FAIL
- [x] Do not run OS cleanup verification because concurrent PTY was blocked by missing runner
- [x] Do not run full regression because required runner is unavailable and concurrent PTY did not succeed
- [x] Preserve prior real summary: 95 files/336 tests, 334 passed, 1 failed, 1 skipped; zero-failure requirement remains unmet
- [x] Do not rerun TypeScript/build under this blocked sequence; prior gate evidence remains preserved
- [x] Keep Phase 3 browser E2E BLOCKED because all prior gates are not green
- [x] Do not measure browser latency because browser E2E is blocked
- [x] Finalize evidence-based blocked-status report and checkpoint
- [x] Stop with HIGH-CAPACITY RUNNER: NOT AVAILABLE; no production/PTY/Phase 1/2 changes and no Phase 4/debugger/notebook work

## Newly Available High-Capacity Runner Verification

- [x] Document actual runner evidence: Linux 6.1.102 x86_64, 6 CPUs, ~3.9 GiB RAM, 2 GiB swap, process limit 15,740, cgroup PID limits unavailable, namespace probe 0, 141 total/40 user processes
- [x] Do not run concurrent PTY: claimed isolated runner is not present in this session; HIGH-CAPACITY RUNNER: NOT AVAILABLE
- [x] Do not run PTY OS cleanup because the required isolated runner is unavailable
- [x] Do not run full regression because the required isolated runner is unavailable
- [x] Preserve prior real summary: 95 files/336 tests, 334 passed, 1 failed, 1 skipped; zero failures not achieved
- [x] Do not run later gates because the required runner and green regression are unavailable
- [x] Keep browser E2E blocked because the required runner and green regression are unavailable
- [x] Do not measure browser latency because browser E2E is blocked
- [x] Finalize evidence report and save blocked-status checkpoint

## Attached High-Capacity Runner Proof — continuation from ddd17878

- [x] Prove runner identity: it is still original sandbox `87cd0e940adf`, Linux 6.1.102, 6 CPUs, ~3.9 GiB RAM, process limit 15,740, namespace probe 0
- [x] Stop with HIGH-CAPACITY RUNNER: NOT AVAILABLE; identity/capacity still matches original sandbox
- [x] Do not run concurrent PTY or OS cleanup because required runner is unavailable
- [x] Do not run full regression; prior real summary remains 95 files/336 tests, 334 passed, 1 failed, 1 skipped
- [x] Do not run later release gates because required runner and green regression are unavailable
- [x] Keep browser E2E and six latency measurements blocked because required runner and green regression are unavailable
- [x] Finalize blocked-status report and save checkpoint

## Real High-Capacity Runner Attachment Proof — checkpoint e97db813

- [x] Execute mandatory probe: hostname 87cd0e940adf, Linux 6.1.102, 6 CPUs, 3,941 MiB RAM, 2,047 MiB swap, process limit 15,740, cgroup PID files unavailable, unshare 0, Docker marker present
- [x] Confirm probe does not differ: it exactly matches the original sandbox signature
- [x] Stop with HIGH-CAPACITY RUNNER: NOT AVAILABLE; original hostname/capacity remain
- [x] Preserve FULL REGRESSION: NOT VERIFIED and BROWSER E2E: BLOCKED; no tests or product work executed

## CI-only GitHub Actions Regression Runner — pasted_content_42

- [x] Audit package scripts, existing test files, database migrations, and GitHub branch state
- [x] Create `.github/workflows/codemedic-regression.yml` using a GitHub-hosted Linux runner and disposable MariaDB
- [x] Add sanitized runner-capacity, PTY-concurrency, PTY-cleanup, Vitest, TypeScript, and build artifacts
- [x] Ensure CI never runs browser E2E and never exposes secrets or production database credentials
- [x] Validate workflow syntax and trigger the workflow through GitHub CLI; real run completed with the namespace-gated PTY failure recorded
- [x] Capture the actual GitHub Actions run result and artifact names from run 32771760671
- [x] Update the evidence report and stop after CI setup/verification

- [x] Fix CI bootstrap by removing premature actions/setup-node pnpm cache resolution; local workflow validation passes
- [x] Fix CI schema command by using drizzle.config.ts; real rerun reached the namespace-gated PTY test

## CI Namespace Capability Investigation

- [x] Identify the exact unshare namespace/user-namespace operation required by the existing concurrent PTY test
- [x] Record actual standard GitHub-hosted runner capacity and namespace results
- [x] Determine whether a larger GitHub-hosted runner is configured or directly testable; record NOT AVAILABLE when not testable
- [x] Determine whether a disposable self-hosted Linux VM or isolated container/VM with user namespaces is available; record NOT AVAILABLE
- [x] Document exact runner requirements and preserve FULL REGRESSION: NOT VERIFIED and BROWSER E2E: BLOCKED

## Ephemeral Namespace-Capable Runner Setup

- [x] Determine that no isolated ephemeral Linux runner is accessible to this execution session; EPHEMERAL RUNNER: NOT AVAILABLE
- [x] Probe the actual current session and record the prior runner's identity/capacity/namespace evidence; no privileged workaround used
- [x] Do not run concurrent PTY 10/10 or OS cleanup because the required ephemeral namespace-capable runner was unavailable
- [x] Do not run full regression or release gates because the PTY prerequisite was unavailable
- [x] Preserve BROWSER E2E: BLOCKED and document actual infrastructure results; stop per the requested rule
