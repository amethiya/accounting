---
tags: [module, backend, platform]
status: done
---

# File Retention

**Purpose (decision Q-PROC-05 A, Q-FU-03 A):** files people discard or remove (bank statements from [[Statement Engine]], expense receipts from [[Expenses]], purchase-bill attachments from [[Purchase]]) are hidden at once and the stored file is deleted 30 days later by a daily job (03:30 IST and at start-up). Rows stay as tombstones (`file_purged_at`); everything else is kept for the 8-year books period. The PRD does not specify this; it is a recorded product decision.

**Lives in:** `Backend/api/src/modules/retention`, `jobs/workers/file-retention.worker.ts`, `config/retention.ts`, migration 0029; admin page `Frontend/admin/src/pages/platform/DataRetentionPage.tsx` (`/data-retention`, read-only; `GET /platform/retention`).

**Depends on:** [[Statement Engine]], [[Expenses]], [[Purchase]] (the three file tables), [[Audit]] (per-company audit entry per run).

**Used by:** [[Admin Portal Core]] (platform oversight page). Permission: `settings.view` at platform scope.

**Status:** Done (E2E, step 42; T-4205, T-4221 reviewer PASS). As-built: `docs/features/file-retention/v2.md`.
