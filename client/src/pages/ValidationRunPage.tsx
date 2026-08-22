import { Link, useRoute } from "wouter";
import { ValidationReport } from "@/components/ValidationReport";
import { trpc } from "@/lib/trpc";

export default function ValidationRunPage() {
  const [, params] = useRoute<{ validationRunId: string }>("/validation/:validationRunId");
  const validationRunId = params?.validationRunId ?? "";
  const utils = trpc.useUtils();
  const report = trpc.workspace.getValidationRun.useQuery({ validationRunId }, { enabled: Boolean(validationRunId), retry: false });
  const audits = trpc.workspace.listValidationExportAudits.useQuery({ validationRunId }, { enabled: Boolean(validationRunId) && Boolean(report.data), retry: false });
  const download = async (format: "json" | "pdf") => { try { const result = format === "json" ? await utils.workspace.exportValidationJson.fetch({ validationRunId }) : await utils.workspace.exportValidationPdf.fetch({ validationRunId }); const anchor = document.createElement("a"); anchor.download = result.filename; anchor.href = format === "json" ? URL.createObjectURL(new Blob([result.content], { type: result.contentType })) : URL.createObjectURL(new Blob([Uint8Array.from(atob(result.content), character => character.charCodeAt(0)).buffer], { type: result.contentType })); anchor.click(); URL.revokeObjectURL(anchor.href); void audits.refetch(); } catch { /* the report remains read-only; backend errors are not converted into a fake download */ } };
  const error = report.error instanceof Error ? report.error.message : report.error ? "The historical validation report could not be loaded." : null;
  return <main className="validation-direct-page"><div className="validation-direct-header"><div><div className="report-eyebrow">CODEMEDIC AI</div><h1>Historical Validation Report</h1><p className="report-muted">Direct snapshot route · {validationRunId || "UNKNOWN run"}</p></div><Link href="/" className="validation-back-link">Back to workspace</Link></div><ValidationReport result={report.data?.result} error={report.isLoading ? null : error ?? (!report.data && validationRunId ? "Validation run not found." : null)} historical onExportJson={id => void download("json")} onExportPdf={id => void download("pdf")} audits={audits.data ?? []} /></main>;
}
