import React, { useEffect, useMemo, useRef, useState } from "react";
import Editor from "@monaco-editor/react";
import { Terminal } from "xterm";
import { FitAddon } from "xterm-addon-fit";
import { startLogin } from "@/const";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { createFile, deleteFile as deleteIdeFile, editorOptions, languageForPath, nextFilePath, openFile, renameFile as renameIdeFile, saveFile, setFileLanguage, type IdeFile } from "@/lib/ideModel";
import { loadWorkspace, saveWorkspace } from "@/lib/workspaceStorage";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Play, Sparkles, ShieldCheck, Folder, FileCode2, Plus, Save, History, ChevronRight, Terminal as TerminalIcon, X, RotateCcw } from "lucide-react";

const starter: IdeFile = { path: "main.py", content: "name = input(\"What is your name? \")\nprint(f\"Hello, {name}!\")", language: "python" };
const languages = ["python", "c", "cpp"] as const;
type FileItem = IdeFile;

type Verdict = "PASS" | "REVIEW" | "REJECT";
function verdictClass(verdict?: Verdict | null) { return verdict === "PASS" ? "verdict-pass" : verdict === "REJECT" ? "verdict-reject" : "verdict-review"; }
const WORKSPACE_STORAGE_KEY = "codemedic.ide.workspace.v1";

