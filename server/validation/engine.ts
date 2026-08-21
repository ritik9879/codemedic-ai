import { buildValidationResult, type EvidenceStatus, type ValidationEvidenceItem, type ValidationRequest, type ValidationResult } from "./contracts";

export type ValidationObservation = {
  syntax?: { status: EvidenceStatus; details: string };
  compilation?: { status: EvidenceStatus; details: string };
  execution?: { status: EvidenceStatus; details: string };
  tests?: { status: EvidenceStatus; details: string };
  regression?: { status: EvidenceStatus; details: string };
  differential?: { status: EvidenceStatus; details: string };
  coverage?: { status: EvidenceStatus; details: string };
  mutation?: { status: EvidenceStatus; details: string };
};

export type ValidationEngineDependencies = {
  observe: (request: ValidationRequest) => Promise<ValidationObservation>;
  now?: () => number;
  validatorVersion?: string;
};

const categories = ["syntax", "compilation", "execution", "tests", "regression", "differential", "coverage", "mutation"] as const;

type Category = (typeof categories)[number];

export async function runValidationEngine(request: ValidationRequest, dependencies: ValidationEngineDependencies): Promise<ValidationResult> {
  const observed = await dependencies.observe(request);
  const observedAt = dependencies.now?.() ?? Date.now();
  const evidence: ValidationEvidenceItem[] = categories.map((category: Category) => {
    const item = observed[category];
    return {
      evidenceType: category,
      status: item?.status ?? "NOT_AVAILABLE",
      details: item?.details ?? `${category} evidence was not produced by the independent backend adapter.`,
      observedAt,
      reproducibleId: `${dependencies.validatorVersion ?? "phase1"}-${category}-${observedAt}`,
    };
  });
  return buildValidationResult({ validationRunId: `vr_${observedAt}_${Math.random().toString(36).slice(2, 10)}`, language: request.language, validatorVersion: dependencies.validatorVersion ?? "phase1", evidence, timestamp: observedAt });
}
