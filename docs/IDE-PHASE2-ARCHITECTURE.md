# CodeMedic AI IDE Phase 2 Architecture

## Scope and frozen boundary

Phase 2 builds a professional workspace and editor UI on top of the **frozen Phase 1 execution kernel**. The UI will not spawn processes, manipulate PIDs, execute shell commands, or create a second execution path. Run, Stop, Restart, terminal input, terminal resize, timeout, process cleanup, and execution state remain owned by the existing typed backend boundaries: `ExecutionSessionManager`, `ProcessSupervisor`, `PTYManager`, `CompilerManager`, `RuntimeManager`, and `TerminalTransport`.

Existing repair, validation, security, history, report, export, and workflow engines remain unchanged except where a narrow typed UI adapter is required. The frontend may present authoritative results, but it must not calculate scores, verdicts, risk levels, compiler state, or execution state.

## Current audit findings

| Area | Current state | Phase 2 decision |
|---|---|---|
| Home page | Functional but monolithic; editor, terminal, project, repair, validation, security, history, and report concerns are concentrated in one page. | Extract typed feature components and keep `Home.tsx` as orchestration only. |
| Editor model | `IdeFile` supports flat paths, content, and language. Client helpers validate simple paths and prevent duplicate files. | Preserve the model as a UI projection, add a typed tree projection, dirty metadata, and revision metadata. |
| Persistence | Project APIs persist project name, flat project files, active file, autosave recovery, and versions. | Reuse owned project procedures; add revision-aware writes only if the existing schema/API can support them without weakening current persistence. |
| File explorer | Current UI exposes a simple project/file list and file actions. | Add folders, tree expansion, context actions, refresh, and clear operation feedback without exposing server roots. |
| Editor | Monaco is already present with folding, suggestions, automatic layout, and line numbers. | Reuse Monaco and its existing options; add keyboard commands, dirty state, read-only state, and location navigation. |
| Terminal | Existing Xterm/WebSocket terminal is integrated and independently tested. | Consume the existing protocol only; do not rewrite the PTY backend. |
| Panels | `WorkspacePanels.tsx` contains typed shells, compiler and analytics surfaces, while several other panels remain composition wrappers. | Use typed feature panels and preserve existing AI/validation/security components. |
| UI state | Local workspace storage persists files and active path, while project recovery persists selected project snapshots. | Persist only safe UI metadata; never treat browser storage as authoritative source code persistence. |

## Target folder structure

```text
client/src/
  components/
    ide/
      IdeShell.tsx
      IdeHeader.tsx
      ProjectExplorer.tsx
      ExplorerTree.tsx
      ExplorerContextMenu.tsx
      EditorWorkspace.tsx
      EditorTabs.tsx
      EditorToolbar.tsx
      BottomPanel.tsx
      ProblemsPanel.tsx
      OutputPanel.tsx
      TestsPanel.tsx
      DebugConsolePanel.tsx
      CommandPalette.tsx
      SaveConflictDialog.tsx
      UnsavedChangesDialog.tsx
      StatusBar.tsx
    WorkspacePanels.tsx        # existing typed panel adapters
    TerminalPanel.tsx           # existing frozen terminal consumer
  hooks/
    useWorkspaceController.ts
    useEditorTabs.ts
    useAutosave.ts
    useCommandPalette.ts
    useWorkspaceSearch.ts
  lib/
    ideModel.ts                 # existing file operations and language mapping
    workspaceTree.ts            # typed flat-file to tree projection
    workspaceUiState.ts         # safe persisted UI metadata
    workspaceSearch.ts          # deterministic search/replace primitives
    problemParser.ts            # compiler/runtime location parser
    ideCommands.ts               # command definitions and typed actions
  pages/
    Home.tsx                    # thin authenticated route orchestration

server/
  project.ts                    # existing owned project persistence
  routers.ts                    # existing tRPC contracts; extend only when required
  execution/                    # frozen Phase 1 kernel and terminal boundary

shared/
  languageCapabilities.ts
  ideContracts.ts               # shared serializable UI/backend types if needed

docs/
  IDE-PHASE2-ARCHITECTURE.md
  IDE-PHASE2-VERIFICATION-REPORT.md
```

## Domain model

The backend remains authoritative for persisted project files. The frontend uses a separate UI projection that can represent ephemeral tabs and unsaved edits without pretending they are persisted.

| Type | Required fields | Authority |
|---|---|---|
| `WorkspaceView` | `workspaceId`, `projectId`, `name`, `rootLabel`, `createdAt`, `updatedAt`, `files` | Backend for identity and persisted content; UI for current selection only |
| `WorkspaceFileView` | `fileId`, `workspaceId`, `path`, `name`, `type`, `size`, `language`, `revision`, `updatedAt` | Backend |
| `OpenTab` | `path`, `isActive`, `isDirty`, `lastKnownRevision`, `draftContent` | UI draft state, reconciled with backend on save |
| `TreeNode` | `id`, `name`, `path`, `kind`, `children`, `expanded` | Derived deterministic UI projection |
| `SaveState` | `idle`, `saving`, `saved`, `failed`, `conflict` | Backend response plus UI transition state |
| `Problem` | `severity`, `file`, `line`, `column`, `message`, `source`, `locationKnown` | Backend/compiler output; parser may only classify recognized locations |
| `ExecutionView` | backend state, `pid` when exposed, `exitCode`, `timedOut`, `startedAt`, `endedAt`, output streams | Backend/kernel |

