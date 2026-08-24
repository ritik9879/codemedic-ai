import { ChevronDown, ChevronRight, FileCode2, Folder, FolderOpen, MoreHorizontal, Plus, RefreshCw, Trash2, Edit3 } from "lucide-react";
import React, { type CSSProperties, type ReactNode } from "react";
import { buildWorkspaceTree, type WorkspaceTreeFile, type WorkspaceTreeNode } from "@/lib/workspaceTree";

export type ProjectExplorerProps = {
  files: WorkspaceTreeFile[];
  directories: string[];
  activePath: string;
  expandedPaths: string[];
  onToggleFolder: (path: string) => void;
  onOpenFile: (path: string) => void;
  onCreateFile: () => void;
  onCreateFolder: () => void;
  onRenameFile: (path: string) => void;
  onDeleteFile: (path: string) => void;
  onRefresh: () => void;
  onRenameFolder?: (path: string) => void;
  onDeleteFolder?: (path: string) => void;
  disabled?: boolean;
  status?: string;
};

function TreeRow({ node, depth, expandedPaths, activePath, onToggleFolder, onOpenFile, onRenameFile, onDeleteFile, onRenameFolder, onDeleteFolder }: Omit<ProjectExplorerProps, "files" | "directories" | "activePath" | "expandedPaths" | "onCreateFile" | "onCreateFolder" | "onRefresh"> & { node: WorkspaceTreeNode; depth: number; expandedPaths: string[]; activePath: string }): ReactNode {
  if (node.kind === "file") {
    return <div className={`explorer-row file ${node.path === activePath ? "active" : ""}`} style={{ "--tree-depth": depth } as CSSProperties}>
      <button className={`explorer-main-action ${node.path === activePath ? "active" : ""}`} type="button" onClick={() => onOpenFile(node.path)} aria-current={node.path === activePath ? "page" : undefined} aria-label={node.name}>
        <FileCode2 size={14} aria-hidden="true" /><span className="explorer-name">{node.name}</span>
      </button>
      <div className="explorer-row-actions">
        <button type="button" className="explorer-icon-action" onClick={() => onRenameFile(node.path)} aria-label={`Rename ${node.name}`} title="Rename"><Edit3 size={13} aria-hidden="true" /></button>
        <button type="button" className="explorer-icon-action danger" onClick={() => onDeleteFile(node.path)} aria-label={`Delete ${node.name}`} title="Delete"><Trash2 size={13} aria-hidden="true" /></button>
      </div>
    </div>;
  }
  const expanded = expandedPaths.includes(node.path);
  return <div className="explorer-node">
    <div className="explorer-row folder" style={{ "--tree-depth": depth } as CSSProperties}>
      <button className="explorer-main-action" type="button" onClick={() => onToggleFolder(node.path)} aria-expanded={expanded} aria-label={node.name}>
        {expanded ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
        {expanded ? <FolderOpen size={14} aria-hidden="true" /> : <Folder size={14} aria-hidden="true" />}<span className="explorer-name">{node.name}</span>
      </button>
      <div className="explorer-row-actions">
        {onRenameFolder && <button type="button" className="explorer-icon-action" onClick={() => onRenameFolder(node.path)} aria-label={`Rename ${node.name}`} title="Rename"><Edit3 size={13} aria-hidden="true" /></button>}
        {onDeleteFolder && <button type="button" className="explorer-icon-action danger" onClick={() => onDeleteFolder(node.path)} aria-label={`Delete ${node.name}`} title="Delete"><Trash2 size={13} aria-hidden="true" /></button>}
      </div>
    </div>
    {expanded && <div className="explorer-children">{node.children.map(child => <TreeRow key={child.kind === "folder" ? child.id : child.fileId} node={child} depth={depth + 1} expandedPaths={expandedPaths} activePath={activePath} onToggleFolder={onToggleFolder} onOpenFile={onOpenFile} onRenameFile={onRenameFile} onDeleteFile={onDeleteFile} onRenameFolder={onRenameFolder} onDeleteFolder={onDeleteFolder} />)}</div>}
  </div>;
}

export function ProjectExplorer({ files, directories, activePath, expandedPaths, onToggleFolder, onOpenFile, onCreateFile, onCreateFolder, onRenameFile, onDeleteFile, onRefresh, onRenameFolder, onDeleteFolder, disabled = false, status }: ProjectExplorerProps) {
  const tree = buildWorkspaceTree(files, directories);
  return <section className="project-explorer" aria-label="Project explorer">
    <div className="explorer-heading"><div><span className="section-label">PROJECT EXPLORER</span><strong>Workspace files</strong></div><button type="button" className="explorer-icon-action" onClick={onRefresh} disabled={disabled} aria-label="Refresh explorer" title="Refresh explorer"><RefreshCw size={14} aria-hidden="true" /></button></div>
    <div className="explorer-actions"><button type="button" className="explorer-action" onClick={onCreateFile} disabled={disabled}><Plus size={13} aria-hidden="true" /> New file</button><button type="button" className="explorer-action" onClick={onCreateFolder} disabled={disabled}><Folder size={13} aria-hidden="true" /> New folder</button><button type="button" className="explorer-icon-action" disabled={disabled} aria-label="Explorer more actions" title="More explorer actions"><MoreHorizontal size={15} aria-hidden="true" /></button></div>
    <div className="explorer-tree" role="tree" aria-label="Workspace files and folders">{tree.length === 0 ? <div className="explorer-empty">No files in this workspace.</div> : tree.map(node => <TreeRow key={node.kind === "folder" ? node.id : node.fileId} node={node} depth={0} expandedPaths={expandedPaths} activePath={activePath} onToggleFolder={onToggleFolder} onOpenFile={onOpenFile} onRenameFile={onRenameFile} onDeleteFile={onDeleteFile} onRenameFolder={onRenameFolder} onDeleteFolder={onDeleteFolder} />)}</div>
    {status && <p className="explorer-status" role="status" aria-live="polite">{status}</p>}
  </section>;
}
