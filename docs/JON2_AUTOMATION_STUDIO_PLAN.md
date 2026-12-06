# Jon2 Automation Studio — staged implementation

## Phase 1: visual workflow definition (this branch)
- Arabic-first responsive node editor.
- Add, move, configure, connect, and delete workflow nodes.
- Local draft persistence and JSON import/export.
- Structural validation for missing trigger, invalid endpoints, duplicate edges, self-loops, and cycles.
- No external service calls and no claim of actual workflow execution.

## Phase 2: durable workflow storage
- Store owner-scoped workflow definitions in the existing Preview D1 database.
- Reuse the Jon2 owner session from the owner-auth branch.
- Add schema only after reviewing the existing D1 migrations; do not create another database.
- Keep local draft/export available as a recovery path.

## Phase 3: execution engine
- Add a durable job state machine: queued, running, waiting_for_approval, succeeded, failed, cancelled.
- Execute only allowlisted node types; validate input/output schemas at every edge.
- Add bounded retries, idempotency keys, cancellation, execution logs, and per-owner quotas.
- Use a queue/background runtime for long renders; never run long video jobs inside a Pages request.

## Phase 4: video pipeline
- Connect idea/script/scene/voice/render/review nodes to existing Video Studio services.
- Store generated media in private object storage with owner-scoped access.
- Keep human approval before upload by default.

## Phase 5: YouTube publishing
- Implement OAuth with least-privilege scopes and encrypted token storage.
- Upload as private/unlisted first, then schedule/publish only after explicit owner approval.
- Support title, description, thumbnail, playlist, privacy, and scheduled time.
- Record remote video IDs and reconcile retries to prevent duplicate uploads.

## Non-goals and safety
- No API keys or passwords inside workflow JSON or browser storage.
- No automatic public publishing without an explicit approval node.
- Do not modify YouTube Story Studio.
- Reuse existing D1 resources; do not create a new database for this feature.
