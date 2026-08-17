export function normalizeTerminalInput(data: string) {
  return data.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}
