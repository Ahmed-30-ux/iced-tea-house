# Iced Tea House implementation status

Updated: 2027-01-01

## Phase 1 — authoritative sale command

**Status: PASS — Phase 1 engineering gate passed.** Hardware/release verification is separate and still outstanding.

### Implemented in this local checkout

- Added `src/lib/money.ts` for explicit PKR paisa conversion, discount allocation, and fee arithmetic.
- Added `src/lib/sale.ts` with `postSale`, content-hashed operation IDs, transactional order/effect posting, product-derived prices and costs, slip sequence allocation, payment confirmation rules, and a retryable notification queue.
- Routed the normal order action, sync order path, and legacy `createOrder` wrapper through `postSale`.
- Routed legacy payment settlement through `postSettlement` with a client-stable operation ID.
- Disabled the old order-completion posting path and removed automatic stock restoration / fictitious cash refunds from legacy cancellation and reversal paths.
- Updated the cashier to send a stable operation ID, require sufficient actual cash tender, and require explicit non-cash receipt confirmation.
- Corrected mixed complimentary line allocations so free quantities have zero revenue while paid lines retain their revenue; staff discount/PR exceptions require approved requests bound to the operation and amount.
- Corrected persisted-role checks, blocked sync user impersonation, and made legacy order creation require a caller-stable operation ID.
- Made cashier operation IDs cryptographically unique and recoverable across reloads for the exact same pending checkout.
- Corrected complimentary card-fee base, legacy payment reporting fallback, mixed-tender reporting, and running-balance recomputation for backdated offline sales.
- Added settlement, full-refund, void, approval request, and read-only reconciliation foundations in `src/lib/sale-operations.ts` and `src/lib/approvals.ts`.
- Added additive minor-unit fields and operation tables to `prisma/schema.prisma`.
- Added migration `prisma/migrations/20270101_phase1_authoritative_sales/migration.sql`, guarded runner `scripts/migrate-additive.mjs`, and destructive rollback instructions alongside the migration.
- Added disposable SQLite integration harness and sale, idempotency, tender, settlement, refund, reconciliation, and migration tests.

### Validation evidence

- `npx prisma generate`: **PASS** (client generated using `DATABASE_URL=file:./dev.db`; no production database accessed).
- `npx tsc --noEmit`: **PASS** (latest run).
- `npx vitest run`: **PASS**, 284 tests across 12 files (full run after review fixes).
- `npm run build`: **PASS** (local build after review fixes).
- `npm run lint`: **PASS with 44 warnings and 0 errors** (full run after review fixes).
- Shared reporting is now used by Reports, dashboard trend/KPIs, and Finance metrics. Sales/revenue and cash movement use different explicit date semantics; refunds are reported by actual refund transaction date, while sales and refunds remain separately visible.
- Migration tests cover a fresh schema, synthetic legacy orders with pending offline marker, rerun idempotence, and collision failure atomicity. The migration is add-only; it does not backfill old floats or modify legacy markers.

### Follow-up / release checks (not Phase 1 engineering blockers)

- Add dedicated shared-report tests for refund date versus original order date and event-day attribution.
- The rollback integration test proves no partial sale effects remain after an audit-write failure. Prisma reports the injected SQLite abort as a generic constraint error; improve the fixture if trigger-specific error text is desired.
- Remove the 44 lint warnings in a separate cleanup pass; lint exits successfully with zero errors.
- Confirm external non-cash receipts map to the existing cashier UI as deliberate confirmation (no payment processor is used).
- Verify Windows cold boot, printers, installer upgrade, and Android/iPhone behavior before release; these are unavailable in this environment.

### Safety notes

- No production database, deployment workflow, remote host, or live business records were accessed or changed.
- Do not apply the migration to a live store from this work-in-progress branch. The runner requires an exact `--confirm-db` path and a pre-existing local SQLite file. Back up a live database before any future approved rollout.
- `migration_rollback.sql` intentionally removes Phase 1 data and is only a documented emergency rollback; it has not been run.

### Restart point

Phase 1 engineering work is complete. Before release, run the hardware/device checks above. Do not deploy or apply the migration to a live database without an approved rollout and backup.

## Phases 2–6

**NOT STARTED.** Do not proceed until the Phase 1 gate passes.
