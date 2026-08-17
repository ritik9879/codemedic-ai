import { and, desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import {
  executionRuns,
  llmRepairHistory,
  InsertUser,
  repairFiles,
  repairResults,
  repairSessions,
  users,
} from "../drizzle/schema";
import { ENV } from "./_core/env";
import { assertRepairHistoryOwner, restoreRepairHistoryFiles } from "./repair/history";

let _db: ReturnType<typeof drizzle> | null = null;

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      _db = drizzle(process.env.DATABASE_URL);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) throw new Error("User openId is required for upsert");
  const db = await getDb();
  if (!db) return;
  const values: InsertUser = { openId: user.openId, lastSignedIn: user.lastSignedIn ?? new Date() };
  const updateSet: Record<string, unknown> = { lastSignedIn: values.lastSignedIn };
  for (const field of ["name", "email", "loginMethod"] as const) {
    if (user[field] !== undefined) {
      values[field] = user[field] ?? null;
      updateSet[field] = values[field];
    }
  }
  if (user.role !== undefined || user.openId === ENV.ownerOpenId) {
    values.role = user.role ?? "admin";
    updateSet.role = values.role;
  }
  await db.insert(users).values(values).onDuplicateKeyUpdate({ set: updateSet });
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) return undefined;
  const rows = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return rows[0];
}

export function assertOwnedSession(session: { userId: number } | undefined, userId: number) {
  return Boolean(session && session.userId === userId);
}

export function requireDatabase<T>(db: T | null | undefined): T {
  if (!db) throw new Error("Database is unavailable");
  return db;
}

export async function getOwnedSession(userId: number, sessionId: number) {
  const db = await getDb();
  if (!db) return undefined;
  const rows = await db.select().from(repairSessions).where(eq(repairSessions.id, sessionId)).limit(1);
  return assertOwnedSession(rows[0], userId) ? rows[0] : undefined;
}

export async function getOwnedSessionBundle(userId: number, sessionId: number) {
  const db = await getDb();
  if (!db) return undefined;
  const session = await getOwnedSession(userId, sessionId);
  if (!session) return undefined;
  const files = await db.select().from(repairFiles).where(eq(repairFiles.sessionId, sessionId));
  const results = await db.select().from(repairResults).where(eq(repairResults.sessionId, sessionId)).orderBy(desc(repairResults.createdAt));
  return { session, files, results };
}

export async function listOwnedSessions(userId: number) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(repairSessions).where(eq(repairSessions.userId, userId)).orderBy(desc(repairSessions.updatedAt));
}

export async function listOwnedLlmRepairHistory(userId: number) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(llmRepairHistory).where(eq(llmRepairHistory.userId, userId)).orderBy(desc(llmRepairHistory.createdAt));
}

export async function getOwnedLlmRepairHistory(userId: number, historyId: number) {
  const db = await getDb();
  if (!db) return undefined;
  const rows = await db.select().from(llmRepairHistory).where(and(eq(llmRepairHistory.id, historyId), eq(llmRepairHistory.userId, userId))).limit(1);
  return rows[0];
}

export async function deleteOwnedLlmRepairHistory(userId: number, historyId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database is unavailable");
  const history = await getOwnedLlmRepairHistory(userId, historyId);
  assertRepairHistoryOwner(history, userId);
  await db.delete(llmRepairHistory).where(and(eq(llmRepairHistory.id, historyId), eq(llmRepairHistory.userId, userId)));
  return { deleted: true, historyId };
}

export async function restoreOwnedLlmRepairHistory(userId: number, historyId: number) {
  const db = await getDb();
  if (!db) throw new Error("Database is unavailable");
  const history = await getOwnedLlmRepairHistory(userId, historyId);
  assertRepairHistoryOwner(history, userId);
  const session = await getOwnedSession(userId, history.sessionId);
  if (!session) throw new Error("Repair session not found");
  const repairedFiles = restoreRepairHistoryFiles({ repairedFiles: history.repairedFiles as Array<{ path: string; content: string }>, language: session.language });
  await db.delete(repairFiles).where(eq(repairFiles.sessionId, session.id));
  await db.insert(repairFiles).values(repairedFiles.map(file => ({ sessionId: session.id, path: file.path, content: file.content, language: file.language, isActive: file.isActive })));
  await db.update(repairSessions).set({ status: "COMPLETE" }).where(and(eq(repairSessions.id, session.id), eq(repairSessions.userId, userId)));
  return { history, session, files: repairedFiles };
}

export { executionRuns, llmRepairHistory, repairFiles, repairResults, repairSessions };
