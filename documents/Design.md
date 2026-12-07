# FlowProof — Design

Visual identity, theme, typography and page layouts

| | |
|---|---|
| **Status** | Foundation draft (MVP) |
| **Related documents** | `PRD.md`, `Architecture.md` |
| **Stack alignment** | Next.js, React, TypeScript, Tailwind CSS, Recharts |

This is a proposed design direction. FlowProof is a developer and QA tool, so the design favours clarity, density and trust over decoration. All values are starting points to refine once real screens exist.

---

## 1. Design Principles

1. **Evidence first.** Every screen should lead the eye to what is wrong, where, and what proves it. Issues, severity and supporting records are always one click apart.
2. **Calm by default, loud only for problems.** The interface is neutral. Colour is reserved for meaning (severity, status, pass/fail), so a red or amber element always signals something.
3. **Dense but readable.** Developers scan tables and timelines. Use compact rows, clear alignment and monospace for identifiers.
4. **Never rely on colour alone.** Every severity and status pairs colour with an icon and a text label.
5. **Self-hosted assets.** Fonts and icons ship with the app. No external CDN or font service is required, in line with the dependency policy.
6. **Consistent patterns.** The same table, badge, empty state and error component is reused across pages.

---

## 2. Brand and Tone

| Attribute | Direction |
|---|---|
| Personality | Precise, trustworthy, investigative, quietly technical |
| Visual feel | Clean developer tooling: think a log viewer crossed with a financial audit report |
| Voice in UI copy | Plain and specific. "Ledger credit missing for TXN1001", not "Something went wrong" |
| Logo concept | A wordmark "FlowProof" with a small mark of a line passing through a checkmark, suggesting a flow that has been verified |

---

## 3. Colour

### 3.1 Brand and neutral palette

| Token | Light theme | Dark theme | Use |
|---|---|---|---|
| `--brand-600` | `#2F5BEA` | `#5B84FF` | Primary buttons, links, active navigation |
| `--brand-700` | `#2347C4` | `#7C9DFF` | Primary hover and pressed |
| `--brand-50` | `#EEF3FF` | `#141C3A` | Selected rows, subtle brand backgrounds |
| `--bg` | `#F7F8FA` | `#0E1117` | App background |
| `--surface` | `#FFFFFF` | `#161B22` | Cards, tables, panels |
| `--surface-raised` | `#FFFFFF` | `#1C2330` | Dropdowns, modals, popovers |
| `--border` | `#E2E5EA` | `#2A3140` | Dividers and card borders |
| `--text` | `#12161C` | `#E8EBF0` | Primary text |
| `--text-muted` | `#5A6472` | `#98A2B3` | Secondary text, labels |
| `--text-faint` | `#8A93A0` | `#6B7585` | Placeholders, disabled |

### 3.2 Severity colours

Severity is the most important colour system in FlowProof.

| Severity | Light foreground / background | Dark foreground / background | Icon |
|---|---|---|---|
| Critical | `#9B1C1C` / `#FDE8E8` | `#FF8A8A` / `#3A1417` | Octagon alert |
| High | `#C2410C` / `#FFEDE0` | `#FFA066` / `#3A1D10` | Triangle alert |
| Medium | `#A16207` / `#FEF3C7` | `#F5C451` / `#35280B` | Circle alert |
| Low | `#1D4ED8` / `#E3ECFF` | `#8FB0FF` / `#16213F` | Info circle |

### 3.3 Status colours

**Issue status**

| Status | Light foreground / background | Dark foreground / background | Icon |
|---|---|---|---|
| Open | `#B42318` / `#FEE4E2` | `#FF9C94` / `#3A1714` | Circle |
| Under Investigation | `#A16207` / `#FEF3C7` | `#F5C451` / `#35280B` | Magnifier |
| Resolved | `#157347` / `#DCF5E7` | `#6FD9A0` / `#0F2A1D` | Check circle |
| Reopened | `#7E3AF2` / `#EEE5FF` | `#B89CFF` / `#251A44` | Rotate arrow |

**Result states** (checks, simulations, timeline events)

| State | Colour | Use |
|---|---|---|
| Pass / Success | `#157347` (light), `#6FD9A0` (dark) | Passed checks, successful events, "detected correctly" |
| Fail / Issue | `#B42318` (light), `#FF9C94` (dark) | Failed checks, flagged events |
| Warning | `#A16207` (light), `#F5C451` (dark) | Delayed events, partial results |
| Neutral / Info | `#5A6472` (light), `#98A2B3` (dark) | Pending, skipped, not applicable |

### 3.4 Chart palette

Used in Recharts dashboards. Categorical series use these in order. All pairs are distinguishable for common colour-vision deficiencies when combined with markers or labels.

