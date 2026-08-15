# Clean Compiler and Terminal Rebuild

## Phase 1: Compiler boundary

The compiler module owns only three language adapters: Python, C, and C++. Each adapter receives a validated in-memory file set, creates a private temporary workspace, writes the files, compiles when required, and returns an executable launch plan or a structured compilation failure. Python launches the selected entry file directly. C compiles all `.c` sources with `gcc`; C++ compiles all `.cc`, `.cpp`, and `.cxx` sources with `g++`. Header files are written but are not passed as compilation units.

The compiler boundary never accepts shell command strings from the user. Compiler commands and flags are fixed by the adapter. Source paths are normalized and rejected if they escape the temporary workspace. The result includes the workspace cleanup callback so every execution path can remove temporary files.

## Phase 2: Terminal boundary

The terminal module owns a WebSocket endpoint at `/api/terminal`. A client sends one `start` message containing the language, files, and timeout. The server compiles the project, starts the program in a detached process group, and streams `stdout`, `stderr`, compilation errors, timeout events, and exit events as typed JSON messages. Subsequent `input` messages write to the process stdin. A `terminate` message kills the process group and cleans the workspace. Socket close also terminates the process and cleans resources.

The terminal is deliberately session-scoped. It does not persist source files or replace repair/validation/security modules. It uses the existing authenticated web server boundary, and the server must reject unauthenticated upgrade requests. The sandbox boundary is application-level process containment with temporary workspaces, fixed environment variables, output caps, timeouts, and process-group cleanup; production deployment should add OS-level isolation separately.

## Verification contract

The required smoke cases are Python `input()`/`print`, C `scanf`/`printf`, and C++ `cin`/`cout`. Tests must cover stdin delivery, stdout and stderr streaming, compiler failure, timeout termination, explicit termination, path rejection, and WebSocket cleanup. Unrelated repair, validation, security, and persistence modules are not modified by this rebuild.
