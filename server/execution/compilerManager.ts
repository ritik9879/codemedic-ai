import { compileProject, type CompilerFile, type CompilerLanguage, type CompileResult, type LaunchPlan } from "./compiler";

export interface CompilationSuccess { ok: true; language: CompilerLanguage; plan: LaunchPlan; }
export interface CompilationFailure { ok: false; language: CompilerLanguage; phase: "prepare" | "compile"; message: string; stdout: string; stderr: string; exitCode: number | null; timedOut: boolean; }
export type CompilationResult = CompilationSuccess | CompilationFailure;

export class CompilerManager {
  async compile(language: CompilerLanguage, files: CompilerFile[]): Promise<CompilationResult> {
    const result: CompileResult = await compileProject(language, files);
    if (result.ok) return { ok: true, language, plan: result.plan };
    return { ok: false, language, ...result.failure };
  }
}
