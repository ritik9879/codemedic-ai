export interface BufferPushResult {
  accepted: boolean;
  droppedBytes: number;
}

export class BoundedOutputBuffer {
  private value = "";
  private bytes = 0;
  private overflowed = false;

  constructor(private readonly maxBytes: number) {
    if (!Number.isInteger(maxBytes) || maxBytes <= 0) throw new Error("RESOURCE_LIMIT: invalid output buffer limit");
  }

  push(chunk: string): BufferPushResult {
    const incoming = Buffer.byteLength(chunk, "utf8");
    const remaining = Math.max(0, this.maxBytes - this.bytes);
    if (incoming <= remaining) {
      this.value += chunk;
      this.bytes += incoming;
      return { accepted: true, droppedBytes: 0 };
    }
    const accepted = this.fitUtf8(chunk, remaining);
    this.value += accepted;
    this.bytes += Buffer.byteLength(accepted, "utf8");
    const droppedBytes = incoming - Buffer.byteLength(accepted, "utf8");
    this.overflowed = true;
    return { accepted: false, droppedBytes };
  }

  read(): string {
    const result = this.value;
    this.value = "";
    this.bytes = 0;
    return result;
  }

  get sizeBytes(): number { return this.bytes; }
  get isOverflowed(): boolean { return this.overflowed; }
  get capacityBytes(): number { return this.maxBytes; }

  private fitUtf8(value: string, limit: number): string {
    if (limit <= 0) return "";
    let end = Math.min(value.length, limit);
    while (end > 0 && Buffer.byteLength(value.slice(0, end), "utf8") > limit) end -= 1;
    return value.slice(0, end);
  }
}
