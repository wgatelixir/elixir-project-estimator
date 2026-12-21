# Elixir Project Estimator

A web version of Elixir Solutions' project estimation workbook (V3: Business
Assessment, Technical Assessment and Data Migration, the Sales / Service /
Marketing / CMS / DealHub implementations, plus ElixirSync and Third Party
integrations), with a shared dashboard so estimations live in one place
instead of scattered spreadsheet copies.

- **Estimator** (`/estimations/[id]`) &mdash; edit standard effort, complexity
  factors, and per-line items for every workstream (drag a line by its handle
  to reorder it), live totals, PM % and integration subscriptions. The Cover
  page assigns each onderdeel to phase 1, 2 or 3; once more than one phase is
  used, the sidebar summary and the Proposal Summary overview group by phase
  with subtotals, and every onderdeel page shows its phase.
- **Client-specific workstreams** &mdash; the Cover page's "Client-specific
  workstreams" block adds workstreams for support, change requests,
  continuous improvement or anything else. Each gets its own tab with line
  items and is billed either one-off or as a **monthly retainer** for N
  months. For a retainer, the line hours are per month, and the workstream's
  hours and price are the monthly figures times the months. It's
  `StandardWorkstream.custom` (`src/lib/customWorkstreams.ts`), so phases,
  links, totals, the Proposal Summary and the export treat it like any other
  workstream. Name, type, billing and removal are edited on the Cover page
  (✎). In these workstreams, lines can also be **Consulting**,
  **Development**, **Support** or **Project management** and carry their
  **own hourly rate**
  (`StandardLineItem.hourlyRate`; empty = the workstream's rate). Prices are
  then summed per line, and the workstream shows the effective (blended)
  rate. A Project management line starts at the PM rate and is left out of
  the PM % base, so planned PM hours never get PM on top.
- **Sales stage** &mdash; the Cover page also sets a **Stage** per workstream
  and integration: *Proposal* (default; counts toward the forecast) or
  *Closed won*. The sidebar splits the grand total by stage
  (`totalsByStage`, incl. PM; subscriptions follow their integration), and
  the export carries `stage` per workstream and per line, plus
  `closedWonPrice` / `proposalPrice` in the totals.
- **Dashboard** (`/`) &mdash; every saved estimation with client, status,
  hours, price, and last edit. "Duplicate" freezes a copy as a snapshot you
  can pull numbers from for a proposal while the original stays editable.

## Stack

Next.js 16 (App Router) + TypeScript + Tailwind, Prisma 7 + PostgreSQL.
No authentication (open-link, by request &mdash; see **Security note** below).

## Differences from the source spreadsheet

The templates follow the **V3** workbook (2026-03-11). Hourly rates and the
PM rate are deliberately lower than the workbook's (150/135 vs. 175/150) -
an app-side decision, not an import error. The workbook has a few real bugs,
fixed here rather than replicated:

1. **Off-by-one complexity lookups** in the CMS and DealHub tabs: each Setup
   line after the first looks up the complexity dropdown of the row *above*
   it. Every line here always uses its own dropdown.
2. **Truncated complexity ranges**: Marketing's session lookups only reach
   Low/Standard, and its setup lookups miss Low, because the VLOOKUP ranges
   weren't moved when rows were inserted. Every workstream here has its
   complete 4-level table.
3. **Marketing TOTAL skips its first two rows** (`=SUM(G6:G30)`, missing the
   Kick-off Session and Workshop 1, 12h): the sheet shows 104h, the real sum
   (and the app) is 116h.
4. **Overview total-price formula bug**: the Third Party Integration price
   multiplies the *ElixirSync* hours by the Third Party rate. Fixed so each
   row multiplies its own hours.
5. **ElixirSync "Testing, Deployment & Go-Live"** optimistic/pessimistic
   subtotals skip two of its four tasks. The app only uses the Realistic
   column, which the sheet sums correctly.
6. **Copy-paste text errors**: the third workshop in Sales, Service and
   Marketing (session prep) is labelled "Workshop 2" twice - renamed to
   "Workshop 3" (its content clearly differs from workshop 2); Data Migration's
   "Data Load in Prod" reused the Test line's description and now describes
   the production load; a few typos ("Campaing", "Orden") are corrected.

The V3 workbook dropped the separate HubSpot Deployment & Go-Live tab (its
trainings and go-live now sit inside each hub implementation tab), so it's
no longer in the template; estimations created before V3 keep it.

Estimations created from the V2 template show a banner in the editor with an
**Update to V3 template** button (`src/lib/upgradeTemplate.ts`). It is opt-in
per estimation and only changes the unsaved editor state: it keeps rates,
included workstreams, complexity choices, hand-edited topics/hours and the
user's own lines, swaps the template lines for V3's, and shows the old and
new total price before applying. Nothing is migrated in bulk, since saved
estimations may already have been sent to a client.

If you need numbers that reconcile with an Excel estimate line-for-line,
they may be off by these amounts for the affected tabs.

## Export (Excel / JSON)

The editor sidebar has **Export ⬇ Excel** and **⬇ JSON** buttons, for importing an
estimation into other software. Both are built from one model
(`src/lib/export/model.ts`), so they always carry the same numbers. They export
what's on screen (including unsaved changes) and only what's in scope: included
workstreams and included lines.

- **Names** (workstream, topic, description) are in the estimation's language.
- **Keys** (`workstreamKey`, `lineId`), **activity values** (`Session`,
  `Session Prep`, `Setup`, `Risk Buffer`, `Integration`, `Project management`)
  and **column/field names** are stable English, so an import mapping keeps
  working across languages.
- **Project management** is one line per workstream, so the lines add up to
  the total incl. PM.
- **Amounts** are in EUR, rounded to cents.
- **Retainers:** `type` is set only for client-specific workstreams, and
  `billing` is `one_off` or `retainer`. On retainer workstreams and lines,
  `hours`/`price` (`finalEffortHours`/`price` per line) are the totals over
  all months, and the per-month figures come alongside. That way every
  sheet still adds up to the grand total, and an importer that ignores the
  retainer fields still gets the right amounts.

### Hand-off to the finance dashboard (Projects tab)

The sidebar also has **Send to Projects (JSON)**. Unlike the general export above,
this file has a fixed schema (`format: "elixir-project-handoff"`, see
`src/lib/export/handoff.ts` for the TypeScript interface) and is meant to be
imported - never re-typed - into the dashboard's Projects tab:

- **Only in phase Forecasted or Closed Won.** The button is disabled otherwise,
  and `GET /api/estimations/:id/handoff` answers `409` (`PHASE_NOT_ELIGIBLE`) -
  the route is where it's enforced, the button only mirrors it.
- **Built from the last saved version**, not from what's on screen, so `version`
  (v1, v2, ... in the version list) always matches the file's content. The button
  is disabled while there are unsaved changes. Restoring an older version creates
  a new, higher number, so `version` only ever goes up.
- **`estimateId`** is the estimation's id and **`workstreams[].id`** is the
  workstream's stable key: the dashboard matches on these, never on names, so
  renaming a workstream here does not create a "new" one there.
- Per workstream: `hours`, `rate`, `pmHours`, `pmRate`, `budget` / `pmBudget` /
  `totalBudget` (EUR), `stage`, `billing` (+ `retainer` figures) and `planning`
  (`start`/`end` = earliest/latest planned date, null while nothing is scheduled;
  `plannedSlots` of `totalSlots`). Project-level `planning`, `rates` and `budget`
  come alongside. Numbers come from the same model as the Excel/JSON export.
- Bump `HANDOFF_SCHEMA_VERSION` on any breaking change, and update the dashboard.

`npm run verify-handoff` checks the file on a fabricated estimation (phase gate,
stable IDs, planning, reconciliation with the editor totals).

**Excel** (`.xlsx`, written by `src/lib/export/xlsx.ts`; no formulas, no merged
cells, no totals rows in the data sheets):

| Sheet | One row per | Columns |
|---|---|---|
| Workstreams | workstream / integration | key, name, phase, stage, type, billing, months, hours per month, price per month, hours, hourly rate, price, PM hours, PM rate, PM price, total price (incl. PM) |
| Lines | line item (+ one PM line per workstream) | workstream key, workstream, phase, stage, line ID, activity, topic, description, duration (h), standard effort (h), complexity, complexity adjustment (h), months, hours per month, price per month, final effort (h), hourly rate, price |
| Summary | field | client, project, owner, status, estimation ID, language, currency, export time, PM % and rate, totals, subscriptions, grand total |

**JSON** (`format: "elixir-estimation-export"`, `schemaVersion: 1`): the same
data as one object, with fields `estimation`, `projectManagement`,
`workstreams[]` (each with its `lines[]`), `subscriptions[]` and `totals`. The
TypeScript interface `EstimationExport` in `src/lib/export/model.ts` is the
schema. Bump `schemaVersion` on any breaking change.

## Local development

Requires Node 20+ and a Postgres database.

```bash
npm install
cp .env.example .env   # if starting fresh; otherwise edit .env directly
# set DATABASE_URL to a local Postgres, e.g.:
# postgresql://user:password@localhost:5432/estimator?schema=public

npm run db:migrate     # creates the Estimation table
npm run dev            # http://localhost:3000
```

`npm run verify-totals` runs the calculation engine against the default
template and prints per-workstream totals &mdash; useful as a quick regression
check after changing `src/lib/calculations.ts` or `src/lib/templates.ts`.

## Deploying to Vercel

1. **Push this repo to GitHub** (already done if you're reading this from
   the repo) and import it into a new Vercel project.
2. **Create a Postgres database** from the Vercel project's **Storage** tab
   &mdash; either "Vercel Postgres" (Neon-backed) or connect an existing Neon
   / Supabase database. Vercel adds a `DATABASE_URL` environment variable
   automatically when you create it there; if you're connecting your own,
   add `DATABASE_URL` yourself under **Settings &rarr; Environment Variables**
   (use the *pooled* connection string, not the direct one, since serverless
   functions open many short-lived connections).
3. **Deploy.** The build script (`npm run build`) runs
   `prisma generate && prisma migrate deploy && next build`, so the
   database schema is created/updated automatically on every deploy as long
   as `DATABASE_URL` is set. No manual migration step needed.
4. Open the deployed URL and share it with the team.

### Redeploying after schema changes

Edit `prisma/schema.prisma`, run `npx prisma migrate dev --name <change>`
locally to generate the migration file, commit it, and push &mdash; the next
Vercel build applies it automatically via `prisma migrate deploy`.

## Security note

Per your request this app has **no authentication** &mdash; anyone with the
URL can view and edit every estimation, including hourly rates and pricing.
That's fine for an internal link shared only with the team, but:

- Don't post the URL anywhere public (a public Slack channel, a doc that
  gets shared externally, etc.).
