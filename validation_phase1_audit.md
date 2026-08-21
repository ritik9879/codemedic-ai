# CodeMedic AI Validation Engine Phase 1 Audit

## Existing boundaries

The repair proposal boundary is `server/repair/orchestrator.ts`. The strict repair path already asks the model for only `repairedFiles` and `explanation`, validates the response shape, and computes a diff. However, the legacy `repairAndValidate` function in the same file still composes repair, validation, security, risk scoring, and a final verdict in one return object. That legacy object exposes authoritative-looking fields alongside the repair proposal and should not be used as the Phase 1 trust boundary.

The current validation execution paths are `server/validation/pipeline.ts` and `server/validation/evidence.ts`. The pipeline produces syntax, execution, and stage summaries. The evidence builder performs backend syntax checks, sandbox execution, generated-test handling, coverage, mutation, differential, and security analysis. The evidence builder also currently calculates a validation score and a final decision in the same broad report object.

The current public API exposes `workspace.basicValidate` and `workspace.validate` in `server/routers.ts`. `workspace.validate` calls `buildValidationEvidence` and persists its returned object as validation history. The current API is backend-owned, but its returned object contains legacy `decision`, `finalDecision`, `validationScore`, and security findings together.

The current security boundary is `server/security/analyzer.ts`, which already returns an independent `SecurityReport` with findings, a security score, risk level, parser status, and remediation. Storage also keeps validation and security artifacts in separate fields.

The current legacy risk boundary is `server/risk/score.ts`. `calculateRisk` subtracts security severity penalties directly from a validation-derived score and emits one combined verdict. This violates the Phase 1 separation requirement and must be isolated from the new authoritative validation score.

The current integrated decision boundary is `server/workflow/integrated.ts`. It independently invokes validation and security after repair, but its local `decide` function currently trusts `evidence.finalDecision` or `evidence.decision` and only adds a critical-security veto. It also uses loose casts while assembling the final report. The Phase 1 DecisionEngine must replace this trust in validation-provided final decisions with deterministic consumption of a `ValidationResult` and separate `SecurityResult`.

## Trust findings

The strict repair prompt explicitly prohibits the LLM from compiling, executing, validating, scoring, classifying, or deciding acceptance. The legacy repair-and-validate path nevertheless returns validation, security, score, and verdict fields from one workflow function, so type-level and integration-level tests are required to prove that those fields cannot be sourced from model output.

No current validation path calls the LLM to ask whether repaired code is correct. Validation evidence is produced by backend execution and analysis functions. The main architectural weakness is not direct LLM validation; it is the coexistence of legacy combined scoring and evidence objects that carry final-decision fields.

## Phase 1 changes required

The new architecture will introduce strict internal contracts for `RepairProposal`, `ValidationRequest`, `ValidationEvidenceItem`, `ValidationResult`, `SecurityResult` references, and `DecisionResult`. The score will be calculated only from explicit evidence categories that are available and configured. `NOT_CONFIGURED` and `NOT_AVAILABLE` will not contribute positive points. Insufficient evidence will produce `INCONCLUSIVE`, not `VALID`.

The existing terminal, PTY, WebSocket terminal, compiler adapters, process execution, security UI, dashboard UI, LLM repair implementation, and unrelated APIs are frozen. Advanced coverage, mutation, differential, and advanced security capabilities remain explicit evidence statuses rather than being expanded in this phase.
