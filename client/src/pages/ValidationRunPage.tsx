import { Link, useRoute } from "wouter";
import { ValidationReport } from "@/components/ValidationReport";
import { trpc } from "@/lib/trpc";

export default function ValidationRunPage() {
  const [, params] = useRoute<{ validationRunId: string }>("/validation/:validationRunId");
  const validationRunId = params?.validationRunId ?? "";
  const report = trpc.workspace.getValidationRun.useQuery({ validationRunId }, { enabled: Boolean(validationRunId), retry: false });
  const error = report.error instanceof Error ? report.error.message : report.error ? "The historical validation report could not be loaded." : null;
  return <main className="validation-direct-page"><div className="validation-direct-header"><div><div className="report-eyebrow">CODEMEDIC AI</div><h1>Historical Validation Report</h1><p className="report-muted">Direct snapshot route · {validationRunId || "UNKNOWN run"}</p></div><Link href="/" className="validation-back-link">Back to workspace</Link></div><ValidationReport result={report.data?.result} error={report.isLoading ? null : error ?? (!report.data && validationRunId ? "Validation run not found." : null)} historical /></main>;
}
