# FlowProof — Development Phases

**Product:** FlowProof — Cross-System Transaction Integrity Platform  
**Source Documents:** `PRD.md`, `Architecture.md`, `Rules.md`, `Design.md`  
**Scope:** MVP (Modular monolith, TypeScript end-to-end, local/self-hosted, no paid external APIs or AI/ML)

This document breaks FlowProof development into nine sequential, manageable phases aligned with `Architecture.md` (Section 10), `PRD.md` (Section 14.4), `Rules.md`, and `Design.md`. Core data-processing and integrity engines are built and verified before investing heavily in dashboard styling.

---

## Progress Summary

- [ ] **Phase 1:** Monorepo Setup, Database Foundation & Design System Shell
- [ ] **Phase 2:** Authentication, Projects, Memberships & RBAC
- [ ] **Phase 3:** Secure ZIP/JSON Upload, Extraction & Validation
- [ ] **Phase 4:** Field Mapping, Normalisation & Transaction Correlation
- [ ] **Phase 5:** Integrity Rules & Transaction Integrity Engine
- [ ] **Phase 6:** Data-Driven Failure Simulation Engine
- [ ] **Phase 7:** Transaction Timeline & Evidence Explorer
- [ ] **Phase 8:** Investigation Workflow, Reports, Audit History & Data Retention
- [ ] **Phase 9:** End-to-End Testing, Security Hardening, Accessibility & Docker Deployment

---

## Phase 1: Monorepo Setup, Database Foundation & Design System Shell

### Objective
Establish the monorepo workspace, resolve open MVP configuration defaults, configure PostgreSQL with Prisma, wire up the Express backend and Next.js frontend skeletons, and set up the base design tokens, typography, and testing harness.

### Main Tasks
- [ ] **Finalise open MVP defaults (for SAD alignment):**
  - [ ] Choose authentication session mechanism (JWT with protections or secure server-side sessions).
  - [ ] Choose open-source local PDF generation library (compatible with Node.js/TypeScript and no external API).
  - [ ] Set default upload limits (max ZIP size, max archive entries, max decompressed size, max record count per NFR-01).
  - [ ] Confirm severity scale (`Low`, `Medium`, `High`, `Critical`), default delayed-event threshold, and default retention periods.
- [ ] **Initialise monorepo structure:**
  - [ ] Create root `package.json` workspaces for `frontend/`, `backend/`, and `shared/`.
  - [ ] Create `.gitignore` (excluding `node_modules`, build artifacts, `.env`, `backend/uploads/`, `backend/reports/`), `.env.example`, and `README.md`.
  - [ ] Configure TypeScript strict mode (`tsconfig.json`) and shared linting/formatting rules across workspaces.
- [ ] **Set up `shared/` package:**
  - [ ] Create `shared/types/`, `shared/constants/` (severity levels, issue statuses, role definitions), and `shared/validation/`.
- [ ] **Set up `backend/` foundation:**
  - [ ] Configure Express.js + TypeScript (`src/app.ts`, `src/server.ts`).
  - [ ] Implement `src/config/env.ts` (startup environment variable validation) and `src/config/database.ts`.
  - [ ] Implement centralised `src/middleware/error-handler.ts` (safe errors, no stack trace or secret leakage) and `/api/health` endpoint.
  - [ ] Configure PostgreSQL via `docker-compose.yml` (DB service for local dev) and initialise Prisma (`backend/prisma/schema.prisma`) with initial database connection verified.
- [ ] **Set up `frontend/` foundation & Design System tokens:**
  - [ ] Configure Next.js, React, TypeScript, and Tailwind CSS.
  - [ ] Configure self-hosted `Inter` and `JetBrains Mono` fonts via `next/font` in `src/app/layout.tsx` and install `lucide-react`.
  - [ ] Define light and dark theme CSS variables in `src/app/globals.css` and map tokens in `tailwind.config.ts` (`Design.md` §3–4).
  - [ ] Create `src/services/api-client.ts` and foundational `src/components/ui/` primitives (`Button`, `Badge`, `Card`, `Input`, `Select`, `Table`, `Dialog`, `Toast`, `EmptyState`).