`#2F5BEA`, `#0E9F8E`, `#E08A00`, `#8B5CF6`, `#D6457A`, `#64748B`

Severity charts always use the severity colours from 3.2, not the categorical palette.

### 3.5 Contrast

- Body text must meet WCAG 2.1 AA (4.5:1) against its background in both themes.
- Large text and UI component boundaries must meet 3:1.
- Verify every severity and status pair after finalising values.

---

## 4. Theme

- **Light and dark themes** are both supported at launch.
- The default follows the operating system setting (`prefers-color-scheme`). Users can override it in Settings and the choice is stored locally.
- Themes are implemented with CSS variables (section 3 tokens) mapped into Tailwind's configuration, so components never hard-code colours.
- Dark theme is intended for long investigation sessions: lower-glare surfaces, desaturated severity colours.

```ts
// tailwind.config.ts (excerpt)
colors: {
  bg: 'var(--bg)',
  surface: 'var(--surface)',
  border: 'var(--border)',
  text: 'var(--text)',
  muted: 'var(--text-muted)',
  brand: { 50: 'var(--brand-50)', 600: 'var(--brand-600)', 700: 'var(--brand-700)' },
  severity: {
    critical: 'var(--sev-critical)',
    high: 'var(--sev-high)',
    medium: 'var(--sev-medium)',
    low: 'var(--sev-low)',
  },
}
```

---

## 5. Typography

### 5.1 Font families

| Role | Font | Fallback | Source |
|---|---|---|---|
| Interface and body | **Inter** | `system-ui, -apple-system, "Segoe UI", sans-serif` | Open source (SIL OFL), self-hosted via `next/font` |
| Code, IDs, JSON, timestamps | **JetBrains Mono** | `ui-monospace, "SFMono-Regular", Menlo, monospace` | Open source (SIL OFL), self-hosted via `next/font` |

One sans-serif family keeps the product consistent and fast. Monospace is used wherever exactness matters: transaction IDs, event IDs, amounts in evidence tables, timestamps, JSON viewers and rule conditions.

Enable tabular numerals (`font-variant-numeric: tabular-nums`) for amounts, counts and timestamps so digits align in columns.

### 5.2 Type scale

| Token | Size / line height | Weight | Use |
|---|---|---|---|
| `display` | 32px / 40px | 700 | Page titles on empty states and landing |
| `h1` | 24px / 32px | 650 | Page headings |
| `h2` | 20px / 28px | 600 | Section headings |
| `h3` | 16px / 24px | 600 | Card titles, panel headings |
| `body` | 14px / 22px | 400 | Default text |
| `body-strong` | 14px / 22px | 600 | Emphasis, table headers |
| `small` | 13px / 20px | 400 | Secondary text, helper text |
| `caption` | 12px / 16px | 500 | Badges, labels, metadata |
| `mono` | 13px / 20px | 450 | IDs, JSON, timestamps |

Base size is 14px because FlowProof is data-dense. Body text never goes below 13px except badges and captions at 12px.

### 5.3 Rules

- Headings use sentence case ("Detected issues"), not title case.
- Line length for prose is capped at about 72 characters. Tables and timelines are exempt.
- Transaction IDs are always monospace and never truncated without a tooltip and copy action.
- Currency amounts show the symbol and grouping, such as ₹5,000.00, and use tabular numerals.

---

## 6. Spacing, Shape and Elevation

| Token | Value | Notes |
|---|---|---|
| Spacing unit | 4px base; scale 4, 8, 12, 16, 24, 32, 48, 64 | Tailwind default spacing |
| Radius | 6px inputs and buttons; 10px cards and modals; 999px badges | Slightly rounded, not playful |
| Borders | 1px `--border` | Prefer borders to shadows |
| Elevation | Cards: none, border only. Popovers and modals: soft shadow `0 8px 24px rgba(0,0,0,0.12)` (light), `0 8px 24px rgba(0,0,0,0.5)` (dark) | Shadows only for floating layers |
| Layout width | Content max width 1280px; tables may use full width | Left sidebar 248px, collapsible to 64px |
| Breakpoints | 640, 768, 1024, 1280, 1536px | Desktop first; usable at tablet width |

---

## 7. Iconography and Motion

- **Icons:** Lucide (open source, MIT), 16px in tables and 20px in navigation, stroke width 1.75.
- **Motion:** short and functional. 120–180ms ease-out for hover, expand and tab changes. Skeleton loaders for tables and timelines. No decorative animation.
- Respect `prefers-reduced-motion` by disabling transitions beyond simple fades.

---

## 8. Core Components

