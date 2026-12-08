# FlowProof — Project Memory

**Last Updated:** 2026-12-08  
**Current Phase:** Phase 4 completed and verified; ready for Phase 5

---

## 1. Current Status

- **Status:** **Phase 4 — Field Mapping, Normalisation & Transaction Correlation** is complete and verified (Prisma migration applied, 39 unit/integration tests passing, TypeScript strict checks, ESLint, and Next.js/backend production builds passing).
- **Next Milestone:** Begin **Phase 5 — Integrity Rules & Transaction Integrity Engine** (`Phases.md`).

---

## 2. Development Progress

| Phase | Name | Status |
|---|---|---|
| 1 | Monorepo Setup, Database Foundation & Design System Shell | Completed |
| 2 | Authentication, Projects, Memberships & RBAC | Completed |
| 3 | Secure ZIP/JSON Upload, Extraction & Validation | Completed |
| 4 | Field Mapping, Normalisation & Transaction Correlation | Completed |
| 5 | Integrity Rules & Transaction Integrity Engine | Not Started |
| 6 | Data-Driven Failure Simulation Engine | Not Started |
| 7 | Transaction Timeline & Evidence Explorer | Not Started |
| 8 | Investigation Workflow, Reports, Audit History & Data Retention | Not Started |
| 9 | End-to-End Testing, Security Hardening, Accessibility & Docker Deployment | Not Started |

---

## 3. Completed Features & Foundations

- **Phase 1 — Monorepo & UI Shell:** Root npm workspaces (`shared`, `backend`, `frontend`), strict TypeScript configs, Docker PostgreSQL (`5433:5432`), Prisma setup, Express health/error handling, Next.js 15 + Tailwind v3.4 light/dark design tokens, self-hosted `Inter`/`JetBrains Mono`, and `components/ui/` primitives.
- **Phase 2 — Multi-User Auth, Projects & RBAC:** `users`, `projects`, `project_memberships`, `audit_events` Prisma migration, `bcrypt` + `httpOnly` JWT cookie auth, `/api/auth`, `/api/users`, `/api/projects`, `/api/projects/:projectId/members`, `authorize.ts` tenant isolation, `/login`, `/register`, `/dashboard`, `AppShell`, and `/projects/[projectId]/settings`.
- **Phase 3 — Secure ZIP/JSON Upload, Extraction & Validation:** `datasets` & `source_files` Prisma migration, `zip-extractor.ts` (magic bytes, path-traversal/symlink rejection, streaming ZIP-bomb protection), `json-parser.ts`, `validator.ts`, `upload-limits.ts`, `upload-storage.ts`, `/api/projects/:projectId/datasets`, `UploadDropzone`, and `/projects/[projectId]/upload` Steps 1–2.
- **Phase 4 — Field Mapping, Normalisation & Transaction Correlation:**
  - **Database Schema & Migration:** Added `TransactionRecord` (`transaction_records`) with `Decimal(18, 4)` amount precision, `raw_payload` JSON, and project/dataset/source-file indexes plus `Dataset.fieldMappingConfig` via Prisma migration `20261208052909_add_transaction_records`.
  - **Data Processing Engine — Part 2 & Correlation Engine:**
    - `field-mapper.ts`: auto-suggestion (`exact`/`alias`), dot-notation nested path lookup, arbitrary service names, bidirectional `field_mapping.json` parsing.
    - `normalizer.ts`: ISO-8601 UTC timestamp parsing, formatted numeric/currency amount parsing, optional field handling, and Zod canonical validation.
    - `correlation-engine.ts`: deterministic grouping by `transaction_id` (or configured correlation key), chronological event sorting, cross-service vs single-service counts, and uncorrelatable/disjoint diagnostics.
  - **Persistence & APIs:** `GET/POST /api/projects/:projectId/datasets/:datasetId/mapping-preview`, `POST /api/projects/:projectId/datasets/:datasetId/normalise` (batched 1,000-row transactional inserts into `transaction_records` + `DATASET_NORMALISED` audit event), and `GET /api/projects/:projectId/transactions` + `/correlated`.
  - **Frontend Field Mapper UI:** Built `FieldMapperStep.tsx` (editable service names, two-column "Your field → FlowProof field" mapper with confidence badges, live 3-record normalised preview, and correlation summary card) inside `/projects/[projectId]/upload`.

---

## 4. Technical Decisions

