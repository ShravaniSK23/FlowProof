# FlowProof — Architecture

Cross-System Transaction Integrity Platform

| | |
|---|---|
| **Status** | Foundation draft (MVP) |
| **Related documents** | `docs/PRD.md` (requirements), `docs/database-design.md`, `docs/api-documentation.md` (to follow) |
| **Next document** | Software Architecture Document (SAD) with detailed database schema and API specification |

This document defines how FlowProof is built: the technology stack, application flow, system architecture, folder structure, database design, dependency policy and development order. Requirement IDs (FR-*, NFR-*) refer to the PRD.

---

## 1. Architectural Principles

1. **Self-contained and self-hosted.** Core functionality runs on our own backend, database and processing engines. No paid API, external AI service, payment gateway or third-party monitoring platform is required.
2. **Deterministic.** The same input data and rules must always produce the same results (NFR-07). The integrity engine is rule-based. AI/ML is not used in the MVP.
3. **Modular monolith.** The frontend and backend are separate applications. The backend's engines are modules inside one backend application. Microservices are deliberately avoided at this stage.
4. **Engines independent of the web layer.** Engines take structured input and return structured output. They can be tested without the frontend, Express or file uploads.
5. **Thin routes, logic in engines.** Express routes receive requests and call services. They contain no analysis logic.
6. **Tenant isolation everywhere.** Every project-owned record is tied to a project, and the backend verifies membership and role on every relevant request (FR-USER-05, NFR-10).
7. **Originals are never modified.** Simulations always run on isolated copies (FR-SIM-03, NFR-09).

---

## 2. Technology Stack

| Layer | Technology | Notes |
|---|---|---|
| Frontend | Next.js, React, TypeScript, Tailwind CSS | Recharts for dashboard charts |
| Backend | Node.js, Express.js, TypeScript | REST APIs; Zod for request and data validation |
| Database | PostgreSQL | Run locally or via Docker |
| ORM | Prisma | Works with our own PostgreSQL; no managed Prisma database needed |
| Processing and analysis | Native TypeScript | JSZip (or equivalent) for ZIP handling; Zod schemas; custom correlation, integrity and simulation engines |
| Authentication | bcrypt; JWT or secure server-side sessions | Local authentication, no external identity provider |
| Authorization | Role-Based Access Control (RBAC) | Project-level checks on every request |
| Testing | Vitest or Jest, Supertest, Playwright | Unit, API integration and end-to-end |
| Tooling | Docker, Docker Compose, Git, GitHub | Consistent local development and self-hosted deployment |

**Why TypeScript end to end:** data-processing and integrity logic can share types and validation definitions with the frontend through the `shared/` package, keeping data structures consistent.

---

## 3. Application Flow

Both analysis modes begin with the same project and data-upload process.

### 3.1 User journey

1. **Register / log in.** Authentication and access control.
2. **Create or open a project.** Project details, members and permissions.
3. **Upload transaction data.** A ZIP of JSON files, or individual JSON files.
4. **Validate and prepare data.** Extract ZIP, parse JSON, validate, map fields, normalise.
5. **Configure integrity rules.** Select predefined rules or customise their parameters.
6. **Run the FlowProof engines** in one of two modes:
   - **Integrity Analysis:** analyse uploaded records as they are.
   - **Failure Simulation:** apply selected failures to a separate copy of the data.
7. **View results.** Dashboard, detected issues, transaction timelines and supporting evidence.
8. **Investigate and report.** Update issue status, add notes, re-run checks, export reports and review history.

The engine pipeline in step 6 is: correlation, then rule evaluation, then issue detection, then evidence generation.

### 3.2 Mode A — Integrity Analysis

1. Read the normalised records.
2. Identify records belonging to the same transaction.
3. Match related records across services.
4. Evaluate the configured integrity rules.
5. Detect missing, duplicate or inconsistent records.
6. Generate issues with severity and supporting evidence.
7. Save the analysis run and display results.

| Payment service | Ledger service | Result |
|---|---|---|
| ₹5,000 successful | ₹5,000 credited | Consistent |
| ₹5,000 successful | No matching credit | Missing ledger entry |
| ₹5,000 successful | ₹10,000 credited | Amount mismatch |
| One payment | Two credits | Duplicate credit |

### 3.3 Mode B — Failure Simulation

1. Load the original normalised dataset.
2. Create an isolated copy for simulation.
3. The user chooses a failure scenario.
4. Apply the simulated change to the copy.
5. Run the same integrity checks.
6. Compare expected behaviour with observed results.
7. Store the simulation results separately.

Example: the user selects *Duplicate Webhook*. FlowProof adds a duplicate webhook event to the simulation copy, and the integrity engine checks whether it is detected.

