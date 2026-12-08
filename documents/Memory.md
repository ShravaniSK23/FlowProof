# FlowProof — Project Memory

**Last Updated:** 2026-12-08  
**Current Phase:** Phase 2 completed and verified; ready for Phase 3

---

## 1. Current Status

- **Status:** **Phase 2 — Authentication, Projects, Memberships & RBAC** is complete and verified (Prisma migration applied on PostgreSQL, all 20 unit/integration tests passing, TypeScript strict checks, ESLint, production builds, and live server route checks passing).
- **Next Milestone:** Begin **Phase 3 — Secure ZIP/JSON Upload, Extraction & Validation** (`Phases.md`).

---

## 2. Development Progress

| Phase | Name | Status |
|---|---|---|
| 1 | Monorepo Setup, Database Foundation & Design System Shell | Completed |
| 2 | Authentication, Projects, Memberships & RBAC | Completed |
| 3 | Secure ZIP/JSON Upload, Extraction & Validation | Not Started |
| 4 | Field Mapping, Normalisation & Transaction Correlation | Not Started |
| 5 | Integrity Rules & Transaction Integrity Engine | Not Started |
| 6 | Data-Driven Failure Simulation Engine | Not Started |
| 7 | Transaction Timeline & Evidence Explorer | Not Started |
| 8 | Investigation Workflow, Reports, Audit History & Data Retention | Not Started |
| 9 | End-to-End Testing, Security Hardening, Accessibility & Docker Deployment | Not Started |

---

## 3. Completed Features & Foundations

- **Phase 1 — Monorepo & UI Shell:** Root npm workspaces (`shared`, `backend`, `frontend`), strict TypeScript configs, Docker PostgreSQL (`5433:5432`), Prisma setup, Express health/error handling, Next.js 15 + Tailwind v3.4 light/dark design tokens, self-hosted `Inter`/`JetBrains Mono`, and `components/ui/` primitives.
- **Phase 2 — Multi-User Auth, Projects & RBAC:**
  - **Database Schema & Migration:** Added `User` (`users`), `Project` (`projects`), `ProjectMembership` (`project_memberships`), and `AuditEvent` (`audit_events`) via Prisma migration `20261208045150_init_auth_projects_rbac`.
  - **Authentication & Security:** `bcrypt` password hashing, `jsonwebtoken` HMAC-SHA256 tokens delivered exclusively via `httpOnly` `SameSite=Lax` cookie (`flowproof_token`) with Bearer fallback for APIs (no tokens or password hashes returned in JSON bodies), `authenticate` middleware, `/api/auth` (`register`, `login`, `logout`, `me`), and `/api/users/me`.
  - **Projects, Memberships & Tenant Isolation:** `/api/projects` CRUD + `/api/projects/:projectId/audit`, `/api/projects/:projectId/members` CRUD, `authorize` middleware enforcing `ROLE_PERMISSIONS` (`PROJECT_OWNER`, `ADMIN`, `DEVELOPER`, `VIEWER`), sole-owner protection, non-member `403` isolation, and transactional `audit_events` logging.
  - **Frontend UI:** `/login`, `/register`, `/dashboard` (project cards + New Project modal + empty state), `AuthProvider` (`useAuth`), `TopBar` (project switcher, theme toggle, user menu), collapsible `AppShell` sidebar with role-aware controls, `/projects/[projectId]` overview, and `/projects/[projectId]/settings` (`Members` & `General` + Danger Zone delete).

---

## 4. Technical Decisions

