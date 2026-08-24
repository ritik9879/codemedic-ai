export type IdeCommandId = "save" | "save-all" | "close-tab" | "close-all" | "create-file" | "create-folder" | "search-workspace" | "run" | "stop" | "restart" | "open-terminal" | "validate" | "analyze" | "repair";

export type IdeCommand = {
  id: IdeCommandId;
  label: string;
  shortcut?: string;
  enabled: boolean;
  disabledReason?: string;
  run: () => void | Promise<void>;
};

type IdeCommandActions = {
  save: () => void | Promise<void>;
  run: () => void | Promise<void>;
  stop: () => void | Promise<void>;
  openTerminal: () => void | Promise<void>;
  saveAll?: () => void | Promise<void>;
  closeTab?: () => void | Promise<void>;
  closeAll?: () => void | Promise<void>;
  createFile?: () => void | Promise<void>;
  createFolder?: () => void | Promise<void>;
  searchWorkspace?: () => void | Promise<void>;
  restart?: () => void | Promise<void>;
  validate?: () => void | Promise<void>;
  analyze?: () => void | Promise<void>;
  repair?: () => void | Promise<void>;
};

type IdeCommandContext = {
  canSave: boolean;
  canRun: boolean;
  canStop: boolean;
  canOpenTerminal: boolean;
  canSaveAll?: boolean;
  canCloseTab?: boolean;
  canCloseAll?: boolean;
  canCreateFile?: boolean;
  canCreateFolder?: boolean;
  canSearchWorkspace?: boolean;
  canRestart?: boolean;
  canValidate?: boolean;
  canAnalyze?: boolean;
  canRepair?: boolean;
  actions: IdeCommandActions;
};

function state(enabled: boolean, disabledReason: string): Pick<IdeCommand, "enabled" | "disabledReason"> {
  return enabled ? { enabled: true } : { enabled: false, disabledReason };
}

export function buildIdeCommands(context: IdeCommandContext): IdeCommand[] {
  const noop = () => undefined;
  return [
    { id: "save", label: "Save", shortcut: "Ctrl/Cmd+S", ...state(context.canSave, "There is nothing to save."), run: context.actions.save },
    { id: "save-all", label: "Save All", shortcut: "Ctrl/Cmd+Shift+S", ...state(context.canSaveAll ?? false, "There are no unsaved files."), run: context.actions.saveAll ?? noop },
    { id: "close-tab", label: "Close Tab", shortcut: "Ctrl/Cmd+W", ...state(context.canCloseTab ?? false, "There is no open tab to close."), run: context.actions.closeTab ?? noop },
    { id: "close-all", label: "Close All", ...state(context.canCloseAll ?? false, "There are no open tabs."), run: context.actions.closeAll ?? noop },
    { id: "create-file", label: "Create File", ...state(context.canCreateFile ?? false, "A workspace is required to create a file."), run: context.actions.createFile ?? noop },
    { id: "create-folder", label: "Create Folder", ...state(context.canCreateFolder ?? false, "A saved project is required to create a folder."), run: context.actions.createFolder ?? noop },
    { id: "search-workspace", label: "Search Workspace", shortcut: "Ctrl/Cmd+Shift+F", ...state(context.canSearchWorkspace ?? false, "Search is unavailable."), run: context.actions.searchWorkspace ?? noop },
    { id: "run", label: "Run", shortcut: "F6", ...state(context.canRun, "The active file cannot run yet."), run: context.actions.run },
    { id: "stop", label: "Stop", shortcut: "F8", ...state(context.canStop, "Stop is unavailable because a program is not running."), run: context.actions.stop },
    { id: "restart", label: "Restart", ...state(context.canRestart ?? false, "Restart is unavailable."), run: context.actions.restart ?? noop },
    { id: "open-terminal", label: "Open Terminal", ...state(context.canOpenTerminal, "Terminal is unavailable."), run: context.actions.openTerminal },
    { id: "validate", label: "Validate Code", ...state(context.canValidate ?? false, "Validation is unavailable."), run: context.actions.validate ?? noop },
    { id: "analyze", label: "Analyze Code", ...state(context.canAnalyze ?? false, "Analysis is unavailable."), run: context.actions.analyze ?? noop },
    { id: "repair", label: "Repair Code", ...state(context.canRepair ?? false, "Repair is unavailable."), run: context.actions.repair ?? noop },
  ];
}