> **Scope note.** Simulation is controlled and data-driven. It does not shut down services, interrupt networks or send requests to real payment gateways. Real fault injection is a future enhancement.

---

## 4. System Architecture

### 4.1 Layered overview

| Layer | Components |
|---|---|
| **Presentation (Next.js)** | Login, Projects, Upload, Dashboard, Timeline, Reports, Settings |
| **API (Express.js)** | Authentication, Project, Upload, Analysis, Simulation and Report APIs |
| **Core processing (FlowProof Engine)** | Data Processing, Correlation Engine, Integrity Engine, Simulation Engine, Evidence Engine, Report Engine |
| **Data and storage** | PostgreSQL (users, projects, records, rules, results, audit history); local file storage (uploaded ZIPs, original JSON, generated reports) |

### 4.2 Responsibility of each layer

| Layer | Responsibility |
|---|---|
| Frontend | User interface and interaction |
| API | Receive requests, authenticate users, check permissions |
| Data processing | Extract ZIPs, parse and validate JSON, map fields, normalise records |
| Correlation engine | Link records across different services |
| Integrity engine | Evaluate rules and detect problems |
| Simulation engine | Generate controlled failure scenarios on copied data |
| Evidence engine | Link issues to supporting records and explain why they were detected |
| Report engine | Generate downloadable PDF and CSV reports |
| Database | Persist application data and analysis results |
| File storage | Store original uploads and generated files |

### 4.3 Engine contract

Engines accept structured input and return structured output.

```ts
const result = await integrityEngine.analyze({
  projectId,
  datasetId,
  records,
  rules
});
```

Example result:

```json
{
  "totalRecords": 120,
  "issuesFound": 3,
  "issues": [
    {
      "type": "MISSING_LEDGER_ENTRY",
      "severity": "HIGH",
      "transactionId": "TXN101",
      "evidence": ["PAYMENT_RECORD_1"]
    }
  ]
}
```

This keeps the core logic reusable and lets the integrity engine be tested independently of the UI.

### 4.4 Example rule evaluation

```
Rule:      Every successful payment must have exactly one corresponding ledger credit.

Input:     Payment TXN101 = ₹5,000, SUCCESS
           Ledger  TXN101 = ₹5,000, CREDIT
           Ledger  TXN101 = ₹5,000, CREDIT

Expected:  Exactly one ledger credit.
Observed:  Two ledger credits.

Result:    DUPLICATE_LEDGER_ENTRY
Severity:  HIGH
```

---

## 5. Folder and File Structure

FlowProof is a **monorepo**: one GitHub repository containing the frontend, backend and shared types. This is the intended structure. Create folders as their modules are implemented, not all at once.

```
flowproof/
│
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── app/
│   │   │   ├── (auth)/
│   │   │   │   ├── login/
│   │   │   │   └── register/
│   │   │   ├── dashboard/
│   │   │   ├── projects/
│   │   │   │   └── [projectId]/
│   │   │   │       ├── page.tsx
│   │   │   │       ├── upload/
│   │   │   │       ├── analysis/
│   │   │   │       ├── simulations/
│   │   │   │       ├── transactions/
│   │   │   │       ├── issues/
│   │   │   │       ├── reports/
│   │   │   │       └── settings/
│   │   │   ├── layout.tsx
│   │   │   └── page.tsx
│   │   ├── components/
│   │   │   ├── ui/
│   │   │   ├── dashboard/
│   │   │   ├── projects/
│   │   │   ├── upload/
│   │   │   ├── issues/
│   │   │   └── timeline/
│   │   ├── services/
│   │   │   └── api-client.ts
│   │   ├── hooks/
│   │   ├── types/
│   │   └── lib/
│   ├── package.json
│   └── tsconfig.json
│
├── backend/
│   ├── src/
│   │   ├── config/
│   │   │   ├── env.ts
│   │   │   └── database.ts
│   │   ├── middleware/
│   │   │   ├── authenticate.ts
│   │   │   ├── authorize.ts
│   │   │   ├── error-handler.ts
│   │   │   └── upload-limits.ts
│   │   ├── modules/
│   │   │   ├── auth/
│   │   │   ├── users/
│   │   │   ├── projects/
│   │   │   ├── memberships/
│   │   │   ├── datasets/
│   │   │   ├── rules/
│   │   │   ├── analysis/
│   │   │   ├── simulations/
│   │   │   ├── transactions/
│   │   │   ├── issues/
│   │   │   └── reports/
│   │   ├── engines/
│   │   │   ├── data-processing/
│   │   │   │   ├── zip-extractor.ts
│   │   │   │   ├── json-parser.ts
│   │   │   │   ├── validator.ts
│   │   │   │   ├── field-mapper.ts
│   │   │   │   └── normalizer.ts
│   │   │   ├── correlation/
│   │   │   │   └── correlation-engine.ts
│   │   │   ├── integrity/
│   │   │   │   ├── integrity-engine.ts
│   │   │   │   ├── rule-evaluator.ts
│   │   │   │   ├── predefined-rules.ts
│   │   │   │   └── severity-calculator.ts
│   │   │   ├── simulation/
│   │   │   │   ├── simulation-engine.ts
│   │   │   │   ├── scenario-registry.ts
│   │   │   │   └── scenarios/
│   │   │   ├── evidence/
│   │   │   │   └── evidence-builder.ts
│   │   │   └── reports/
│   │   │       └── report-generator.ts
│   │   ├── storage/
│   │   │   ├── upload-storage.ts
│   │   │   └── report-storage.ts
│   │   ├── utils/
│   │   ├── app.ts
│   │   └── server.ts
│   ├── prisma/
│   │   ├── schema.prisma
│   │   ├── migrations/
│   │   └── seed.ts
│   ├── tests/
│   │   ├── unit/
│   │   ├── integration/
│   │   └── fixtures/
│   ├── uploads/            # Local, ignored by Git
│   ├── reports/            # Local, ignored by Git
│   ├── package.json
│   └── tsconfig.json
│
├── shared/
│   ├── types/
│   ├── constants/
│   └── validation/
│
├── docs/
│   ├── PRD.md
│   ├── architecture.md
│   ├── database-design.md
│   └── api-documentation.md
│
├── docker-compose.yml
├── .gitignore
├── README.md
└── package.json
```

