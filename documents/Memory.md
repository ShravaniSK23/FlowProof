# FlowProof — Project Memory

**Last Updated:** 2026-12-10  
**Current Phase:** Phase 6 completed and verified; ready for Phase 7

---

## 1. Current Status

- **Status:** **Phase 6 — Data-Driven Failure Simulation Engine** is complete and verified (Prisma migration `20261210131623_add_simulation_runs` applied on PostgreSQL, all 60 unit/integration tests passing, TypeScript strict checks, ESLint, and production builds passing).
- **Next Milestone:** Begin **Phase 7 — Transaction Timeline & Evidence Explorer** (`Phases.md`).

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
| 7 | Transaction Timeline & Evidence Explorer | Not Started |
| 8 | Investigation Workflow, Reports, Audit History & Data Retention | Not Started |
| 9 | End-to-End Testing, Security Hardening, Accessibility & Docker Deployment | Not Started |

---

## 3. Completed Features & Foundations

- **Phases 1–5:** Monorepo setup, Docker PostgreSQL (`5433:5432`), Prisma migrations, `bcrypt` + `httpOnly` JWT cookie auth, projects/memberships/RBAC, secure ZIP/JSON upload & validation, field mapping, `transaction_records` normalisation, `correlation-engine.ts`, decoupled Integrity & Evidence engines (all 8 predefined + custom rules), `/rules` & `/analysis` APIs with re-run verification, Upload Steps 4–5, `Settings > Rules`, and Recharts Overview dashboard.
- **Phase 6 — Data-Driven Failure Simulation Engine:**
  - **Database Schema & Migration:** Added `SimulationRun` (`simulation_runs`) table via Prisma migration `20261210131623_add_simulation_runs` strictly separate from `analysis_runs`, `issues`, and `transaction_records`.
  - **Decoupled Simulation Engine (`engines/simulation/`):** Implemented `scenario-registry.ts`, `simulation-engine.ts` (Zod parameter validation, deep-clone isolation, shared `integrityEngine` evaluation), and all 8 MVP data-driven scenario modules (`DUPLICATE_WEBHOOK`, `DUPLICATE_TRANSACTION_REQUEST`, `MISSING_EVENT`, `DELAYED_EVENT`, `AMOUNT_MISMATCH`, `SERVICE_FAILURE`, `CONCURRENT_REQUESTS`, `OUT_OF_ORDER_EVENTS`), marking simulated records with `__simulated: true` in their isolated copy.
  - **Simulations API:** Implemented `/api/projects/:projectId/simulations` (`GET /scenarios`, `GET /`, `GET /:simulationId`, `POST /` gated by `SIMULATION_RUN`) with `SIMULATION_RUN_COMPLETED` audit events.
  - **Frontend Simulations UI:** Enabled `Simulations` nav in `AppShell`, added `simulationsApi`, and built `/projects/[projectId]/simulations` with the baseline-unchanged & data-driven scope banner, 8-scenario picker grid, parameter config panel, results table (`Detected`/`Not detected` badges), and simulated issue evidence modal.

---

## 4. Technical Decisions

### Confirmed MVP Decisions
- **Architecture:** Modular monolith in a TypeScript npm-workspaces monorepo (`frontend/`, `backend/`, `shared/`). Core engines stay decoupled from Express and React.
- **Database Port:** Local Docker PostgreSQL (`flowproof-postgres`) exposes container port `5432` on host port `5433`.
- **Authentication & Token Handling:** `bcrypt` + HMAC-SHA256 JWT in `httpOnly` cookie (`flowproof_token`); JSON responses never return `passwordHash` or `token`.
- **Simulation Isolation:** `simulation-engine.ts` deep-clones baseline records (`cloneRecordsDeep`) per scenario execution and stores results exclusively in `simulation_runs.simulated_issues` without creating rows in `issues` or mutating `transaction_records` or uploaded files.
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
| `documents/*.md` | `PRD.md`, `Architecture.md`, `Design.md`, `Phases.md`, `Rules.md`, `Memory.md` |

---

## 6. Known Issues & Limitations

- **Future-Phase Nav Items:** Sidebar links for `Transactions`, `Issues`, and `Reports` remain disabled until Phases 7–8 implement them.
- **Sandbox Constraints:** `next build` occasionally hits transient Windows sandbox `EPERM` on `mkdir` that succeeds on retry; Supertest loopback, Docker Compose, and PostgreSQL tests require `BypassSandbox: true`.

---

## 7. Pending Tasks

- [ ] Begin **Phase 7**: Transaction Timeline & Evidence Explorer (`GET /transactions/:transactionId/timeline`, `GET /issues`, `GET /issues/:issueId`, chronological timeline UI with missing-event placeholders, slide-over Evidence JSON viewer, Expected vs Actual diff view, and `/issues` list/detail pages).