function TerminalView({ output, onInput }: { output: string; onInput: (data: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<Terminal | null>(null);
  const inputRef = useRef(onInput);
  const previousOutput = useRef("");
  inputRef.current = onInput;
  useEffect(() => {
    if (!ref.current) return;
    const terminal = new Terminal({ convertEol: true, disableStdin: false, cursorBlink: true, fontFamily: "JetBrains Mono, monospace", fontSize: 12, theme: { background: "#11151d", foreground: "#c7d0dc", green: "#75e0a0", red: "#f28c8c" } });
    const fit = new FitAddon(); terminal.loadAddon(fit); terminal.open(ref.current); fit.fit(); terminalRef.current = terminal;
    const subscription = terminal.onData(data => inputRef.current(data));
    return () => { subscription.dispose(); terminal.dispose(); terminalRef.current = null; };
  }, []);
  useEffect(() => {
    const terminal = terminalRef.current; if (!terminal) return;
    if (!output) { terminal.clear(); terminal.write("Waiting for execution output..."); previousOutput.current = ""; return; }
    const delta = output.startsWith(previousOutput.current) ? output.slice(previousOutput.current.length) : output;
    if (delta) terminal.write(delta.replaceAll("\n", "\r\n"));
    previousOutput.current = output;
  }, [output]);
  return <div className="terminal-shell"><div ref={ref} className="terminal" /></div>;
}

export default function Home() {
  const { user, loading, isAuthenticated } = useAuth();
  const [files, setFiles] = useState<FileItem[]>(() => { const saved = loadWorkspace(window.localStorage, WORKSPACE_STORAGE_KEY); return saved?.files ?? [starter]; });
  const [activePath, setActivePath] = useState(() => loadWorkspace(window.localStorage, WORKSPACE_STORAGE_KEY)?.activePath ?? starter.path);
  const [language, setLanguage] = useState<(typeof languages)[number]>("python");
  const [stdin, setStdin] = useState("");
  const [error, setError] = useState("NameError: name 'user_name' is not defined");
  const [output, setOutput] = useState("");
  const [activePanel, setActivePanel] = useState<"terminal" | "repair" | "evidence" | "security" | "history">("terminal");
  const [selectedResult, setSelectedResult] = useState<any>(null);
  const [selectedModel, setSelectedModel] = useState("openai/gpt-oss-20b");
  const utils = trpc.useUtils();
  const history = trpc.workspace.listHistory.useQuery(undefined, { enabled: isAuthenticated });
  const repairModels = trpc.workspace.repairModels.useQuery(undefined, { enabled: isAuthenticated });
  const repairHistory = trpc.workspace.listRepairHistory.useQuery(undefined, { enabled: isAuthenticated });
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [terminalStatus, setTerminalStatus] = useState("idle");
  const terminalSocket = useRef<WebSocket | null>(null);
  const create = trpc.workspace.create.useMutation();
  const save = trpc.workspace.save.useMutation();
  const run = trpc.workspace.run.useMutation();
  const repair = trpc.workspace.repair.useMutation();
  const validateProcedure = (trpc.workspace as any).validate;
  const validate = validateProcedure?.useMutation?.();
  const securityProcedure = (trpc.workspace as any).securityAnalyze;
  const securityAnalyze = securityProcedure?.useMutation?.();
  const activeFile = openFile(files, activePath) ?? files[0];
  useEffect(() => { try { saveWorkspace(window.localStorage, WORKSPACE_STORAGE_KEY, files, activePath); } catch { /* browser storage can be unavailable */ } }, [files, activePath]);
  useEffect(() => { const active = openFile(files, activePath); if (active && active.language !== language) setLanguage(active.language); }, [activePath, files]);

  const saveCurrent = (nextContent: string) => setFiles(current => saveFile(current, activePath, nextContent));
  const changeLanguage = (next: (typeof languages)[number]) => { setLanguage(next); setFiles(current => setFileLanguage(current, activePath, next)); };
  const ensureSession = async () => {
    if (language === "c") return null;
    if (sessionId) return sessionId;
    const created = await create.mutateAsync({ title: `${language} repair workspace`, language, files, activePath });
    const id = created?.session.id;
    if (id) setSessionId(id);
    return id;
  };
  const handleSave = async () => { if (language === "c") return; const id = await ensureSession(); if (id) await save.mutateAsync({ sessionId: id, title: `${language} repair workspace`, language, files, activePath }); await utils.workspace.listHistory.invalidate(); };
  const handleRun = async () => { if (language !== "c") { await handleSave(); } terminalSocket.current?.close(); const protocol = window.location.protocol === "https:" ? "wss" : "ws"; const socket = new WebSocket(`${protocol}://${window.location.host}/api/terminal`); terminalSocket.current = socket; setOutput(""); setTerminalStatus("connecting"); setActivePanel("terminal"); socket.onopen = () => { setTerminalStatus("running"); socket.send(JSON.stringify({ type: "start", language, files, timeoutMs: 10000 })); }; socket.onmessage = event => { const message = JSON.parse(event.data); if (message.type === "started" && stdin) socket.send(JSON.stringify({ type: "input", data: stdin })); if (message.type === "stdout" || message.type === "stderr") setOutput(current => current + message.data); if (message.type === "compile_error" || message.type === "error") { setOutput(current => current + `\\n${message.message}\\n`); setTerminalStatus("error"); } if (message.type === "timeout") { setOutput(current => current + "\\n[CodeMedic] Process timed out and was terminated.\\n"); setTerminalStatus("timeout"); } if (message.type === "terminated") setTerminalStatus("terminated"); if (message.type === "exit") setTerminalStatus(`exited (${message.code ?? "signal"})`); }; socket.onerror = () => { setTerminalStatus("error"); setOutput(current => current + "\\n[CodeMedic] Terminal connection failed.\\n"); }; socket.onclose = () => { terminalSocket.current = null; }; };
  const handleTerminate = () => { terminalSocket.current?.send(JSON.stringify({ type: "terminate" })); terminalSocket.current?.close(); setTerminalStatus("terminated"); };
  const handleRepair = async () => { if (language === "c") return; const id = await ensureSession(); if (!id) return; await handleSave(); const result = await repair.mutateAsync({ sessionId: id, error, stdin, model: selectedModel as any }); const evidence = validate ? await validate.mutateAsync({ sessionId: id, stdin, files: result.repairedFiles }) : undefined; const security = securityAnalyze ? await securityAnalyze.mutateAsync({ sessionId: id, files: result.repairedFiles }) : undefined; setSelectedResult({ ...result, originalFiles: files, evidence, security }); setActivePanel("repair"); await utils.workspace.listHistory.invalidate(); await repairHistory.refetch(); };
  const reopen = async (id: number) => { const bundle = await utils.workspace.get.fetch({ sessionId: id }); if (!bundle) return; setSessionId(id); setLanguage(bundle.session.language as any); setFiles(bundle.files.map(file => ({ path: file.path, content: file.content, language: languageForPath(file.path) }))); setActivePath(bundle.files.find(file => file.isActive)?.path ?? bundle.files[0]?.path ?? "main.py"); setSelectedResult(bundle.results[0] ?? null); };
  const reopenRepairHistory = async (id: number) => { const item = await utils.workspace.getRepairHistory.fetch({ historyId: id }); if (item) { setSelectedResult(item); setActivePanel("repair"); } };
  const addFile = () => { const path = nextFilePath(files, language); const result = createFile(files, path, language); setFiles(result.files); setActivePath(result.activePath); };
  const persistFiles = async (nextFiles: FileItem[], nextActivePath = activePath) => { if (language === "c") return; const id = await ensureSession(); if (id) await save.mutateAsync({ sessionId: id, title: `${language} repair workspace`, language, files: nextFiles, activePath: nextActivePath }); await utils.workspace.listHistory.invalidate(); };
  const renameFile = async (path: string) => { const next = window.prompt("Rename file", path); if (!next || next === path) return; try { const result = renameIdeFile(files, path, next); setFiles(result.files); setActivePath(result.activePath); await persistFiles(result.files, result.activePath); } catch { return; } };
  const deleteFile = async (path: string) => { try { const result = deleteIdeFile(files, path, activePath); setFiles(result.files); setActivePath(result.activePath); await persistFiles(result.files, result.activePath); } catch { return; } };

  if (loading) return <div className="splash"><Loader2 className="spin" /><span>Preparing your workspace</span></div>;
  if (!isAuthenticated) return <div className="landing"><div className="landing-grid" /><div className="brand-mark">CM</div><div className="landing-copy"><span className="eyebrow">VALIDATED LLM PROGRAM REPAIR</span><h1>Make broken code<br /><em>trustworthy.</em></h1><p>CodeMedic AI turns an error into an evidence-backed repair. Edit, execute, validate, and review every change in one disciplined workspace.</p><Button size="lg" onClick={() => startLogin()}><Sparkles size={16} /> Enter workspace <ChevronRight size={16} /></Button></div><div className="landing-foot"><span>MONACO IDE</span><span>SANDBOXED EXECUTION</span><span>INDEPENDENT VALIDATION</span><span>SECURITY-FIRST</span></div></div>;

  return <div className="app-shell">
    <header className="topbar"><div className="brand"><div className="brand-mark small">CM</div><div><strong>CodeMedic</strong><span>AI REPAIR WORKSPACE</span></div></div><div className="topbar-actions"><div className="user-pill"><span className="status-dot" />{user?.name ?? user?.email ?? "Authenticated"}</div></div></header>
    <main className="workspace-grid">
      <aside className="sidebar left-sidebar"><div className="section-label">PROJECT</div><div className="project-row"><Folder size={15} /><span>untitled-project</span><ChevronRight size={14} /></div><div className="file-list">{files.map(file => <div key={file.path} className={`file-row ${file.path === activePath ? "active" : ""}`}><button className="file-open" onClick={() => setActivePath(file.path)}><FileCode2 size={14} /><span>{file.path}</span></button><button className="file-action" onClick={() => renameFile(file.path)} title="Rename">↗</button><button className="file-action" onClick={() => deleteFile(file.path)} title="Delete">×</button></div>)}<button className="add-file" onClick={addFile}><Plus size={14} /> New file</button></div><div className="sidebar-bottom"><div className="section-label">SESSION</div><button className={`nav-row ${activePanel === "history" ? "selected" : ""}`} onClick={() => setActivePanel("history")}><History size={15} /> Repair history <span className="nav-count">{history.data?.length ?? 0}</span></button></div></aside>
      <section className="editor-column"><div className="editor-toolbar"><div className="tabs">{files.map(file => <button key={file.path} className={`tab ${file.path === activePath ? "active" : ""}`} onClick={() => setActivePath(file.path)}>{file.path}<span onClick={event => { event.stopPropagation(); deleteFile(file.path); }}><X size={12} /></span></button>)}</div><div className="toolbar-actions"><Select value={language} onValueChange={value => changeLanguage(value as (typeof languages)[number])}><SelectTrigger className="language-select"><SelectValue /></SelectTrigger><SelectContent>{languages.map(item => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent></Select><Button variant="ghost" size="sm" onClick={handleSave} disabled={save.isPending || create.isPending}><Save size={15} /> Save</Button><Button size="sm" onClick={handleRun} disabled={terminalStatus === "connecting" || terminalStatus === "running"}><Play size={14} /> {terminalStatus === "running" ? "Running" : "Run"}</Button>{terminalStatus === "running" && <Button variant="outline" size="sm" onClick={handleTerminate}>Stop</Button>}</div></div><div className="editor-wrap"><Editor theme="vs-dark" language={language} value={activeFile?.content ?? ""} onChange={value => saveCurrent(value ?? "")} options={{ ...editorOptions, fontSize: 14, lineHeight: 24, padding: { top: 18 }, roundedSelection: false, scrollBeyondLastLine: false, tabSize: 2 }} /></div><div className="bottom-panel"><div className="panel-tabs"><button className={activePanel === "terminal" ? "active" : ""} onClick={() => setActivePanel("terminal")}><TerminalIcon size={14} /> Terminal</button><button className={activePanel === "repair" ? "active" : ""} onClick={() => setActivePanel("repair")}><Sparkles size={14} /> Repair result {repair.isPending && <Loader2 className="spin" size={13} />}</button><button className={activePanel === "evidence" ? "active" : ""} onClick={() => setActivePanel("evidence")}><ShieldCheck size={14} /> Evidence {validate?.isPending && <Loader2 className="spin" size={13} />}</button><button className={activePanel === "security" ? "active" : ""} onClick={() => setActivePanel("security")}><ShieldCheck size={14} /> Security {securityAnalyze?.isPending && <Loader2 className="spin" size={13} />}</button><button className={activePanel === "history" ? "active" : ""} onClick={() => setActivePanel("history")}><History size={14} /> History</button></div>{activePanel === "terminal" && <div className="panel-content terminal-panel"><div className="input-label">INTERACTIVE TERMINAL <span>Type directly in the terminal; stdin is streamed over WebSocket</span></div><Input aria-label="Program input" value={stdin} onChange={event => setStdin(event.target.value)} /><div className="terminal-status">{terminalStatus}</div><TerminalView output={output} onInput={data => terminalSocket.current?.send(JSON.stringify({ type: "input", data }))} /></div>}{activePanel === "repair" && <RepairResult result={selectedResult} />}{activePanel === "evidence" && <ValidationEvidencePanel evidence={selectedResult?.evidence} />}{activePanel === "security" && <SecurityPanel report={selectedResult?.security} />}{activePanel === "history" && <HistoryPanel items={history.data ?? []} onOpen={reopen} />}</div></section>
      <aside className="sidebar right-sidebar"><div className="repair-header"><div><div className="section-label">PHASE 4 · LLM REPAIR</div><h2>Repair Center</h2></div><div className="ai-orbit"><Sparkles size={15} /></div></div><p className="muted">Choose a Groq model and ask it to propose a repair. The LLM only returns repaired code and an explanation; validation remains independent.</p><label className="input-label">MODEL</label><Select value={selectedModel} onValueChange={setSelectedModel}><SelectTrigger aria-label="Repair model" className="language-select"><SelectValue /></SelectTrigger><SelectContent>{(repairModels.data ?? ["openai/gpt-oss-20b", "llama-3.3-70b-versatile", "llama-3.1-8b-instant", "qwen/qwen3.6-27b"]).map(item => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent></Select><label className="input-label">ERROR MESSAGE</label><Textarea value={error} onChange={event => setError(event.target.value)} className="error-input" rows={5} /><Button className="repair-button" onClick={handleRepair} disabled={repair.isPending}><Sparkles size={16} />{repair.isPending ? "Repairing with LLM…" : "Repair with LLM"}</Button><div className="repair-history-mini"><div className="section-label">REPAIR HISTORY</div>{repairHistory.data?.length ? repairHistory.data.slice(0, 4).map(item => <button key={item.id} className="history-mini-row" onClick={() => reopenRepairHistory(item.id)}><span>{item.model}</span><small>{new Date(item.createdAt).toLocaleString()}</small></button>) : <span className="muted">No LLM repairs yet.</span>}</div></aside>
    </main>
  </div>;
}

function PipelineItem({ icon, title, text, done }: { icon: string; title: string; text: string; done: boolean }) { return <div className={`pipeline-item ${done ? "done" : ""}`}><span className="pipeline-icon">{done ? "✓" : icon}</span><div><strong>{title}</strong><span>{text}</span></div></div>; }
function RepairResult({ result }: { result: any }) { if (!result) return <div className="empty-state"><Sparkles size={24} /><strong>No repair generated yet</strong><span>Use Repair Center to generate a code-only candidate and explanation.</span></div>; const originalFiles = result.originalFiles ?? []; const repairedFiles = result.repairedFiles ?? []; return <div className="result-grid"><div className="result-summary"><div className="result-title"><Badge variant="outline">{result.model ?? "Groq model"}</Badge><span>Repair proposal</span>{result.evidence && <button className={`verdict-badge ${verdictClass(result.evidence.decision)}`} onClick={() => undefined}>Validation: {result.evidence.decision}</button>}</div><p>{result.explanation}</p></div><div className="comparison-grid"><div className="result-section"><div className="result-section-heading">ORIGINAL CODE</div>{originalFiles.map((file: any) => <pre key={file.path} className="code-compare"><code>{file.content}</code></pre>)}</div><div className="result-section"><div className="result-section-heading">REPAIRED CODE</div>{repairedFiles.map((file: any) => <pre key={file.path} className="code-compare repaired"><code>{file.content}</code></pre>)}</div></div><div className="result-section"><div className="result-section-heading">REPAIR EXPLANATION</div><p className="repair-explanation">{result.explanation}</p></div><div className="result-section diff-section"><div className="result-section-heading">SIDE-BY-SIDE DIFF</div><pre>{result.diff}</pre></div></div>; }
function ValidationEvidencePanel({ evidence }: { evidence: any }) {
  if (!evidence) return <div className="empty-state"><ShieldCheck size={24} /><strong>No validation evidence yet</strong><span>Run a repair to generate independent evidence and a reasoned decision.</span></div>;
  const stage = (label: string, status: string, detail: string) => <div className="evidence-stage"><div><strong>{label}</strong><span>{detail}</span></div><Badge variant="outline" className={status === "PASS" ? "verdict-pass" : status === "FAIL" ? "verdict-reject" : "verdict-review"}>{status}</Badge></div>;
  return <div className="evidence-panel"><div className="evidence-head"><div><div className="result-section-heading">VALIDATION EVIDENCE</div><h3 className={verdictClass(evidence.decision)}>Decision: {evidence.decision}</h3></div><div className="evidence-score"><strong>{evidence.reliabilityScore}</strong><span>/ 100 reliability</span></div></div>{stage("Syntax", evidence.syntax.status, evidence.syntax.report)}{stage("Execution", evidence.execution.status, `${evidence.execution.report} Exit ${evidence.execution.exitCode ?? "unavailable"}; ${evidence.execution.durationMs}ms.`)}{stage("Generated tests", evidence.testSanitization.status, `${evidence.generatedTests.count} deterministic cases: ${evidence.generatedTests.categories.join(", ")}.`)}{stage("Test output", evidence.testExecution.status, `${evidence.testExecution.passed}/${evidence.testExecution.count} passed.`)}{stage("Coverage report", evidence.coverage.status, `${evidence.coverage.report} Statement: ${evidence.coverage.statement ?? "unavailable"}%; Branch: ${evidence.coverage.branch ?? "unavailable"}%; Function: ${evidence.coverage.function ?? "unavailable"}%.`)}{stage("Mutation report", evidence.mutation.status, evidence.mutation.report)}{stage("Differential testing", evidence.differential.status, evidence.differential.report)}{stage("Execution logs", evidence.testExecution.status, evidence.testExecution.logs)}<div className="evidence-block"><div className="result-section-heading">GENERATED TESTS</div><pre className="evidence-code">{evidence.generatedTests.files.map((file: any) => `# ${file.path}\n${file.content}`).join("\n")}</pre></div><div className="evidence-block"><div className="result-section-heading">SECURITY FINDINGS</div>{evidence.securityFindings.length ? evidence.securityFindings.map((finding: any) => <p key={`${finding.file}:${finding.line}:${finding.rule}`}><strong>{finding.severity} · {finding.rule}</strong> at {finding.file}:{finding.line}. {finding.message} Remediation: {finding.remediation}</p>) : <p>No findings were produced by the independent security analyzer.</p>}</div><div className="evidence-block"><div className="result-section-heading">RISK REASONS</div>{evidence.decisionReasons.map((reason: string) => <p key={reason}>{reason}</p>)}</div><details className="evidence-details"><summary>Complete test output</summary><pre>{evidence.testExecution.output || "No test output was produced."}</pre></details></div>;
}

export function SecurityPanel({ report }: { report: any }) {
  if (!report) return <div className="empty-state"><ShieldCheck size={24} /><strong>No security report yet</strong><span>Run a repair to analyze the repaired candidate with the independent security engine.</span></div>;
  const categoryLabels = ["AST", "SUBPROCESS", "FILESYSTEM", "NETWORK", "RESOURCE", "DEPENDENCY", "SANDBOX"];
  return <div className="evidence-panel"><div className="evidence-head"><div><div className="result-section-heading">PHASE 6 · SECURITY REPORT</div><h3 className={report.riskLevel === "LOW" ? "verdict-pass" : "verdict-reject"}>{report.riskLevel} RISK</h3></div><div className="evidence-score"><strong>{report.score}</strong><span>/ 100 security score</span></div></div><div className="security-category-grid">{categoryLabels.map(category => <div className="security-category" key={category}><strong>{category} ANALYSIS</strong><Badge variant="outline" className={report.categories[category].status === "PASS" ? "verdict-pass" : "verdict-reject"}>{report.categories[category].status}</Badge><span>{report.categories[category].findings.length} finding(s)</span></div>)}</div><div className="evidence-block"><div className="result-section-heading">SECURITY FINDINGS</div>{report.findings.length ? report.findings.map((finding: any) => <div className="security-finding" key={`${finding.file}:${finding.line}:${finding.rule}`}><div className="finding-title"><strong>{finding.rule}</strong><Badge variant="outline" className={finding.severity === "CRITICAL" ? "verdict-reject" : "verdict-review"}>{finding.severity}</Badge></div><p>{finding.file}:{finding.line} · {finding.affectedCode}</p><span>{finding.message}</span><small>Recommended fix: {finding.remediation}</small></div>) : <p>No security findings were detected.</p>}</div></div>;
}

function HistoryPanel({ items, onOpen }: { items: any[]; onOpen: (id: number) => void }) { if (!items.length) return <div className="empty-state"><History size={24} /><strong>No repair sessions yet</strong><span>Save a workspace to begin building your evidence-backed repair history.</span></div>; return <div className="history-list">{items.map(item => <button className="history-card" key={item.id} onClick={() => onOpen(item.id)}><div><strong>{item.title}</strong><span>{item.language} · {new Date(item.updatedAt).toLocaleString()}</span></div>{item.verdict ? <span className={`verdict-badge ${verdictClass(item.verdict)}`}>{item.verdict}</span> : <span className="draft-badge">DRAFT</span>}</button>)}</div>; }
