# FlowProof — Project Memory

**Last Updated:** 2026-12-15  
**Current Phase:** Phase 8 completed and verified; ready for Phase 9

---

## 1. Current Status

- **Status:** **Phase 8 — Investigation Workflow, Reports, Audit History & Data Retention** is complete and verified (78 unit/integration tests passing across `shared` + `backend`, TypeScript strict checks, ESLint, production builds, and HTTP 200 route probes on Next.js).
- **Next Milestone:** Begin **Phase 9 — End-to-End Testing, Security Hardening, Accessibility & Docker Deployment** (`Phases.md`).

---

## 2. Development Progress

| Phase | Name | Status |
|---|---|---|
| 1 | Monorepo Setup, Database Foundation & Design System Shell | Completed |
| 2 | Authentication, Projects, Memberships & RBAC | Completed |
| 3 | Secure ZIP/JSON Upload, Extraction & Validation | Completed |
| 4 | Field Mapping, Normalisation & Transaction Correlation | Completed |
| 5 | Integrity Rules & Transaction Integrity Engine | Completed |
| 6 | Data-Driven Failure Simulation Engine | Completed |
| 7 | Transaction Timeline & Evidence Explorer | Completed |
| 8 | Investigation Workflow, Reports, Audit History & Data Retention | Completed |
| 9 | End-to-End Testing, Security Hardening, Accessibility & Docker Deployment | Not Started |

---

## 3. Completed Features & Foundations

- **Phases 1–5:** Monorepo setup, Docker PostgreSQL (`5433:5432`), Prisma migrations, `bcrypt` + `httpOnly` JWT cookie auth, projects/memberships/RBAC, secure ZIP/JSON upload & validation, field mapping, `transaction_records` normalisation, `correlation-engine.ts`, decoupled Integrity & Evidence engines (all 8 predefined + custom rules), `/rules` & `/analysis` APIs with re-run verification, Upload Steps 4–5, `Settings > Rules`, and Recharts Overview dashboard.
- **Phase 6 — Data-Driven Failure Simulation Engine:**
  - **Database Schema & Migration:** Added `SimulationRun` (`simulation_runs`) table via Prisma migration `20261210131623_add_simulation_runs` strictly separate from `analysis_runs`, `issues`, and `transaction_records`.
  - **Decoupled Simulation Engine (`engines/simulation/`):** Implemented `scenario-registry.ts`, `simulation-engine.ts` (Zod parameter validation, deep-clone isolation, shared `integrityEngine` evaluation), and all 8 MVP data-driven scenario modules (`DUPLICATE_WEBHOOK`, `DUPLICATE_TRANSACTION_REQUEST`, `MISSING_EVENT`, `DELAYED_EVENT`, `AMOUNT_MISMATCH`, `SERVICE_FAILURE`, `CONCURRENT_REQUESTS`, `OUT_OF_ORDER_EVENTS`), marking simulated records with `__simulated: true` in their isolated copy.
  - **Simulations API:** Implemented `/api/projects/:projectId/simulations` (`GET /scenarios`, `GET /`, `GET /:simulationId`, `POST /` gated by `SIMULATION_RUN`) with `SIMULATION_RUN_COMPLETED` audit events.
  - **Frontend Simulations UI:** Enabled `Simulations` nav in `AppShell`, added `simulationsApi`, and built `/projects/[projectId]/simulations` with the baseline-unchanged & data-driven scope banner, 8-scenario picker grid, parameter config panel, results table (`Detected`/`Not detected` badges), and simulated issue evidence modal.
