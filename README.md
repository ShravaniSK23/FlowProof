# FlowProof

Cross-System Transaction Integrity Platform.

## Architecture & Stack

- **Monorepo:** npm workspaces (`shared/`, `backend/`, `frontend/`)
- **Frontend:** Next.js, React, TypeScript, Tailwind CSS, Lucide Icons, Recharts
- **Backend:** Node.js, Express.js, TypeScript, Zod, Prisma ORM
- **Database:** PostgreSQL
- **Testing:** Vitest, Supertest, Playwright

See `documents/` for full specifications (`PRD.md`, `Architecture.md`, `Design.md`, `Phases.md`, `Rules.md`, `Memory.md`).

## Local Setup

1. Copy `.env.example` to `.env` (and `backend/.env` if running Prisma CLI directly inside `backend/`).
2. Start PostgreSQL:
   ```bash
   docker compose up -d postgres
   ```
3. Install dependencies:
   ```bash
   npm install
   ```
4. Build shared types and generate Prisma client:
   ```bash
   npm run build:shared
   npm run prisma:generate --workspace=backend
   ```
5. Run checks and tests:
   ```bash
   npm run typecheck
   npm test
   ```
6. Start backend & frontend in separate terminals:
   ```bash
   npm run dev:backend
   npm run dev:frontend
   ```
