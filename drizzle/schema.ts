import {
  int,
  json,
  mysqlEnum,
  mysqlTable,
  uniqueIndex,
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
  workflowVersion: int("workflowVersion").default(0).notNull(),
  workflowLockToken: varchar("workflowLockToken", { length: 64 }),
  workflowStartedAt: timestamp("workflowStartedAt"),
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
  projectId: int("projectId"),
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

export const workflowRuns = mysqlTable("workflow_runs", {
  id: int("id").autoincrement().primaryKey(),
  reportId: varchar("reportId", { length: 64 }).notNull().unique(),
  reportVersion: int("reportVersion").default(1).notNull(),
  reportHash: varchar("reportHash", { length: 64 }).notNull(),
  userId: int("userId").notNull(),
  sessionId: int("sessionId").notNull(),
  projectId: int("projectId"),
  language: varchar("language", { length: 32 }).notNull(),
  modelName: varchar("modelName", { length: 120 }).notNull(),
  originalError: text("originalError").notNull(),
  stdin: text("stdin").notNull(),
  originalFiles: json("originalFiles").notNull(),
  repairedFiles: json("repairedFiles").notNull(),
  originalExecution: json("originalExecution").notNull(),
  repairedExecution: json("repairedExecution").notNull(),
  validationEvidence: json("validationEvidence").notNull(),
  securityEvidence: json("securityEvidence").notNull(),
  validationScore: int("validationScore").notNull(),
  securityScore: int("securityScore").notNull(),
  finalDecision: mysqlEnum("finalDecision", ["AUTO_APPLY", "NEEDS_REVIEW", "REJECT"]).notNull(),
  riskReasons: json("riskReasons").notNull(),
  finalReport: json("finalReport").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  completedAt: timestamp("completedAt").defaultNow().notNull(),
});

export type WorkflowRun = typeof workflowRuns.$inferSelect;

export const workflowRequests = mysqlTable("workflow_requests", {
  id: int("id").autoincrement().primaryKey(),
  requestKey: varchar("requestKey", { length: 128 }).notNull().unique(),
  userId: int("userId").notNull(),
  sessionId: int("sessionId").notNull(),
  expectedVersion: int("expectedVersion").notNull(),
  status: mysqlEnum("status", ["QUEUED", "RUNNING", "COMPLETED", "FAILED"]).default("QUEUED").notNull(),
  queuePosition: int("queuePosition").default(0).notNull(),
  reportId: varchar("reportId", { length: 64 }),
  errorMessage: text("errorMessage"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  startedAt: timestamp("startedAt"),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  completedAt: timestamp("completedAt"),
});

export type WorkflowRequest = typeof workflowRequests.$inferSelect;

export const projects = mysqlTable("projects", {
  id: int("id").autoincrement().primaryKey(),
  userId: int("userId").notNull(),
  name: varchar("name", { length: 160 }).notNull(),
  description: text("description"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
});

export const projectFiles = mysqlTable("project_files", {
  id: int("id").autoincrement().primaryKey(),
  projectId: int("projectId").notNull(),
  path: varchar("path", { length: 240 }).notNull(),
  language: varchar("language", { length: 32 }).notNull(),
  content: text("content").notNull(),
  isActive: int("isActive").default(0).notNull(),
  revision: int("revision").default(1).notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  projectPathUnique: uniqueIndex("project_files_project_path_unique").on(table.projectId, table.path),
}));

export const projectDirectories = mysqlTable("project_directories", {
  id: int("id").autoincrement().primaryKey(),
  projectId: int("projectId").notNull(),
  path: varchar("path", { length: 240 }).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
}, (table) => ({
  projectPathUnique: uniqueIndex("project_directories_project_path_unique").on(table.projectId, table.path),
}));

export const projectVersions = mysqlTable("project_versions", {
  id: int("id").autoincrement().primaryKey(),
  projectId: int("projectId").notNull(),
  userId: int("userId").notNull(),
  label: varchar("label", { length: 160 }).notNull(),
  snapshot: json("snapshot").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const validationHistory = mysqlTable("validation_history", {
  id: int("id").autoincrement().primaryKey(),
  projectId: int("projectId").notNull(),
  userId: int("userId").notNull(),
  evidence: json("evidence").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const securityHistory = mysqlTable("security_history", {
  id: int("id").autoincrement().primaryKey(),
  projectId: int("projectId").notNull(),
  userId: int("userId").notNull(),
  report: json("report").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export const terminalSessions = mysqlTable("terminal_sessions", {
  id: int("id").autoincrement().primaryKey(),
  projectId: int("projectId").notNull(),
  userId: int("userId").notNull(),
  status: mysqlEnum("status", ["RUNNING", "EXITED", "TERMINATED", "TIMEOUT", "FAILED"]).notNull(),
  startedAt: timestamp("startedAt").defaultNow().notNull(),
  endedAt: timestamp("endedAt"),
});

export type Project = typeof projects.$inferSelect;
export type ProjectFile = typeof projectFiles.$inferSelect;
export type ProjectDirectory = typeof projectDirectories.$inferSelect;
export type ProjectVersion = typeof projectVersions.$inferSelect;
export type ValidationHistory = typeof validationHistory.$inferSelect;
export type SecurityHistory = typeof securityHistory.$inferSelect;
export type TerminalSession = typeof terminalSessions.$inferSelect;

export const validationRuns = mysqlTable("validation_runs", {
  id: int("id").autoincrement().primaryKey(),
  validationRunId: varchar("validationRunId", { length: 96 }).notNull().unique(),
  userId: int("userId").notNull(),
  projectId: int("projectId"),
  repairId: varchar("repairId", { length: 96 }),
  status: mysqlEnum("status", ["COMPLETED", "FAILED"]).notNull(),
  validationScore: json("validationScore").notNull(),
  riskAssessment: json("riskAssessment").notNull(),
  decision: varchar("decision", { length: 32 }).notNull(),
  categoryBreakdown: json("categoryBreakdown").notNull(),
  acceptanceGates: json("acceptanceGates").notNull(),
  blockingFactors: json("blockingFactors").notNull(),
  securityResult: json("securityResult").notNull(),
  regressionResult: json("regressionResult").notNull(),
  testResult: json("testResult").notNull(),
  coverageResult: json("coverageResult").notNull(),
  mutationResult: json("mutationResult").notNull(),
  compilationResult: json("compilationResult").notNull(),
  executionResult: json("executionResult").notNull(),
  normalizedEvidence: json("normalizedEvidence").notNull(),
  explanation: text("explanation").notNull(),
  methodologyVersion: varchar("methodologyVersion", { length: 96 }).notNull(),
  policyVersion: varchar("policyVersion", { length: 96 }).notNull(),
  engineVersion: varchar("engineVersion", { length: 96 }).notNull(),
  snapshot: json("snapshot").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  completedAt: timestamp("completedAt").notNull(),
});

export type ValidationRun = typeof validationRuns.$inferSelect;

export const validationExportAudits = mysqlTable("validation_export_audits", {
  id: int("id").autoincrement().primaryKey(),
  auditId: varchar("auditId", { length: 96 }).notNull().unique(),
  validationRunId: varchar("validationRunId", { length: 96 }).notNull(),
  requesterId: int("requesterId").notNull(),
  projectId: int("projectId"),
  format: mysqlEnum("format", ["JSON", "PDF"]).notNull(),
  status: mysqlEnum("status", ["SUCCESS", "FAILURE"]).notNull(),
  errorCode: varchar("errorCode", { length: 64 }),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
});

export type ValidationExportAudit = typeof validationExportAudits.$inferSelect;

export const projectRecovery = mysqlTable("project_recovery", {
  id: int("id").autoincrement().primaryKey(),
  projectId: int("projectId").notNull(),
  userId: int("userId").notNull(),
  snapshot: json("snapshot").notNull(),
  reason: mysqlEnum("reason", ["browser-crash", "session-recovery", "autosave"]).notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  recoveredAt: timestamp("recoveredAt"),
});

export type ProjectRecovery = typeof projectRecovery.$inferSelect;
