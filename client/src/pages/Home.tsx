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
  const [activePanel, setActivePanel] = useState<"terminal" | "repair" | "history">("terminal");
  const [selectedResult, setSelectedResult] = useState<any>(null);
  const utils = trpc.useUtils();
  const history = trpc.workspace.listHistory.useQuery(undefined, { enabled: isAuthenticated });
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [terminalStatus, setTerminalStatus] = useState("idle");
  const terminalSocket = useRef<WebSocket | null>(null);
  const create = trpc.workspace.create.useMutation();
  const save = trpc.workspace.save.useMutation();
  const run = trpc.workspace.run.useMutation();
  const repair = trpc.workspace.repair.useMutation();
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
  const handleRepair = async () => { if (language === "c") return; const id = await ensureSession(); if (!id) return; await handleSave(); const result = await repair.mutateAsync({ sessionId: id, error, stdin }); setSelectedResult(result); setActivePanel("repair"); await utils.workspace.listHistory.invalidate(); };
  const reopen = async (id: number) => { const bundle = await utils.workspace.get.fetch({ sessionId: id }); if (!bundle) return; setSessionId(id); setLanguage(bundle.session.language as any); setFiles(bundle.files.map(file => ({ path: file.path, content: file.content, language: languageForPath(file.path) }))); setActivePath(bundle.files.find(file => file.isActive)?.path ?? bundle.files[0]?.path ?? "main.py"); setSelectedResult(bundle.results[0] ?? null); };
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
      <section className="editor-column"><div className="editor-toolbar"><div className="tabs">{files.map(file => <button key={file.path} className={`tab ${file.path === activePath ? "active" : ""}`} onClick={() => setActivePath(file.path)}>{file.path}<span onClick={event => { event.stopPropagation(); deleteFile(file.path); }}><X size={12} /></span></button>)}</div><div className="toolbar-actions"><Select value={language} onValueChange={value => changeLanguage(value as (typeof languages)[number])}><SelectTrigger className="language-select"><SelectValue /></SelectTrigger><SelectContent>{languages.map(item => <SelectItem key={item} value={item}>{item}</SelectItem>)}</SelectContent></Select><Button variant="ghost" size="sm" onClick={handleSave} disabled={save.isPending || create.isPending}><Save size={15} /> Save</Button><Button size="sm" onClick={handleRun} disabled={terminalStatus === "connecting" || terminalStatus === "running"}><Play size={14} /> {terminalStatus === "running" ? "Running" : "Run"}</Button>{terminalStatus === "running" && <Button variant="outline" size="sm" onClick={handleTerminate}>Stop</Button>}</div></div><div className="editor-wrap"><Editor theme="vs-dark" language={language} value={activeFile?.content ?? ""} onChange={value => saveCurrent(value ?? "")} options={{ ...editorOptions, fontSize: 14, lineHeight: 24, padding: { top: 18 }, roundedSelection: false, scrollBeyondLastLine: false, tabSize: 2 }} /></div><div className="bottom-panel"><div className="panel-tabs"><button className={activePanel === "terminal" ? "active" : ""} onClick={() => setActivePanel("terminal")}><TerminalIcon size={14} /> Terminal</button><button className={activePanel === "repair" ? "active" : ""} onClick={() => setActivePanel("repair")}><Sparkles size={14} /> Repair result {repair.isPending && <Loader2 className="spin" size={13} />}</button><button className={activePanel === "history" ? "active" : ""} onClick={() => setActivePanel("history")}><History size={14} /> History</button></div>{activePanel === "terminal" && <div className="panel-content terminal-panel"><div className="input-label">INTERACTIVE TERMINAL <span>Type directly in the terminal; stdin is streamed over WebSocket</span></div><Input value={stdin} onChange={event => setStdin(event.target.value)} placeholder="Optional initial stdin…" /><div className="terminal-status">{terminalStatus}</div><TerminalView output={output} onInput={data => terminalSocket.current?.send(JSON.stringify({ type: "input", data }))} /></div>}{activePanel === "repair" && <RepairResult result={selectedResult} />}{activePanel === "history" && <HistoryPanel items={history.data ?? []} onOpen={reopen} />}</div></section>
      <aside className="sidebar right-sidebar"><div className="repair-header"><div><div className="section-label">AUTOMATED REPAIR</div><h2>Diagnose & repair</h2></div><div className="ai-orbit"><Sparkles size={15} /></div></div><p className="muted">Describe the failure. CodeMedic will generate a patch, independently validate it, and score the risk before showing the result.</p><label className="input-label">ERROR MESSAGE</label><Textarea value={error} onChange={event => setError(event.target.value)} className="error-input" rows={5} /><Button className="repair-button" onClick={handleRepair} disabled={repair.isPending}><Sparkles size={16} />{repair.isPending ? "Validating candidate…" : "Generate & validate repair"}</Button><div className="pipeline"><PipelineItem icon="01" title="Generate patch" text="Model proposes code only" done={Boolean(selectedResult)} /><PipelineItem icon="02" title="Independent validation" text="Re-execution confirms behavior" done={Boolean(selectedResult?.validation)} /><PipelineItem icon="03" title="Security analysis" text="Severity-rated findings" done={Boolean(selectedResult?.security)} /></div>{selectedResult && <div className="verdict-card"><div className="section-label">LATEST VERDICT</div><div className="verdict-line"><span className={`verdict-badge ${verdictClass(selectedResult.verdict)}`}>{selectedResult.verdict}</span><strong>{selectedResult.score}/100</strong></div><p>{selectedResult.recommendations?.[0] ?? "Candidate cleared the current checks."}</p></div>}</aside>
    </main>
  </div>;
}

