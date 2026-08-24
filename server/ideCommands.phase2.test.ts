import { describe, expect, it, vi } from "vitest";
import { buildIdeCommands } from "../client/src/lib/ideCommands";

describe("Phase 2 command palette contracts", () => {
  it("exposes only commands available in the current editor state", () => {
    const save = vi.fn();
    const commands = buildIdeCommands({ canSave: true, canRun: true, canStop: false, canOpenTerminal: true, actions: { save, run: vi.fn(), stop: vi.fn(), openTerminal: vi.fn() } });
    expect(commands.filter(command => command.enabled).map(command => command.id)).toEqual(["save", "run", "open-terminal"]);
    expect(commands.find(command => command.id === "stop")?.disabledReason).toMatch(/not running/i);
  });

  it("delegates execution to supplied actions and does not embed backend logic", () => {
    const actions = { save: vi.fn(), run: vi.fn(), stop: vi.fn(), openTerminal: vi.fn() };
    const commands = buildIdeCommands({ canSave: true, canRun: true, canStop: true, canOpenTerminal: true, actions });
    commands.find(command => command.id === "run")?.run();
    commands.find(command => command.id === "stop")?.run();
    expect(actions.run).toHaveBeenCalledOnce();
    expect(actions.stop).toHaveBeenCalledOnce();
  });
});
