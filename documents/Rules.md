# FlowProof — AI Development Rules

> **Purpose:** This file is the engineering rulebook for AI coding assistants working on FlowProof. Read it before changing the codebase. Follow existing project conventions unless they conflict with a rule below; if a conflict affects architecture, security, data integrity, or dependencies, explain it and ask before proceeding.

**Product:** FlowProof — Cross-System Transaction Integrity Platform  
**Language:** TypeScript  
**Architecture:** Modular monolith; separate Next.js frontend and Express backend  
**Repository:** Monorepo

---

## 1. Product Principles

- Build FlowProof as a cross-system transaction integrity and investigation platform.
- Keep the core product independent of paid APIs and mandatory third-party hosted services.
- Implement core business logic inside this repository.
- Prefer straightforward, maintainable solutions over unnecessary abstractions.
- Preserve existing working functionality.
- Implement only the requested scope; do not add unrelated features.
- Never describe a placeholder, mock, or partially implemented feature as complete.
- Never claim a command or test passed unless it was actually run and passed.
- Treat correctness, data integrity, security, and explainability as higher priorities than visual polish.

## 2. Approved Technology Stack

Use this stack unless the project owner explicitly approves a change.

### Frontend
- Next.js
- React
- TypeScript
- Tailwind CSS
- Recharts for charts when needed

### Backend
- Node.js
- Express.js
- TypeScript
- REST APIs
- Zod for runtime validation

### Database and persistence
- PostgreSQL
- Prisma ORM
- Local or self-hosted filesystem storage for uploaded archives and generated reports

### Processing
- TypeScript application modules
- A maintained ZIP library (for example, JSZip)
- Custom field mapping, normalisation, and transaction correlation
- Custom integrity rule evaluator
- Custom data-driven failure simulation engine
- Application-owned evidence and report generation

### Authentication and testing
- bcrypt for password hashing
- Secure server-side sessions or JWT with appropriate protections
- Role-Based Access Control (RBAC)
- Vitest for unit tests
- Supertest for API tests
- Playwright for browser end-to-end tests
- Docker and Docker Compose for local development and self-hosting

Do not introduce another language, framework, database, ORM, or major dependency without explaining the reason and receiving approval.

## 3. Paid API and External-Service Policy

FlowProof must remain usable without paid external APIs.

**Allowed**
- Open-source packages installed as local project dependencies.
- PostgreSQL running locally or on infrastructure controlled by the project owner.
- Local backend processing and local report generation.
- Local or self-hosted file storage.
- Optional integrations that can be disabled without breaking core functionality.

**Not allowed as core dependencies**
- Hosted AI APIs such as OpenAI, Gemini, or Claude.
- Paid database hosting or mandatory managed storage.
- Payment gateway APIs.
- Third-party transaction-monitoring or reconciliation services.
- Paid file-processing or report-generation APIs.
- Mandatory external authentication, analytics, telemetry, or email services.
- Sending uploaded transaction data to third parties for processing.

Before adding a dependency, check whether the task can be implemented with existing code or a local open-source package. Check the package's licence, maintenance status, compatibility, and security posture. Explain any new dependency.

## 4. TypeScript and Code Quality

- Use TypeScript in both frontend and backend.
- Keep strict type checking enabled where practical.
- Avoid `any`; prefer explicit types, generics, `unknown`, and runtime validation.
- Do not silence type errors with `@ts-ignore` or broad type assertions. Explain and narrowly document genuine exceptions.
- Define reusable domain types for important entities and API contracts.
- Put genuinely shared types and schemas in `shared/`.
- Remember that TypeScript types do not validate runtime JSON or HTTP input. Validate untrusted input with Zod or equivalent runtime checks.
- Use clear names and small functions with focused responsibilities.
- Handle errors explicitly; do not silently swallow exceptions.
- Avoid duplicated business logic, dead code, unused imports, and debugging statements.
- Follow the repository's formatter, lint rules, and module conventions.
- Add comments for important decisions and non-obvious constraints, not to narrate obvious code.

## 5. Architecture and Separation of Responsibilities

FlowProof is a **modular monolith**, not a microservices system.

- Frontend: Next.js pages, components, user interaction, and API client.
- Backend API: Express routes, authentication, authorization, request validation, and response handling.
- Services: coordinate application use cases and persistence.
- Engines: contain domain processing and business logic.
- Database: PostgreSQL accessed through Prisma.
- File storage: uploaded archives, temporary processing files, and generated reports.

