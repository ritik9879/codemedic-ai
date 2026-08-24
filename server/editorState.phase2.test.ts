import { describe, expect, it } from "vitest";
import { closeTab, createEditorState, markTabSaved, updateDraft, type CloseDecision } from "../client/src/lib/editorState";

describe("Phase 2 editor state contracts", () => {
  const initial = createEditorState([
    { path: "main.py", content: "print(1)", language: "python", revision: 4 },
    { path: "util.py", content: "VALUE = 1", language: "python", revision: 2 },
  ], "main.py");

  it("tracks active tabs and dirty drafts without mutating the source state", () => {
    const next = updateDraft(initial, "main.py", "print(2)");
    expect(next.activePath).toBe("main.py");
    expect(next.tabs.find(tab => tab.path === "main.py")).toMatchObject({ isDirty: true, draftContent: "print(2)", lastKnownRevision: 4 });
    expect(initial.tabs.find(tab => tab.path === "main.py")?.isDirty).toBe(false);
  });

  it("requires an explicit decision before closing a dirty tab", () => {
    const dirty = updateDraft(initial, "main.py", "print(2)");
    expect(() => closeTab(dirty, "main.py", "cancel")).toThrow(/cancel/i);
    const kept = closeTab(dirty, "main.py", "save" as CloseDecision);
    expect(kept.tabs.some(tab => tab.path === "main.py")).toBe(false);
    expect(closeTab(dirty, "main.py", "discard").tabs.some(tab => tab.path === "main.py")).toBe(false);
  });

  it("marks a draft saved only for the expected revision and reports stale writes", () => {
    const dirty = updateDraft(initial, "main.py", "print(2)");
    const saved = markTabSaved(dirty, "main.py", 5, "print(2)");
    expect(saved.tabs.find(tab => tab.path === "main.py")).toMatchObject({ isDirty: false, lastKnownRevision: 5 });
    expect(() => markTabSaved(dirty, "main.py", 4, "other")).toThrow(/conflict|revision/i);
  });
});
