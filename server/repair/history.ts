import type { SourceFile } from "../execution/runner";
import type { RepairModel } from "./orchestrator";

export type RepairHistoryRecord = {
  userId: number;
  sessionId: number;
  model: RepairModel;
  originalFiles: SourceFile[];
  repairedFiles: SourceFile[];
  explanation: string;
  diff: string;
  createdAt: Date;
};

export function createRepairHistoryRecord(input: Omit<RepairHistoryRecord, "createdAt">): RepairHistoryRecord {
  return { ...input, createdAt: new Date() };
}

export function assertRepairHistoryOwner(record: { userId: number } | undefined, userId: number): asserts record is { userId: number } {
  if (!record || record.userId !== userId) throw new Error("Repair history not found");
}

export function restoreRepairHistoryFiles(input: { repairedFiles: SourceFile[]; language: string }) {
  return input.repairedFiles.map((file, index) => ({
    path: file.path,
    content: file.content,
    language: input.language,
    isActive: index === 0 ? 1 : 0,
  }));
}
