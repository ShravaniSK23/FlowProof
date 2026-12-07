# FlowProof — Product Requirements Document (PRD)

Dec 7, 2026 · @SK

## 1. Introduction

This PRD defines what FlowProof, a cross-system transaction integrity platform, must do in its MVP and how users interact with it. It is the foundation for the Software Architecture Document (SAD) that follows.

| Item | Detail |
| --- | --- |
| Product | FlowProof — Cross-System Transaction Integrity Platform |
| Version | Foundation draft, MVP scope |
| Audience | Developers building FlowProof, and reviewers of its scope and design |
| Out of scope here | Database schema, API design and module-level design (covered in the SAD) |
| Confirmed decisions | Multi-user with project roles; predefined plus configurable integrity rules; retained normalised data and analysis history |

## 2. Product Overview

FlowProof analyses transaction data from multiple interconnected services to detect inconsistencies, simulate failure scenarios, trace transaction events and generate evidence-based investigation reports.

### 2.1 Vision

Give developers one platform to check transaction consistency across services, find failures and investigate them with traceable evidence.

### 2.2 Problem statement

A single business transaction, such as an online purchase, often passes through payment, order, inventory, ledger and webhook services. Each service can look healthy while the overall transaction is wrong. A payment can succeed while the order stays pending, a duplicate webhook can create two ledger credits, or a refund can appear in one service and not another.

Today developers face these difficulties:

- Transaction records are spread across services, with no unified history.
- Duplicate, missing or inconsistent records go unnoticed because no service reports an error.
- Investigation means manually comparing logs and records.
- Failure scenarios are hard to reproduce consistently.
- Evidence and resolution history are not kept in one place.

### 2.3 Proposed solution

Users submit JSON transaction datasets from several services as a ZIP file. FlowProof then:

1. Validates and standardises the data.
2. Correlates records that belong to the same transaction.
3. Applies predefined and configured integrity rules.
4. Detects duplicate, missing, delayed and inconsistent events.
5. Lets users apply data-driven failure scenarios to a copy of the baseline data.
6. Shows the full transaction timeline.
7. Generates reports with issues and supporting evidence.
8. Keeps an audit history of investigations and verification results.

The MVP works only on user-provided data. It needs no live payment gateway or external application connection.

## 3. Objectives

FlowProof has seven objectives, and success means a developer can answer the seven questions below after using it.

| # | Objective | Meaning |
| --- | --- | --- |
| O1 | Centralised transaction analysis | One platform for records from multiple services |
| O2 | Automated inconsistency detection | Find duplicate records, missing events, amount mismatches and inconsistent states |
| O3 | Failure testing | Evaluate workflow behaviour under selected failure conditions |
| O4 | Transaction traceability | Chronological view of every event in a transaction |
| O5 | Evidence-based investigation | Explain each issue with original records and the violated rule |
| O6 | Auditability | Keep history of issues, notes, resolutions and verification results |
| O7 | Extensibility | Support more services, formats and integrations later |

### 3.1 Expected outcomes

After using FlowProof a developer can tell:

1. Which transactions contain inconsistencies.
2. Which services are involved in an affected transaction.
3. What exactly went wrong.
4. Which records or events provide evidence.
5. Which integrity rule was violated.
6. Whether the issue has been investigated and resolved.
7. Whether the transaction passes the checks after the fix.

## 4. Target Audience

The primary user is a developer or QA engineer who needs to verify that a transaction was processed consistently across several services.

### 4.1 User types

| User | How they use FlowProof |
| --- | --- |
| Software developers | Analyse transaction behaviour and investigate inconsistencies |
| Backend developers | Verify communication and data consistency between services |
| QA engineers | Test transaction workflows under failure scenarios |
| Software testers | Find unexpected behaviour and verify fixes |
| Technical teams | Keep records of issues and investigation outcomes |

### 4.2 Project roles and permissions