| Component | Behaviour and style |
|---|---|
| **Button** | Primary (brand fill), Secondary (border), Ghost, Destructive (red). 36px height; 28px compact for tables |
| **Severity badge** | Pill with icon, label and severity colours (section 3.2) |
| **Status badge** | Pill with icon and label, or a dropdown for changing issue status when the user's role allows |
| **Data table** | Sticky header, compact rows (40px), sortable columns, row hover, selectable rows, column filters, pagination, empty and loading states |
| **Stat card** | Large number, label, optional trend; used for totals on the dashboard |
| **Timeline** | Vertical list of events, see section 9.6 |
| **Evidence viewer** | Side panel with JSON of the source record, field highlighting for the violating fields, copy button |
| **Diff view** | Two columns, "Expected" and "Actual", with the differing value highlighted |
| **Upload dropzone** | Dashed border, drag-and-drop, file list with per-file validation result |
| **Rule builder** | Form with service selectors, field selectors, operator dropdown, condition toggle, severity select and threshold input |
| **Toast** | Bottom right, auto-dismiss for success, persistent for errors |
| **Empty state** | Icon, one-line explanation, single primary action |
| **Role-aware controls** | Controls the user's role cannot use are hidden or disabled with a tooltip explaining why |

---

## 9. How the Site Should Look

### 9.1 Global layout

```
┌──────────────────────────────────────────────────────────────────────┐
│ ▸ FlowProof     Project: Acme Checkout ▾          🔍  🌙  (AS) ▾    │  Top bar (56px)
├────────────┬─────────────────────────────────────────────────────────┤
│ Overview   │                                                         │
│ Upload     │                                                         │
│ Analysis   │                  Page content                           │
│ Simulations│                                                         │
│ Transactions                                                         │
│ Issues  (7)│                                                         │
│ Reports    │                                                         │
│ Settings   │                                                         │
└────────────┴─────────────────────────────────────────────────────────┘
   Sidebar
```

- **Top bar:** logo, project switcher, global transaction ID search, theme toggle, user menu.
- **Sidebar:** project-level navigation matching the `projects/[projectId]/` routes. The Issues item shows a count of open issues.
- **Page header:** title, short description and the page's primary action on the right.
- Breadcrumbs appear above the title on deep pages (for example Issues > ISS-0042).

### 9.2 Login and register

A centred card on a plain `--bg` background with the wordmark above it. Fields: email, password (and name on register). One primary button, a link to switch between login and register, and clear inline errors. No marketing content.

### 9.3 Projects dashboard (`/dashboard`)

```
 Your projects                                       [ + New project ]
 ┌──────────────────┐ ┌──────────────────┐ ┌──────────────────┐
 │ Acme Checkout    │ │ Wallet Service   │ │ Refund Pipeline  │
 │ Testing · Owner  │ │ Dev · Developer  │ │ Dev · Viewer     │
 │ 7 open issues    │ │ 0 open issues    │ │ 2 open issues    │
 │ Last run 2h ago  │ │ Last run 3d ago  │ │ Last run 1d ago  │
 └──────────────────┘ └──────────────────┘ └──────────────────┘
```

Cards show project name, environment tag, the user's role, open-issue count and last analysis time. An empty state invites creating the first project.

### 9.4 Project overview (`/projects/[id]`)

- **Top row of stat cards:** transactions analysed, checks performed, checks passed, checks failed, open issues.
- **Left panel:** "Issues by severity" bar chart using severity colours.
- **Right panel:** "Issues by category" bar chart (duplicate, missing, amount mismatch, status, sequence, refund).
- **Bottom:** "Recent runs" table with run ID, mode (Analysis or Simulation), time, result summary and a link to the report.
- A primary "Run analysis" button sits in the page header.

### 9.5 Upload (`/upload`)

A step flow across the top: **Upload > Validate > Map fields > Configure rules > Run**.

1. A large dropzone accepts a ZIP (or JSON files). A file list shows each file's name, size and validation result.
2. Validation errors appear inline per file with the exact field or line, and a plain-language fix. Nothing is ignored silently.
3. The field mapping step is a two-column mapper: "Your field" on the left, "FlowProof field" on the right, with auto-suggested matches and a preview of three normalised records.
4. The rules step offers predefined rules as toggles, with an "Edit" action that opens the rule builder.

### 9.6 Transaction timeline (`/transactions`)

The signature screen. Search by transaction ID at the top, then:

```
 TXN1001                                        ● 1 issue   ₹5,000 · INR
 ─────────────────────────────────────────────────────────────────────
 10:00:00   ● Payment Service    Payment completed: ₹5,000        Success
    │
 10:00:05   ● Order Service      Order confirmed                  Success
    │
 10:00:08   ● Webhook Service    Payment event received           Success
    │
 10:00:09   ▲ Ledger Service     Duplicate credit entry           Issue
    │         └ ISS-0042 · High · Duplicate ledger entry   [Open issue]
 ─────────────────────────────────────────────────────────────────────
 Finding: The payment succeeded, but the ledger holds a duplicate credit.
```

