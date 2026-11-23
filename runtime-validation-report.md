# Runtime Validation Report

**Generated**: 2026-11-23T20:17:17-03:00
**Target**: PAEE backend phase 5

## Summary

| Step | Status | Exit Code | Details |
|---|---|---:|---|
| Startup | PASS | 0 | Express app started on a local ephemeral port; `/health/ready` returned 200 against the test database. |
| Build | PASS | 0 | `npm.cmd run build`; backend compilation and frontend typecheck/build passed. Vite emitted an existing config-loader warning. |
| Unit and HTTP tests | PASS | 0 | `npm.cmd test`: 85 passed, 0 failed, 2 skipped (opt-in database tests). |
| PostgreSQL integration/E2E | PASS | 0 | One end-to-end test passed using the isolated Supabase test project; fixtures were removed and verified absent. |

**Overall**: PASS for the solicitação/designação API flows. The frontend remains on legacy endpoints and was not migrated in this phase.

## Environment

- Docker: UNAVAILABLE — Docker CLI not found.
- Node.js: AVAILABLE — v24.21.0.
- Browser E2E: NOT REQUIRED — this validation covers API-only flows; no browser UI was changed.
- Infrastructure tier: PRIMARY — real isolated Supabase PostgreSQL database.
- Browser tier: SKIPPED — API-only validation.

## Test Evidence

- Canonical suite: `npm.cmd test` — exit code 0; 85 passed, 0 failed, 2 skipped.
- Full build: `npm.cmd run build` — exit code 0.
- PostgreSQL integration:
  ```powershell
  $env:RUN_DATABASE_INTEGRATION_TESTS = '1'
  node --env-file=.env.test --import tsx --test .\tests\integration\solicitacoes-designacoes.test.ts
  ```
  Exit code 0; one test passed.
- Covered flow: anonymous request rejection, login, student solicitation creation and read-back, owner scoping, atomic solicitation/form persistence, coordinator authorization, two concurrent inclusive-overlap designation requests (one 201 and one 409), administrative listing, assistant scoping, and persisted coordinator authorship.
- Cleanup verification: 0 fixture accounts, students, solicitations, or designations remained.

## Compatibility

The existing frontend still calls `/api/solicitacoes` and `/api/designacoes`; these calls were not changed or removed. The new API is exposed under `/api/v1`. Frontend migration remains a separate integration task.

## Issues Found

| Severity | Description |
|---|---|
| Informational | Vite reports a config-loader warning for `frontend/vite.config.ts`; the build succeeds. |