FlowProof is multi-user. Users create projects, invite teammates and assign one of four roles per project.

| Role | Permissions |
| --- | --- |
| Project Owner | Full project control, manage members, delete the project |
| Admin | Manage project settings, members and analysis configuration |
| Developer | Upload datasets, run analysis and simulations, investigate issues |
| Viewer | View dashboards, timelines and reports; no modifications |

Every project, dataset, analysis run, issue and report belongs to a project and its ownership context. One team must never access another team's data without permission (tenant isolation).

## 5. Product Scope

The MVP covers ZIP-based analysis of user-provided data, with no live integrations.

### 5.1 In scope (MVP)

- User registration, authentication, shared projects and role-based access.
- Project creation and management.
- ZIP-based transaction data upload.
- JSON validation and field mapping.
- Transaction correlation.
- Predefined integrity rules with configurable parameters and severity.
- Duplicate and missing-record detection, amount and status checks, event sequence validation.
- Basic data-driven failure scenario simulation.
- Transaction timeline and evidence explorer.
- Issue severity classification and evidence generation.
- Investigation status and notes.
- Analysis and simulation reports (PDF or CSV) and audit history.
- Project-level data export, deletion and retention controls.

### 5.2 Out of scope (future enhancements)

| Enhancement | Purpose |
| --- | --- |
| Live API integrations | Analyse data directly from external applications |
| Database connectors | Read records from external databases |
| Real-time monitoring | Continuously monitor transaction activity |
| GitHub Actions integration | Run integrity checks in CI/CD |
| Advanced fault injection | Simulate real API failures, timeouts and outages |
| Message queue integration | Analyse asynchronous communication and queue failures |
| Advanced analytics | Find patterns across repeated failures |
| Notifications | Alert developers about important issues |
| Advanced rule expressions | Go beyond the configurable rule interface |

## 6. Feature Requirements

FlowProof has four core features. Detailed, numbered requirements are in section 10.

### 6.1 Feature 1 — Transaction Integrity Monitoring

This feature correlates records from payment, order, ledger and webhook services by transaction identifier and checks them against the configured integrity rules. It must generate one issue per violation and assign each a severity.

**Issues to detect**

| Scenario | Expected detection |
| --- | --- |
| Duplicate ledger entry | Same payment credited more than once |
| Missing ledger record | Payment succeeded but no ledger entry exists |
| Amount mismatch | Payment amount differs from ledger amount |
| Status inconsistency | Payment succeeded but order remains pending |
| Missing order | Payment exists but no order record exists |
| Duplicate webhook | Same event recorded more than once |
| Unexpected event sequence | Event conflicts with the transaction's current state |
| Refund inconsistency | Refund in payment records but not in the ledger |

**Each issue displays:** Issue ID, Transaction ID, affected services, category, severity, description, expected behaviour, actual behaviour and supporting records.

### 6.2 Feature 2 — Failure Simulation and Testing

Users pick predefined failure scenarios, optionally configure their parameters, and apply them to a copy of a valid baseline dataset. FlowProof analyses the modified copy and reports whether it detected the failure as expected. The original upload is never changed.

| Scenario | Description |
| --- | --- |
| Duplicate Webhook | Same webhook event received more than once |
| Duplicate Transaction Request | Transaction request submitted repeatedly |
| Missing Event | An expected event is absent |
| Delayed Event | Event occurs later than the configured threshold |
| Amount Mismatch | Services hold different amounts for one transaction |
| Service Failure | A service operation is represented as failed |
| Concurrent Requests | Several requests try to process the same transaction |
| Out-of-Order Events | Events arrive in an unexpected sequence |

**Each simulation shows:** scenario name and configuration, affected transaction, expected behaviour, observed result, whether the violation was detected, related evidence and execution status.

**Scope clarification:** the MVP simulation is data-driven. It creates, for example, a duplicate webhook record in a test copy and checks that the engine finds it. It does not shut down services, interrupt networks or create real API timeouts. Those belong to a future fault-injection layer.