function PipelineItem({ icon, title, text, done }: { icon: string; title: string; text: string; done: boolean }) { return <div className={`pipeline-item ${done ? "done" : ""}`}><span className="pipeline-icon">{done ? "✓" : icon}</span><div><strong>{title}</strong><span>{text}</span></div></div>; }
function RepairResult({ result }: { result: any }) { if (!result) return <div className="empty-state"><Sparkles size={24} /><strong>No repair generated yet</strong><span>Run a repair to see the independent validation evidence and required diff.</span></div>; return <div className="result-grid"><div className="result-summary"><div className="result-title"><span className={`verdict-badge ${verdictClass(result.verdict)}`}>{result.verdict}</span><span>Risk score {result.score}/100</span></div><p>{result.explanation}</p></div><div className="result-section"><div className="result-section-heading"><RotateCcw size={14} /> VALIDATION EVIDENCE</div><div className="evidence-row"><Badge variant={result.validation.executionOk ? "default" : "destructive"}>{result.validation.executionOk ? "EXECUTION PASSED" : "EXECUTION FAILED"}</Badge><span>{result.validation.execution.durationMs}ms · {result.validation.stages.length} stages completed</span></div></div><div className="result-section"><div className="result-section-heading"><ShieldCheck size={14} /> SECURITY FINDINGS</div>{result.security.length ? result.security.map((finding: any, index: number) => <div className="finding" key={index}><Badge variant={finding.severity === "CRITICAL" ? "destructive" : "outline"}>{finding.severity}</Badge><span>{finding.message}</span><small>{finding.file}:{finding.line}</small></div>) : <div className="safe-row"><ShieldCheck size={15} /> No findings in the repaired candidate</div>}</div><div className="result-section diff-section"><div className="result-section-heading">REQUIRED PATCH DIFF</div><pre>{result.diff}</pre></div></div>; }
function HistoryPanel({ items, onOpen }: { items: any[]; onOpen: (id: number) => void }) { if (!items.length) return <div className="empty-state"><History size={24} /><strong>No repair sessions yet</strong><span>Save a workspace to begin building your evidence-backed repair history.</span></div>; return <div className="history-list">{items.map(item => <button className="history-card" key={item.id} onClick={() => onOpen(item.id)}><div><strong>{item.title}</strong><span>{item.language} · {new Date(item.updatedAt).toLocaleString()}</span></div>{item.verdict ? <span className={`verdict-badge ${verdictClass(item.verdict)}`}>{item.verdict}</span> : <span className="draft-badge">DRAFT</span>}</button>)}</div>; }
