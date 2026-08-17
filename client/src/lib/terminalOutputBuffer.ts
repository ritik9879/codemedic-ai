export type TerminalOutputScheduler = (callback: () => void) => void;

export function createTerminalOutputBatcher(onFlush: (output: string) => void, schedule: TerminalOutputScheduler = callback => {
  if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
    window.requestAnimationFrame(callback);
  } else {
    setTimeout(callback, 16);
  }
}) {
  let buffer = "";
  let scheduled = false;

  const flush = () => {
    scheduled = false;
    if (!buffer) return;
    const next = buffer;
    buffer = "";
    onFlush(next);
  };

  return {
    push(chunk: string) {
      if (!chunk) return;
      buffer += chunk;
      if (scheduled) return;
      scheduled = true;
      schedule(flush);
    },
    flushNow() {
      flush();
    },
    clear() {
      buffer = "";
      scheduled = false;
    },
  };
}
