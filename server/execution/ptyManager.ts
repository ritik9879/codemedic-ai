import { WebSocket } from "ws";
import type { ClientMessage } from "./protocol";

export type PtyEvent = Record<string, unknown>;
export interface PtyConnection { send: (message: ClientMessage | Record<string, unknown>) => void; close: () => void; }

export class PTYManager {
  connect(url: string, onEvent: (event: PtyEvent) => void, onError: (error: Error) => void): PtyConnection {
    const socket = new WebSocket(url);
    socket.on("message", raw => {
      try {
        const value: unknown = JSON.parse(raw.toString());
        if (typeof value === "object" && value !== null) onEvent(value as PtyEvent);
        else onError(new Error("PTY_ERROR: invalid event payload"));
      } catch (error) {
        onError(error instanceof Error ? error : new Error("PTY_ERROR: invalid event payload"));
      }
    });
    socket.on("error", error => onError(error instanceof Error ? error : new Error("PTY_ERROR: socket failure")));
    return {
      send: message => {
        if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
        else onError(new Error("PTY_ERROR: PTY socket is not open"));
      },
      close: () => socket.close(),
    };
  }
}
