# FlowProof — Project Memory

**Last Updated:** 2026-12-08  
**Current Phase:** Phase 3 completed and verified; ready for Phase 4

---

## 1. Current Status

- **Status:** **Phase 3 — Secure ZIP/JSON Upload, Extraction & Validation** is complete and verified (Prisma migration applied, 31 unit/integration tests passing, TypeScript strict checks, ESLint, and Next.js/backend production builds passing).
- **Next Milestone:** Begin **Phase 4 — Field Mapping, Normalisation & Transaction Correlation** (`Phases.md`).

---

## 2. Development Progress

| Phase | Name | Status |
|---|---|---|
| 1 | Monorepo Setup, Database Foundation & Design System Shell | Completed |
| 2 | Authentication, Projects, Memberships & RBAC | Completed |
| 3 | Secure ZIP/JSON Upload, Extraction & Validation | Completed |
| 4 | Field Mapping, Normalisation & Transaction Correlation | Not Started |
| 5 | Integrity Rules & Transaction Integrity Engine | Not Started |
| 6 | Data-Driven Failure Simulation Engine | Not Started |
| 7 | Transaction Timeline & Evidence Explorer | Not Started |
| 8 | Investigation Workflow, Reports, Audit History & Data Retention | Not Started |
| 9 | End-to-End Testing, Security Hardening, Accessibility & Docker Deployment | Not Started |

---

## 3. Completed Features & Foundations

- **Phase 1 — Monorepo & UI Shell:** Root npm workspaces (`shared`, `backend`, `frontend`), strict TypeScript configs, Docker PostgreSQL (`5433:5432`), Prisma setup, Express health/error handling, Next.js 15 + Tailwind v3.4 light/dark design tokens, self-hosted `Inter`/`JetBrains Mono`, and `components/ui/` primitives.
- **Phase 2 — Multi-User Auth, Projects & RBAC:** `users`, `projects`, `project_memberships`, `audit_events` Prisma migration, `bcrypt` + `httpOnly` JWT cookie auth, `/api/auth`, `/api/users`, `/api/projects`, `/api/projects/:projectId/members`, `authorize.ts` tenant isolation, `/login`, `/register`, `/dashboard`, `AppShell`, and `/projects/[projectId]/settings`.
- **Phase 3 — Secure ZIP/JSON Upload, Extraction & Validation:**
  - **Database Schema & Migration:** Added `Dataset` (`datasets`) and `SourceFile` (`source_files`) with `DatasetStatus` and `SourceFileKind` enums via Prisma migration `20261208051037_add_datasets_source_files`.
  - **Data Processing Engine — Part 1:**
    - `zip-extractor.ts` (`JSZip`): ZIP magic-byte verification, path-traversal/absolute-path/symlink rejection, `.json`-only extension enforcement, entry-count caps, and streaming per-file/total decompressed byte limits (ZIP-bomb protection).
    - `json-parser.ts`: UTF-8 BOM handling, binary/empty file rejection, and syntax parsing with line-level error reporting.
    - `validator.ts`: unified validation for ZIP bundles and single JSON uploads (`project_info.json`, `field_mapping.json`, `integrity_rules.json`, `failure_scenarios.json`, and arbitrary service datasets), missing required field checks, duplicate `event_id` warnings, and record count limits.
  - **Upload Middleware, Storage & Datasets API:** `upload-limits.ts` (`multer`), `upload-storage.ts` (project/dataset-scoped local `backend/uploads/`, temp staging cleanup in `finally`, zero path exposure in API responses), and `/api/projects/:projectId/datasets` (`GET`, `GET /:datasetId`, `POST` gated by `DATASET_UPLOAD`).
  - **Frontend Upload UI:** Enabled `Upload` nav item in `AppShell`, built `UploadDropzone` and `/projects/[projectId]/upload` with the 5-step header (`Upload > Validate > Map fields > Configure rules > Run`), inline per-file/field validation error alerts, source-file summary table, and dataset history table.

---

## 4. Technical Decisions