### 6.3 Feature 3 — Transaction Timeline and Evidence Explorer

Users search by transaction ID and see all related events from every service in one chronological timeline. Each event shows its timestamp, service, event type and status. Missing or inconsistent events are highlighted, linked to their detected issue and explained.

Example for TXN1001:

| Time | Service | Event | Status |
| --- | --- | --- | --- |
| 10:00:00 | Payment | Payment completed: ₹5,000 | Success |
| 10:00:05 | Order | Order confirmed | Success |
| 10:00:08 | Webhook | Payment event received | Success |
| 10:00:09 | Ledger | Duplicate credit entry detected | Issue |

Finding: the payment succeeded, but the ledger holds a duplicate credit entry.

### 6.4 Feature 4 — Evidence-Based Reports and Audit History

FlowProof stores detected issues with their evidence and lets users track investigation to resolution. Each analysis or simulation run produces a downloadable report (PDF or CSV).

**Issue statuses**

| Status | Meaning |
| --- | --- |
| Open | Detected but not yet investigated |
| Under Investigation | A developer is examining it |
| Resolved | A developer marked it fixed |
| Reopened | Appeared again after verification or later analysis |

**Report contents:** project information, run ID and timestamp, total transactions analysed, total checks performed, passed and failed checks, issues with severity, supporting records, explanation of each violation, and investigation and resolution history where available.

## 7. User Inputs

The MVP takes one input: a ZIP file of JSON files. File names below are suggestions; FlowProof must ultimately support different service names and a configurable list of datasets.

### 7.1 ZIP contents

| File | Purpose | Requirement |
| --- | --- | --- |
| project\_info.json | Project and system information | Required |
| payments.json | Payment records | Example dataset |
| orders.json | Order records | Example dataset |
| ledger.json | Ledger entries | Example dataset |
| webhooks.json | Webhook events | Optional |
| field\_mapping.json | Maps uploaded fields to standard fields | Conditional |
| integrity\_rules.json | Expected transaction behaviour | Required, or system defaults |
| failure\_scenarios.json | Selected failure scenarios | Optional |

### 7.2 Project information

Project name, description, environment (Development, Testing or Production), transaction workflow (for example Payment → Order → Ledger → Webhook) and currency where relevant.

### 7.3 Transaction record fields

Not every service needs every field. For example, an order event may have no amount. Field mapping lets users keep their original field names.

| Field | Description |
| --- | --- |
| transaction\_id | Identifier linking related records |
| event\_id | Unique event identifier, where applicable |
| service\_name | Originating service |
| event\_type | Type of transaction event |
| status | Current event or transaction status |
| amount | Monetary value, where applicable |
| currency | Transaction currency |
| timestamp | Event occurrence time |

### 7.4 Integrity rules

Users choose predefined rules or configure them through a structured interface, without writing code.

**Predefined rules:** duplicate records, missing records, amount comparison, payment and order status, ledger entries, duplicate webhooks, event ordering, refund consistency.

**Configurable per rule (MVP):** source and target services, fields to compare, comparison operators (equals, not equals, greater than and so on), conditions such as required or unique record, severity level, and optional time thresholds.

Example: rule "Payment-Ledger Amount Verification", condition payment amount = ledger amount, severity High, expected behaviour "every successful payment has a ledger entry with the same amount."

### 7.5 Failure simulation inputs

Optional for normal analysis. For testing mode: failure scenario, target service, affected transaction where applicable, scenario parameters and expected behaviour.

### 7.6 ZIP validation

Before analysis, FlowProof must:

1. Verify ZIP format and file size limits.
2. Reject unsafe archive paths and unsupported file types.
3. Validate JSON syntax.
4. Check required fields.
5. Detect missing or duplicate identifiers.
6. Verify the datasets can be correlated.
7. Show clear validation errors that say what to correct, never silently ignoring records.