- If this later needs to be restricted, the cleanest option is Google SSO
  restricted to `@elixir-solutions.nl` (e.g. via
  [NextAuth](https://authjs.dev) with the Google provider and a
  domain check in the `signIn` callback) &mdash; happy to wire that up if
  priorities change.

## Known dev-dependency advisories

`npm audit` reports high-severity advisories in `mysql2` and
`deepmerge-ts`. Both are transitive dependencies of the `prisma` CLI
package (used only for `prisma generate` / `migrate` during development
and build), not of `@prisma/client` which is what actually ships in the
deployed app. They're not part of the runtime bundle.

## Project structure

```
src/
  app/
    page.tsx                    Dashboard
    estimations/[id]/page.tsx   Estimator (server component, loads the record)
    api/estimations/...         REST API (list/create/read/update/delete/duplicate)
  components/
    editor/                     Estimator UI (tabs, panels, summary sidebar)
    ...                         Dashboard UI (search, row actions, new-estimation dialog)
  lib/
    types.ts                    Shared TypeScript types for an estimation's state
    templates.ts                Default line items, extracted from the source .xlsx
    calculations.ts             All total/price math (the "formula engine")
    validation.ts                Zod schemas for the API boundary
    prisma.ts                   Prisma client (pg driver adapter)
prisma/
  schema.prisma                 Estimation model (JSON payload + cached totals)
scripts/
  verify-totals.ts              Regression check against the default template
```