- [ ] **Set up test runners:**
  - [ ] Configure Vitest and Supertest in `backend/` (and Vitest in `shared/`/`frontend/` as needed) with `backend/tests/unit/`, `backend/tests/integration/`, and `backend/tests/fixtures/`.

### Testing Requirements
- [ ] Unit test for `env.ts` configuration validation (valid config passes; missing required variables fail cleanly).
- [ ] Supertest integration test for `GET /api/health` and centralised error handler formatting (verifying internal errors do not leak stack traces).
- [ ] Verify TypeScript type checks (`tsc --noEmit`) pass across `shared/`, `backend/`, and `frontend/`.

### Completion Criteria
- [ ] Monorepo builds cleanly and TypeScript strict checks pass in all workspaces.
- [ ] PostgreSQL starts via Docker Compose and Prisma connects without error.
- [ ] Backend `/api/health` responds with `200 OK` and frontend renders a themed placeholder shell with self-hosted fonts and base UI components.
- [ ] Baseline Vitest + Supertest tests execute and pass.

---

## Phase 2: Authentication, Projects, Memberships & RBAC

### Objective
Implement multi-user registration, local authentication, project management, role-based project memberships (`Project Owner`, `Admin`, `Developer`, `Viewer`), and strict tenant isolation across backend routes and the frontend shell.

### Main Tasks
- [ ] **Database schema & migration:**
  - [ ] Add `users`, `projects`, `project_memberships`, and initial `audit_events` tables to `prisma/schema.prisma` with foreign keys, unique constraints, and indexes.
  - [ ] Generate and apply Prisma migration.
- [ ] **Authentication & user module (`modules/auth/`, `modules/users/`):**
  - [ ] Implement password hashing with `bcrypt` (never store plaintext passwords).
  - [ ] Implement `/api/auth` endpoints (`register`, `login`, `logout`, `me`) with Zod request validation and secure session/JWT handling.
  - [ ] Implement `/api/users` endpoints (current user profile; never expose password hashes or tokens).
  - [ ] Implement `src/middleware/authenticate.ts` to derive the active user strictly from the verified session/token.
- [ ] **Project, membership & RBAC (`modules/projects/`, `modules/memberships/`):**
  - [ ] Implement `/api/projects` CRUD (name, description, environment: Development/Testing/Production, transaction workflow, currency, retention defaults).
  - [ ] Implement `/api/projects/:projectId/members` endpoints to invite/add members, update roles, and remove members.
  - [ ] Implement `src/middleware/authorize.ts` enforcing membership and role checks (`Project Owner`, `Admin`, `Developer`, `Viewer`) on every project-scoped route (`FR-USER-04`, `FR-USER-05`, `NFR-10`).
  - [ ] Record project creation and membership/role changes in `audit_events`.
- [ ] **Frontend auth & project dashboard:**
  - [ ] Build `/login` and `/register` pages (`Design.md` §9.2) with inline validation and error feedback.
  - [ ] Build `/dashboard` projects overview (`Design.md` §9.3) showing project cards (environment tag, user role, open issue count, last run time) and "New project" modal.
  - [ ] Build authenticated global layout (`Design.md` §9.1): 56px top bar (logo, project switcher, theme toggle, user menu) and collapsible 248px project sidebar with role-aware controls.

### Testing Requirements
- [ ] Unit tests for password hashing/verification and RBAC permission matrix across all four roles.
- [ ] Supertest integration tests for:
  - [ ] User registration, login, duplicate email rejection, invalid credentials (`401`), and unauthenticated access denial.
  - [ ] Project creation, listing (scoped only to projects the user belongs to), and member role updates.
  - [ ] Cross-tenant isolation: user without project membership accessing `/api/projects/:projectId/...` is denied (`403`/`404`).
  - [ ] Role enforcement: `Viewer` attempting project edits or member changes is refused; `Developer` cannot delete project or manage members.

### Completion Criteria
- [ ] Users can register, log in, create projects, invite teammates, and assign/update roles.
- [ ] Every project-scoped API route enforces `authenticate` + `authorize` with verified tenant isolation.
- [ ] Frontend allows logging in, switching themes, creating projects, and navigating project sections with role-aware controls.
- [ ] All auth, RBAC, and tenant isolation unit and integration tests pass.

---

## Phase 3: Secure ZIP/JSON Upload, Extraction & Validation