Keep engines independent of Express route handlers and React components.

**Incorrect:** put all transaction matching, rule evaluation, and issue creation directly inside an Express route.

**Correct:** validate the request in the route, call an application service, and let the relevant engine perform the domain logic.

Do not:
- Introduce microservices, message brokers, or distributed infrastructure for the initial version.
- Put authoritative integrity calculations in the frontend.
- Put all backend logic in one controller or service.
- Create abstractions that add complexity without a real reuse or testing benefit.
- Reorganise established folders without a clear reason.

## 6. FlowProof Product Scope

The four core capabilities are:

### 6.1 Transaction Integrity Monitoring
- Accept user-provided records from multiple services.
- Map source-specific fields to canonical fields.
- Correlate records using transaction IDs and other configured identifiers.
- Detect missing records/events, duplicates, amount mismatches, inconsistent statuses, unexpected event ordering, and configured refund inconsistencies.
- Support configured time thresholds where relevant.
- Assign severity based on rule configuration.
- Generate issues linked to supporting evidence.

### 6.2 Failure Simulation and Testing
- Offer predefined, configurable failure scenarios.
- Apply scenarios to an isolated copy of baseline data.
- Run integrity checks against the simulated data.
- Compare expected and observed behaviour.
- Save simulation configuration and results separately.

Initial scenarios may include duplicate webhook, duplicate transaction request, missing event, delayed event, amount mismatch, service failure represented in the data, repeated/concurrent requests represented in the data, and out-of-order events.

**Scope boundary:** the initial simulator is data-driven. It does not shut down real services, inject real network faults, create actual API timeouts, or interact with live payment gateways. Never claim otherwise.

### 6.3 Transaction Timeline and Evidence Explorer
- Search by transaction identifier.
- Display related events chronologically across services.
- Show service, event type, timestamp, and status when available.
- Highlight missing or inconsistent events.
- Link issues to source records and explain the violated rule.

### 6.4 Reports and Audit History
- Retain analysis and simulation run results.
- Store issues and supporting evidence references.
- Support investigation notes and issue states: Open, Under Investigation, Resolved, Reopened.
- Support re-analysis after corrected data is uploaded.
- Generate downloadable PDF and CSV reports.
- Record important project and investigation actions.

Do not turn FlowProof into a generic analytics platform or add unrelated product modules without approval.

## 7. Input Data and Upload Safety

- Users provide the transaction data; do not assume a built-in dataset or live service integration.
- The primary input is a ZIP package containing JSON files. Individual JSON uploads may also be supported.
- Do not require fixed service names such as payments, orders, ledger, or webhooks.
- Support configurable source fields and service names through field mapping.
- Suggested canonical fields include `transaction_id`, `event_id`, `service_name`, `event_type`, `status`, `amount`, `currency`, and `timestamp`. Not every record requires every field; requirements depend on the selected rules.
- Recommend at least two related service datasets for meaningful cross-system checks.
- Return clear validation errors for malformed files, unsupported formats, missing fields, and records that cannot be correlated.

Treat all uploads as untrusted input:
- Enforce file size, archive entry count, and decompressed size limits.
- Validate file type and JSON structure.
- Prevent ZIP path traversal and unsafe extraction paths.
- Guard against archive expansion abuse.
- Never execute uploaded content.
- Do not trust filenames or metadata as proof of file contents.
- Clean up temporary files after processing or failure.
- Do not expose server filesystem paths or stack traces to users.

## 8. Integrity Engine Rules

The integrity engine is FlowProof's central domain component.

- Keep correlation and rule evaluation as separate responsibilities.
- Keep rule definitions/configuration separate from evaluator implementation.
- Support predefined rules and user-configurable parameters without requiring users to write code.
- Validate rule configuration before execution.
- Do not execute user-supplied JavaScript, TypeScript, SQL, shell commands, or arbitrary expressions as rules.
- Make checks deterministic and testable.
- Do not invent missing data or assume an absent record proves a specific cause.
- Distinguish a confirmed violation from an inconclusive check.
- Include rule identifiers and references to supporting records in issues.
- Make severity configurable and explainable.
- Retain sufficient dataset and rule-version information to explain or reproduce a run.

Example rule: every successful payment must have exactly one corresponding ledger credit with the same amount and currency. The result should identify whether the credit is missing, duplicated, or mismatched and cite the relevant records.

## 9. Simulation Isolation Rules

