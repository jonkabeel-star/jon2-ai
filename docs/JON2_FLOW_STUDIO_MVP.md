# Jon2 Flow Studio MVP

## Included
- Standalone Arabic RTL workflow editor at `flow-studio.html`.
- Manual trigger, text input, condition, safe text transforms, and output nodes.
- Node configuration, directed connections, local browser save, JSON import/export.
- Deterministic in-browser execution with cycle detection and a 100-step cap.
- No arbitrary user JavaScript execution.

## Current limitations
- Saved workflows are stored in the current browser's localStorage only; they are not synced across devices or users.
- Execution is local to the page; there is no server-side queue, durable execution history, scheduler, webhook receiver, or worker yet.
- No third-party integrations or secrets vault are enabled.
- Jon2 model node is intentionally absent until the original model runtime is available and passes its quality gate.

## Verification
A GitHub Actions check runs static contract tests for the required node types, persistence/import/export hooks, graph validation, cycle handling, and absence of dynamic code execution. These checks do not replace real iPhone Safari interaction testing.