### Confirmed MVP Decisions
- **Architecture:** Modular monolith in a TypeScript npm-workspaces monorepo (`frontend/`, `backend/`, `shared/`). Core engines stay decoupled from Express and React.
- **Database Port:** Local Docker PostgreSQL (`flowproof-postgres`) exposes container port `5432` on host port `5433` (`docker-compose.yml`, `.env.example`, and local `backend/.env`).
- **Authentication & Token Handling:** `bcrypt` password hashing + JWT signed with HMAC-SHA256 stored in `httpOnly` cookie (`flowproof_token`); API JSON responses return `{ user }` only (never `passwordHash` or `token`, per `Rules.md` §11).
- **Cross-Tenant Denial Semantics:** `authorize.ts` returns `403 Forbidden` for any non-member or insufficient role on `/api/projects/:projectId/*` so project existence is never leaked across tenants.
- **ZIP Extraction & Validation Policy:** `zip-extractor.ts` streams entries via `entry.nodeStream()` to abort archive-expansion bombs before buffering unbounded memory. Duplicate `event_id` within a dataset file is flagged as a validation warning rather than rejecting the upload so duplicate-webhook/duplicate-ledger test datasets can still enter the Phase 5 Integrity Engine.
- **Local PDF Generation Library:** `pdfkit` (MIT license, local Node.js generation — Phase 8).
- **Upload & Dataset Limits (NFR-01):** Max ZIP `25 MB`, max single JSON `10 MB`, max archive entries `50`, max decompressed size `100 MB`, max records per dataset `50,000`.
- **Severity & Threshold Defaults:** 4-level severity scale (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`); default delayed-event threshold `300s`; default retention `7` days for original ZIPs and `90` days for normalised records.

---

## 5. Important Files

| File | Purpose |
|---|---|
| `package.json`, `tsconfig.base.json`, `docker-compose.yml`, `.env.example` | Root monorepo config, PostgreSQL container (`5433:5432`), env template |
| `shared/types/index.ts`, `shared/constants/index.ts`, `shared/validation/index.ts` | Shared domain types, `ROLE_PERMISSIONS`, dataset/config file schemas, MVP defaults |
| `backend/prisma/schema.prisma`, `backend/prisma/migrations/` | PostgreSQL schema & migrations (`init_auth_projects_rbac`, `add_datasets_source_files`) |
| `backend/src/engines/data-processing/zip-extractor.ts`, `json-parser.ts`, `validator.ts` | Decoupled ZIP extraction, JSON parsing, and Zod dataset/config validation |
| `backend/src/middleware/upload-limits.ts`, `backend/src/storage/upload-storage.ts` | Multer size/extension limits and safe project/dataset storage + temp cleanup |
| `backend/src/modules/datasets/` | `/api/projects/:projectId/datasets` routes and persistence service |
| `backend/tests/fixtures/valid-checkout/`, `unit/data-processing.test.ts`, `integration/datasets.test.ts` | Synthetic fixtures, upload security/validation unit tests, and Supertest DB tests |
| `frontend/src/components/upload/UploadDropzone.tsx`, `frontend/src/app/projects/[projectId]/upload/page.tsx` | Drag-and-drop upload UI, 5-step header, inline validation errors, dataset table |
| `documents/*.md` | `PRD.md`, `Architecture.md`, `Design.md`, `Phases.md`, `Rules.md`, `Memory.md` |

---

## 6. Known Issues & Limitations

- **Future-Phase Nav & Upload Steps:** Sidebar links for `Analysis`, `Simulations`, `Transactions`, `Issues`, and `Reports` remain disabled until Phases 5–8; Upload steps 3–5 (`Map fields`, `Configure rules`, `Run`) will become interactive in Phases 4–5.
- **Environment File Scope:** Local `.env` lives at `backend/.env` (works via npm workspace scripts or from `backend/`). `NEXT_PUBLIC_API_URL` uses the `http://localhost:4000/api` fallback in `api-client.ts` unless `frontend/.env.local` is added.
- **Sandbox Constraints:** `npm test` (Supertest loopback + Postgres port `5433`), `docker compose`, and `prisma migrate` require `BypassSandbox: true`; `next build` occasionally hits a transient Windows sandbox `EPERM` on `mkdir` that succeeds on retry.

---

## 7. Pending Tasks

- [ ] Begin **Phase 4**: Field Mapping, Normalisation & Transaction Correlation (`transaction_records` Prisma migration, `field-mapper.ts`, `normalizer.ts`, `correlation-engine.ts`, `/api/projects/:projectId/transactions`, and Upload Step 3 interactive field-mapping UI).