### Objective
Enable `Developer`+ users to upload ZIP archives (or individual JSON files) safely, extract and parse them with strict security controls, validate file structure and required identifiers, and return clear, actionable validation errors.

### Main Tasks
- [ ] **Database schema & migration:**
  - [ ] Add `datasets` and `source_files` tables to `prisma/schema.prisma` (linked to `projects` and `users`).
  - [ ] Generate and apply Prisma migration.
- [ ] **Upload security & local storage (`middleware/upload-limits.ts`, `storage/upload-storage.ts`):**
  - [ ] Enforce file size limits, archive entry count limits, and decompressed size limits.
  - [ ] Store uploaded archives safely in `backend/uploads/` scoped by project and dataset ID; ensure temporary files are cleaned up on failure or after extraction.
  - [ ] Ensure uploaded content is never executed and server filesystem paths are never exposed in responses.
- [ ] **Data Processing Engine — Part 1 (`engines/data-processing/`):**
  - [ ] Implement `zip-extractor.ts` (using JSZip or maintained npm ZIP library): verify real file format, reject unsupported file types, prevent ZIP path traversal (`../`, absolute paths, symlinks), and guard against archive expansion abuse (ZIP bombs).
  - [ ] Implement `json-parser.ts`: safely parse JSON syntax and surface line/file-level parse errors without crashing.
  - [ ] Implement `validator.ts`: validate `project_info.json`, optional/conditional config files (`field_mapping.json`, `integrity_rules.json`, `failure_scenarios.json`), and service dataset JSON arrays using Zod; check required fields and detect missing or duplicate identifiers (`FR-IN-02`, `FR-IN-03`, `FR-IN-06`); support individual JSON uploads through the same validation pipeline.
- [ ] **Datasets API (`modules/datasets/`):**
  - [ ] Implement `/api/projects/:projectId/datasets` endpoints (upload ZIP/JSON, list datasets, get dataset validation summary/status).
  - [ ] Enforce `Developer`+ role for uploads and `Viewer`+ role for reads.
- [ ] **Frontend upload & validation UI (`projects/[projectId]/upload/`):**
  - [ ] Implement multi-step upload header (**Upload > Validate > Map fields > Configure rules > Run**).
  - [ ] Build Upload Dropzone and file list (`Design.md` §8, §9.5) displaying file name, size, and inline per-file/per-field validation results (never ignoring errors silently).

### Testing Requirements
- [ ] Unit tests in `backend/tests/unit/` using `backend/tests/fixtures/` for:
  - [ ] Valid multi-service ZIP extraction and single JSON validation.
  - [ ] Malformed JSON syntax rejection with clear error messages.
  - [ ] Missing required fields and duplicate/missing identifier detection.
  - [ ] Path traversal archive rejection (`../evil.json`, absolute paths) ensuring nothing is written outside the upload staging directory.
  - [ ] Oversized file, excessive entry count, and decompressed-size limit (ZIP bomb) rejection.
- [ ] Supertest integration tests for `/api/projects/:projectId/datasets` covering valid upload persistence, validation error responses (`400`/`422`), `Viewer` upload refusal (`403`), and temporary file cleanup.

### Completion Criteria
- [ ] Valid ZIPs and individual JSON files upload, extract safely, and pass schema/identifier validation.
- [ ] Malformed JSON, missing fields, oversized uploads, and path-traversal ZIPs are rejected cleanly with understandable user errors and zero crashes.
- [ ] Upload security and validation unit/integration tests pass.

---

## Phase 4: Field Mapping, Normalisation & Transaction Correlation

### Objective
Transform heterogeneous service JSON payloads into canonical normalised transaction records stored in PostgreSQL, and correlate related records across arbitrary user-defined services into unified transaction groups.

### Main Tasks
- [ ] **Database schema & migration:**
  - [ ] Add `transaction_records` table to `prisma/schema.prisma` (storing canonical fields: `transaction_id`, `event_id`, `service_name`, `event_type`, `status`, `amount`, `currency`, `timestamp`, plus raw source metadata/payload reference and `project_id`/`dataset_id`/`source_file_id` foreign keys and indexes).
  - [ ] Generate and apply Prisma migration.