- A vertical line connects events. Each node is coloured by result state and carries an icon.
- Each event row shows time (monospace), service name, description and status badge.
- Flagged events expand to show the linked issue with a severity badge, a one-line explanation and an "Open issue" link.
- Missing expected events appear as a dashed, greyed placeholder ("Expected: Ledger credit, not found").
- Clicking an event opens the evidence viewer in a side panel.
- A service filter and a "show only problems" toggle sit above the timeline.

### 9.7 Issues (`/issues`)

- **List:** data table with Issue ID, transaction ID, services, category, severity, status, detected at. Filters for severity, status, category and run.
- **Detail view** (`/issues/[id]`):
  - Header: issue ID, severity badge, status dropdown.
  - **Expected vs actual** diff view.
  - **Violated rule** card with the rule's condition.
  - **Supporting records** list that opens the evidence viewer.
  - **Mini timeline** for the transaction.
  - **Investigation notes** thread with author and time, plus a note composer.
  - **History** tab showing status changes and re-run verification results.
  - "Re-run analysis" action, with the outcome recorded on the issue.

### 9.8 Simulations (`/simulations`)

- **Scenario picker:** grid of scenario cards (Duplicate Webhook, Missing Event, Delayed Event and so on), each with a short description and a checkbox.
- **Configuration panel:** parameters for the selected scenarios (target service, affected transaction, delay threshold, expected behaviour).
- **Results table:** scenario, affected transaction, expected, observed, and a "Detected" or "Not detected" badge in success or fail colour. A banner reminds users that the original dataset is unchanged.
- A short note states that simulation is data-driven and does not interrupt real services.

### 9.9 Reports (`/reports`)

Table of runs with ID, type, date, totals and issue counts. Each row offers "View" and "Download" (PDF, CSV). A report preview mirrors the PDF layout: project information, summary stat tiles, issue list with severity and evidence, and investigation history.

### 9.10 Settings (`/settings`)

Tabs: **General** (project details, retention policy), **Members** (invite, role dropdown, remove), **Rules** (rule list and builder), **Data** (export, delete uploaded files, delete project), **Audit log** (filterable table). Destructive actions sit in a clearly separated "Danger zone" with red-bordered confirmation dialogs.

---

## 10. Report (PDF) Styling

- White background regardless of app theme.
- Inter and JetBrains Mono, same type scale reduced by 1px.
- Cover block with project name, run ID, timestamp and summary tiles.
- Severity badges keep their icons and labels so reports stay readable in greyscale print.
- Page header with project name; footer with page number and run ID.

---

## 11. Accessibility

| Area | Requirement |
|---|---|
| Contrast | WCAG 2.1 AA in both themes |
| Colour independence | Severity, status and pass/fail always use icon plus text, never colour alone |
| Keyboard | All actions reachable by keyboard, visible focus ring (2px brand outline with 2px offset) |
| Screen readers | Semantic HTML, labelled form controls, ARIA live region for toasts and validation results |
| Tables and timelines | Proper table semantics; timeline as an ordered list with accessible event descriptions |
| Motion | Honour `prefers-reduced-motion` |
| Text scaling | Layout remains usable at 200% zoom |

---

## 12. Responsive Behaviour

- **Desktop (1024px and up):** full sidebar, multi-column dashboards, side-panel evidence viewer.
- **Tablet (768–1023px):** sidebar collapses to icons, stat cards wrap to two columns, evidence viewer opens as a full-height drawer.
- **Mobile (under 768px):** read-oriented support. Sidebar becomes a menu; tables scroll horizontally; the timeline and issue detail pages remain fully usable. Uploading and rule building are possible but optimised for desktop.

---

## 13. Implementation Notes

- Define tokens as CSS variables in `frontend/src/app/globals.css` and map them in `tailwind.config.ts`.
- Load fonts with `next/font` (local files) in `layout.tsx` so no request leaves the server.
- Build base components in `frontend/src/components/ui/` (Button, Badge, Table, Card, Dialog, Toast, Input, Select) before page-specific components.
- Keep severity and status mappings in one shared constants file (`shared/constants/`) so labels, icons and colour keys match across frontend, reports and exports.
- Use mock data for the timeline and issue detail screens early, so the design can be reviewed before the engines are complete.

---

## 14. Open Design Decisions

- Final brand colour and logo, after a quick check against the chosen name and any existing brand.
- Whether the severity scale is Low, Medium, High, Critical (assumed here) or three levels, which depends on the SAD decision.
- Whether the dashboard needs a trend view across runs in the MVP, or only the latest run.
- Light or dark as the default if the OS preference is unavailable (proposed: light).
