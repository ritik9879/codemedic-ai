# CodeMedic AI Architecture

CodeMedic AI is organized around authenticated feature boundaries. The IDE, compiler, terminal, repair engine, validation engine, security engine, workspace persistence, and project persistence remain independent modules. Phase 8 adds an operations layer that reads persisted records and exposes observability without changing those engines.

The analytics service queries user-owned repair history, repair results, validation history, security history, projects, project files, execution runs, and terminal sessions. It maps those records into a deterministic aggregation function. Missing persisted facts contribute zero or an empty collection; the service never creates synthetic analytics values.

The monitoring utilities collect process uptime, CPU usage, memory usage, operating-system load, process identity, and Node runtime metadata. Structured logs contain a timestamp, level, event name, and context object. The HTTP middleware records method, path, status, and duration for requests. The global error handler emits an error record and returns a generic 500 response without exposing internal stack traces.

Operational health routes are registered beside the existing Express routes. The application health route checks database availability. Component routes check the readiness contract for compiler, terminal, LLM, validation, and security services. The dashboard uses the authenticated analytics procedure and renders repair, validation, security, project, risk, and runtime signals.

The Dockerfile owns the complete Node build and installs Python, GCC, and G++ because the real execution backend requires those toolchains. Docker Compose is intended for local operation and includes a MySQL-compatible service. Production deployments should use managed database credentials and hosting-provided secrets.
