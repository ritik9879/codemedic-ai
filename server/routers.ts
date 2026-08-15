import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import { getDb, getOwnedSession, getOwnedSessionBundle, listOwnedSessions, repairFiles, repairResults, repairSessions, executionRuns } from "./db";
import { repairAndValidate } from "./repair/orchestrator";
import { runProgram, type RuntimeLanguage } from "./execution/runner";

const language = z.enum(["python", "javascript", "typescript", "java", "cpp"]);
export function isSafeFilePath(path: string) { return /^[\w./-]+$/.test(path) && !path.includes(".."); }
const fileInput = z.object({ path: z.string().min(1).max(240).refine(isSafeFilePath, "Invalid or unsafe file path"), content: z.string().max(100_000), language: z.string().optional() });
const fileListInput = z.array(fileInput).min(1).max(20).superRefine((files, ctx) => { const paths = new Set<string>(); files.forEach((file, index) => { if (paths.has(file.path)) ctx.addIssue({ code: "custom", path: [index, "path"], message: "Duplicate file path" }); paths.add(file.path); }); });
const sessionInput = z.object({ title: z.string().min(1).max(160), language, files: fileListInput, activePath: z.string().optional() });

async function requireDb() {
  const db = await getDb();
  if (!db) throw new Error("Database is unavailable");
  return db;
}

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),
  workspace: router({
    listHistory: protectedProcedure.query(({ ctx }) => listOwnedSessions(ctx.user.id)),
    get: protectedProcedure.input(z.object({ sessionId: z.number().int().positive() })).query(async ({ ctx, input }) => getOwnedSessionBundle(ctx.user.id, input.sessionId)),
    create: protectedProcedure.input(sessionInput).mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const inserted = await db.insert(repairSessions).values({ userId: ctx.user.id, title: input.title, language: input.language, status: "DRAFT" });
      const sessionId = Number(inserted[0].insertId);
      await db.insert(repairFiles).values(input.files.map(file => ({ sessionId, path: file.path, content: file.content, language: file.language ?? input.language, isActive: file.path === (input.activePath ?? input.files[0].path) ? 1 : 0 })));
      return getOwnedSessionBundle(ctx.user.id, sessionId);
    }),
    save: protectedProcedure.input(z.object({ sessionId: z.number().int().positive(), title: z.string().min(1).max(160), language, files: fileListInput, activePath: z.string().optional() })).mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const session = await getOwnedSession(ctx.user.id, input.sessionId);
      if (!session) throw new Error("Session not found");
      await db.update(repairSessions).set({ title: input.title, language: input.language, status: "DRAFT" }).where(and(eq(repairSessions.id, input.sessionId), eq(repairSessions.userId, ctx.user.id)));
      await db.delete(repairFiles).where(eq(repairFiles.sessionId, input.sessionId));
      await db.insert(repairFiles).values(input.files.map(file => ({ sessionId: input.sessionId, path: file.path, content: file.content, language: file.language ?? input.language, isActive: file.path === (input.activePath ?? input.files[0].path) ? 1 : 0 })));
      return getOwnedSessionBundle(ctx.user.id, input.sessionId);
    }),
    run: protectedProcedure.input(z.object({ sessionId: z.number().int().positive(), stdin: z.string().max(20_000).default("") })).mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const bundle = await getOwnedSessionBundle(ctx.user.id, input.sessionId);
      if (!bundle) throw new Error("Session not found");
      const result = await runProgram(bundle.session.language as RuntimeLanguage, bundle.files.map(file => ({ path: file.path, content: file.content, language: file.language })), input.stdin);
      await db.insert(executionRuns).values({ sessionId: input.sessionId, phase: "ORIGINAL", stdout: result.stdout, stderr: result.stderr, exitCode: result.exitCode, timedOut: result.timedOut ? 1 : 0, durationMs: result.durationMs });
      return result;
    }),
    repair: protectedProcedure.input(z.object({ sessionId: z.number().int().positive(), error: z.string().min(1).max(20_000), stdin: z.string().max(20_000).default(""), model: z.string().max(120).optional() })).mutation(async ({ ctx, input }) => {
      const db = await requireDb();
      const bundle = await getOwnedSessionBundle(ctx.user.id, input.sessionId);
      if (!bundle) throw new Error("Session not found");
      await db.update(repairSessions).set({ status: "RUNNING" }).where(and(eq(repairSessions.id, input.sessionId), eq(repairSessions.userId, ctx.user.id)));
      try {
        const result = await repairAndValidate({ language: bundle.session.language as RuntimeLanguage, files: bundle.files.map(file => ({ path: file.path, content: file.content, language: file.language })), error: input.error, stdin: input.stdin, model: input.model });
        await db.insert(repairResults).values({ sessionId: input.sessionId, originalError: input.error, repairedFiles: result.repairedFiles, explanation: result.explanation, diff: result.diff, validation: result.validation, security: result.security, recommendations: result.recommendations, score: result.score, verdict: result.verdict });
        await db.update(repairSessions).set({ verdict: result.verdict, score: result.score, status: "COMPLETE" }).where(and(eq(repairSessions.id, input.sessionId), eq(repairSessions.userId, ctx.user.id)));
        return result;
      } catch (error) {
        await db.update(repairSessions).set({ status: "FAILED" }).where(and(eq(repairSessions.id, input.sessionId), eq(repairSessions.userId, ctx.user.id)));
        throw error;
      }
    }),
  }),
});

export type AppRouter = typeof appRouter;
