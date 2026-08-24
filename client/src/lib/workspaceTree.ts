export type WorkspaceTreeFile = {
  fileId: number;
  workspaceId: number;
  path: string;
  name: string;
  type: string;
  size: number;
  language: string;
  revision: number;
  updatedAt: number | Date;
};

export type WorkspaceTreeFileNode = WorkspaceTreeFile & {
  kind: "file";
};

export type WorkspaceTreeFolderNode = {
  kind: "folder";
  id: string;
  name: string;
  path: string;
  children: WorkspaceTreeNode[];
};

export type WorkspaceTreeNode = WorkspaceTreeFileNode | WorkspaceTreeFolderNode;

function normalizeWorkspacePath(path: string): string {
  if (typeof path !== "string" || path.length === 0 || path.startsWith("/") || path.includes("\\")) throw new Error("Invalid workspace path");
  const segments = path.split("/").filter(segment => segment !== ".");
  if (segments.length === 0 || segments.some(segment => segment.length === 0 || segment === "..")) throw new Error("Invalid workspace path");
  return segments.join("/");
}

function sortNodes(left: WorkspaceTreeNode, right: WorkspaceTreeNode): number {
  return left.name.localeCompare(right.name, undefined, { sensitivity: "base" });
}

export function buildWorkspaceTree(files: WorkspaceTreeFile[], directoryPaths: string[] = []): WorkspaceTreeNode[] {
  const roots: WorkspaceTreeNode[] = [];
  const folders = new Map<string, WorkspaceTreeFolderNode>();
  const seen = new Set<string>();

  const ensureFolder = (normalizedPath: string): WorkspaceTreeFolderNode => {
    const segments = normalizedPath.split("/");
    let parentChildren = roots;
    let folderPath = "";
    let folder: WorkspaceTreeFolderNode | undefined;
    for (const segment of segments) {
      folderPath = folderPath ? `${folderPath}/${segment}` : segment;
      folder = folders.get(folderPath);
      if (!folder) {
        folder = { kind: "folder", id: `folder:${folderPath}`, name: segment, path: folderPath, children: [] };
        folders.set(folderPath, folder);
        parentChildren.push(folder);
      }
      parentChildren = folder.children;
    }
    if (!folder) throw new Error("Invalid workspace folder");
    return folder;
  };

  for (const directoryPath of directoryPaths) ensureFolder(normalizeWorkspacePath(directoryPath));

  for (const file of files) {
    const normalizedPath = normalizeWorkspacePath(file.path);
    if (seen.has(normalizedPath)) throw new Error("Duplicate workspace path");
    seen.add(normalizedPath);
    const segments = normalizedPath.split("/");
    const parentFolder = segments.length > 1 ? ensureFolder(segments.slice(0, -1).join("/")) : undefined;
    const parentChildren = parentFolder?.children ?? roots;
    const name = segments[segments.length - 1];
    parentChildren.push({ ...file, kind: "file", path: normalizedPath, name });
  }

  const sortTree = (nodes: WorkspaceTreeNode[]): WorkspaceTreeNode[] => nodes.sort(sortNodes).map(node => node.kind === "folder" ? { ...node, children: sortTree(node.children) } : node);
  return sortTree(roots);
}
