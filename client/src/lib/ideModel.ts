export type IdeLanguage = "python" | "c" | "cpp" | "javascript" | "typescript" | "java";
export type IdeFile = { path: string; content: string; language: IdeLanguage };
export type WorkspaceSnapshot = { files: IdeFile[]; activePath: string };
export const editorOptions = { folding: true, suggestOnTriggerCharacters: true, quickSuggestions: true, wordBasedSuggestions: "allDocuments", automaticLayout: true, minimap: { enabled: false } } as const;

export function languageForPath(path: string): IdeLanguage {
  const extension = path.toLowerCase().split(".").pop();
  if (extension === "py") return "python";
  if (extension === "c") return "c";
  if (["cc", "cpp", "cxx"].includes(extension ?? "")) return "cpp";
  if (["js", "mjs", "cjs"].includes(extension ?? "")) return "javascript";
  if (["ts", "tsx", "mts", "cts"].includes(extension ?? "")) return "typescript";
  if (extension === "java") return "java";
  return "javascript";
}

function validatePath(path: string) {
  if (!/^[A-Za-z0-9._/-]+$/.test(path) || path.includes("..") || path.startsWith("/")) throw new Error("Invalid file path");
}
function assertUnique(files: IdeFile[]) { if (new Set(files.map(file => file.path)).size !== files.length) throw new Error("Duplicate file path"); }

export function nextFilePath(files: IdeFile[], language: IdeLanguage) {
  const extension = language === "python" ? "py" : language === "javascript" ? "js" : language === "typescript" ? "ts" : language;
  let index = files.length + 1;
  while (files.some(file => file.path === `untitled-${index}.${extension}`)) index += 1;
  return `untitled-${index}.${extension}`;
}

export function createFile(files: IdeFile[], path: string, language: IdeLanguage): { files: IdeFile[]; activePath: string } {
  validatePath(path);
  if (files.some(file => file.path === path)) throw new Error("File already exists");
  const next = [...files, { path, content: "", language }];
  return { files: next, activePath: path };
}

export function renameFile(files: IdeFile[], path: string, nextPath: string): { files: IdeFile[]; activePath: string } {
  validatePath(nextPath);
  if (!files.some(file => file.path === path)) throw new Error("File not found");
  if (files.some(file => file.path === nextPath)) throw new Error("File already exists");
  return { files: files.map(file => file.path === path ? { ...file, path: nextPath, language: languageForPath(nextPath) } : file), activePath: nextPath };
}

export function deleteFile(files: IdeFile[], path: string, activePath: string): { files: IdeFile[]; activePath: string } {
  if (files.length <= 1) throw new Error("The project must contain at least one file");
  const next = files.filter(file => file.path !== path);
  if (next.length === files.length) throw new Error("File not found");
  return { files: next, activePath: activePath === path ? next[0].path : activePath };
}

export function setFileLanguage(files: IdeFile[], path: string, language: IdeLanguage): IdeFile[] { if (!openFile(files, path)) throw new Error("File not found"); return files.map(file => file.path === path ? { ...file, language } : file); }
export function openFile(files: IdeFile[], path: string) { return files.find(file => file.path === path); }
export function selectTab(files: IdeFile[], path: string) { if (!openFile(files, path)) throw new Error("File not found"); return path; }
export function saveFile(files: IdeFile[], path: string, content: string): IdeFile[] { if (!openFile(files, path)) throw new Error("File not found"); return files.map(file => file.path === path ? { ...file, content } : file); }
export function serializeWorkspace(files: IdeFile[], activePath: string) { assertUnique(files); if (!openFile(files, activePath)) throw new Error("Active file not found"); return JSON.stringify({ files, activePath }); }
export function restoreWorkspace(snapshot: string): WorkspaceSnapshot { const parsed = JSON.parse(snapshot) as WorkspaceSnapshot; if (!Array.isArray(parsed.files) || typeof parsed.activePath !== "string") throw new Error("Invalid workspace snapshot"); assertUnique(parsed.files); if (!openFile(parsed.files, parsed.activePath)) throw new Error("Active file not found"); return parsed; }
