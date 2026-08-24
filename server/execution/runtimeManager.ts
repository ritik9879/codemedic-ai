import type { LaunchPlan } from "./compiler";
import { ProcessSupervisor, type SupervisedProcess } from "./processSupervisor";

export interface RuntimeLaunch { process: SupervisedProcess; startedAt: number; }

export class RuntimeManager {
  constructor(private readonly supervisor = new ProcessSupervisor()) {}

  launch(plan: LaunchPlan): RuntimeLaunch {
    const startedAt = Date.now();
    const supervisedProcess = this.supervisor.start(plan.command, plan.args, plan.workspace, {
      PATH: globalThis.process.env.PATH ?? "",
      HOME: plan.workspace,
      CODEMEDIC_NETWORK: "disabled",
    });
    return { process: supervisedProcess, startedAt };
  }
}
