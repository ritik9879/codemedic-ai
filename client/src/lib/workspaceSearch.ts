export type SearchFile = { path: string; content: string };
export type SearchOptions = { query: string; caseSensitive: boolean; wholeWord: boolean; useRegex: boolean };
export type SearchResult = { path: string; line: number; column: number; text: string };
export type ReplaceResult = { files: SearchFile[]; changedPaths: string[] };

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function matcher(options: SearchOptions): RegExp {
  if (options.query.length === 0) throw new Error("Search query cannot be empty");
  const source = options.useRegex ? options.query : escapeRegex(options.query);
  const wrapped = options.wholeWord ? `\\b(?:${source})\\b` : source;
  try {
    return new RegExp(wrapped, `${options.caseSensitive ? "" : "i"}g`);
  } catch {
    throw new Error("Invalid regular expression");
  }
}

export function searchWorkspace(files: SearchFile[], options: SearchOptions): SearchResult[] {
  const regex = matcher(options);
  const results: SearchResult[] = [];
  for (const file of [...files].sort((left, right) => left.path.localeCompare(right.path))) {
    file.content.split(/\r?\n/).forEach((text, lineIndex) => {
      regex.lastIndex = 0;
      const match = regex.exec(text);
      if (match && match.index >= 0) results.push({ path: file.path, line: lineIndex + 1, column: match.index + 1, text });
    });
  }
  return results;
}

export function replaceInWorkspace(files: SearchFile[], options: SearchOptions, replacement: string): ReplaceResult {
  const regex = matcher(options);
  const nextFiles = files.map(file => ({ ...file }));
  const changedPaths: string[] = [];
  for (const file of nextFiles) {
    regex.lastIndex = 0;
    const replaced = file.content.replace(regex, replacement);
    if (replaced !== file.content) {
      file.content = replaced;
      changedPaths.push(file.path);
    }
  }
  return { files: nextFiles, changedPaths: changedPaths.sort((left, right) => left.localeCompare(right)) };
}
