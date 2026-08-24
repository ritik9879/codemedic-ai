import type { IdeFile } from "./ideModel";

export type EditorTab = {
  path: string;
  language: IdeFile["language"];
  savedContent: string;
  draftContent: string;
  lastKnownRevision: number;
  isDirty: boolean;
};

export type EditorState = { tabs: EditorTab[]; activePath: string };
export type CloseDecision = "save" | "discard" | "cancel";

function findTab(state: EditorState, path: string): EditorTab {
  const tab = state.tabs.find(candidate => candidate.path === path);
  if (!tab) throw new Error("Tab not found");
  return tab;
}

export function createEditorState(files: Array<IdeFile & { revision?: number }>, activePath: string): EditorState {
  if (!files.some(file => file.path === activePath)) throw new Error("Active file not found");
  return { tabs: files.map(file => ({ path: file.path, language: file.language, savedContent: file.content, draftContent: file.content, lastKnownRevision: file.revision ?? 0, isDirty: false })), activePath };
}

export function updateDraft(state: EditorState, path: string, draftContent: string): EditorState {
  findTab(state, path);
  return { ...state, tabs: state.tabs.map(tab => tab.path === path ? { ...tab, draftContent, isDirty: draftContent !== tab.savedContent } : tab) };
}

export function closeTab(state: EditorState, path: string, decision: CloseDecision): EditorState {
  const tab = findTab(state, path);
  if (tab.isDirty && decision === "cancel") throw new Error("Close cancelled for unsaved tab");
  const tabs = state.tabs.filter(candidate => candidate.path !== path);
  if (tabs.length === 0) throw new Error("Cannot close the last tab");
  const activePath = state.activePath === path ? tabs[0].path : state.activePath;
  return { tabs, activePath };
}

export function markTabSaved(state: EditorState, path: string, nextRevision: number, persistedContent: string): EditorState {
  const tab = findTab(state, path);
  if (nextRevision <= tab.lastKnownRevision || persistedContent !== tab.draftContent) throw new Error("Editor revision conflict");
  return { ...state, tabs: state.tabs.map(candidate => candidate.path === path ? { ...candidate, savedContent: persistedContent, draftContent: persistedContent, lastKnownRevision: nextRevision, isDirty: false } : candidate) };
}

export function setActiveTab(state: EditorState, path: string): EditorState {
  findTab(state, path);
  return { ...state, activePath: path };
}
