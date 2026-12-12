# Jon2 Flow Studio MVP

## Included
- Standalone Arabic RTL visual workflow editor at `flow-studio.html`.
- Manual trigger, text input, condition, safe text transforms, and output nodes.
- Node configuration, directed connections, bounded local execution, and cycle detection.
- Browser-local save plus JSON import/export.
- Authenticated cloud controls for connect, save, list, load, execute, and recent run history.
- API key is entered in a password field and held in page memory only; it is not persisted to localStorage.
- Worker API routes use the existing API-key scopes and enforce workflow ownership.
- D1 migration creates owner-scoped workflow and durable run-history tables.
- Runtime validates graph structure and limits payload size, nodes, edges, and execution steps. No arbitrary JavaScript execution.

## Verification
GitHub Actions runs:
- Node tests for runtime authorization, create/list/read/execute, owner isolation, invalid graphs, cycle detection, and run history.
- Static editor tests for node types, local persistence/import/export, and authenticated cloud controls.
- SQLite execution of both D1 migrations to validate schema creation, owner foreign keys, allowed run statuses, persistence, and cascade deletion.

These checks validate code and SQL behavior in isolated test environments. They do not prove that the Cloudflare Worker is deployed or connected to a live D1 database.

## Cloud setup status
- The production `wrangler.toml` currently points at the existing production D1 database. Do not run the Flow Studio migration against that binding as a test.
- No isolated D1 database ID or separate Preview Worker binding has been provisioned by this PR.
- Worker routes have not been deployed and tested against real Cloudflare D1.
- CORS currently allows the canonical `https://jonkabeel-star.github.io` and `https://jon2-ai.pages.dev` origins plus local development origins. A unique Pages preview origin is not automatically allowed.
- Cloud editor use therefore remains pending isolated Preview setup and iPhone Safari end-to-end verification.

## Not included yet
- Durable scheduler, webhook receiver, external integrations, credentials vault, retries, or parallel execution.
- Jon2 model node. It remains absent until the original Jon2 runtime is available and passes its quality gate.
- No merge or production deployment is part of this MVP.