- **Phase 7 — Transaction Timeline & Evidence Explorer:**
  - **Timeline & Diff Builder (`engines/evidence/timeline-builder.ts`):** Implemented chronological cross-service event merging (`timestamp`, `recordIndex`, `service_name` tie-breaking), `MISSING_PLACEHOLDER` synthesis from missing-record issues and project workflows, `WARNING` vs `ISSUE` vs `SUCCESS` state assignment, plain-language finding summaries, and `ExpectedActualDiff` formatting.
  - **Backend Timeline & Issues APIs (`modules/transactions/`, `modules/issues/`):** Enhanced `GET /api/projects/:projectId/transactions` with `status` and `analysisRunId` filters, added `GET /api/projects/:projectId/transactions/:transactionId/timeline`, and implemented `/api/projects/:projectId/issues` (`GET /`, `GET /:issueId`) returning paginated issues, violated rule details, expected vs actual diffs, evidence snapshots, and mini-timelines.
  - **Frontend Timeline, Issues & Evidence Explorer:** Wired global `Search TXN ID...` in `TopBar`, enabled `Transactions` and `Issues` links in `AppShell`, built `TransactionTimeline` (service filter, "Show only problems" toggle, dashed missing-event placeholders, linked issue badges), slide-over `EvidenceViewerDrawer` (violating-field highlighting + Copy JSON + Escape close), `ExpectedActualDiff`, `/projects/[projectId]/transactions`, `/projects/[projectId]/issues`, and `/projects/[projectId]/issues/[issueId]`.
- **Phase 8 — Investigation Workflow, Reports, Audit History & Data Retention:**
  - **Database Schema & Migration:** Added `InvestigationNote` (`investigation_notes`) via Prisma migration `20261215014904_add_investigation_notes` and linked re-run verification audit metadata in `analysis.service.ts`.
  - **Investigation & Audit APIs (`modules/issues/`, `modules/projects/`):** Implemented `PATCH /api/projects/:projectId/issues/:issueId/status` (`OPEN`, `UNDER_INVESTIGATION`, `RESOLVED`, `REOPENED`), notes CRUD on `/api/projects/:projectId/issues/:issueId/notes` gated by `ISSUE_INVESTIGATE` (`Viewer` refused), chronological per-issue `history`, and filterable/paginated `/api/projects/:projectId/audit`.
  - **Local Report Engine & Storage (`engines/reports/`, `storage/report-storage.ts`, `modules/reports/`):** Implemented zero-dependency local CSV (with spreadsheet formula sanitization) and `%PDF-1.4` white-paper PDF report generation for Analysis & Simulation runs, stored under `backend/reports/{projectId}/` and served via `/api/projects/:projectId/reports`.
  - **Retention, Export & Deletion:** Added pure retention evaluator (`engines/reports/retention-policy.ts`), immediate raw upload cleanup after normalisation when `zipRetentionDays === 0`, retention cleanup (`POST /api/projects/:projectId/retention/cleanup`), upload/dataset deletion, `PROJECT_EXPORT`-gated JSON project export (`GET /api/projects/:projectId/export`), and `PROJECT_OWNER`-gated project deletion removing PostgreSQL records + disk (`backend/uploads/` and `backend/reports/`).
  - **Frontend Investigation, Reports & Settings UI:** Completed `/projects/[projectId]/issues/[issueId]` (status dropdown, re-run analysis, Investigation Notes & History tabs), enabled `Reports` nav in `AppShell`, built `/projects/[projectId]/reports` (runs table, white PDF preview, PDF/CSV downloads), and added `Data & retention`, `Audit log`, and retention inputs to `/projects/[projectId]/settings`.

---

## 4. Technical Decisions

### Confirmed MVP Decisions
- **Architecture:** Modular monolith in a TypeScript npm-workspaces monorepo (`frontend/`, `backend/`, `shared/`). Core engines stay decoupled from Express and React.
- **Database Port:** Local Docker PostgreSQL (`flowproof-postgres`) exposes container port `5432` on host port `5433`.
- **Authentication & Token Handling:** `bcrypt` + HMAC-SHA256 JWT in `httpOnly` cookie (`flowproof_token`); JSON responses never return `passwordHash` or `token`.
- **Simulation Isolation:** `simulation-engine.ts` deep-clones baseline records (`cloneRecordsDeep`) per scenario execution and stores results exclusively in `simulation_runs.simulated_issues` without creating rows in `issues` or mutating `transaction_records` or uploaded files.
- **Zero-Dependency Local PDF/CSV Reports:** Report exports generate deterministic CSV (formula-neutralized) and multi-page `%PDF-1.4` documents locally in `backend/src/engines/reports/report-generator.ts` without external APIs or native headless-browser dependencies.
- **Vitest Integration Execution:** `backend/vitest.config.ts` sets `fileParallelism: false` so integration test suites sharing PostgreSQL and `backend/uploads/.tmp/` run cleanly without collisions.

