import React, { useEffect, useRef, useState } from "react";
import { Terminal } from "xterm";
import { FitAddon } from "xterm-addon-fit";
import { Clipboard, ClipboardPaste, Eraser, Maximize2, RotateCcw, Square, ChevronsDown } from "lucide-react";
import { Button } from "@/components/ui/button";

type TerminalPanelProps = {
  output: string;
  status: string;
  running: boolean;
  onInput: (data: string) => void;
  onClear: () => void;
  onStop: () => void;
  onRestart: () => void;
  onResize: (cols: number, rows: number) => void;
};

export function TerminalPanel({ output, status, running, onInput, onClear, onStop, onRestart, onResize }: TerminalPanelProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const terminalRef = useRef<Terminal | null>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const inputRef = useRef(onInput);
  const resizeRef = useRef(onResize);
  const previousOutput = useRef("");
  const [scrollbackEnabled, setScrollbackEnabled] = useState(true);
  inputRef.current = onInput;
  resizeRef.current = onResize;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const terminal = new Terminal({
      convertEol: true,
      disableStdin: false,
      cursorBlink: true,
      scrollback: 5000,
      fontFamily: "JetBrains Mono, monospace",
      fontSize: 12,
      theme: { background: "#11151d", foreground: "#c7d0dc", green: "#75e0a0", red: "#f28c8c", cursor: "#83e1a3" },
    });
    const fit = new FitAddon();
    fitRef.current = fit;
    terminal.loadAddon(fit);
    terminal.open(host);
    const fitAndReport = () => {
      fit.fit();
      resizeRef.current(terminal.cols, terminal.rows);
    };
    fitAndReport();
    terminal.focus?.();
    terminalRef.current = terminal;
    const inputSubscription = terminal.onData(data => inputRef.current(data));
    const resizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fitAndReport);
    resizeObserver?.observe(host);
    const onWindowResize = () => fitAndReport();
    window.addEventListener("resize", onWindowResize);
    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener("resize", onWindowResize);
      inputSubscription.dispose();
      terminal.dispose();
      terminalRef.current = null;
      fitRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (status !== "running") return;
    const terminal = terminalRef.current;
    if (!terminal) return;
    fitRef.current?.fit();
    resizeRef.current(terminal.cols, terminal.rows);
  }, [status]);

  useEffect(() => {
    const terminal = terminalRef.current;
    if (!terminal) return;
    if (!output) {
      terminal.clear();
      terminal.write("Waiting for execution output...");
      previousOutput.current = "";
      return;
    }
    const delta = output.startsWith(previousOutput.current) ? output.slice(previousOutput.current.length) : output;
    if (delta) terminal.write(delta.replaceAll("\n", "\r\n"));
    previousOutput.current = output;
  }, [output]);

  const copySelection = async () => {
    const text = terminalRef.current?.getSelection() ?? "";
    if (!text) return;
    await navigator.clipboard?.writeText(text);
  };

  const pasteClipboard = async () => {
    const text = await navigator.clipboard?.readText();
    if (text) inputRef.current(text);
    terminalRef.current?.focus?.();
  };

  const clearTerminal = () => {
    terminalRef.current?.clear();
    previousOutput.current = "";
    onClear();
    terminalRef.current?.focus?.();
  };

  const toggleScrollback = () => {
    const next = !scrollbackEnabled;
    setScrollbackEnabled(next);
    if (terminalRef.current) terminalRef.current.options.scrollback = next ? 5000 : 0;
  };

  const scrollToBottom = () => {
    terminalRef.current?.scrollToBottom();
    terminalRef.current?.focus?.();
  };

  return <div className="terminal-workspace">
    <div className="terminal-toolbar" aria-label="Terminal controls">
      <div className="terminal-toolbar-status"><span className={`terminal-status-dot ${running ? "running" : ""}`} />{status}</div>
      <div className="terminal-toolbar-actions">
        <Button variant="ghost" size="sm" aria-label="Copy terminal" onClick={() => void copySelection()} title="Copy selection"><Clipboard size={13} /><span className="terminal-action-label">Copy</span></Button>
        <Button variant="ghost" size="sm" aria-label="Paste into terminal" onClick={() => void pasteClipboard()} title="Paste clipboard"><ClipboardPaste size={13} /><span className="terminal-action-label">Paste</span></Button>
        <Button variant="ghost" size="sm" aria-label="Clear terminal" onClick={clearTerminal} title="Clear terminal"><Eraser size={13} /><span className="terminal-action-label">Clear</span></Button>
        <Button variant="ghost" size="sm" aria-label="Scrollback" onClick={toggleScrollback} title="Toggle scrollback"> <Maximize2 size={13} /><span className="terminal-action-label">Scrollback {scrollbackEnabled ? "on" : "off"}</span></Button>
        <Button variant="ghost" size="sm" aria-label="Scroll to bottom" onClick={scrollToBottom} title="Scroll to bottom"><ChevronsDown size={13} /></Button>
        {running && <Button variant="ghost" size="sm" aria-label="Stop execution" onClick={onStop} title="Stop execution"><Square size={13} /><span className="terminal-action-label">Stop</span></Button>}
        <Button variant="ghost" size="sm" aria-label="Restart terminal" onClick={onRestart} title="Restart terminal"><RotateCcw size={13} /><span className="terminal-action-label">Restart</span></Button>
      </div>
    </div>
    <div ref={hostRef} className="terminal terminal-xterm" role="textbox" aria-label="Interactive terminal" tabIndex={0} onClick={() => terminalRef.current?.focus?.()} />
  </div>;
}
