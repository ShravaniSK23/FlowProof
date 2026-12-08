# FlowProof — Project Memory

**Last Updated:** 2026-12-08  
**Current Phase:** Phase 5 completed and verified; ready for Phase 6

---

## 1. Current Status

- **Status:** **Phase 5 — Integrity Rules & Transaction Integrity Engine** is complete and verified (Prisma migration `20261208134232_add_integrity_rules_analysis_issues_evidence` applied on PostgreSQL, all 47 unit/integration tests passing, TypeScript strict checks, ESLint, and production builds passing).
- **Next Milestone:** Begin **Phase 6 — Data-Driven Failure Simulation Engine** (`Phases.md`).

---

## 2. Development Progress

| Phase | Name | Status |
|---|---|---|
| 1 | Monorepo Setup, Database Foundation & Design System Shell | Completed |
| 2 | Authentication, Projects, Memberships & RBAC | Completed |
| 3 | Secure ZIP/JSON Upload, Extraction & Validation | Completed |
| 4 | Field Mapping, Normalisation & Transaction Correlation | Completed |
| 5 | Integrity Rules & Transaction Integrity Engine | Completed |
| 6 | Data-Driven Failure Simulation Engine | Not Started |
| 7 | Transaction Timeline & Evidence Explorer | Not Started |
| 8 | Investigation Workflow, Reports, Audit History & Data Retention | Not Started |
| 9 | End-to-End Testing, Security Hardening, Accessibility & Docker Deployment | Not Started |

---

## 3. Completed Features & Foundations

- **Phases 1–4:** Monorepo setup, Docker PostgreSQL (`5433:5432`), Prisma migrations, `bcrypt` + `httpOnly` JWT cookie auth, projects/memberships/RBAC, secure ZIP/JSON upload & validation, field mapping, `transaction_records` normalisation, and `correlation-engine.ts`.
- **Phase 5 — Integrity Rules & Transaction Integrity Engine:**
  - **Database Schema & Migration:** Added `IntegrityRule`, `AnalysisRun`, `Issue`, `Evidence`, and enums (`SeverityLevel`, `IssueStatus`, `RuleConditionType`, `IssueCategory`, `RunStatus`) via Prisma migration `20261208134232_add_integrity_rules_analysis_issues_evidence`.
  - **Decoupled Integrity & Evidence Engines:** `predefined-rules.ts` (all 8 MVP checks), `rule-evaluator.ts` (deterministic code-free evaluation for predefined + structured custom rules, tracking `PASS`/`FAIL`/`INCONCLUSIVE`), `severity-calculator.ts`, `evidence-builder.ts`, and `integrity-engine.ts`.
  - **Rules & Analysis APIs:** `/api/projects/:projectId/rules` CRUD (idempotent predefined seeding, `Admin`+ mutations, predefined delete protection) and `/api/projects/:projectId/analysis` (`GET /overview`, `GET /`, `GET /:runId`, `POST /` with atomic persistence, `ISS-XXXX` numbering, and fingerprint-based `RESOLVED`/`REOPENED` re-run verification). Updated `projects.service.ts` to compute live `openIssuesCount` and `lastRunAt`.
  - **Frontend UI:** Installed `recharts`, enabled `Analysis` nav in `AppShell`, built `RuleBuilderDialog.tsx`, `RulesManager.tsx`, `OverviewCharts.tsx`, Upload Steps 4–5 (`upload/page.tsx`), `Settings > Rules` tab (`settings/page.tsx`), `/projects/[projectId]` Overview dashboard, and `/projects/[projectId]/analysis` run inspector.

---

## 4. Technical Decisions

### Confirmed MVP Decisions
- **Architecture:** Modular monolith in a TypeScript npm-workspaces monorepo (`frontend/`, `backend/`, `shared/`). Core engines stay decoupled from Express and React.
- **Database Port:** Local Docker PostgreSQL (`flowproof-postgres`) exposes container port `5432` on host port `5433`.
- **Authentication & Token Handling:** `bcrypt` + HMAC-SHA256 JWT in `httpOnly` cookie (`flowproof_token`); JSON responses never return `passwordHash` or `token`.
- **Integrity Engine Determinism & Re-Run Verification:** Rules are purely structured configuration (no user-supplied code/expressions). Issues carry a deterministic `fingerprint` (`ruleKey::transactionId::category`) so re-runs auto-resolve fixed issues (`RESOLVED`) and reopen returning ones (`REOPENED`).
- **Vitest Integration Execution:** `backend/vitest.config.ts` sets `fileParallelism: false` so integration test suites sharing a single PostgreSQL instance and `backend/uploads/.tmp/` do not collide across files.
- **Frontend Charting:** Recharts (`recharts`) using `Design.md` §3.2 severity colours for severity charts and §3.4 categorical palette for category charts.

---

## 5. Important Files

| File | Purpose |
|---|---|
| `shared/types/index.ts`, `shared/constants/index.ts`, `shared/validation/index.ts` | Rule, issue, evidence, analysis run, overview types, palettes, Zod schemas |
| `backend/prisma/schema.prisma`, `backend/prisma/migrations/` | PostgreSQL schema & migrations (including `20261208134232_add_integrity_rules_analysis_issues_evidence`) |
| `backend/src/engines/integrity/`, `backend/src/engines/evidence/` | `predefined-rules.ts`, `rule-evaluator.ts`, `severity-calculator.ts`, `integrity-engine.ts`, `evidence-builder.ts` |
| `backend/src/modules/rules/`, `backend/src/modules/analysis/` | Rules CRUD, Mode A analysis execution, re-run verification, overview stats |
| `backend/vitest.config.ts`, `tests/unit/integrity-engine.test.ts`, `tests/integration/rules-analysis.test.ts` | Sequential test config, unit tests for all 8 predefined + custom rules, and Supertest DB integration tests |
| `frontend/src/components/rules/`, `components/dashboard/OverviewCharts.tsx` | `RuleBuilderDialog`, `RulesManager`, and Recharts severity/category bar charts |
| `frontend/src/app/projects/[projectId]/page.tsx`, `analysis/page.tsx`, `upload/page.tsx`, `settings/page.tsx` | Overview dashboard, analysis run inspector, Upload Steps 4–5, Settings > Rules |

---

## 6. Known Issues & Limitations

- **Future-Phase Nav Items:** Sidebar links for `Simulations`, `Transactions`, `Issues`, and `Reports` remain disabled until Phases 6–8 implement them.
- **Sandbox Constraints:** `next build` occasionally hits transient Windows sandbox `EPERM` on `mkdir` that succeeds on retry; Supertest loopback, Docker Compose, and PostgreSQL tests require `BypassSandbox: true`.

---

## 7. Pending Tasks

- [ ] Begin **Phase 6**: Data-Driven Failure Simulation Engine (`simulation_runs` Prisma migration, `scenario-registry.ts`, 8 data-driven scenarios on isolated copies, `simulation-engine.ts`, `/api/projects/:projectId/simulations`, and `/simulations` UI).