---

## 5. Important Files

| File | Purpose |
|---|---|
| `shared/types/index.ts`, `shared/validation/index.ts` | Simulation scenario keys, definitions, result snapshots, and Zod validation schemas |
| `backend/prisma/schema.prisma`, `backend/prisma/migrations/` | PostgreSQL schema & migrations (including `20261210131623_add_simulation_runs`) |
| `backend/src/engines/simulation/` | `scenario-registry.ts`, `simulation-engine.ts`, and 8 scenario modules under `scenarios/` |
| `backend/src/modules/simulations/` | `/api/projects/:projectId/simulations` routes and persistence service |
| `backend/tests/unit/simulation-engine.test.ts`, `integration/simulations.test.ts` | Scenario unit tests, cross-simulation isolation, baseline immutability, and RBAC tests |
| `frontend/src/app/projects/[projectId]/simulations/page.tsx` | Scenario picker, parameter panel, results table, and evidence dialog |
| `backend/src/engines/evidence/timeline-builder.ts` | Chronological cross-service timeline builder, missing placeholders, and expected/actual diff helper |
| `backend/src/modules/transactions/`, `backend/src/modules/issues/` | Transaction search, timeline API, filtered issues pagination, and issue detail endpoint |
| `backend/tests/unit/timeline-evidence.test.ts`, `integration/timeline-issues.test.ts` | Unit tests for timeline merging/diffs and integration tests for search, timelines, issues, and tenant isolation |
| `frontend/src/components/timeline/TransactionTimeline.tsx` | Chronological timeline component with service filter, "Show only problems" toggle, and placeholders |
| `frontend/src/components/issues/EvidenceViewerDrawer.tsx`, `ExpectedActualDiff.tsx` | Slide-over JSON evidence drawer with highlighted fields and two-column Expected vs Actual diff |
| `frontend/src/app/projects/[projectId]/transactions/`, `issues/` | Transaction timeline explorer, paginated Issues table, and Issue detail view (status, notes, history) |
| `backend/src/engines/reports/`, `storage/report-storage.ts`, `modules/reports/` | Local deterministic CSV/PDF generator, retention policy evaluator, report artifact storage, and `/reports` API |
| `frontend/src/app/projects/[projectId]/reports/`, `settings/` | Reports preview & download page; Settings tabs (`General` retention, `Members`, `Rules`, `Data & retention`, `Audit log`) |
| `backend/tests/unit/reports-retention.test.ts`, `integration/investigation-reports-retention.test.ts` | Unit & integration tests for CSV/PDF reports, retention cleanup, issue investigation RBAC, exports, and Owner deletion |
| `documents/*.md` | `PRD.md`, `Architecture.md`, `Design.md`, `Phases.md`, `Rules.md`, `Memory.md` |

---

## 6. Known Issues & Limitations

- **Sandbox Constraints:** `next build` occasionally hits transient Windows sandbox `EPERM` on `mkdir` that succeeds on retry; Supertest loopback, Docker Compose, and PostgreSQL tests require `BypassSandbox: true`.

---

## 7. Pending Tasks

- [ ] Begin **Phase 9**: End-to-End Testing, Security Hardening, Accessibility & Docker Deployment (synthetic fixture ZIPs, Playwright E2E suite, security/privacy/accessibility audits, README/runbook, and full Docker Compose verification).
