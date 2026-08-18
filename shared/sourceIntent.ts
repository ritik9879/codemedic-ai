export type SourceIntent = "source" | "shell-command";

const SHELL_COMMAND_PATTERN = /^(?:\s*)(?:pip3?|python3?\s+-m\s+pip|npm|pnpm|yarn|apt(?:-get)?|brew|cargo|go\s+get|mvn|gradle|composer|gem|sudo|chmod|chown|curl|wget|git)\b/i;

export function classifySourceIntent(content: string): SourceIntent {
  const firstMeaningfulLine = content
    .split(/\r?\n/)
    .map(line => line.trim())
    .find(line => line.length > 0 && !line.startsWith("#"));

  return firstMeaningfulLine && SHELL_COMMAND_PATTERN.test(firstMeaningfulLine)
    ? "shell-command"
    : "source";
}

export function shellCommandGuidance(content: string): string | null {
  if (classifySourceIntent(content) !== "shell-command") return null;
  return "This looks like a shell command, not Python source. CodeMedic runs the selected language as a sandboxed program; it does not install packages from the editor. Enter Python code here, or use an approved project dependency workflow instead.";
}
