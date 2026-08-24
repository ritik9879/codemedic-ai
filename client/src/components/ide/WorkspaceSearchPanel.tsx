import { ChevronDown, ChevronUp, Replace, Search, X } from "lucide-react";
import React, { useMemo, useState } from "react";
import { replaceInWorkspace, searchWorkspace, type SearchFile, type SearchOptions, type SearchResult } from "@/lib/workspaceSearch";

export type WorkspaceSearchPanelProps = {
  files: SearchFile[];
  onOpenResult: (result: SearchResult) => void;
  onApplyReplacement: (files: SearchFile[], changedPaths: string[]) => void;
  onClose?: () => void;
};

export function WorkspaceSearchPanel({ files, onOpenResult, onApplyReplacement, onClose }: WorkspaceSearchPanelProps) {
  const [query, setQuery] = useState("");
  const [replacement, setReplacement] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [useRegex, setUseRegex] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const options: SearchOptions = { query, caseSensitive, wholeWord, useRegex };
  const searchState = useMemo(() => {
    if (!query) return { results: [] as SearchResult[], error: undefined as string | undefined };
    try { return { results: searchWorkspace(files, options), error: undefined }; } catch (error) { return { results: [] as SearchResult[], error: error instanceof Error ? error.message : "Search failed" }; }
  }, [files, query, caseSensitive, wholeWord, useRegex]);
  const selectedResult = searchState.results[selectedIndex] ?? searchState.results[0];
  const moveSelection = (direction: -1 | 1) => { if (searchState.results.length === 0) return; setSelectedIndex(index => (index + direction + searchState.results.length) % searchState.results.length); };
  const replaceAll = () => { if (searchState.error || !query) return; try { const result = replaceInWorkspace(files, options, replacement); onApplyReplacement(result.files, result.changedPaths); } catch { /* invalid search is already surfaced above */ } };
  return <section className="workspace-search-panel" aria-label="Workspace search panel">
    <div className="workspace-search-header"><div><strong>Search workspace</strong><span>Find across the authorized project files</span></div>{onClose && <button type="button" className="explorer-icon-action" aria-label="Close search" title="Close search" onClick={onClose}><X size={14} /></button>}</div>
    <label className="workspace-search-input"><Search size={14} aria-hidden="true" /><input aria-label="Search workspace" value={query} onChange={event => { setQuery(event.target.value); setSelectedIndex(0); }} placeholder="Search files and content" autoFocus /></label>
    <label className="workspace-search-input"><Replace size={14} aria-hidden="true" /><input aria-label="Replace with" value={replacement} onChange={event => setReplacement(event.target.value)} placeholder="Replace with" /></label>
    <div className="workspace-search-options"><label><input type="checkbox" checked={caseSensitive} onChange={event => setCaseSensitive(event.target.checked)} /> Case</label><label><input type="checkbox" checked={wholeWord} onChange={event => setWholeWord(event.target.checked)} /> Word</label><label><input type="checkbox" checked={useRegex} onChange={event => setUseRegex(event.target.checked)} /> Regex</label></div>
    <div className="workspace-search-actions"><span>{searchState.error ?? `${searchState.results.length} result${searchState.results.length === 1 ? "" : "s"}`}</span><div><button type="button" className="explorer-icon-action" aria-label="Previous search result" title="Previous result" disabled={searchState.results.length === 0} onClick={() => moveSelection(-1)}><ChevronUp size={14} /></button><button type="button" className="explorer-icon-action" aria-label="Next search result" title="Next result" disabled={searchState.results.length === 0} onClick={() => moveSelection(1)}><ChevronDown size={14} /></button><button type="button" className="explorer-action" disabled={searchState.results.length === 0 || Boolean(searchState.error)} onClick={replaceAll}>Replace all</button></div></div>
    <div className="workspace-search-results" role="list" aria-label="Search results">{searchState.results.length === 0 ? <p className="explorer-empty">{query ? "No matching files or content." : "Type to search this workspace."}</p> : searchState.results.map((result, index) => <button type="button" className={`workspace-search-result ${selectedResult === result || index === selectedIndex ? "selected" : ""}`} aria-label={`${result.path}:${result.line}:${result.column}`} key={`${result.path}:${result.line}:${result.column}`} onClick={() => { setSelectedIndex(index); onOpenResult(result); }}><strong>{result.path}:{result.line}:{result.column}</strong><span>{result.text}</span></button>)}</div>
  </section>;
}