- [ ] **Data Processing Engine — Part 2 (`engines/data-processing/`):**
  - [ ] Implement `field-mapper.ts`: map user-configured source fields and service names (supporting `field_mapping.json` and interactive mapping, without hardcoding fixed service names) to canonical fields (`FR-IN-04`), plus auto-suggestion of likely matches.
  - [ ] Implement `normalizer.ts`: normalise mapped records into standard types (ISO timestamps, consistent numeric/decimal currency handling, trimmed identifiers) and validate canonical structure (`FR-IN-05`).
- [ ] **Correlation Engine (`engines/correlation/correlation-engine.ts`):**
  - [ ] Correlate normalised records across services by `transaction_id` and configured identifiers (`FR-INT-01`).
  - [ ] Group records per transaction, order events chronologically, and identify uncorrelatable records or missing correlation keys with clear diagnostic errors (`PRD.md` §7.6).
- [ ] **Persistence & API (`modules/datasets/`, `modules/transactions/`):**
  - [ ] Persist normalised `transaction_records` in PostgreSQL inside a database transaction using batching (avoiding unbounded memory loads).
  - [ ] Add endpoints to submit/save field mappings, preview normalised records, and query correlated transaction summaries for a dataset.
- [ ] **Frontend field mapping UI (`projects/[projectId]/upload/` step 3):**
  - [ ] Build two-column field mapper ("Your field" → "FlowProof field") with auto-suggested matches and a 3-record normalised preview (`Design.md` §9.5).

### Testing Requirements
- [ ] Unit tests for `field-mapper.ts` (custom field names, nested/renamed fields, arbitrary service names, auto-suggestion).
- [ ] Unit tests for `normalizer.ts` (timestamp/amount normalisation, optional fields such as order events without `amount`).
- [ ] Unit tests for `correlation-engine.ts` (linking records across 2+ services, handling partial transactions, reporting uncorrelatable records).
- [ ] Supertest integration tests verifying mapped/normalised records persist accurately in `transaction_records` and remain scoped to the authorised project.

### Completion Criteria
- [ ] User datasets with custom field and service names can be mapped, normalised, and stored in PostgreSQL.
- [ ] Correlation engine deterministically groups multi-service records by transaction ID and flags uncorrelatable datasets clearly.
- [ ] Frontend step 3 displays auto-suggested mappings and a live preview of normalised records.
- [ ] All field-mapping, normalisation, correlation, and persistence tests pass.

---

## Phase 5: Integrity Rules & Transaction Integrity Engine

### Objective
Build FlowProof's core deterministic Transaction Integrity Engine, predefined and configurable rules, severity calculation, evidence builder, Mode A analysis execution, and re-run verification loop.

### Main Tasks
- [ ] **Database schema & migration:**
  - [ ] Add `integrity_rules`, `analysis_runs`, `issues`, and `evidence` tables to `prisma/schema.prisma`.
  - [ ] Generate and apply Prisma migration.
- [ ] **Integrity Engine (`engines/integrity/`) & Evidence Engine (`engines/evidence/`):**
  - [ ] Implement `predefined-rules.ts` covering all MVP checks (`PRD.md` §6.1, `FR-INT-02`–`FR-INT-07`):
    - [ ] Duplicate ledger entry (same payment credited > 1 time).
    - [ ] Missing ledger record (payment succeeded, no ledger entry).
    - [ ] Amount mismatch (payment amount differs from ledger/other service amount).
    - [ ] Status inconsistency (e.g., payment succeeded, order pending or failed).
    - [ ] Missing order record (payment exists, no order record).
    - [ ] Duplicate webhook (same webhook event recorded > 1 time).
    - [ ] Unexpected event sequence & delayed event beyond configured time threshold.
    - [ ] Refund inconsistency (refund in payment records, missing/mismatched in ledger).
  - [ ] Implement `rule-evaluator.ts`: deterministic, code-free structured evaluation supporting source/target services, compared fields, operators (`equals`, `not_equals`, `gt`, `lt`, etc.), required/unique conditions, and time thresholds (`FR-RULE-03`). Explicitly distinguish confirmed violations from inconclusive checks (`Rules.md` §8). Never execute user-supplied code/expressions.
  - [ ] Implement `severity-calculator.ts`: configurable severity classification (`Low`, `Medium`, `High`, `Critical`) with clear rationale.
  - [ ] Implement `integrity-engine.ts`: accept structured input (`projectId`, `datasetId`, `records`, `rules`) with zero Express/UI dependency (`Architecture.md` §4.3) and produce deterministic results (`FR-INT-09`).
  - [ ] Implement `evidence-builder.ts`: link each detected issue to its supporting `transaction_records`, rule ID, expected behaviour, and actual behaviour (`FR-INT-08`).