## 8. User Workflow

A user moves through six stages from project setup to investigation.

1. **Project creation** — register, log in, create a project, enter project information and workflow, invite members and assign roles.
2. **ZIP upload** — upload transaction datasets and configuration files.
3. **Validation and normalisation** — validate JSON, apply field mapping, standardise records.
4. **Integrity engine** — correlate transactions and evaluate rules, in one of two modes below.
5. **Results and evidence** — issues with severity, evidence and explanations.
6. **Dashboard and investigation** — timelines, reports, notes, status updates, re-runs and audit history.

### 8.1 Operating modes

Both modes share one integrity engine but differ in purpose and output.

|  | Mode A — Integrity Analysis | Mode B — Failure Simulation |
| --- | --- | --- |
| Input | Uploaded transaction data | Baseline dataset plus selected scenarios |
| Purpose | Find inconsistencies that already exist | Check how the workflow behaves under failures and whether FlowProof detects them |
| Data used | The uploaded records | A separate modified copy; baseline unchanged |
| Output | Issues, affected transactions, evidence, reports | Expected vs observed results, detection outcome, stored simulation results |

### 8.2 Verification loop

After a developer fixes a problem, they re-run analysis. FlowProof records whether each prior issue is still present or resolved, and moves it to Reopened if it reappears.

## 9. System Architecture

FlowProof is a standalone web application. The technologies below are proposed choices that can change during implementation; detailed design belongs in the SAD.

### 9.1 Technology stack

| Layer | Proposed technology | Responsibility |
| --- | --- | --- |
| Frontend | Next.js, React, TypeScript | User interface and dashboard |
| Backend | Node.js, Express, TypeScript | API endpoints and application logic |
| Database | PostgreSQL | Projects, records, issues, reports, audit history |
| File processing | ZIP and JSON libraries | Upload and extract user datasets |
| Integrity engine | TypeScript | Correlation and rule evaluation |
| Testing | Jest or Vitest | Unit and integration tests |
| Containerisation | Docker | Consistent development and deployment |

### 9.2 Components, top to bottom

| Layer | Component | Responsibility |
| --- | --- | --- |
| 1 | Frontend (Next.js) | Authentication, projects, uploads, rule configuration, dashboard, timeline, issue investigation, reports |
| 2 | Backend API (Express, REST) | Requests, access control, uploads, project and run management, results storage |
| 3a | Data Processing Module | Extract ZIPs, parse and validate JSON, apply field mappings, normalise records |
| 3b | Failure Simulation Engine | Load baseline data, apply scenarios to a separate copy, run checks, compare actual with expected |
| 4 | Transaction Integrity Engine | Correlation, duplicate and missing-record detection, amount and status checks, sequence validation, severity, evidence |
| 5 | PostgreSQL | Users, memberships, projects, datasets, rules, runs, issues, evidence, notes, simulation results, audit history |

The integrity engine is the most important component and is shared by both operating modes.

### 9.3 Core data relationships

```
User
 └─ Project Membership
     └─ Project
         ├─ Datasets
         ├─ Integrity Rules
         ├─ Analysis Runs → Detected Issues → Evidence
         ├─ Simulation Runs
         ├─ Investigation Notes
         └─ Audit History
```

## 10. Functional Requirements

Requirements use "shall" and are grouped by area. The USER, RULE and DATA groups are confirmed product decisions.

### 10.1 User and project management

| ID | Requirement |
| --- | --- |
| FR-USER-01 | The system shall support multiple registered users. |
| FR-USER-02 | Users shall be able to create and manage projects. |
| FR-USER-03 | Project owners shall be able to invite members. |
| FR-USER-04 | The system shall support role-based project permissions (Owner, Admin, Developer, Viewer). |
| FR-USER-05 | Users shall only access projects for which they have permission. |

### 10.2 Input processing