### 5.1 Key backend files

| File | Purpose |
|---|---|
| `zip-extractor.ts` | Safely extracts uploaded ZIP files (path-traversal protection, size limits) |
| `json-parser.ts` | Reads JSON data |
| `validator.ts` | Checks JSON structure and required fields |
| `field-mapper.ts` | Maps user-defined fields to standard fields |
| `normalizer.ts` | Converts different input formats into a common structure |
| `correlation-engine.ts` | Connects records using transaction and event identifiers |
| `integrity-engine.ts` | Runs all applicable integrity checks |
| `rule-evaluator.ts` | Evaluates individual integrity rules |
| `predefined-rules.ts` | Built-in rule definitions |
| `severity-calculator.ts` | Assigns severity to detected issues |
| `simulation-engine.ts` | Runs selected failure scenarios on copied data |
| `scenario-registry.ts` | Registers available failure scenarios |
| `evidence-builder.ts` | Collects the records supporting each issue |
| `report-generator.ts` | Creates downloadable reports |

### 5.2 Backend module convention

- `middleware/` handles cross-cutting concerns: authentication, authorization, error handling and upload limits.
- `modules/` holds the feature modules. Each exposes routes, a service and its validation, and calls engines where analysis is needed.
- `engines/` holds the analysis logic and has no dependency on Express.
- `shared/` holds types, constants and Zod schemas used by both frontend and backend.

---

## 6. Database Architecture

PostgreSQL stores structured application data. Uploaded ZIP files and generated reports are initially stored in local folders on the server.

### 6.1 Relationships

```
USERS
  └── PROJECT_MEMBERSHIPS
           │
           ▼
        PROJECTS
           ├── DATASETS
           │     └── SOURCE_FILES
           ├── INTEGRITY_RULES
           ├── ANALYSIS_RUNS
           │     └── ISSUES
           │           └── EVIDENCE
           ├── SIMULATION_RUNS
           ├── INVESTIGATION_NOTES
           └── AUDIT_EVENTS
```

### 6.2 Tables

| Table | What it stores |
|---|---|
| `users` | User accounts and password hashes |
| `projects` | Project information |
| `project_memberships` | User-project relationships and roles |
| `datasets` | Uploaded dataset information |
| `source_files` | Individual uploaded file metadata |
| `transaction_records` | Normalised records from uploaded data |
| `integrity_rules` | Predefined and custom rule configurations |
| `analysis_runs` | Each integrity analysis execution |
| `issues` | Detected inconsistencies |
| `evidence` | Supporting records for each issue |
| `simulation_runs` | Simulation configurations and results |
| `investigation_notes` | Notes and issue status changes |
| `audit_events` | Important user and project actions |

Full column-level design belongs in `docs/database-design.md`.

### 6.3 Tenant isolation rule

Every project-owned table carries a project reference. The backend must verify membership and role on every relevant request, so that changing an ID in a request can never expose another project's data.

---

## 7. Security Architecture

