import { parseClientMessage, type ClientMessage } from "./protocol";

export interface TransportCommandSink { onCommand: (message: ClientMessage) => void; onProtocolError: (error: Error) => void; }

export class TerminalTransport {
  constructor(private readonly sink: TransportCommandSink) {}

  receive(raw: string): void {
    try {
      const parsed: unknown = JSON.parse(raw);
      this.sink.onCommand(parseClientMessage(parsed));
    } catch (error) {
      this.sink.onProtocolError(error instanceof Error ? error : new Error("INVALID_REQUEST: malformed JSON"));
    }
  }
}