| ID | Requirement |
| --- | --- |
| FR-IN-01 | The system shall accept ZIP uploads containing JSON datasets from multiple services. |
| FR-IN-02 | The system shall validate ZIP format, size, archive paths, file types and JSON syntax. |
| FR-IN-03 | The system shall check required fields and detect missing or duplicate identifiers. |
| FR-IN-04 | The system shall support field mapping from user fields to standard fields. |
| FR-IN-05 | The system shall normalise records into a standard structure. |
| FR-IN-06 | The system shall show understandable validation errors and shall not silently ignore records. |

### 10.3 Integrity monitoring

| ID | Requirement |
| --- | --- |
| FR-INT-01 | The system shall correlate records belonging to the same transaction. |
| FR-INT-02 | The system shall detect duplicate transaction records and duplicate webhook events. |
| FR-INT-03 | The system shall detect missing records and events, including missing ledger and order records. |
| FR-INT-04 | The system shall detect amount mismatches across services. |
| FR-INT-05 | The system shall detect inconsistent statuses across services. |
| FR-INT-06 | The system shall detect unexpected event sequences and delayed events beyond a configured threshold. |
| FR-INT-07 | The system shall detect refund inconsistencies. |
| FR-INT-08 | The system shall create an issue for every violation with ID, transaction, services, category, severity, description, expected and actual behaviour and supporting records. |
| FR-INT-09 | The system shall produce the same results for the same inputs and rules. |

### 10.4 Integrity rules

| ID | Requirement |
| --- | --- |
| FR-RULE-01 | The system shall provide predefined integrity rules. |
| FR-RULE-02 | Users shall be able to configure rule conditions and severity. |
| FR-RULE-03 | Configurable rules shall support source and target services, compared fields, comparison operators, required or unique conditions and optional time thresholds. |

### 10.5 Failure simulation

| ID | Requirement |
| --- | --- |
| FR-SIM-01 | The system shall provide predefined failure scenarios (section 6.2). |
| FR-SIM-02 | Users shall be able to select one or more scenarios and configure their parameters. |
| FR-SIM-03 | The system shall apply scenarios to a copy and preserve the original dataset. |
| FR-SIM-04 | The system shall compare observed results with expected behaviour and report whether the failure was detected. |
| FR-SIM-05 | The system shall store results of every simulation run. |

### 10.6 Timeline and evidence explorer

| ID | Requirement |
| --- | --- |
| FR-TL-01 | Users shall be able to search a transaction by ID. |
| FR-TL-02 | The system shall merge events from all services into a chronological timeline showing service, event type and status. |
| FR-TL-03 | The system shall highlight missing or inconsistent events and link them to detected issues and supporting records. |
| FR-TL-04 | The system shall explain why an event or transaction was flagged. |

### 10.7 Reports, issues and audit

| ID | Requirement |
| --- | --- |
| FR-RPT-01 | The system shall generate a report for each analysis and simulation run with the contents in section 6.4. |
| FR-RPT-02 | Reports shall be downloadable as PDF or CSV. |
| FR-RPT-03 | Users shall be able to add investigation notes and update issue status (Open, Under Investigation, Resolved, Reopened). |
| FR-RPT-04 | Users shall be able to re-run analysis, and the system shall record whether each issue remains or is resolved. |
| FR-RPT-05 | The system shall keep an audit history of runs, issue changes and investigation updates. |

### 10.8 Data management

| ID | Requirement |
| --- | --- |
| FR-DATA-01 | The system shall store normalised transaction records. |
| FR-DATA-02 | The system shall retain analysis and investigation history. |
| FR-DATA-03 | Users shall be able to export and delete project data according to their permissions. |
| FR-DATA-04 | The system shall apply configurable retention policies to uploaded data. |

## 11. Non-Functional Requirements