- Never modify original uploaded files or baseline records during a simulation.
- Create an isolated working copy or simulation dataset.
- Record scenario name, parameters, and expected behaviour.
- Validate scenario parameters before applying them.
- Make transformations reproducible.
- Clearly distinguish simulated records from original records.
- Run applicable integrity checks against the simulated data.
- Persist simulation output separately from ordinary analysis.
- Ensure one simulation cannot contaminate another or the baseline dataset.

## 10. Database and Data Integrity

- Use PostgreSQL and Prisma.
- Treat Prisma schema and migration history as the managed source of database structure.
- Use migrations for schema changes.
- Do not bypass migrations by making undocumented manual schema changes.
- Use foreign keys, uniqueness constraints, and indexes where appropriate.
- Use database transactions for related writes that must succeed or fail together.
- Scope every project-owned record and query to the authorised project.
- Avoid loading unbounded datasets into memory; use pagination, batching, or streaming where appropriate.
- Keep original uploads, normalised records, analysis results, and simulation results logically separate.
- Do not delete historical results merely because a new dataset is uploaded.
- Do not store card details, payment credentials, external authentication tokens, or unnecessary personal data.

## 11. Authentication, Roles, and Project Isolation

FlowProof supports multiple users. A user may belong to multiple projects and have a different role in each.

| Role | Permissions |
|---|---|
| Project Owner | Full project control, manage members, delete project |
| Admin | Manage project settings, members, and analysis configuration |
| Developer | Upload datasets, run analyses/simulations, investigate issues |
| Viewer | Read-only dashboards, timelines, issues, and reports |

Rules:
- Store password hashes, never plaintext passwords.
- Use secure session or token handling.
- Derive the current user from a verified session/token, not from a client-supplied user ID.
- Check project membership and role on every protected request.
- A client-supplied project ID is a resource identifier, not proof of permission.
- Scope database queries and file access to authorised projects.
- Frontend button visibility is not a security control.
- Record important membership, permission, and investigation changes in audit history.
- Never return password hashes, secrets, or authentication tokens in API responses.

## 12. API Rules

- Use REST APIs with consistent resource naming and response shapes.
- Keep Express route handlers small; delegate to services and engines.
- Validate path parameters, query parameters, and request bodies at runtime.
- Use appropriate HTTP status codes.
- Apply authentication and project authorization to protected routes.
- Return safe, actionable errors; never expose internal stack traces.
- Paginate or filter large result sets.
- Document meaningful API contract changes.
- Do not let frontend components access the database directly.

Suggested route groups:

```text
/api/auth
/api/users
/api/projects
/api/projects/:projectId/members
/api/projects/:projectId/datasets
/api/projects/:projectId/rules
/api/projects/:projectId/analysis
/api/projects/:projectId/simulations
/api/projects/:projectId/transactions
/api/projects/:projectId/issues
/api/projects/:projectId/reports
```

Follow established route conventions if the project already has them.

## 13. Frontend and UI Rules

- Build a professional, developer-oriented interface.
- Prioritise clarity, information hierarchy, accessibility, and usability over decorative effects.
- Use reusable components for repeated patterns.
- Keep API calls in service/client modules instead of scattering fetch logic throughout components.
- Provide loading, success, empty, and error states.
- Give clear feedback for upload validation and rule configuration.
- Use tables for structured transaction and issue data where appropriate.
- Keep severity labels and status terminology consistent.
- Make layouts responsive and controls accessible.
- Display results returned by the backend; do not fabricate analysis results.
- Demo fixtures must be clearly labelled and must not be mixed with real project results.
- Do not independently calculate or override authoritative integrity results in the frontend.

## 14. Testing Requirements

Add tests for meaningful behaviour and regressions.

**Unit tests**
- JSON validation, field mapping, normalisation.
- Transaction correlation.
- Each predefined integrity rule.
- Severity calculation.
- Each simulation scenario.
- Evidence generation.
- Permission checks.

**Integration tests**
- Authentication and protected routes.
- Project membership and role enforcement.
- ZIP upload and processing.
- Database persistence.
- Analysis run creation.
- Simulation isolation.
- Issue updates and notes.
- Report generation and access control.

**End-to-end tests**
1. Register or log in.
2. Create a project.
3. Upload a valid dataset.
4. Select/configure rules.
5. Run integrity analysis.
6. Inspect an issue and its evidence.
7. Run a failure simulation.
8. View a timeline and report.

Include positive, negative, boundary, and failure cases. Test malformed JSON, invalid ZIP files, missing and duplicate records, amount/status mismatches, cross-project access denial, and baseline preservation during simulations.

