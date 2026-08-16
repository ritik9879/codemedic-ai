import { createStructuredLog, type LogLevel } from "./monitoring";

export function createTerminalLog(event: string, context: Record<string, unknown> = {}, level: LogLevel = "INFO") {
  return createStructuredLog(level, event, context);
}
