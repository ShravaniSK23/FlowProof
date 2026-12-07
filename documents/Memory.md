# FlowProof — Project Memory

**Last Updated:** 2026-12-07  
**Current Phase:** Pre-Phase 1 (Documentation complete; application development not yet started)

---

## 1. Current Status

- **Status:** Documentation completed; application development not yet started.
- **Next Milestone:** Begin **Phase 1 — Monorepo Setup, Database Foundation & Design System Shell** (`Phases.md`).

---

## 2. Development Progress

| Phase | Name | Status |
|---|---|---|
| 1 | Monorepo Setup, Database Foundation & Design System Shell | Not Started |
| 2 | Authentication, Projects, Memberships & RBAC | Not Started |
| 3 | Secure ZIP/JSON Upload, Extraction & Validation | Not Started |
| 4 | Field Mapping, Normalisation & Transaction Correlation | Not Started |
| 5 | Integrity Rules & Transaction Integrity Engine | Not Started |
| 6 | Data-Driven Failure Simulation Engine | Not Started |
| 7 | Transaction Timeline & Evidence Explorer | Not Started |
| 8 | Investigation Workflow, Reports, Audit History & Data Retention | Not Started |
| 9 | End-to-End Testing, Security Hardening, Accessibility & Docker Deployment | Not Started |

---

## 3. Completed Features

- None yet (only specification and planning documentation exist in `documents/`).

---

## 4. Technical Decisions

### Confirmed (from specification documents)
- **Architecture:** Modular monolith in a TypeScript monorepo (`frontend/`, `backend/`, `shared/`). Core processing engines reside in `backend/src/engines/` with no Express or React dependencies.
- **Stack:**
  - Frontend: Next.js, React, TypeScript, Tailwind CSS, Recharts, Lucide icons, self-hosted `Inter` & `JetBrains Mono` (`next/font`).
  - Backend: Node.js, Express.js, TypeScript, Zod, `bcrypt`, local filesystem storage (`backend/uploads/`, `backend/reports/`).
  - Database & ORM: PostgreSQL + Prisma ORM (managed via Prisma migrations).
  - Testing & Tooling: Vitest, Supertest, Playwright, Docker & Docker Compose.
- **Scope & Policies:**
  - Deterministic, rule-based integrity analysis (no AI/ML, no user-supplied executable rule code).
  - Data-driven failure simulation on isolated copies only (original uploads and baseline records remain immutable).
  - Strict project-scoped RBAC (`Project Owner`, `Admin`, `Developer`, `Viewer`) and tenant isolation.
  - Self-contained and self-hosted; no paid external APIs or live gateway/production integrations in MVP.

### Open Decisions (to finalise in Phase 1)
- Authentication session mechanism: JWT vs. secure server-side sessions.
- Open-source local PDF generation library choice.
- Default upload & dataset size limits (max ZIP size, archive entries, decompressed size, max record count).
- Confirmed severity scale (proposed: `Low`, `Medium`, `High`, `Critical`), default delayed-event threshold, and default retention periods.

---

## 5. Important Files

| File | Purpose |
|---|---|
| `documents/PRD.md` | Product requirements, MVP scope, user workflows, and acceptance criteria |
| `documents/Architecture.md` | System architecture, tech stack, folder blueprint, database overview, and dev order |
| `documents/Design.md` | Visual identity, light/dark tokens, typography, core components, and screen layouts |
| `documents/Phases.md` | Nine sequential development phases with tasks, testing, and completion criteria |
| `documents/Rules.md` | Engineering rules, security constraints, dependency policy, and Definition of Done |
| `documents/Memory.md` | Live tracker for project progress, decisions, files, issues, and pending tasks |

---

## 6. Known Issues

- None recorded yet.

---

## 7. Pending Tasks

- [ ] Finalise open MVP defaults (session mechanism, PDF library, upload limits, severity scale, delay threshold, retention defaults).
- [ ] Execute **Phase 1**: initialise monorepo (`frontend/`, `backend/`, `shared/`), PostgreSQL + Prisma setup, Express health/error handling, Next.js design tokens & base UI primitives, and Vitest/Supertest setup.