### Confirmed MVP Decisions
- **Architecture:** Modular monolith in a TypeScript npm-workspaces monorepo (`frontend/`, `backend/`, `shared/`). Core engines stay decoupled from Express and React.
- **Database Port:** Local Docker PostgreSQL (`flowproof-postgres`) exposes container port `5432` on host port `5433` (`docker-compose.yml`, `.env.example`, and local `backend/.env`).
- **Authentication & Token Handling:** `bcrypt` password hashing + JWT signed with HMAC-SHA256 stored in `httpOnly` cookie (`flowproof_token`); API JSON responses return `{ user }` only (never `passwordHash` or `token`, per `Rules.md` §11).
- **Cross-Tenant Denial Semantics:** `authorize.ts` returns `403 Forbidden` for any non-member or insufficient role on `/api/projects/:projectId/*` so project existence is never leaked across tenants.
- **Local PDF Generation Library:** `pdfkit` (MIT license, local Node.js generation — Phase 8).
- **Upload & Dataset Limits (NFR-01):** Max ZIP `25 MB`, max single JSON `10 MB`, max archive entries `50`, max decompressed size `100 MB`, max records per dataset `50,000`.
- **Severity & Threshold Defaults:** 4-level severity scale (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`); default delayed-event threshold `300s`; default retention `7` days for original ZIPs and `90` days for normalised records.

---

## 5. Important Files

| File | Purpose |
|---|---|
| `package.json`, `tsconfig.base.json`, `docker-compose.yml`, `.env.example` | Root monorepo config, PostgreSQL container (`5433:5432`), env template |
| `shared/types/index.ts`, `shared/constants/index.ts`, `shared/validation/index.ts` | Shared domain types, `ROLE_PERMISSIONS` matrix, MVP defaults, Zod schemas |
| `backend/prisma/schema.prisma`, `backend/prisma/migrations/20261208045150_init_auth_projects_rbac/` | PostgreSQL schema & initial Auth/Projects/RBAC migration |
| `backend/src/utils/password.ts`, `backend/src/utils/jwt.ts` | `bcrypt` hashing and JWT sign/verify helpers |
| `backend/src/middleware/authenticate.ts`, `backend/src/middleware/authorize.ts`, `backend/src/middleware/validate.ts` | Auth, project-scoped RBAC/tenant isolation, and Zod body validation |
| `backend/src/modules/auth/`, `users/`, `projects/`, `memberships/` | Auth, user profile, project CRUD/audit, and membership REST modules |
| `backend/tests/unit/password-rbac.test.ts`, `backend/tests/integration/auth-projects-rbac.test.ts` | Unit tests for bcrypt/JWT/RBAC and Supertest DB integration tests |
| `frontend/src/hooks/use-auth.tsx`, `frontend/src/services/api-client.ts` | Client auth provider and typed API client |
| `frontend/src/app/(auth)/login/`, `(auth)/register/`, `dashboard/`, `projects/[projectId]/` | Auth screens, projects dashboard, `AppShell` layout, and project settings |
| `documents/*.md` | `PRD.md`, `Architecture.md`, `Design.md`, `Phases.md`, `Rules.md`, `Memory.md` |

---

## 6. Known Issues & Limitations

- **Future-Phase Nav Items:** Sidebar navigation links for `Upload`, `Analysis`, `Simulations`, `Transactions`, `Issues`, and `Reports` are intentionally disabled with phase tooltips until Phases 3–8 implement them.
- **Environment File Scope:** Local `.env` lives at `backend/.env` (works via npm workspace scripts or from `backend/`). `NEXT_PUBLIC_API_URL` uses the `http://localhost:4000/api` fallback in `api-client.ts` unless `frontend/.env.local` is added.
- **Sandbox Constraints:** `npm test` (Supertest loopback + Postgres port `5433`), `docker compose`, and `prisma migrate` require `BypassSandbox: true`; `next build` occasionally hits a transient Windows sandbox `EPERM` on `mkdir` that succeeds on retry.

---

## 7. Pending Tasks

- [ ] Begin **Phase 3**: Secure ZIP/JSON Upload, Extraction & Validation (`datasets` & `source_files` Prisma migration, `upload-limits.ts`, `zip-extractor.ts`, `json-parser.ts`, `validator.ts`, `/api/projects/:projectId/datasets`, and Upload/Validate UI steps).
