# FlowProof — Project Memory

**Last Updated:** 2026-12-08  
**Current Phase:** Phase 1 completed and verified; ready for Phase 2

---

## 1. Current Status

- **Status:** **Phase 1 — Monorepo Setup, Database Foundation & Design System Shell** is complete and verified (typechecks, ESLint, production builds, Vitest/Supertest tests, Docker PostgreSQL on port `5433`, Prisma validation, and live `GET /api/health` `200 OK` with `"database": "connected"`).
- **Next Milestone:** Begin **Phase 2 — Authentication, Projects, Memberships & RBAC** (`Phases.md`).

---

## 2. Development Progress

| Phase | Name | Status |
|---|---|---|
| 1 | Monorepo Setup, Database Foundation & Design System Shell | Completed |
| 2 | Authentication, Projects, Memberships & RBAC | Not Started |
| 3 | Secure ZIP/JSON Upload, Extraction & Validation | Not Started |
| 4 | Field Mapping, Normalisation & Transaction Correlation | Not Started |
| 5 | Integrity Rules & Transaction Integrity Engine | Not Started |
| 6 | Data-Driven Failure Simulation Engine | Not Started |
| 7 | Transaction Timeline & Evidence Explorer | Not Started |
| 8 | Investigation Workflow, Reports, Audit History & Data Retention | Not Started |
| 9 | End-to-End Testing, Security Hardening, Accessibility & Docker Deployment | Not Started |

---

## 3. Completed Features & Foundations

- **Monorepo & Workspace Tooling:** Root npm workspaces (`shared`, `backend`, `frontend`), shared strict `tsconfig.base.json`, `.gitignore`, `.env.example`, `README.md`, and `docker-compose.yml` (`postgres:16-alpine` on host port `5433`).
- **Shared Package (`@flowproof/shared`):** Domain types, role/environment/severity/status constants, MVP defaults, and Zod validation schemas with Vitest unit tests.
- **Backend Foundation (`@flowproof/backend`):** Express app factory (`createApp`), startup Zod environment validation (`env.ts`), Prisma PostgreSQL client (`database.ts`, `prisma/schema.prisma`), centralised safe `errorHandler` + `notFoundHandler`, `GET /api/health`, and Vitest + Supertest tests.
- **Frontend Foundation (`@flowproof/frontend`):** Next.js 15 + React 19 + Tailwind CSS v3.4, light/dark CSS token system (`globals.css` + `tailwind.config.ts`), self-hosted local `Inter` and `JetBrains Mono` fonts (`next/font/local`), `lucide-react` icons, typed `api-client.ts`, and base `components/ui/` primitives (`Button`, `Badge`, `SeverityBadge`, `StatusBadge`, `Card`, `Input`, `Select`, `Table`, `Dialog`, `Toast`, `EmptyState`, `ThemeToggle`).

---

## 4. Technical Decisions

### Confirmed MVP Decisions (Finalised in Phase 1)
- **Architecture:** Modular monolith in a TypeScript npm-workspaces monorepo (`frontend/`, `backend/`, `shared/`). Core engines stay decoupled from Express and React.
- **Database Port:** Local Docker PostgreSQL (`flowproof-postgres`) exposes container port `5432` on host port `5433` (`docker-compose.yml`, `.env.example`, and local `backend/.env`).
- **Authentication Session Mechanism:** JWT signed with HMAC-SHA256 stored in an `httpOnly` cookie (with Bearer token support for API/integration clients), hashed passwords via `bcrypt` (to be implemented in Phase 2).
- **Local PDF Generation Library:** `pdfkit` (MIT license, local Node.js generation, zero external paid APIs — to be integrated in Phase 8).
- **Upload & Dataset Limits (NFR-01):** Max ZIP `25 MB`, max single JSON `10 MB`, max archive entries `50`, max decompressed size `100 MB`, max records per dataset `50,000`.
- **Severity & Threshold Defaults:** 4-level severity scale (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`); default delayed-event threshold `300s` (5 minutes); default retention `7` days for original ZIPs and `90` days for normalised records.
- **Self-Hosted Fonts:** Bundled SIL OFL variable `.woff2` files (`Inter` and `JetBrains Mono` from `@fontsource-variable/*`) loaded via `next/font/local` so zero font requests leave the server at build or runtime.
- **ORM Version:** Prisma `6.x` (`@prisma/client` / `prisma` v6.19.3) with standard PostgreSQL datasource in `backend/prisma/schema.prisma`.

---

## 5. Important Files

| File | Purpose |
|---|---|
| `package.json`, `tsconfig.base.json` | Root npm workspaces and strict TypeScript config |
| `docker-compose.yml`, `.env.example`, `.gitignore`, `README.md` | Local PostgreSQL container (`5433:5432`), environment template, ignores, setup docs |
| `backend/.env` | Local gitignored backend environment configuration (`DATABASE_URL` on port `5433`) |
| `shared/types/index.ts`, `shared/constants/index.ts`, `shared/validation/index.ts` | Shared domain types, severity/status/MVP defaults, Zod schemas |
| `backend/prisma/schema.prisma` | Prisma PostgreSQL configuration |
| `backend/src/config/env.ts`, `backend/src/config/database.ts` | Startup env validation and Prisma client singleton |
| `backend/src/middleware/error-handler.ts`, `backend/src/app.ts`, `backend/src/server.ts` | Centralised safe error handling, Express app, `/api/health` |
| `backend/tests/unit/env.test.ts`, `backend/tests/integration/health.test.ts` | Phase 1 Vitest unit and Supertest integration tests |
| `frontend/tailwind.config.ts`, `frontend/src/app/globals.css`, `frontend/src/app/layout.tsx` | Design tokens, light/dark themes, self-hosted `next/font/local` setup |
| `frontend/src/services/api-client.ts`, `frontend/src/components/ui/*` | Typed REST client and reusable UI component primitives |
| `documents/*.md` | `PRD.md`, `Architecture.md`, `Design.md`, `Phases.md`, `Rules.md`, `Memory.md` |

---

## 6. Known Issues & Limitations

- **Environment File Scope:** Local `.env` currently lives at `backend/.env` (works when running via `npm run dev --workspace=backend` or from `backend/`, not when invoking `node backend/dist/server.js` directly from repo root). `NEXT_PUBLIC_API_URL` uses the `http://localhost:4000/api` fallback in `api-client.ts` unless `frontend/.env.local` is added.
- **Sandbox Constraints:** `npm test` (Supertest loopback TCP bind), `docker compose`, and `prisma generate` (binary download) require running outside the network/port-restricted sandbox (`BypassSandbox: true`).

---

## 7. Pending Tasks

- [ ] Begin **Phase 2**: Authentication, Projects, Memberships & RBAC (`users`, `projects`, `project_memberships`, `audit_events` Prisma migration, `bcrypt` + JWT auth, `authorize.ts` tenant isolation, `/login`, `/register`, `/dashboard`, and global layout).