- [ ] **Rules & Analysis API (`modules/rules/`, `modules/analysis/`):**
  - [ ] Implement `/api/projects/:projectId/rules` CRUD (predefined defaults seeding per project, enable/disable, configure parameters/severity, Zod validation before execution).
  - [ ] Implement `/api/projects/:projectId/analysis` to execute Mode A Integrity Analysis on a dataset, persist `analysis_runs`, `issues`, `evidence`, and `audit_events` atomically.
  - [ ] Implement re-run verification logic (`FR-RPT-04`, `PRD.md` §8.2): compare new run findings against prior issues and mark resolved or transition previously resolved issues to `Reopened` if they reappear.
- [ ] **Frontend rules, analysis trigger & project overview:**
  - [ ] Complete Upload steps 4 & 5 (`Configure rules` toggles + `Rule builder` form, `Run analysis` trigger).
  - [ ] Build `Settings > Rules` management tab (`Design.md` §9.10).
  - [ ] Build `/projects/[projectId]` Overview dashboard (`Design.md` §9.4): stat cards, Recharts "Issues by severity" and "Issues by category" bar charts, and "Recent runs" table.
  - [ ] Build `/projects/[projectId]/analysis` run history and run summary view.

### Testing Requirements
- [ ] Comprehensive Vitest unit tests in `backend/tests/unit/` covering:
  - [ ] Valid, consistent multi-service dataset returns zero violations (`PRD.md` §13.1).
  - [ ] Each of the 8 predefined violation scenarios (duplicate ledger, missing ledger, amount mismatch, status inconsistency, missing order, duplicate webhook, unexpected sequence/delayed event, refund inconsistency).
  - [ ] Custom configurable rules (operators, conditions, time thresholds, invalid rule config rejection).
  - [ ] Determinism check: identical inputs and rules yield identical issues and evidence across repeated runs.
  - [ ] Evidence builder correctly links violating records and expected/actual descriptions.
- [ ] Supertest integration tests for `/rules` and `/analysis` endpoints, atomic persistence, re-run verification (`Resolved` / `Reopened` transitions), and RBAC (`Admin`+ for rule config, `Developer`+ to run analysis, `Viewer` read-only).

### Completion Criteria
- [ ] Integrity engine runs standalone without Express/frontend and passes all unit tests.
- [ ] Users can configure rules without writing code, trigger analysis, and view accurate metrics and charts on the project overview dashboard.
- [ ] Re-running analysis against corrected data properly verifies and updates issue statuses.

---

## Phase 6: Data-Driven Failure Simulation Engine

### Objective
Implement Mode B Failure Simulation so QA engineers and developers can apply controlled, data-driven failure scenarios to an isolated copy of a baseline dataset, verify whether the integrity engine detects them, and store simulation results separately without ever altering baseline data.

### Main Tasks
- [ ] **Database schema & migration:**
  - [ ] Add `simulation_runs` table to `prisma/schema.prisma` (storing scenario name, parameters, baseline dataset reference, expected behaviour, observed result, detection outcome, execution status, and linked simulated issue snapshots—strictly separate from `analysis_runs` and `transaction_records`).
  - [ ] Generate and apply Prisma migration.
- [ ] **Simulation Engine (`engines/simulation/`):**
  - [ ] Implement `scenario-registry.ts` and `scenarios/` modules for all 8 MVP scenarios (`PRD.md` §6.2):
    - [ ] Duplicate Webhook
    - [ ] Duplicate Transaction Request
    - [ ] Missing Event
    - [ ] Delayed Event
    - [ ] Amount Mismatch
    - [ ] Service Failure (represented in data)
    - [ ] Concurrent Requests (represented in data)
    - [ ] Out-of-Order Events
  - [ ] Implement `simulation-engine.ts`:
    - [ ] Validate scenario parameters with Zod before execution (`Rules.md` §9).
    - [ ] Deep-copy/isolate the baseline normalised records in memory/sandboxed copy (never mutate original uploads or baseline `transaction_records`, `FR-SIM-03`, `NFR-09`).
    - [ ] Apply deterministic scenario mutations, invoke the shared `integrityEngine`, compare observed issues with expected behaviour, and return "Detected" / "Not detected" outcome + evidence (`FR-SIM-04`).