### Confirmed MVP Decisions
- **Architecture:** Modular monolith in a TypeScript npm-workspaces monorepo (`frontend/`, `backend/`, `shared/`). Core engines stay decoupled from Express and React.
- **Database Port:** Local Docker PostgreSQL (`flowproof-postgres`) exposes container port `5432` on host port `5433` (`docker-compose.yml`, `.env.example`, and local `backend/.env`).
- **Authentication & Token Handling:** `bcrypt` password hashing + JWT signed with HMAC-SHA256 stored in `httpOnly` cookie (`flowproof_token`); API JSON responses return `{ user }` only.
- **Cross-Tenant Denial Semantics:** `authorize.ts` returns `403 Forbidden` for non-members or insufficient roles on `/api/projects/:projectId/*`.
- **ZIP & Normalisation Precision:** `zip-extractor.ts` streams entries to abort ZIP bombs early; `transaction_records.amount` uses PostgreSQL `DECIMAL(18, 4)` to preserve monetary precision, and inserts use 1,000-row batches inside `$transaction`.
- **Local PDF Generation Library:** `pdfkit` (MIT license, local Node.js generation — Phase 8).
- **Upload & Dataset Limits (NFR-01):** Max ZIP `25 MB`, max single JSON `10 MB`, max archive entries `50`, max decompressed size `100 MB`, max records per dataset `50,000`.
- **Severity & Threshold Defaults:** 4-level severity scale (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`); default delayed-event threshold `300s`; default retention `7` days for original ZIPs and `90` days for normalised records.

---

## 5. Important Files

| File | Purpose |
|---|---|
| `package.json`, `tsconfig.base.json`, `docker-compose.yml`, `.env.example` | Root monorepo config, PostgreSQL container (`5433:5432`), env template |
| `shared/types/index.ts`, `shared/constants/index.ts`, `shared/validation/index.ts` | Shared domain types, `ROLE_PERMISSIONS`, mapping/normalisation/dataset schemas, MVP defaults |
| `backend/prisma/schema.prisma`, `backend/prisma/migrations/` | PostgreSQL schema & migrations (`init_auth_projects_rbac`, `add_datasets_source_files`, `add_transaction_records`) |
| `backend/src/engines/data-processing/` | `zip-extractor.ts`, `json-parser.ts`, `validator.ts`, `field-mapper.ts`, `normalizer.ts` |
| `backend/src/engines/correlation/correlation-engine.ts` | Deterministic transaction grouping & chronological correlation engine |
| `backend/src/modules/datasets/`, `backend/src/modules/transactions/` | Dataset upload, mapping preview, batched normalisation, and transaction query APIs |
| `backend/tests/unit/mapping-correlation.test.ts`, `integration/normalisation-transactions.test.ts` | Phase 4 unit tests and Supertest PostgreSQL integration tests |
| `frontend/src/components/upload/FieldMapperStep.tsx`, `app/projects/[projectId]/upload/page.tsx` | Upload Steps 1–3 UI (Dropzone, validation errors, 2-column field mapper, 3-record preview) |
| `documents/*.md` | `PRD.md`, `Architecture.md`, `Design.md`, `Phases.md`, `Rules.md`, `Memory.md` |

---

## 6. Known Issues & Limitations

- **Future-Phase Nav & Upload Steps:** Sidebar links for `Analysis`, `Simulations`, `Transactions`, `Issues`, and `Reports` remain disabled until Phases 5–8; Upload steps 4–5 (`Configure rules`, `Run`) will be implemented in Phase 5.
- **Environment File Scope:** Local `.env` lives at `backend/.env` (works via npm workspace scripts or from `backend/`). `NEXT_PUBLIC_API_URL` uses the `http://localhost:4000/api` fallback in `api-client.ts` unless `frontend/.env.local` is added.
- **Sandbox Constraints:** `npm test` (Supertest loopback + Postgres port `5433`), `docker compose`, and `prisma migrate` require `BypassSandbox: true`; `next build` occasionally hits a transient Windows sandbox `EPERM` on `mkdir` that succeeds on retry.

---

## 7. Pending Tasks

- [ ] Begin **Phase 5**: Integrity Rules & Transaction Integrity Engine (`integrity_rules`, `analysis_runs`, `issues`, `evidence` Prisma migration, `predefined-rules.ts`, `rule-evaluator.ts`, `severity-calculator.ts`, `integrity-engine.ts`, `evidence-builder.ts`, `/rules` & `/analysis` APIs, Upload Steps 4–5, and Project Overview Dashboard charts).