| Concern | Approach |
|---|---|
| Passwords | Hashed with bcrypt; never stored in plain text |
| Sessions | JWT or secure server-side sessions |
| Authorization | RBAC with four roles: Project Owner, Admin, Developer, Viewer; checked in `authorize.ts` on every project-scoped route |
| Upload safety | Size limits (`upload-limits.ts`), extension and real-format validation, ZIP path-traversal prevention, no execution of uploaded content |
| Input validation | Zod schemas on every request body and on uploaded record structures |
| Logging | Sensitive payment information is never logged |
| Retention | Configurable retention for uploaded ZIPs; project-level export and deletion; deletion applies to files on disk as well as database rows |
| Data used | Synthetic or anonymised data only in the MVP |

---

## 8. Dependency Policy

There is a difference between an open-source library and an external service. A ZIP library installed through npm runs locally and is fine. A paid online ZIP-processing API would be an external dependency and is not.

**Use**

- PostgreSQL running locally or on a server we control.
- Open-source npm packages.
- Custom TypeScript integrity, correlation and simulation engines.
- Local file storage.
- Locally generated PDF and CSV reports.
- Self-hosted deployment.

**Avoid as core dependencies**

- Paid AI APIs such as OpenAI or Gemini.
- Paid database hosting.
- Third-party payment gateway APIs.
- External transaction-monitoring services.
- Paid file-processing or report-generation APIs.
- Mandatory cloud storage services.

**AI/ML is not used in the MVP.** FlowProof's central work is deterministic rule evaluation, record matching and consistency checking, which custom logic does better and reproducibly.

**Hosting.** The whole application can run locally: Next.js frontend, Express backend, PostgreSQL (local or Docker), and local uploads and reports. Docker packaging supports self-hosted deployment. Open-source software is free to use, but hosting a public deployment may still involve server, domain and infrastructure costs.

---

## 9. Testing Strategy

| Level | Tool | Focus |
|---|---|---|
| Unit | Vitest or Jest | Engines: validator, field mapper, normalizer, correlation, each integrity rule, each simulation scenario |
| API integration | Supertest | Auth, RBAC, tenant isolation, upload validation, analysis and report endpoints |
| End to end | Playwright | Register, create project, upload ZIP, run analysis, open timeline, update issue, download report |

Engine tests use fixtures in `backend/tests/fixtures/` and must cover every acceptance test case in the PRD (section 13), including: consistent data reports no violation, simulation leaves the baseline unchanged, unauthorised project access is denied, and unsafe ZIP paths are rejected.

---

## 10. Development Order

Build the integrity engine before investing in dashboard styling. It is the central technical contribution of FlowProof.

| Phase | What to implement | Expected outcome |
|---|---|---|
| 1 | Project setup, frontend, backend, PostgreSQL | Application foundation |
| 2 | Authentication, projects, memberships and roles | Multi-user functionality |
| 3 | ZIP upload, JSON parsing and validation | Working data upload |
| 4 | Field mapping, normalisation and correlation | Standardised transaction data |
| 5 | Integrity rules and detection engine | Actual inconsistency detection |
| 6 | Failure simulation engine | Controlled failure testing |
| 7 | Transaction timeline and evidence explorer | Investigation functionality |
| 8 | Reports, audit history and retention | Complete reporting functionality |
| 9 | Security, testing and Docker setup | Demonstrable complete application |

---

## 11. Final Architecture Decisions

| Component | Decision |
|---|---|
| Architecture | Modular monolith |
| Repository | Monorepo |
| Frontend | Next.js + React + TypeScript |
| Backend | Node.js + Express + TypeScript |
| Database | PostgreSQL |
| ORM | Prisma |
| Input | JSON / ZIP |
| Processing | Custom TypeScript modules |
| Integrity detection | Rule-based engine |
| Failure simulation | Data-driven simulation |
| Authentication | Local authentication + RBAC |
| Storage | Local file storage |
| Testing | Vitest + Supertest + Playwright |
| Deployment | Docker / self-hosted |
| External paid APIs | None required |
| AI/ML | Not required |

Even if optional integrations are added later, the core application must continue to work without them.

---

## 12. Alignment Notes with the PRD

- **Upload formats.** The PRD specifies ZIP upload. This blueprint also allows individual JSON files. Treat single-file upload as an extension of the same validation pipeline (FR-IN-01 may need a wording update).
- **Rule engine split.** The PRD's "Transaction Integrity Engine" is realised here as separate Correlation, Integrity and Evidence engines inside one module group.
- **Report generation.** PDF and CSV are generated locally by the Report Engine. The PDF library has not been chosen yet and is an open decision for the SAD.
- **Open items for the SAD.** Session mechanism (JWT or server-side sessions), PDF library, upload size limits, severity scale, default retention periods, and column-level schema and API contracts.