- [ ] **Simulations API (`modules/simulations/`):**
  - [ ] Implement `/api/projects/:projectId/simulations` endpoints (list available scenarios/schemas, run simulation(s), list/get simulation runs, `Developer`+ to execute).
  - [ ] Log simulation executions in `audit_events`.
- [ ] **Frontend simulations UI (`projects/[projectId]/simulations/`):**
  - [ ] Build Scenario Picker grid with descriptions and selection checkboxes (`Design.md` §9.8).
  - [ ] Build Configuration Panel (target dataset, target service, affected transaction ID, delay threshold/amount parameters, expected behaviour).
  - [ ] Build Results Table (scenario, affected transaction, expected vs observed, "Detected" / "Not detected" status badge, linked evidence) with clear banners stating baseline data is unchanged and simulation is data-driven.

### Testing Requirements
- [ ] Unit tests for `scenario-registry.ts` and each of the 8 scenarios verifying deterministic mutations, invalid parameter rejection, and expected detection outcomes.
- [ ] Baseline immutability tests: verify original `transaction_records`, `datasets`, and `analysis_runs` counts and checksums/contents are 100% unchanged after simulation runs (`PRD.md` §13.1).
- [ ] Cross-simulation isolation test: running two simulations sequentially or concurrently on the same dataset does not leak mutations between runs.
- [ ] Supertest integration tests for `/api/projects/:projectId/simulations` persistence and RBAC.

### Completion Criteria
- [ ] All 8 data-driven failure scenarios execute deterministically on isolated copies and evaluate correctly through the shared Integrity Engine.
- [ ] Original uploaded files and baseline database records remain strictly untouched.
- [ ] Simulation results are persisted separately and clearly displayed in the `/simulations` UI.

---

## Phase 7: Transaction Timeline & Evidence Explorer

### Objective
Build the chronological cross-service Transaction Timeline and Evidence Explorer so users can search any transaction by ID, inspect all events in time order, see missing or flagged events highlighted, and inspect raw supporting source records side-by-side with violated rules.

### Main Tasks
- [ ] **Backend timeline & evidence APIs (`modules/transactions/`, `modules/issues/`):**
  - [ ] Implement `/api/projects/:projectId/transactions` search (by `transaction_id`, filters by dataset/run/status/service, paginated).
  - [ ] Implement `/api/projects/:projectId/transactions/:transactionId/timeline` returning merged chronological events across all services, flagged event links to `issues`, missing expected event placeholders (derived from rules/workflow), and plain-language finding explanations (`FR-TL-01`–`FR-TL-04`).
  - [ ] Implement `/api/projects/:projectId/issues` (paginated, filterable by severity, status, category, analysis run) and `/api/projects/:projectId/issues/:issueId` (issue details, expected vs actual diff data, violated rule config, supporting evidence records, and mini-timeline).
- [ ] **Frontend Transaction Timeline (`projects/[projectId]/transactions/`, `components/timeline/`):**
  - [ ] Connect global transaction ID search in top bar and transaction search bar on `/transactions`.
  - [ ] Build vertical chronological timeline (`Design.md` §9.6): monospace timestamps & IDs, tabular-nums currency amounts, state-coloured nodes with icons, dashed greyed placeholders for missing expected events, expandable flagged events with severity badge + explanation + "Open issue" link, service filter, and "show only problems" toggle.
- [ ] **Frontend Evidence Viewer, Diff View & Issues List (`projects/[projectId]/issues/`, `components/issues/`):**
  - [ ] Build slide-over **Evidence viewer** side panel (`Design.md` §8) showing source JSON record, highlighted violating fields, and copy-to-clipboard action.
  - [ ] Build two-column **Expected vs Actual** diff component.
  - [ ] Build `/issues` data table (sticky header, compact 40px rows, severity/status badges, filters, pagination) and `/issues/[issueId]` detail view (supporting records list opening the Evidence viewer, violated rule card, diff view, mini-timeline).

