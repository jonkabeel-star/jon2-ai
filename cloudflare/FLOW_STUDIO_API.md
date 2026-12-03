# Jon2 Flow Studio API — Preview only

Apply D1 migration `0002_create_jon2_workflows.sql` after the existing API-key migration. The endpoints use the existing API key system and require `api:read` or `api:write` scope. The editor's list/load/history controls need `api:read`; save/run need `api:write`, so its test key must have both scopes. Plaintext API keys are never stored by the server or persisted by the editor; the UI holds the entered key in page memory only until refresh.

- `POST /api/flows`: create/update a workflow owned by the calling API key.
- `GET /api/flows`: list the caller's workflows.
- `GET /api/flows/:id`: retrieve one caller-owned workflow.
- `POST /api/flows/:id/run`: execute the saved graph and persist a run record.\n- `GET /api/flows/:id/runs`: retrieve the latest 50 run records for that workflow.

The server validates a bounded graph (40 nodes, 80 edges, 32 KiB request), permits only trigger/text/condition/trim|lower|upper/output nodes, rejects invalid edges, and stops cycles. It does not execute arbitrary JavaScript, call external URLs, run schedules, or process webhooks.

The editor now exposes cloud connection, save, list, load, run, and run-history controls against the Worker API. The API key is entered in a password field and held only in page memory; it is not written to localStorage. Local save/export remain available.\n\nThese endpoints remain unverified against a deployed Worker and real D1 until the migration is applied and the feature branch is deployed to an isolated Preview with a test API key. The current Worker CORS allowlist permits the canonical GitHub Pages origin and `https://jon2-ai.pages.dev`; preview-specific origins are not automatically allowed. No production configuration, migration, merge, or deployment is performed by this change.
