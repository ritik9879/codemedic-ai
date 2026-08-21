# CodeMedic AI — Validation Engine Phase 1 Report

## Scope and frozen modules

This phase changed only the validation architecture and the integrated decision boundary. Terminal, PTY, WebSocket terminal, compiler adapters, process execution, security UI, dashboard UI, LLM repair implementation, and unrelated APIs were treated as frozen. No terminal or compiler source was modified.

## Existing architecture audit

The LLM repair boundary is `server/repair/orchestrator.ts`. The strict repair path returns repaired files, an explanation, and a diff. Its system prompt prohibits compiling, executing, validating, scoring, security classification, and acceptance decisions. A legacy `repairAndValidate` helper still composes repair, validation, security, risk scoring, and verdict fields; the new Phase 1 path does not use model output as an authority for any of those fields.

Validation was already implemented in `server/validation/pipeline.ts` and `server/validation/evidence.ts`. Those modules perform backend syntax checks, execution, generated-test handling, coverage, mutation, differential, and security analysis. The audit found that the legacy evidence object also carried `validationScore`, `decision`, and `finalDecision`, and that `server/risk/score.ts` mixed validation booleans with security penalties. The new contracts and workflow decision adapter remove trust in those legacy decision fields for the structured Phase 1 path.

Security analysis remains an independent result from `server/security/analyzer.ts`. Existing persistence already stores validation and security artifacts separately. The integrated workflow now constructs a deterministic validation result and a separate security result before invoking the deterministic decision engine.

## Implemented architecture

The following backend contracts were added in `server/validation/contracts.ts`:

| Contract | Purpose |
|---|---|
| `RepairProposal` | Contains original code, repaired code, language, explanation, changed locations, and filtered repair metadata. Authoritative validation, security, score, and decision fields are removed. |
| `ValidationRequest` | Independently describes original/repaired code, language, test configuration, execution configuration, and validation configuration. |
| `ValidationEvidenceItem` | Records evidence type, status, details, observation time, and reproducible identifier. Allowed statuses are `PASS`, `FAIL`, `NOT_CONFIGURED`, `NOT_AVAILABLE`, and `ERROR`. |
| `ValidationResult` | Contains status, backend score, raw evidence, passed/failed/unavailable checks, errors, timestamp, validator version, and score breakdown. |
| `SecurityResult` | Remains separate from validation and carries its own score, risk level, and findings. |
| `DecisionResult` | Deterministically consumes `ValidationResult` and `SecurityResult` and emits `ACCEPT`, `REJECT`, or `NEEDS_REVIEW`. |

`server/validation/engine.ts` adds the backend `runValidationEngine` adapter. It accepts a `ValidationRequest`, receives observations from an injected backend observer, fills absent categories as `NOT_AVAILABLE`, and produces the authoritative `ValidationResult`. It has no LLM dependency.

`workspace.validateIndependent` was added to `server/routers.ts` as a protected backend procedure. The client cannot submit a validation score, validation status, security status, or final decision. The procedure adapts existing backend evidence into the new result contract and returns the backend-generated result.

The integrated workflow decision boundary in `server/workflow/integrated.ts` now maps existing backend evidence into the new deterministic validation contract and passes it, together with a separate security result, to `createDecision`. Legacy mocked workflow fixtures remain supported through a narrow compatibility guard only when structured evidence is absent; normal production evidence uses the new deterministic path.

Existing validation evidence now includes a stable trace identifier, validator version, and timestamp fields. The legacy evidence adapter uses a deterministic source fingerprint to preserve existing reproducibility tests; the new `ValidationResult` path records the actual observation timestamp.

## Deterministic scoring and decision rules

The Phase 1 score uses transparent category weights: syntax 10, compilation 10, execution 20, tests 20, regression 15, differential 10, coverage 10, and mutation 5. Only categories with `PASS` evidence contribute. `NOT_CONFIGURED` and `NOT_AVAILABLE` contribute zero and are recorded as missing evidence. A result with any failed or errored evidence is `INVALID`; a result with insufficient evidence and no failure is `INCONCLUSIVE`; only complete passing evidence is `VALID`.

Security never changes `ValidationResult.validationScore`. A critical security finding deterministically rejects the repair. High security risk rejects; other incomplete or non-low-risk conditions produce review reasons as appropriate. The LLM cannot provide or override any of these values.

## Tests added and verification

New file: `server/validation/independentArchitecture.phase1.test.ts`. It covers repair-proposal field isolation, unavailable evidence scoring, `INCONCLUSIVE` status, compilation failure, security-score separation, backend decision ownership, and the observation-only ValidationEngine adapter.

The scoped validation/workflow/risk suite passed:

```text
Test Files  4 passed (4)
Tests       22 passed (22)
TypeScript  0 errors
```

The expanded Phase 1 contract suite passed:

```text
Test Files  1 passed (1)
Tests       7 passed (7)
TypeScript  0 errors
```

The production build completed successfully after the architecture changes. The build emitted only the existing bundle-size warning for chunks larger than 500 kB.

The final full regression run completed with:

```text
Test Files  3 failed | 51 passed (54)
Tests       15 failed | 191 passed (206)
```

All remaining failures were in frozen PTY/terminal integration tests (`execution.clean.compiler-terminal.test.ts`, `execution/terminal.rebuild.phase.test.ts`, and `execution/process.cleanup.os.test.ts`) reporting `PTY service failed to start` or dependent timeouts after the sandbox restore. Toolchain-dependent validation failures were resolved by restoring sandbox-only gcc/g++, clang/clang++, JDK, pytest, and coverage packages; no project code or tests were modified for that restoration. The scoped validation suite is green, but the overall project regression is not green because the frozen PTY runtime is unavailable in this restored sandbox state.

## Remaining limitations

This is Phase 1, not research-grade validation. Advanced coverage, mutation quality, differential testing, regression-suite execution, and language-specific test oracles remain capability-dependent. The new API boundary is backend-authoritative, but the existing legacy `workspace.validate` response and legacy risk scorer remain for backward compatibility and should be deprecated in a later phase. The current full regression cannot be certified until the restored sandbox can start the frozen PTY service; this report makes no claim that those terminal tests pass in the current environment.