| ID | Category | Requirement |
| --- | --- | --- |
| NFR-01 | Performance | Process reasonable-sized datasets without unnecessary delay. Target dataset sizes and times to be set before the SAD (see open questions). |
| NFR-02 | Reliability | Invalid inputs shall not crash the application or corrupt existing records. |
| NFR-03 | Scalability | The architecture shall allow more services, rules and transaction types. |
| NFR-04 | Security | Uploaded files and user data shall be handled securely (section 11.1). |
| NFR-05 | Usability | Developers and testers shall be able to use the interface without writing code. |
| NFR-06 | Maintainability | Features shall be organised as independent modules. |
| NFR-07 | Accuracy | Integrity checks shall be consistent and reproducible for the same inputs and rules. |
| NFR-08 | Auditability | Runs, issues and investigation updates shall be traceable. |
| NFR-09 | Data integrity | Original uploaded data shall be preserved and simulated data kept separate. |
| NFR-10 | Tenant isolation | No user shall access another team's data without permission. |

### 11.1 Security requirements

Because FlowProof accepts user-uploaded ZIP and JSON files, it shall:

- Restrict upload size.
- Validate file extensions and actual file formats.
- Prevent ZIP path traversal.
- Never execute uploaded content.
- Restrict project data by user and role.
- Avoid logging sensitive payment information.
- Protect authentication credentials, and never store passwords in plain text or store card details or authentication tokens from uploads.
- Apply retention and deletion policies across all storage locations, not only the primary database.

The MVP uses synthetic or anonymised data for demonstrations, never real payment credentials or sensitive customer information.

## 12. Data Requirements

FlowProof retains normalised transaction records, not only analysis results, so users can revisit a transaction, inspect its evidence and compare runs.

### 12.1 Core entities

| Entity | Contents |
| --- | --- |
| User | Registered account |
| Project Membership | Links a user to a project with a role |
| Project | Name, description, environment, workflow, currency, retention settings |
| Dataset | Uploaded dataset metadata and normalised transaction records |
| Integrity Rule | Services, compared fields, operator, condition, severity, time threshold |
| Analysis Run | Run ID, timestamp, totals, checks passed and failed |
| Detected Issue | Category, severity, status, description, expected and actual behaviour |
| Evidence | Supporting records linked to an issue |
| Simulation Run | Scenario, configuration, expected and observed result, status |
| Investigation Note | Author, timestamp, text |
| Audit Record | Who changed what, and when |

### 12.2 Retention policy (proposed defaults)

These are product defaults, not legal requirements.

| Data | Policy |
| --- | --- |
| Original uploaded ZIP | Delete after successful processing, or keep for a configurable short period such as 7 days; users can delete it earlier |
| Normalised records | Keep until the owner deletes them or the configured period expires |
| Analysis results and issue history | Keep for the project's lifetime, subject to deletion policy |
| Simulation results and investigation notes | Keep for the project's lifetime |
| Transaction timelines | Keep, or rebuild from retained records |
| Audit records | Keep per the project retention policy |

Project-level export and deletion shall be available according to role.

### 12.3 Data lifecycle

1. **Upload** — user uploads a ZIP; FlowProof validates and processes it.
2. **Store** — normalised records, project metadata and results are saved.
3. **Analyse** — integrity checks run; issues and evidence are saved.
4. **Investigate** — users add notes, update statuses and record resolutions.
5. **Retain or delete** — users delete source files or request project data deletion under the retention rules.

## 13. Acceptance Criteria

### 13.1 Test cases

| Test case | Expected result |
| --- | --- |
| Valid, consistent transaction data | No integrity violation reported |
| Duplicate ledger record | Duplicate entry detected |
| Missing ledger record | Missing record reported |
| Payment and ledger amounts differ | Amount mismatch reported |
| Payment succeeds but order fails | Status inconsistency reported |
| Duplicate webhook | Duplicate event detected |
| Event outside configured delay threshold | Delayed event reported |
| Invalid JSON file | Upload rejected with an understandable error |
| Missing required field | Validation error names the field |
| Analysis re-run after a correction | Previous issue verified and can be marked resolved |
| Failure simulation executed | Original baseline dataset remains unchanged |
| User opens an issue | Supporting records and related timeline are available |
| User without project membership requests project data | Access denied |
| Viewer attempts to modify an issue or upload data | Action refused |
| ZIP with unsafe path (path traversal) | Archive rejected, nothing extracted outside the upload area |