Do not remove or weaken tests simply to make a build pass.

## 15. Error Handling and Logging

- Use consistent central error handling.
- Return understandable messages to users.
- Log useful diagnostic context without logging secrets or unnecessary sensitive transaction data.
- Include safe identifiers such as request ID, project ID, dataset ID, and run ID when useful.
- Distinguish validation, authorization, missing-resource, and internal errors.
- Do not silently convert failed processing into a successful result.
- Clearly mark incomplete or failed runs.
- Never log passwords, tokens, signing secrets, or database credentials.

## 16. Retention and Privacy

Use a configurable project-level retention policy.

Suggested starting defaults:
- Original ZIP files: temporary retention (for example, seven days) or deletion after successful processing if configured.
- Normalised records: retained according to project retention settings.
- Analysis results, issues, evidence references, simulations, notes, and audit history: retained according to the configured policy.
- Support project export and deletion.

Apply deletion policy to database records, uploaded files, generated files, caches, and backups as applicable. Do not promise immediate permanent deletion from backups unless the implementation guarantees it.

Use synthetic or anonymised records for development and demonstrations.

## 17. Dependency and Environment Rules

Before adding a package:
1. Check whether existing code already provides the capability.
2. Check whether a small native implementation is sufficient.
3. Check compatibility with the current Node.js and TypeScript versions.
4. Review licence, maintenance status, and security advisories.
5. Prefer a focused, maintained dependency.
6. Explain why it is needed.
7. Avoid multiple packages solving the same problem.

Additional rules:
- Do not upgrade all dependencies indiscriminately.
- Keep the package lockfile committed.
- Do not commit `node_modules`, build output, local uploads, reports, `.env` files, or secrets.
- Keep secrets in environment variables.
- Provide `.env.example` with placeholders only.
- Validate required environment variables at startup.
- Never hardcode credentials or print them in logs.

## 18. AI Coding Assistant Workflow

### Before editing
1. Inspect the current repository and its conventions.
2. Read this file and relevant project documentation.
3. Find existing implementations before creating new ones.
4. Identify affected modules, APIs, database models, and tests.
5. Ask for clarification only when a material requirement is genuinely ambiguous.

### While editing
1. Implement only the requested task.
2. Make the smallest coherent set of changes.
3. Reuse existing components and patterns.
4. Keep frontend, backend, and shared types consistent.
5. Add or update validation and tests.
6. Create a Prisma migration when the database schema changes.
7. Do not replace whole files when a focused edit is sufficient.
8. Do not create duplicate or competing implementations.
9. Do not silently change the approved stack or security model.
10. Do not add unrelated dependencies, features, or redesigns.

### After editing
1. Summarise files created and modified.
2. Explain important implementation decisions.
3. Run relevant type checks, tests, and linting where available.
4. Report actual command results.
5. List incomplete work, limitations, and manual setup steps.
6. Never say tests passed if they were not run.
7. Never call a UI-only placeholder a working backend feature.

### Destructive operations
Do not delete, reset, overwrite, or recreate databases, migrations, uploads, reports, or user files without explicit approval. Before any potentially destructive command, explain what it changes and obtain approval.

## 19. Initial-Version Exclusions

Do not implement these unless explicitly requested:
- Live payment gateway integration.
- Live production monitoring.
- Real network fault injection or service shutdown orchestration.
- Mandatory AI or machine learning.
- Mandatory paid APIs or hosted services.
- Microservices or message broker infrastructure.
- Multi-region testing.
- GitHub Actions or other CI/CD integrations.
- Advanced notifications.
- Arbitrary executable user-written rules.

These may be future enhancements, but they must not become prerequisites for the core application.

## 20. Definition of Done

A feature is complete only when:
- It meets the requested behaviour.
- It follows the approved stack and architecture.
- Untrusted inputs are validated on the backend.
- Authentication and project permissions are enforced where applicable.
- Errors are handled clearly.
- Relevant tests are added or updated.
- TypeScript checks pass for the affected application.
- Existing functionality has not been unintentionally broken.
- Documentation is updated when setup, APIs, architecture, or behaviour changes.
- The implementation status and verification results are reported accurately.

---

**Final instruction:** Treat `Rules.md` as the default engineering policy for FlowProof. Follow it consistently. If a requested change conflicts with these rules, do not silently ignore the conflict. Explain the trade-off and ask the project owner before changing the architecture, technology stack, security model, data-integrity guarantees, or dependency policy.