### Testing Requirements
- [ ] Unit tests for timeline merging/chronological sorting, missing-event placeholder generation, and expected/actual diff formatting.
- [ ] Supertest integration tests for transaction search, timeline retrieval, issue filtering/pagination, and strict project-level tenant isolation.
- [ ] Frontend component/UI tests (or verification) for timeline empty/loading/error states, "show only problems" toggle, and evidence viewer opening on event click.

### Completion Criteria
- [ ] Searching any `transaction_id` displays a complete, chronological cross-service timeline with clear flags and missing-event placeholders.
- [ ] Clicking any event or supporting record opens the Evidence viewer with highlighted fields and copyable JSON.
- [ ] Every detected issue links cleanly between the Issues table, Issue detail view, Violated rule, and Transaction timeline.

---

## Phase 8: Investigation Workflow, Reports, Audit History & Data Retention

### Objective
Complete the operational investigation lifecycle—issue status updates, notes, audit trail, downloadable local PDF and CSV reports, project-level data export, and retention/deletion policies across database and disk storage.

### Main Tasks
- [ ] **Database schema & migration:**
  - [ ] Ensure `investigation_notes` and `audit_events` schemas support full status transition tracking, note authorship/timestamps, and re-run verification history.
  - [ ] Apply any final Prisma migration needed.
- [ ] **Investigation workflow & audit trail (`modules/issues/`, `modules/projects/`):**
  - [ ] Implement issue status updates (`Open`, `Under Investigation`, `Resolved`, `Reopened`) and investigation notes CRUD on `/api/projects/:projectId/issues/:issueId/notes` (`FR-RPT-03`).
  - [ ] Enforce role permissions (`Developer`+ can update status and add notes; `Viewer` is read-only).
  - [ ] Record all status changes, notes, analysis/simulation runs, rule updates, exports, and deletions in `audit_events` (`FR-RPT-05`).
  - [ ] Implement `/api/projects/:projectId/audit` (filterable, paginated audit log endpoint).
- [ ] **Local Report Engine (`engines/reports/report-generator.ts`, `storage/report-storage.ts`, `modules/reports/`):**
  - [ ] Implement deterministic local **CSV** and **PDF** generation for both Analysis runs and Simulation runs (`FR-RPT-01`, `FR-RPT-02`) without external APIs.
  - [ ] Include required contents (`PRD.md` §6.4): project info, run ID/timestamp, totals (transactions analysed, checks performed/passed/failed), issues with severity, supporting records/evidence references, explanations, and investigation/resolution history.
  - [ ] Apply `Design.md` §10 PDF styling (white background, Inter/JetBrains Mono, cover block, greyscale-readable severity badges with icon + label, headers/footers with project name, page number, and run ID).
  - [ ] Store/serve generated reports securely via `backend/reports/` and `/api/projects/:projectId/reports` with project RBAC checks.
- [ ] **Retention, export & deletion (`modules/projects/`, `modules/datasets/`, `storage/`):**
  - [ ] Implement configurable project retention settings (e.g., auto-delete or TTL for original uploaded ZIPs, retention window for normalised records) and cleanup service deleting from both PostgreSQL and disk (`uploads/`, `reports/`) (`FR-DATA-04`, `NFR-04`).
  - [ ] Implement project data export (normalised data, rules, issues, audit history) and `Project Owner`-gated project/dataset deletion (`FR-DATA-03`).
- [ ] **Frontend investigation, reports & settings pages:**
  - [ ] Complete `/issues/[issueId]` with status dropdown, investigation notes thread & composer, History tab (status changes + re-run verification), and "Re-run analysis" action (`Design.md` §9.7).
  - [ ] Build `/projects/[projectId]/reports` (`Design.md` §9.9) with runs table, on-screen report preview mirroring the PDF layout, and PDF/CSV download buttons.
  - [ ] Complete `/projects/[projectId]/settings` tabs (`General` with retention policy, `Members`, `Rules`, `Data` with export/delete uploads/Danger Zone project deletion, and `Audit log`).

