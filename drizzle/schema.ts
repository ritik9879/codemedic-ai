import {
  int,
  json,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/mysql-core";

export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export const repairSessions = mysqlTable("repair_sessions", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  title: varchar("title", { length: 160 }).notNull(),
  language: varchar("language", { length: 32 }).notNull(),
  verdict: mysqlEnum("verdict", ["PASS", "REVIEW", "REJECT"]),
  score: int("score"),
  status: mysqlEnum("status", ["DRAFT", "RUNNING", "COMPLETE", "FAILED"]).default("DRAFT").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const repairFiles = mysqlTable("repair_files", {
  id: int("id").autoincrement().primaryKey(),
  sessionId: int("sessionId").notNull(),
  path: varchar("path", { length: 240 }).notNull(),
  language: varchar("language", { length: 32 }).notNull(),
  content: text("content").notNull(),
  isActive: int("isActive").default(0).notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const executionRuns = mysqlTable("execution_runs", {
  id: int("id").autoincrement().primaryKey(),
  sessionId: int("sessionId").notNull(),
  phase: mysqlEnum("phase", ["ORIGINAL", "VALIDATION"]).notNull(),
  stdout: text("stdout").notNull(),
  stderr: text("stderr").notNull(),
  exitCode: int("exitCode"),
  timedOut: int("timedOut").default(0).notNull(),
  durationMs: int("durationMs").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const llmRepairHistory = mysqlTable("llm_repair_history", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  sessionId: int("sessionId").notNull(),
  model: varchar("model", { length: 120 }).notNull(),
  originalFiles: json("originalFiles").notNull(),
  repairedFiles: json("repairedFiles").notNull(),
  explanation: text("explanation").notNull(),
  diff: text("diff").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const repairResults = mysqlTable("repair_results", {
  id: int("id").autoincrement().primaryKey(),
  sessionId: int("sessionId").notNull(),
  originalError: text("originalError").notNull(),
  repairedFiles: json("repairedFiles").notNull(),
  explanation: text("explanation").notNull(),
  diff: text("diff").notNull(),
  validation: json("validation").notNull(),
  security: json("security").notNull(),
  recommendations: json("recommendations").notNull(),
  score: int("score").notNull(),
  verdict: mysqlEnum("verdict", ["PASS", "REVIEW", "REJECT"]).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;
export type RepairSession = typeof repairSessions.$inferSelect;
export type RepairFile = typeof repairFiles.$inferSelect;
export type ExecutionRun = typeof executionRuns.$inferSelect;
export type RepairResult = typeof repairResults.$inferSelect;
export type LlmRepairHistory = typeof llmRepairHistory.$inferSelect;
