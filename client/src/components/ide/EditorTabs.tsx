import { MoreHorizontal, X } from "lucide-react";
import React from "react";

export type EditorTabView = { path: string; name: string; isActive: boolean; isDirty: boolean };
export type EditorTabsProps = {
  tabs: EditorTabView[];
  onActivate: (path: string) => void;
  onClose: (path: string) => void;
  onCloseOthers: (path: string) => void;
  onCloseAll: () => void;
};

export function EditorTabs({ tabs, onActivate, onClose, onCloseOthers, onCloseAll }: EditorTabsProps) {
  const activeTab = tabs.find(tab => tab.isActive) ?? tabs[0];
  return <div className="editor-tab-strip" role="tablist" aria-label="Open files">
    <div className="editor-tabs-scroll">{tabs.map(tab => <div className={`editor-tab ${tab.isActive ? "active" : ""}`} key={tab.path}>
      <button type="button" className={`editor-tab-main ${tab.isActive ? "active" : ""}`} role="tab" aria-selected={tab.isActive} aria-label={`${tab.name}${tab.isDirty ? " unsaved" : ""}`} onClick={() => onActivate(tab.path)}><span className="editor-tab-name">{tab.name}</span>{tab.isDirty && <span className="editor-tab-dirty" aria-label="unsaved" title="Unsaved changes">●</span>}</button>
      <button type="button" className="editor-tab-close" aria-label={`Close tab ${tab.name}`} onClick={() => onClose(tab.path)}><X size={12} aria-hidden="true" /></button>
    </div>)}</div>
    <div className="editor-tab-actions">
      <button type="button" className="explorer-icon-action" aria-label="Close other tabs" title="Close other tabs" disabled={!activeTab || tabs.length < 2} onClick={() => activeTab && onCloseOthers(activeTab.path)}><MoreHorizontal size={14} aria-hidden="true" /></button>
      <button type="button" className="explorer-icon-action" aria-label="Close all tabs" title="Close all tabs" disabled={tabs.length === 0} onClick={onCloseAll}><X size={13} aria-hidden="true" /></button>
    </div>
  </div>;
}
