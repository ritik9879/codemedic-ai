import React from "react";
import { diffLines } from "diff";

type ChangeKind = "UNCHANGED" | "ADDED" | "DELETED" | "MODIFIED";
type Side = { line: number | null; text: string | null; kind: ChangeKind };
export type DiffRow = { id: string; kind: ChangeKind; left: Side; right: Side };

type CodeFile = { path: string; content: string };

type CodeComparisonProps = { before: CodeFile; after: CodeFile };

function lines(value: string) {
  const result = value.replace(/\r\n/g, "\n").split("\n");
  return result.length > 1 && result[result.length - 1] === "" ? result.slice(0, -1) : result;
}

function side(line: number | null, text: string | null, kind: ChangeKind): Side { return { line, text, kind }; }

export function buildDiffRows(before: string, after: string): DiffRow[] {
  const normalizedBefore = before.replace(/\r\n/g, "\n").replace(/\n?$/, "\n");
  const normalizedAfter = after.replace(/\r\n/g, "\n").replace(/\n?$/, "\n");
  const chunks = diffLines(normalizedBefore, normalizedAfter);
  const rows: DiffRow[] = [];
  let leftLine = 1;
  let rightLine = 1;
  let chunkIndex = 0;
  const append = (kind: ChangeKind, leftText: string | null, rightText: string | null) => {
    rows.push({ id: `${rows.length}-${leftLine}-${rightLine}`, kind, left: side(leftText === null ? null : leftLine++, leftText, kind === "ADDED" ? "UNCHANGED" : kind), right: side(rightText === null ? null : rightLine++, rightText, kind === "DELETED" ? "UNCHANGED" : kind) });
  };
  while (chunkIndex < chunks.length) {
    const chunk = chunks[chunkIndex];
    const chunkLines = lines(chunk.value);
    if (!chunk.added && !chunk.removed) {
      chunkLines.forEach(text => append("UNCHANGED", text, text));
      chunkIndex += 1;
      continue;
    }
    if (chunk.removed && chunks[chunkIndex + 1]?.added) {
      const removed = chunkLines;
      const added = lines(chunks[chunkIndex + 1].value);
      const paired = Math.min(removed.length, added.length);
      for (let index = 0; index < paired; index += 1) append("MODIFIED", removed[index] ?? "", added[index] ?? "");
      for (let index = paired; index < removed.length; index += 1) append("DELETED", removed[index] ?? "", null);
      for (let index = paired; index < added.length; index += 1) append("ADDED", null, added[index] ?? "");
      chunkIndex += 2;
      continue;
    }
    if (chunk.removed) chunkLines.forEach(text => append("DELETED", text, null));
    if (chunk.added) chunkLines.forEach(text => append("ADDED", null, text));
    chunkIndex += 1;
  }
  return rows;
}

const kindLabel: Record<ChangeKind, string> = { UNCHANGED: "Unchanged", ADDED: "Added", DELETED: "Deleted", MODIFIED: "Modified" };

function Pane({ title, file, rows, sideName }: { title: string; file: CodeFile; rows: DiffRow[]; sideName: "left" | "right" }) {
  return <section className="code-comparison-pane" aria-label={`${title} ${file.path}`}>
    <header className="code-comparison-pane-header"><strong>{title}</strong><span>{file.path}</span></header>
    <div className="code-comparison-code" role="list" aria-label={`${title} code lines`}>
      {rows.map(row => { const entry = row[sideName]; return <div className={`code-comparison-line code-comparison-${entry.kind.toLowerCase()} ${entry.text === null ? "code-comparison-empty" : ""}`} key={`${sideName}-${row.id}`} role="listitem">
        <span className="code-comparison-gutter">{entry.line ?? ""}</span><span className="code-comparison-marker" aria-label={entry.text === null ? "No line" : kindLabel[row.kind]}>{entry.text === null ? "" : row.kind === "ADDED" && sideName === "right" ? "+" : row.kind === "DELETED" && sideName === "left" ? "−" : row.kind === "MODIFIED" ? "~" : " "}</span><code>{entry.text ?? " "}</code>
      </div>; })}
    </div>
  </section>;
}

export function CodeComparison({ before, after }: CodeComparisonProps) {
  const rows = buildDiffRows(before.content, after.content);
  const counts = rows.reduce((result, row) => { result[row.kind] += 1; return result; }, { UNCHANGED: 0, ADDED: 0, DELETED: 0, MODIFIED: 0 } as Record<ChangeKind, number>);
  return <div className="code-comparison" role="region" aria-label="Code comparison">
    <div className="code-comparison-toolbar"><div><div className="section-label">CODE COMPARISON</div><h3>Original vs repaired</h3></div><div className="code-comparison-legend" aria-label="Diff legend"><span className="legend-added"><i />Added {counts.ADDED}</span><span className="legend-deleted"><i />Deleted {counts.DELETED}</span><span className="legend-modified"><i />Modified {counts.MODIFIED}</span></div></div>
    <div className="code-comparison-grid"><Pane title="Original" file={before} rows={rows} sideName="left" /><Pane title="Repaired" file={after} rows={rows} sideName="right" /></div>
  </div>;
}
