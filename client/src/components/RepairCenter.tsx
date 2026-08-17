import React from "react";
import { Sparkles, Clock3, ArrowUpRight, RotateCcw, Trash2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

type RepairHistoryItem = { id: number; model: string; createdAt: Date | string };

type RepairCenterProps = {
  models: readonly string[];
  selectedModel: string;
  error: string;
  histories: RepairHistoryItem[];
  isRepairing: boolean;
  onModelChange: (model: string) => void;
  onErrorChange: (error: string) => void;
  onRepair: () => void;
  onRunWorkflow?: () => void;
  isWorkflowRunning?: boolean;
  onOpenHistory: (id: number) => void;
  onDeleteHistory?: (id: number) => void;
  onRestoreHistory?: (id: number) => void;
};

export function RepairCenter({ models, selectedModel, error, histories, isRepairing, onModelChange, onErrorChange, onRepair, onRunWorkflow, isWorkflowRunning, onOpenHistory, onDeleteHistory, onRestoreHistory }: RepairCenterProps) {
  return <aside className="repair-center" aria-label="Repair Center">
    <div className="repair-center-heading">
      <div><div className="section-label">PHASE 4 · LLM REPAIR</div><h2>Repair Center</h2><p>Turn a runtime error into a focused repair proposal. The model returns code and reasoning; you decide what to apply.</p></div>
      <div className="repair-center-icon"><Sparkles size={16} /></div>
    </div>
    <div className="repair-center-form">
      <label className="input-label" htmlFor="repair-model">MODEL</label>
      <Select value={selectedModel} onValueChange={onModelChange}>
        <SelectTrigger id="repair-model" aria-label="Repair model" className="language-select"><SelectValue /></SelectTrigger>
        <SelectContent>{models.map(model => <SelectItem key={model} value={model}>{model}</SelectItem>)}</SelectContent>
      </Select>
      <label className="input-label" htmlFor="repair-error">ERROR MESSAGE</label>
      <Textarea id="repair-error" value={error} onChange={event => onErrorChange(event.target.value)} className="error-input" rows={5} placeholder="Paste the runtime or compiler error" />
      <Button className="repair-button repair-center-submit" onClick={onRepair} disabled={isRepairing || isWorkflowRunning}><Sparkles size={16} />{isRepairing ? "Repairing with LLM…" : "Repair with LLM"}<ArrowUpRight size={14} /></Button>
      {onRunWorkflow && <Button variant="outline" className="repair-center-submit" onClick={onRunWorkflow} disabled={isRepairing || isWorkflowRunning}><ShieldCheck size={16} />{isWorkflowRunning ? "Running full workflow…" : "Run full workflow"}<ArrowUpRight size={14} /></Button>}
    </div>
    <div className="repair-center-history">
      <div className="repair-center-history-heading"><div className="section-label">REPAIR HISTORY</div><span>{histories.length} saved</span></div>
      {histories.length ? histories.slice(0, 12).map(item => <div key={item.id} className="repair-history-item">
        <button className="repair-history-open" aria-label={`Open repair history ${item.model}`} onClick={() => onOpenHistory(item.id)}>
          <span className="repair-history-icon"><Clock3 size={13} /></span><span className="repair-history-copy"><strong>{item.model}</strong><small>{new Date(item.createdAt).toLocaleString()}</small></span><ArrowUpRight size={13} />
        </button>
        <div className="repair-history-actions">
          <button type="button" className="repair-history-action" aria-label={`Restore repair history ${item.id}`} onClick={() => onRestoreHistory?.(item.id)}><RotateCcw size={13} /><span>Restore</span></button>
          <button type="button" className="repair-history-action danger" aria-label={`Delete repair history ${item.id}`} onClick={() => onDeleteHistory?.(item.id)}><Trash2 size={13} /><span>Delete</span></button>
        </div>
      </div>) : <div className="repair-history-empty">No repair proposals yet. Your generated repairs will appear here.</div>}
    </div>
  </aside>;
}