All file paths are workspace-relative. The UI never displays or accepts a server absolute path as an operation target. Client-side validation improves usability, but every mutation must still be authorized and validated by the backend.

## File operation contract

Each explorer operation is a typed command mapped to an owned backend procedure or an explicitly scoped existing project procedure. The UI must show success, failure, and conflict outcomes rather than silently mutating local state.

| Operation | Preconditions | Success | Failure handling |
|---|---|---|---|
| Create file | Safe relative path, no duplicate | Add file, open tab, mark saved | Show validation or duplicate error |
| Create folder | Safe relative directory path, no duplicate | Add empty tree node | Show unsupported or duplicate error truthfully |
| Read/open | Owned project and safe path | Load content and revision | Keep previous tab and show error |
| Write/save | Owned project, expected revision | Persist content and new revision | Keep dirty draft and offer Reload/Compare/Overwrite |
| Rename | Safe destination, no collision | Update path and affected open tab | Keep source unchanged on failure |
| Delete | Explicit confirmation, not last required file unless backend allows | Remove file/tab | Keep tree and tab intact on failure |
| Refresh | Backend query succeeds | Reconcile persisted tree and drafts | Preserve dirty drafts and show stale-state warning |

If the current project API does not expose a server-side revision, Phase 2 will not invent one in the browser. The implementation will either add a backend revision contract with tests or clearly scope conflict protection to the existing version/snapshot boundary.

## Editor and tab state

The editor is controlled by a single workspace controller. Monaco receives the active tab's draft content and language. Every change updates only the in-memory draft and marks the tab dirty. Debounced autosave sends a typed persistence request; it never writes on every keystroke. A failed save retains the draft and visible dirty/failed status.

Closing a dirty tab, switching projects, refreshing, restoring a version, or reloading must use a typed confirmation flow with **Save**, **Discard**, and **Cancel**. No destructive action may silently discard source content. Read-only historical reports and repaired-source review remain visibly read-only.

Keyboard behavior is centralized so browser defaults are not accidentally overridden. `Ctrl/Cmd+S` saves the active file, `Ctrl/Cmd+F` opens workspace/file search according to context, `Ctrl/Cmd+H` opens replace, `Ctrl/Cmd+P` opens the command palette or quick open, and `Ctrl/Cmd+W` requests tab close confirmation.

## Search and command architecture

Workspace search operates only on the currently loaded owned project file set. Filename and content search return typed locations. Case sensitivity, whole-word matching, and safely compiled regular expressions are explicit options. Invalid regular expressions produce a user-facing validation error and never escape the workspace boundary. Replace and replace-all produce drafts first; persistence occurs through the normal save/conflict path.

The command palette is a registry of typed commands. A command contains an identifier, label, keybinding, availability predicate, and action that calls an existing controller/API action. It does not duplicate backend logic. Commands unavailable in the current state are disabled with a truthful reason.

## Run and terminal integration

Run, Stop, and Restart call the existing terminal/execution integration. The UI maps backend events to display labels but never derives authoritative state from button clicks. Terminal output remains streamed through the existing WebSocket protocol and terminal component. Resize events are forwarded to the existing terminal boundary. Multiple sessions are represented by typed session records only where the current backend supports them.

The bottom panel separates `Terminal`, `Output`, `Problems`, `Tests`, and `Debug Console`. Compiler and runtime output is retained as raw evidence. The problem parser extracts a location only when the output matches a recognized language-specific format; otherwise it displays the message with `locationKnown: false` and does not invent a line or column.

## Accessibility and responsive layout

The shell uses a three-region layout: explorer, editor, and AI panel, with a resizable bottom panel. Narrow screens collapse secondary regions into accessible drawers or tabs rather than forcing a fixed-width desktop layout. Every icon-only action has an accessible label and tooltip. Tree rows expose expanded state, tabs expose selected state, dialogs trap focus, and status changes use screen-reader-friendly live regions.

Visible focus rings, keyboard navigation, reduced-motion support, adequate contrast, and touch-sized controls are required. Visual styling continues the existing dark charcoal workspace with restrained mint/teal accents and avoids decorative complexity that competes with source code.

## Failure and recovery policy

| Failure | Required UI behavior |
|---|---|
| Unauthorized project/file operation | Do not reveal protected paths; show a generic access error and refresh owned data. |
| Invalid path or duplicate name | Preserve current state and show the exact user-correctable reason. |
| Autosave failure | Retain draft, keep dirty marker, show failed state, and allow retry. |
| Revision conflict | Retain draft and offer Reload, Compare, or Overwrite only when backend permits it. |
| Compiler location parse failure | Show raw problem without an invented location. |
| Terminal disconnect | Preserve captured output, show disconnected state, and allow restart through the existing terminal API. |
| Backend unavailable | Keep local drafts in memory, mark persistence failed, and avoid claiming saved state. |
| Historical/read-only source | Disable editing and destructive controls visibly. |

## Test-first acceptance gates

Phase 2 will not be marked complete until focused tests cover workspace tree projection, safe path handling, create/rename/delete semantics, tab dirty state, unsaved-change confirmation, autosave success/failure, revision conflict behavior where supported, search/replace, command availability, problem parsing, run-state rendering, terminal integration, keyboard access, responsive layout behavior, and browser-visible error states. The frozen Phase 1 suite must remain protected and any known external or sandbox limitations must remain explicitly reported.
