export function normalizeTerminalInput(data: string) {
  return data.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
}

type InputMessage = { type: "input"; data: string };
type SendMessage = (message: InputMessage) => void;

export function isCurrentTerminalSocket(current: WebSocket | null, candidate: WebSocket): boolean {
  return current === candidate;
}

export function createTerminalInputQueue(send: SendMessage) {
  const pending: string[] = [];
  let ready = false;
  let closed = false;

  const flush = () => {
    if (!ready || closed) return;
    while (pending.length) {
      const data = pending.shift();
      if (data) send({ type: "input", data });
    }
  };

  return {
    enqueue(data: string) {
      if (closed) return false;
      const normalized = normalizeTerminalInput(data);
      if (!normalized) return false;
      if (ready) send({ type: "input", data: normalized });
      else pending.push(normalized);
      return true;
    },
    setReady() {
      if (closed) return;
      ready = true;
      flush();
    },
    close() {
      closed = true;
      pending.length = 0;
    },
  };
}