### 13.2 MVP completion criteria

The MVP is functional when:

1. A user can register, create a project and invite members with roles.
2. A user can upload a valid ZIP with multiple service datasets.
3. FlowProof validates and normalises the records.
4. FlowProof correlates related transactions.
5. The integrity engine detects the initial set of inconsistencies using predefined and configured rules.
6. Users can run selected failure simulations.
7. Users can inspect complete transaction timelines.
8. Detected issues include supporting evidence.
9. Users can manage issue statuses and investigation notes.
10. Reports and audit history are accessible.
11. Invalid inputs are handled safely and clearly.
12. Project data can be exported and deleted by authorised users.

## 14. Assumptions, Constraints and Development Phases

### 14.1 Assumptions

- Users have access to transaction records from the services they want to analyse.
- Users can export those records to JSON.
- Related records share common identifiers or enough information to correlate them.
- Users understand the expected behaviour of their transaction workflow.
- The MVP focuses on structured transaction and event data.
- Users provide synthetic or appropriately anonymised data.

### 14.2 Limitations

- The MVP does not connect to external applications.
- Analysis depends on the completeness and correctness of uploaded data.
- Missing events are found only when FlowProof knows they were expected.
- FlowProof identifies inconsistencies and possible explanations; it cannot guarantee a root cause from incomplete records.
- Data-driven simulation does not reproduce real network or infrastructure failures.
- The MVP provides no continuous production monitoring.

### 14.3 Key risks

| Risk | Mitigation |
| --- | --- |
| Uploaded records cannot be correlated (inconsistent IDs) | Strong validation and field mapping, with clear errors |
| Cross-tenant data exposure | Project-scoped access checks on every query; tenant-isolation tests |
| Malicious ZIP or JSON uploads | Size limits, path checks, format validation, no execution of content |
| Scope growth beyond MVP | Fixed MVP scope (section 5) and phased delivery |
| Rules too limited for real workflows | Configurable operators and thresholds now; advanced expressions later |

### 14.4 Development phases

| Phase | Focus | Outcome |
| --- | --- | --- |
| 1 | Project foundation | Repository, frontend, backend, database, authentication, projects, roles |
| 2 | Input processing | ZIP upload, extraction, JSON validation, field mapping, normalisation |
| 3 | Integrity engine | Correlation and core checks (the most important milestone) |
| 4 | Failure simulation | Baseline preservation, scenario configuration, data-driven tests |
| 5 | Timeline and evidence explorer | Transaction search, chronological views, evidence links |
| 6 | Reports and audit history | Issue management, notes, verification, report generation |
| 7 | Testing and finalisation | End-to-end testing, error handling, security review, demo |

## 15. Future Enhancements and Open Questions

### 15.1 Future enhancements

Live API integrations, database connectors, real-time monitoring, GitHub Actions integration, advanced fault injection (real API failures, timeouts and outages), message queue integration, advanced analytics across repeated failures, notifications, and advanced rule expressions. Section 5.2 gives the purpose of each.

### 15.2 Open questions for the SAD

- What maximum ZIP size and record counts should the MVP support (NFR-01)?
- How are users authenticated: email and password only, or also OAuth providers?
- What default severity scale applies (for example Low, Medium, High, Critical) and how are defaults assigned per rule?
- What is the default delay threshold for delayed-event detection?
- What is the default retention period for normalised records and audit records?
- Should invitations be email-based, link-based, or both?
- Should PDF reports include full evidence records, or a summary with CSV for details?