### Testing Requirements
- [ ] Unit tests for CSV and PDF report generation (non-empty valid output, required fields present for both Analysis and Simulation runs).
- [ ] Unit tests for retention policy evaluation and audit event creation.
- [ ] Supertest integration tests for:
  - [ ] Issue status transitions (`Open` → `Under Investigation` → `Resolved` → `Reopened`) and note creation (`Viewer` refused).
  - [ ] PDF and CSV report download endpoints and cross-tenant access denial.
  - [ ] Project data export and deletion verifying both DB rows and files in `backend/uploads/` and `backend/reports/` are removed.

### Completion Criteria
- [ ] Users can investigate issues from detection through notes, status updates, re-run verification, and resolution with a complete audit trail.
- [ ] Analysis and simulation reports download cleanly as locally generated PDF and CSV files.
- [ ] Project export, retention cleanup, and Owner-gated deletion operate consistently across database and local disk storage.

---

## Phase 9: End-to-End Testing, Security Hardening, Accessibility & Docker Deployment

### Objective
Verify the entire application end-to-end against every PRD acceptance criterion, complete security and accessibility audits, finalise documentation and Docker Compose packaging, and confirm the full system runs self-hosted.

### Main Tasks
- [ ] **Synthetic fixture datasets (`backend/tests/fixtures/`):**
  - [ ] Create clean, reproducible synthetic/anonymised fixture ZIPs covering consistent transactions, all 8 integrity violation types, invalid JSON, missing fields, and path-traversal test archives (`Rules.md` §16).
- [ ] **End-to-End Playwright test suite:**
  - [ ] Implement browser E2E tests covering the full user workflow (`Rules.md` §14, `PRD.md` §13.1):
    - [ ] Register/log in → Create project → Upload valid ZIP → Map fields & configure rules → Run integrity analysis.
    - [ ] Open Transaction Timeline → Inspect flagged event & Evidence viewer → Open Issue → Add investigation note & update status.
    - [ ] Run Failure Simulation → Verify detection outcome and confirm baseline dataset remains unchanged.
    - [ ] Upload corrected dataset → Re-run analysis → Verify prior issue resolution.
    - [ ] Download PDF/CSV reports and inspect Audit Log.
    - [ ] Negative & RBAC flows: invalid JSON upload error, unsafe ZIP rejection, Viewer mutation refusal, unauthorised project access denial.
- [ ] **Security, privacy & dependency audit:**
  - [ ] Audit all Express routes for `authenticate`, `authorize`, Zod input validation, and absence of stack traces/secrets/payment credentials in logs or responses (`PRD.md` §11.1, `Rules.md` §11–12).
  - [ ] Verify zero prohibited dependencies (no paid APIs, no AI/ML, no external auth/monitoring requirements per `Rules.md` §3 & §19).
- [ ] **Accessibility & responsive verification (`Design.md` §11–12):**
  - [ ] Verify WCAG 2.1 AA colour contrast in both light and dark themes.
  - [ ] Verify keyboard navigation, visible focus rings, screen-reader labels/ARIA live regions, icon+text pairing on all badges, `prefers-reduced-motion`, 200% zoom, and desktop/tablet/mobile layouts.
- [ ] **Docker & documentation finalisation:**
  - [ ] Complete `docker-compose.yml` and Dockerfiles for `frontend/`, `backend/`, and `postgres` with persistent volumes for database, `uploads/`, and `reports/`.
  - [ ] Finalise `docs/database-design.md`, `docs/api-documentation.md`, and `README.md` with accurate setup, test, and Docker run instructions.

### Testing Requirements
- [ ] Full TypeScript type-check (`tsc --noEmit`) passes across `shared/`, `backend/`, and `frontend/`.
- [ ] Linter passes with zero errors.
- [ ] Complete Vitest unit test suite passes with zero skipped/weakened assertions.
- [ ] Complete Supertest API integration test suite passes against PostgreSQL.
- [ ] Complete Playwright E2E test suite passes against running frontend, backend, and PostgreSQL.
- [ ] Fresh `docker compose up --build` starts all services cleanly and passes smoke verification.

### Completion Criteria
- [ ] Every acceptance test case (`PRD.md` §13.1) and MVP completion criterion (`PRD.md` §13.2) is verified passing.
- [ ] All security, tenant-isolation, upload-safety, and baseline-preservation checks pass.
- [ ] The complete FlowProof platform runs self-hosted via Docker Compose with updated documentation and zero paid external API dependencies.
