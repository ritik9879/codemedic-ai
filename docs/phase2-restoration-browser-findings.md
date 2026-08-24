# Phase 2 Restoration Browser Findings

Captured 24 August 2026 from the authenticated CodeMedic AI preview at the current Phase 2 implementation.

| Viewport | Result | Observed evidence |
|---|---|---|
| 1280×720 desktop | PASS | Project explorer, nested workspace surface, editor tabs, Monaco editor, Run/Validate/Report controls, bottom Terminal/Output/Problems/Tests/Debug Console tabs, and Repair Center render together. The authenticated preview returned HTTP 200 for auth and workspace data requests. |
| 390×844 mobile | PASS | Header and editor controls remain keyboard-accessible and horizontally scrollable; editor, terminal, diagnostics tabs, and terminal input remain available without a hidden fixed-width canvas. |

No browser interaction modified project data during these checks. This evidence confirms the Phase 2 UI surface remains available after the isolated PTY restoration work; it does not by itself prove the broad regression suite.
