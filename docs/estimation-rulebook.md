# Estimation rule book

Writing conventions for how line items, deliverables and workstreams in the
Project Estimator should be described. This is a living reference — extend it
as new wording decisions are made, rather than re-deciding the same question
per estimation.

## Where this is visible

This file itself is a repo document, referenced from `CLAUDE.md` — it's
visible to anyone working in the codebase (and to Claude Code as a standing
instruction), but it is **not** shown anywhere inside the deployed web app.
End users making an estimation never see this markdown file. (The
workbook's own "ESTIMATION RULEBOOK" tab — how to use the template — is a
different thing; it is shown in the app as a collapsible card on the Cover
page, `src/components/editor/Rulebook.tsx`.)

The wording decisions recorded here only reach the app when they're also
applied to the actual data: the `comment` field on a `StandardLineItem` in
`src/lib/templates.ts`, rendered next to that item's Topic in
`WorkstreamPanel.tsx` (the editable tab) and `ProposalSummary.tsx` (the
client-facing print view) via the shared `LineItemNote` component. A
decision written here but not also set on the line item's `comment` field
stays invisible in the app.

## Deliverable descriptions: writing rules

- State what happens, what gets produced, and where it lands. No filler
  ("holistisch", "diepgaand", "strategische sessie") — Elixir is RevOps
  Engineers, not generic consultants. Say the concrete thing.
- A topic label (e.g. "Strategy Interview") stays short — it's a column
  value, not a sentence. The deliverable *description* is where the actual
  scope and output get spelled out, for use in proposals and client-facing
  screenshots (Proposal Summary tab).
- Keep it to one sentence where possible. Two only if the steps genuinely
  don't compress.

### Worked example: "Interview" topics (Business Assessment)

The topic label "Interview" (or "Strategy Interview", "Marketing Interview",
etc.) undersells what actually happens: a short interview, followed by
working out the findings, translated into recommendations and input for the
solution design. Decided wording (2026-09-18):

> **Full version** (deliverable description): Kort interview met de
> betrokken vakspecialist(en) om de huidige situatie en doelstellingen op te
> halen, uitgewerkt tot concrete bevindingen en vertaald naar aanbevelingen
> en input voor het solution design.
>
> **Short version** (tight spaces): Interview + uitwerking; input wordt
> vertaald naar aanbevelingen voor het solution design.

This pattern (interview → uitwerking → doorvertaling naar solution
design/aanbevelingen) applies to every "X Interview" topic in Business
Assessment (Strategy, Marketing, Sales, Service, Data/IT), not just one of
them — reuse the same shape, swap only the domain word.

*Superseded 2026-12-22 by the section "Client-facing descriptions for sessions, interviews and setup lines" below; the wording here is history.*

Applied: the short version was set as the `comment` on
`business_assessment-1` through `-5` in `src/lib/templates.ts`, and rendered
in the app next to the Topic column (WorkstreamPanel and Proposal Summary) —
same place the source spreadsheet's own Comment column sat.

Since the V3 workbook (applied 2026-10-09) each interview is two lines: a
2h **Session** and a 1h **Setup** line of the same name for the write-up.
The wording above sits on the Session line only, since it describes the
pair; it replaces V3's Content text for those rows ("C Level decision makers
for that area"). The Setup lines carry no comment, as in V3.

### Content column (V3)

The V3 workbook adds a **Content** column describing each line (e.g.
"Prep Miro & Deck", "Check on imports the client did, clarify issues"). It
is stored in the same `comment` field and shown in the same place, with a
Dutch translation.

**Duration column removed (2026-12-22).** The V3 workbook also has a **Duration**
column (session length in hours) on the Business assessment, Technical assessment,
Data migration, Sales, Service and Marketing tabs (CMS and DealHub have none). It
was copied into the app as `duration` and shown read-only, but it never did
anything: checked in the workbook itself (now in the repo as
`docs/source/20260311_Project_Estimation_Template_V3_David_Elixir_2.xlsx`), **no
formula references it**. A line's Final Effort there is
`=VLOOKUP(complexity, table) + Standard Effort`, with a fixed hours-per-level table
under the lines (-1/0/+1/+2 on Business assessment, -2/0/+2/+4 elsewhere); the app
does the same (`lineItemComplexityHours`). So complexity was never calculated from
duration, in the workbook or in the app, and the field only caused confusion: it
is removed from the line data, the editor, the Excel/JSON export and the
templates. Old saved estimations still carry the value in their stored data;
it is ignored and dropped on the next save. The level comments in the complexity
tables ("1,5 hr session with 2 people ...") are workbook text and describe the
assumption behind the hours, not a calculation; they do not always match a line's
own session length.

### Data Migration descriptions (2026-11-02)

All 16 Data Migration lines got new descriptions (`comment`, EN + NL) that
spell out the concrete steps and outputs (export review, mapping file,
test/full load order, error file), replacing V3's short Content text. They
are longer than the one-sentence rule above; that was the requested copy.
Default assumption in the text: the client extracts, cleans and transforms;
Elixir loads ("Data Transformation & Formatting" says "Only if Elixir owns
this step"). Note that V3's "IF we own this part" on Data Load in Test/Prod
was dropped by this copy. Hours are unchanged.

Saved estimations keep their own copy of each line, so the new texts reach
them through `refreshTemplateComments` (`src/lib/templateComments.ts`) when
an estimation is opened: a line is updated only while it still carries the
exact previous template text. Reword a template text again later by adding
the old text there too. Saved version snapshots are not touched.

### Client-facing descriptions for sessions, interviews and setup lines (2026-12-22)

Every workstream except Data Migration got a new `comment` (EN + NL) on its
sessions, interviews and standalone setup lines, based on two examples from
Wouter (Sales interview, Data/IT interview) and the Topicus SOW (CRM fase 1).
This replaces V3's terse Content text and the "Interview + uitwerking" wording
above, which undersold what the interview is for: understanding the client and
their processes well enough to build a solution design, then building that out
in HubSpot.

Writing rules:

- Pattern: *what happens, with whom, about what* + *what the outcome is used for
  or produces* ("Interview with sales management about the current sales
  process. The input is used for the solution design of the sales process."). A
  "Result: ..." sentence where there is a concrete deliverable, as in the Topicus
  SOW.
- Client-facing: no "Miro & Deck", "write-up" or "Setup" jargon.
- **The text sits on the session/interview, not on its linked Preparation /
  Wrap-up / Setup lines.** The Proposal Summary already merges those into the
  parent's row and shows every distinct comment of the group, so a second and
  third text would put three sentences under one activity. Linked lines therefore
  have no comment (their hours are included in the parent; see "all-inclusive"
  below). Unlinked lines (Marketing "Key User/Admin Training" preparation,
  DealHub's build lines, the standalone setup lines) keep their own text.
- The Sales and Service process, permission and dashboard workshops also say that
  the properties, views, lists and workflows are walked through, so the Setup
  lines can build them afterwards. Marketing's workshops don't: its setup lines
  are not per object.
- Data Migration keeps its longer 2026-11-02 texts, including the preparation
  line's own text.

Not confirmed with the team: the CMS and DealHub texts (V3 had no Content there;
they are derived from the line names alone), Service Workshop 3 (V3 says
"account and activity management", copied from Sales), the Marketing "Technical
Setup & Asset Training" and training-preparation lines, and the train-the-trainer
wording in the Key User Training. Check and reword there first.

Saved estimations get the new texts through `refreshTemplateComments`
(`src/lib/templateComments.ts`), which now also handles lines that had no text
before and lines that end up with none: a line is only changed while it still has
exactly the previous template text (or none, where the old template had none), so
hand-edited texts stay. Saved version snapshots are not touched.

### Session Prep vs. Setup

Preparation lines use the activity **Session Prep** (light-blue row), not
Setup, so they stay visibly separate from the actual sessions and from the
HubSpot setup work. V3 labels five preparation lines as "Setup" even though
their Content says "Prep…"; those are reclassified as Session Prep here:
Technical Assessment "Best-practice integration flow" and "Adapted
integration flow", Data Migration "Best Practices & Customer Input", and
Marketing "Key User Training" / "Admin User Training". Hours are unchanged
(both use the setup complexity table).

Each Session Prep line is **linked** (`linkedTo`) to the Session it prepares,
matched on topic. Switching a session off or on switches its linked prep
lines with it, and a prep line can still be switched on its own afterwards.
Marketing "Key User Training" / "Admin User Training" prep stay unlinked,
because V3's Marketing tab has no matching training sessions.

Business Assessment's interview/Fit Gap **Setup** lines (the write-up of each
session) and Technical Assessment's "Understanding situation & processes"
and "Data mapping I" Setup lines are linked to their same-named session too.
A session's link also carries its **complexity**: changing the session's
complexity sets its linked lines to the same level (each line can still be
changed on its own afterwards). DealHub's same-named Setup lines are not
linked: there "Playbook Setup" etc. is the build work itself, not
preparation.

The link carries the **range** (2026-11-23) the same way: setting a
Session's Low range/High range bound sets its linked lines to the same
bound, as long as their own complexity table has that level - each line
can still be changed on its own afterwards. Reasoning: a Session Prep or
write-up answers the same "what if this ran light vs. heavy" question as
its Session, not a separate one.

### Sessions overview page (Proposal Summary, 2026-11-24)

The client-facing Proposal Summary (and therefore the PDF export) has a
"Sessions overview" page, right after the grand total - one row per
workstream, each split into two blocks: **Session** and **Setup**
(`workstreamSessionSetupSplit` in `src/lib/calculations.ts`). Project
Management lines are left out (they have their own PM row on the Overview).
Update 2026-12-17: Risk Buffer, Consulting, Development, Support and legacy
Desk work lines used to be left out too, which made the page not add up to
the Overview (an 8h Fit Gap line entered as Consulting went missing); they
now go in a third **Other** block, shown only when something uses it.

General rule, every workstream: Session always includes Session Prep -
a prep/write-up line answers the same question as its session, not a
separate one - while Setup stays its own block (the workstream's own
build/config work).

Named exception: **Technical Assessment**'s Setup is folded into Session
too, so its Setup block shows as "—". None of Technical Assessment's
"Setup"-activity lines are independent build work - they're either a
session's own write-up (`technical_assessment-7/10`, kept as Setup rather
than reclassified to Session Prep, see above) or the closing Functional
Requirements Document (`technical_assessment-11`, not linked to any
session) - so there's nothing in that workstream that reads as separate
configuration work the way Setup does for Sales/Marketing/Service
Implementation (building out Companies, Contacts, Deals, Dashboards,
etc.). No other workstream is named as an exception; a workstream with
nothing in either block (fully custom Consulting/Development/Support
pricing) is left off the page rather than shown as a row of dashes.

### Activity type merge: Preparation / Wrap-up (2026-12-15)

The four booking-specific prep/wrap-up activity types are merged into two
generic ones: **"Session Prep"** and **"Interview Setup"** (the write-up
before a Session/Interview) both become **"Preparation"**; **"Recap"** and
**"Interview Recap"** (the write-up after) both become **"Wrap-up"**. "Session"
and "Interview" themselves are unchanged - only the prep/wrap-up pair no
longer needs separate wording per booking type. Earlier sections of this
document (the "Session Prep vs. Setup" and "Sessions overview page" sections
above, and the worked "Interview" example) still say "Session Prep",
"Recap", "Interview Setup" or "Interview Recap" where they describe
decisions made under those names - that history isn't rewritten, only the
app's own field/type/UI names going forward.

Saved estimations with the old literals are rewritten on load (never
written back) by `normalizeEstimationState` in `EstimationEditor.tsx` via
`migrateActivityTypes` (`src/lib/migrateActivityTypes.ts`); the Zod
`activity` enum (`src/lib/validation.ts`) still accepts the old literals too,
as a safety net for a stale pre-deploy browser tab, but the app never
produces them after this change.

This merge also fixed a latent inconsistency in `workstreamSessionSetupSplit`
(the Sessions overview page's split): "Interview Setup" was being bucketed
with generic "Setup" (the workstream's own build/config work) while its
mirror "Session Prep" was bucketed with "Session" - even though both are
structurally the same thing, a prep/write-up line for their own booking (see
Business Assessment's `Interview Setup`/`Interview Recap` lines, 1h/2h each,
linked to their interview). The general rule stated above ("Session always
includes Session Prep - a prep/write-up line answers the same question as
its session") already covered this case in spirit; now that both are the
same literal, `workstreamSessionSetupSplit` buckets all "Preparation" lines
with Session uniformly. For an already-saved Business Assessment estimation
using the old "Interview Setup" lines, this moves those hours from the
Setup column to the Session column on the Sessions overview page - a real,
intentional change to that one client-facing report, not a cosmetic rename.
The same "Interview Setup" was missing from two other places that already
treated "Session Prep" correctly (the Occurrences field's visibility, and
auto-linking a newly added prep/wrap-up line to its same-named session) -
both are fixed the same way, by the merge.

### Proposal Summary: all-inclusive session/interview rows (2026-12-16)

The client-facing Proposal Summary (and PDF export) no longer lists a
Session/Interview's own linked Preparation/Wrap-up/Setup as separate rows
with their own activity badge. They're folded into the parent's own row:
one combined Std/Final total, one activity pill (the parent's own -
"Session" or "Interview"), one complexity pill (the parent's own level -
a linked line's complexity isn't shown separately even if it's been
individually overridden since the link was set). The deliverable
description under the topic still shows every distinct Comment text in the
group (the parent's, then each linked line's, skipping an exact duplicate -
a V3-template artifact where a session and its own write-up sometimes carry
identical Content text), so what's actually included stays visible - this
is about not itemizing the session/interview's own internal prep/wrap-up
mechanics as if they were separate deliverables, not about hiding what they
cover. Grouping itself (`groupLinkedLines`, `src/lib/lineLinks.ts`) is the
exact same grouping WorkstreamPanel's own tabs use - a client reads the same
"one deliverable" the editor already treats it as. A standalone line with
nothing linked to it (e.g. Sales Implementation's own Setup/build-out lines)
is unaffected - it already rendered as one row.

The per-table activity legend (bottom of each workstream's table) only lists
bands actually present among the rows shown - since Preparation/Wrap-up
essentially never appear as their own pill anymore, they're normally absent
from the legend too, rather than listed with nothing on the page using that
color.

### Proposal Summary: Planning overview page (2026-12-16)

A "Planning overview" page (right after Sessions overview, before the
per-workstream pages) shows a static, month-by-month calendar - when
Planning is enabled for the estimation and at least one Session/Interview
(or other standalone line) has an actual date; omitted otherwise, same
"leave it out rather than show nothing" convention as Sessions overview.
One small grid per calendar month from the earliest to the latest scheduled
date, each scheduled line shown on its own day, colored by workstream.
Shipped first as a static timeline (one bar per workstream, spanning its
earliest to latest date) - the client asked specifically to see which
session happens on which day instead, which a timeline bar can't show at
that resolution, so it was replaced with this calendar the same day.

A linked Preparation/Wrap-up/Setup occurrence never shows on its own here -
same reasoning as the all-inclusive session/interview rows below: a client
reads "Strategy Interview on 11 January," not a separate calendar entry for
its own prep or write-up, even when that prep/write-up has its own
(possibly different) scheduled date.

Positioned/sized as ordinary flow content rather than the editor's own
PlanningCalendar's interactive, one-month-at-a-time widget, so every
scheduled month prints - a project spanning several months gets several
grids, flowing across as many printed pages as that takes.

### Team, roles and persons per activity (2026-12-17)

Who does an activity is recorded for project planning only - it never changes
hours, price or any total.

- **Team page** (`/team`, header link "Team"): one global list of **roles**
  (e.g. Project manager, Technical consultant) and **people** (each with an
  optional usual role). Tables `TeamRole` / `TeamMember` (migration
  `20261217104602_add_team`). Roles and people are **archived, never deleted**:
  estimations store only ids, so an archived entry keeps showing its name on
  old estimations and just drops out of the pickers. Nothing is seeded; the
  page offers suggested roles as one-click chips.
- **Several people per activity**: a line can need more than one Elixir person
  (its "people" count), so who does it is a **list**, one row (role + person)
  per Elixir person - not a single pick. A hint shows "x of n people assigned"
  against the line's people count.
- **Per line** (editor, next to Occurrences): the default list for every
  occurrence (`assignees` on the line).
- **Per occurrence** (Planning tab, on each card): the list for that one
  occurrence (`occurrenceAssignees`), overriding the line default - same
  mechanism as the per-occurrence topic. An empty list on an occurrence means
  "nobody", on purpose. Not blocked by the "locked once the contract is sent"
  rule: people are usually picked after signing. Removing/restoring an
  occurrence moves these along with the others.
- Picking a person fills in their usual role when the row has no role yet.
- The assignees show on the calendar chips (names, else roles).
- **Preparation / Wrap-up choose from the session's people**: a linked
  Preparation/Wrap-up line does not inherit its Session's people
  automatically (the person preparing is often only one of them), but offers
  them as one-click chips ("From the session: Anna, Bob") - click to put that
  person on the prep/wrap-up, click again to take them off. Anyone else can
  still be added with the row selects. The chips follow the Session's
  occurrence the prep is linked to.
- Estimations saved with the first version (one role + one person per line,
  `assignedRoleId`/`assignedPersonId`/`occurrenceRoleIds`/`occurrencePersonIds`)
  are rewritten into the lists on load by `migrateAssignees`
  (`src/lib/migrateAssignees.ts`); the Zod schema still accepts the old fields.

### Planning: a month (and year) without a date (2026-12-22)

An occurrence on the Planning tab can be planned in a **month + year** before it
has an exact date ("it happens in January 2027"). Stored per occurrence as
`plannedMonths` ("YYYY-MM", same indexing as `plannedDates`; types.ts,
validation.ts, `setOccurrenceMonth` in `src/lib/planning.ts`). Planning aid only:
never changes hours or price.

- **Counts as scheduled** (2026-12-22, on request): as soon as a month is chosen the
  occurrence moves from the Unscheduled list to the Scheduled list (grouped under
  that month, after the dated ones) and shows in the calendar strip. Only an
  occurrence with neither date nor month stays Unscheduled. On a month-only card
  the unschedule button clears the month; on a dated one it clears the date (and
  so falls back to the month).
- **Where**: an undated card has a month + year picker (two selects, not
  `<input type="month">`: Safari and desktop Firefox have none). While a month is
  set, the card's start/end date fields are limited to that month (end only from
  its start), so the native picker opens on that month instead of today.
- **Calendar**: an undated occurrence shows in a dashed strip *below* the grid of
  its month, and can be dragged onto a day - that gives it the date
  (`scheduleOccurrenceOn`, which also drops a stale end date).
- **Precedence**: a date always wins; setting one clears the planned month.
  Clearing a date (unschedule, or the "x" on a calendar chip) leaves the
  occurrence planned in the month the date was in, so it goes back to the strip
  of that month rather than to "no idea when".
- **Elsewhere**: Staffing counts the hours of a month-only occurrence in that
  month (no day, so no overbooking check); the Claude data block lists it as
  "<maand jaar> (exacte datum nog niet bepaald)" and counts only occurrences with
  neither date nor month as "nog niet ingepland"; the Proposal Summary's Planning
  overview shows it under that month's grid ("Gepland in deze maand (exacte datum
  volgt)"), and the page now also appears when only months are planned. The Gantt
  chart does not draw month-only occurrences (no span to draw).
- The year list is relative to today (current year up to +4; an already saved
  earlier year stays selectable), so from 2027 on it no longer offers 2026. With
  no year picked yet, a month that has already passed this year defaults to next
  year.
- Removing and restoring an occurrence moves its month along like the other
  per-occurrence arrays.
- Dragging a dated chip on the calendar already shifted start and end together,
  and the card's start/end fields are controlled inputs that follow the data
  (checked in the browser: both fields show the new dates right after a drag).

### Project team and default roles per activity (2026-12-22)

Who plays which role is chosen once per estimation, and the activities pick it up.

- **Project team card** (Cover and Rates tabs, under the rates; `ProjectTeamCard.tsx`):
  one row per (non-archived) Team role, with a select for the person who plays it on
  this project (`EstimationState.roleCast`, TeamRole id -> TeamMember id). Anyone can
  play any role; people whose usual role it is are listed first.
- **Default role per activity** (`src/lib/defaultRoles.ts`, `DEFAULT_ROLE_RULES`): a rule
  per session/interview names the role *type* (consultant, technical consultant,
  project manager) and is applied to the line and its linked Preparation/Wrap-up/Setup
  lines. Role types are matched to Team roles **by name** (Consultant or Solution
  consultant; Technical consultant; Project manager; Account manager) - rename a role
  and its rules stop applying. The Team page suggests these names.
- **Rules so far** (Assessment & Scoping and Sales Implementation only; the other
  workstreams follow): interviews (strategy, marketing, sales, service) -> consultant;
  Data/IT interview -> technical consultant; Fit Gap Analysis & Solution Design ->
  consultant + technical consultant; Sales kick-off -> only its preparation, project
  manager; lead management, deal management, account & activity, permissions &
  dashboards workshops -> technical consultant; sales validation sessions ->
  consultant + technical consultant; key user training -> consultant; final check-in ->
  technical consultant; every standalone Setup line in Sales Implementation ->
  technical consultant. Not set (on purpose, nothing was said): Admin user training,
  the Sales kick-off workshop itself. For interviews the rule also covers the
  interview itself, not only its preparation and wrap-up: a proposal, change it in the
  rules if it should not.
- **How it is applied**: `applyDefaultRoles` writes the people into each line's own
  `assignees` (role always, person once the project team names one) when an estimation
  is opened and whenever the project team changes. It only touches a line that was
  never assigned by hand (`assignees` missing) or still carries the defaults
  (`assigneesAuto`); editing a line's people by hand clears that flag for good, and
  per-occurrence overrides are never touched. Nothing happens for a role that does not
  exist on the Team page yet.
- Two people on a line with People = 1 (Solution design, sales validation) are flagged
  on the Staffing tab as "more people named than the People field": the hours of the
  second person are not in the estimation's budget. Raising People to 2 would change
  hours and price, so that is left to a decision, not done by the defaults.
- **Project manager**: the picker on the Rates card still wins; when it is empty, the
  person who plays "Project manager" in the project team is named (Claude data block,
  Staffing tab).
- **Unscheduling** (Planning): the unschedule button and the calendar chip's "x" now
  clear the date and the month.

**All workstreams (2026-12-22).** The rules now cover every template workstream, not only
Assessment & Scoping and Sales Implementation. Assessment & Scoping and Sales are as stated
above; the rest are **proposals** (nothing was said about them), to be corrected in
`DEFAULT_ROLE_RULES`:

- Technical Assessment: everything technical consultant.
- Data Migration: everything technical consultant (its Risk Buffer lines are left without).
- Service and Marketing Implementation: same pattern as Sales - kick-off preparation by the
  project manager; workshops technical consultant; validation sessions consultant + technical
  consultant; key user training consultant; the final check-in technical consultant (Marketing: the
  "Overall & Campaign Check-in Session"); Admin user training not set.
- CMS Implementation: training consultant, all other lines technical consultant; kick-off not set.
- DealHub Implementation: everything technical consultant; kick-off not set.
- Every standalone Setup line in every template workstream: technical consultant.

The same two lines with People = 1 but two people named (validation sessions in Service and
Marketing) are flagged on the Staffing tab, as for Sales.

**Year picker (2026-12-22).** The year select on an unscheduled occurrence is available from
the start and shows the current year, so a month and a year can be chosen in either order;
the year used to be greyed out until a month was picked. Choosing a month without touching the
year uses the year shown.

### Project manager named on the estimation (2026-12-22)

Project management is charged as a percentage of the hours, not as a line, so
it had no place to carry a name: the Team/Staffing/Claude data showed roles and
people per activity but never the project manager. `EstimationState.projectManagers`
(a list of role + person from the Team page, same `Assignee` shape as on an
activity; a list so a hand-over can name two) is set in the **Rates card** (on
the Cover and Rates tabs, next to the PM rate and share). Planning aid only:
never changes hours or price.

- **Claude data block**: the Totaaloverzicht PM line ends with
  "projectmanager: Name (Role)", and "Planning en team" opens with
  "Projectmanager voor het hele project: ...", so a proposal can name them. A
  person without a role picked falls back to their usual role from the Team page.
- **Staffing tab**: the PM note names the project manager next to the PM hours.
  Those hours stay **out of** the role/person tables on purpose: they have no
  dates or occurrences, and putting them in would break "assigned + not assigned
  = the lines' hours". To have PM hours staffed per month, add an explicit
  Project Management line and assign it as usual.
- Not shown in the client-facing Proposal Summary/PDF (it has no team section).

### Planning: other proposals on the calendar (2026-12-22)

To avoid planning the same day twice across proposals, the Planning tab's calendar can
overlay what the **other estimations in this environment** already have planned
(`src/lib/otherPlanning.ts`, API `GET /api/planning/others?exclude=<id>`). Read-only; planning
aid only, nothing changes hours or price.

- **What is shown**: every dated occurrence (start-end ranges on every day) and every month-only
  occurrence of every other estimation with Planning switched on, except opportunities in
  **Closed lost**. A grey dashed block per occurrence: client, activity, topic and the people;
  a dot in the opportunity-phase colour, and a click opens that proposal in a new tab. Max. 3
  per day, then "+N more" (hover for the list). Month-only ones sit in a strip under the grid.
  The activity filter above the calendar applies to them too; a checkbox turns the overlay off.
  A "Show:" select limits the blocks of other proposals to one **role** or one **named person**
  (2026-12-22); a row without a role counts under the person's usual role. It only changes what
  is drawn - the double-booking and hours warnings always use the full list.
- **Double bookings**: a person named on an occurrence of this proposal **and** of another one on
  the same day gets an amber warning on both blocks plus a list above the calendar. Only named
  *people* count, not roles ("Technical consultant" is too coarse). Check the project team
  (Cover/Rates) is filled in, otherwise a line only carries a role and no conflict can be seen.
- **Hours per day** (added the same day): a named person with more than 8 hours
  (`HOURS_PER_DAY`) on one day across this proposal and the others together gets a second
  warning ("12 h planned on 15 Dec: this proposal 6 h + Client B 6 h"). Hours = the person's slot
  of the occurrence (standard effort + complexity, x months on retainers), the same as the Staffing
  tab; a range's hours are spread evenly over its weekdays (a one-day session sits on its day;
  a range without weekdays, e.g. a Saturday, uses all its days). `workDays` in `src/lib/planning.ts`
  does the spreading for both this check and the Staffing tab, so the two always agree. The
  list above the calendar also holds overbooking within this proposal alone. 8 h is a rule of thumb:
  Team has no availability field.
- **In the calendar** (2026-12-22): a day on which someone has more than 8 hours gets an amber
  tint and a "⚠ Name 12h" line in the cell (hover: where the hours come from); a double booking
  puts an amber ring on both blocks. The lists above the calendar repeat the same, with dates.
- **Limits, on purpose left as is**: it is tentative information (an early-phase proposal may
  never happen - hence the phase dot); it shows what is *saved* in the other estimations, loaded
  when the tab opens ("Refresh" loads again); no real availability (part-timers, leave): Team has no
  availability field, see the Staffing section; estimations with Planning off are invisible.
- The server runs the same soft migrations as the editor (`migrateAssignees`,
  `migrateActivityTypes`, `applyDefaultRoles`) on every other estimation, so one that was never
  re-saved reads the same here as in its own editor. The whole list is built per request from the
  stored JSON; fine at this size, cache or index it if the number of estimations grows a lot.

### Dashboard calendar: planning of all proposals (2026-12-22)

The dashboard has a third view next to Board and List: **Calendar** (`PortfolioCalendar.tsx`).
It draws the planning of every estimation in one month grid, from the same data as the Planning
tab's overlay (`GET /api/planning/others` without `exclude`; Planning switched on, not Closed
lost). One colour per proposal (from its id), a dot for the opportunity phase, a click opens the
proposal. Month-only occurrences sit in a strip under the grid; a legend lists the proposals
active in the month. It follows the dashboard search box and has the same "Show: everyone /
role / name" filter, which only changes what is drawn.

Overlap: where one named person is planned in two or more different proposals on a day
(`findPortfolioConflicts`) the blocks get an amber ring and the day is listed above the grid;
days with more than 8 hours for one person (same rule and `workDays` spreading as the Staffing
tab) are tinted amber with "Name 12h" in the cell. The dashboard is English-only, so this view
is too (topics are shown in English). Same limits as the Planning overlay: tentative data, only
what is saved, only named people, no real availability.

### Blocks over 8 hours are split; planning from the dashboard; occupancy (2026-12-22)

**Hours on the blocks.** Every calendar block (Planning tab and dashboard, own and other proposals)
shows the hours **per person** of that occurrence as a bold number at the bottom right of the block
(changed 2026-12-22 from "6h" inside the label) - "6", or "2×6" when the line needs two people; the
part ("1/2") stays next to the activity name. Hours =
standard effort + complexity (`occurrenceSlotHours`, the Staffing tab's slot).

**Tooltip on the number** (2026-12-22): hovering a block, or the number itself, explains it in words
(`hoursExplanation`, `PlanningCalendar.tsx`; EN/NL on the Planning tab, English on the dashboard): "2×8 = 2 people
× 8 h each = 16 h in total for this block", for a split block also "this activity is 12 h per person, split into
blocks of at most 8 h: part 1 of 2", and that hours per person = standard effort + complexity.

**Splitting.** A dated occurrence needing more than 8 hours (`HOURS_PER_DAY`) per person is split into
parts of at most 8 hours (12 h = 8 h + 4 h, shown "8h · 1/2" and "4h · 2/2"): part 1 sits on the
occurrence's own date, every next part on the next working day (`occurrenceParts` in
`src/lib/planning.ts`). A continuation part can be dragged to another date on its own
(`occurrencePartDates` on the line, per occurrence: the dates of parts 2, 3...; empty = they simply
follow); dragging part 1 moves the whole block, moved parts included. Setting the start date by hand
lets the parts follow it again. Rules decided here, not confirmed with the team:

- **A start-end range is a window, one block per working day** (changed 2026-12-22; before, a range was drawn as one
  continuous bar on every day including Saturday and Sunday, with the whole block's hours on each day, and could not
  be taken apart): an occurrence with an end date has its hours spread evenly over the working days in that window -
  never a weekend or public holiday - as one block per day (40 h over Fri 8 - Wed 20 Jan = 9 blocks of 4.4 h, the last
  one takes the rounding), shown "1/9" ... "9/9". Each block after the first can be dragged to another day on its own
  (`occurrencePartDates`, also after the window; the other blocks stay where they are - unlike a split block without end date,
  where later blocks follow the moved one); dragging the first block moves the whole window with its blocks. A range
  still follows the end date: change it to get more or fewer blocks. The Staffing hours, overbooking checks and
  occupancy all use these blocks, so they agree with the calendar.
- **Retainer workstreams are never split** (their hours are a monthly figure, not a day's work).
- The split follows the *hours per person*; a second person is not a second day.
- The calendars, the overbooking checks, the occupancy, the Gantt chart, the client-facing Planning
  overview and the Claude data block all use the parts (updated 2026-12-22). The Gantt bar of an
  occurrence runs from its first to its last day (`occurrenceFootprint` in `src/lib/planning.ts`; a part
  dragged away leaves a gap, but the bar stays one block). The Planning overview shows the topic on
  each day of the parts. The Claude data block lists the separate days
  ("15 Dec 2026 + 16 Dec 2026"), or "t/m" when they are one working day after the other. Hours are not shown there.
- Hours and prices never change; the Staffing tab's monthly figures still use the start date.

**Planning from the dashboard.** Chips on the dashboard calendar can be dragged to another day
(`PATCH /api/planning/occurrence`, `src/lib/planningOps.ts`): a block, a continuation part, or - under
"Plan from" (pick a proposal) - an occurrence that has no date or month yet. The server applies the same
functions as the Planning tab (`shiftOccurrence`, `scheduleOccurrenceOn`, `setOccurrencePartDate`) to
that estimation's stored data, leaves a version snapshot like every save, and changes dates only. Works
for estimations with Planning switched on, and also for ones past "Contract sent" (dates may always
move; only the number of occurrences is locked). Speed (2026-12-22): a drop shows at once - the chip is moved
in the list on the page itself (`applyOptimistic`, `src/lib/optimisticPlanning.ts`, an approximation) and the
change is saved in the background, one at a time per browser (each save reads and rewrites the same
estimation). The save answers with that estimation's occurrences as they now are, which replace the
approximation once the last queued save is done; before, every drop waited for the save plus a reload of
the whole list (and the team). If a save fails, the page says so and loads the real state again.
Caveat: an estimation someone has open in the editor
keeps its own copy until it is reloaded, and that person's next save would overwrite the change - there
is no conflict detection.

**Occupancy (bezettingsgraad).** Per named person, hours planned per **day, week or month** as a share
of capacity (`src/lib/occupancy.ts`, `OccupancyPanel.tsx`): 8 h per weekday, 40 h per week, a month =
its weekdays x 8. It sits under the dashboard calendar (all proposals) and on the Staffing tab (this
proposal plus the others, tooltip = which proposal the hours come from). A "Show" switch picks
**%** (default) or **Hours** - one or the other, not both at once (decided 2026-12-22); the Total
column follows the switch (share of the whole shown period's capacity, or its hours; the tooltip has
both). A weekend day has no capacity, so it shows hours in either mode. Colours: sky < 50%, green
50-90%, amber 90-100%, red > 100% (or any hours in a weekend day). Day view = the month, week view =
the weeks touching it, month view = six months from it. On the dashboard the occupancy panel and the
calendar share one month (2026-12-22): the arrows of either move both, and the occupancy arrows then step
one month at a time in every view; on the Staffing tab (no calendar) the panel keeps its own month and
steps six months in the month view. Capacity per person follows "Public holidays and
vacation" below (changed 2026-12-22). Limits: part-time work is not modelled (no per-person weekly
hours), only named people count, and only occurrences with a date.

### Public holidays and vacation (2026-12-22)

A day on which a person cannot work has **no capacity** (`src/lib/availability.ts`): weekends, Dutch
public holidays and the person's own vacation. Everything that used a flat "8 h per day" now asks this
instead: the occupancy view (capacity per person = the sum of their days), the 8-hour warnings (calendar
days, the lists above the calendars, the Staffing tab) and the weekday spreading of ranges. Planning aid
only: hours and price never change.

- **Public holidays** (`src/lib/holidays.ts`) are worked out per year, not typed in: Nieuwjaarsdag, Eerste
  and Tweede Paasdag (Easter by the Meeus/Jones/Butcher algorithm), Koningsdag (27 April; 26 April when the
  27th is a Sunday), Hemelvaartsdag, Eerste and Tweede Pinksterdag, Eerste and Tweede Kerstdag. Decided:
  **Bevrijdingsdag** (5 May) only in years divisible by 5, because most employers give that day off only
  then (some CAOs differ); **Goede Vrijdag** is not an official public holiday and is left out. Nothing is
  region-specific, and Dutch only - a colleague abroad would need their own list. The Team page lists the
  current and next year so it is visible what counts.
- **Vacation / leave** per person on the Team page (`TeamMember.absences`, a JSON list of
  `{ id, from, to, label? }`, both ends included; migration `20261222120000_add_team_member_absences`).
  Entered per period, not per day. Archiving a person keeps their entries.
- **Calendars** (Planning tab and dashboard): a public holiday is tinted grey with its name in the cell,
  and "Off: Anna, Bob" lists the people on vacation that day (all non-archived people, not only those in
  the proposal). A person planned on a day off gets the same amber warning as an overbooked day, saying
  why ("8h · vacation").
- **Planning rules that follow**: a block of more than 8 hours moves on to the next *working* day, so a
  12 h block starting Thursday 24 Dec 2026 gets its second part on Monday 28 Dec (not on Christmas); a
  range's hours are spread over its working days, public holidays excluded (a range with no working day at
  all keeps every day). Vacation does **not** move blocks - it is per person and only warns.
- **Occupancy**: a day off has capacity 0, so the percentage is over the working days that are left; on a
  day off that still has hours the view shows the hours (red), in any mode. A week or month entirely off
  with hours planned shows the hours too.
- **Limits**: no half days, no part-time schedule, no sick leave tracking; vacation is not shown in the
  client-facing Proposal Summary; blocks already on a public holiday in saved estimations are not moved,
  they just get the warning.

### Vacation planned on the calendar; school holidays (2026-12-22)

**Vacation on the calendar.** Both calendars (Planning tab and dashboard) have a "Plan vacation" button
(`VacationPlanner.tsx`, `src/lib/absences.ts`): switch it on, pick a person, click the first and the last day
(the same day twice = one day). It writes the same `TeamMember.absences` as the Team page, so the occupancy,
warnings and "Off: ..." notes follow at once. Starting on a day that is already marked **clears** the days up to
the second click instead (cutting a period in the middle gives two); periods that overlap or touch are merged
into one. Escape cancels a half-made selection. Planning on a vacation day stays allowed (decided
2026-12-22): blocks do not move, there is only the warning. Capacity only: hours and price never change.
On both calendars a working day on which someone has vacation is tinted light sky with a sky bar on
the left, and each person off gets their own sky pill with their name (changed 2026-12-22: it used to be a
small grey "Off: names" line that was easy to miss); weekends and public holidays inside a period show nothing.
Shown from the Planning tab inside an open estimation too; the editor keeps its own copy of the team, so
the change is visible there without a reload.

**School holidays.** The calendars show the Dutch school holidays (voorjaars-, mei-, zomer-, herfst- and
kerstvakantie) of one region as a violet label in the day cell; a "School holidays" select picks the region
(Noord / Midden / Zuid, default Midden, or Off) and is remembered in this browser, not per estimation.
Information only (decided 2026-12-22): a school holiday does not mean anyone is off, so it has **no effect on
capacity**, warnings, hours or price. Unlike Easter these cannot be calculated: OCW fixes them per year and
region, so the published dates are listed in `src/lib/schoolHolidays.ts` (2026-2027 and 2027-2028 in full,
2028-2029 only herfst, kerst and the 2029 summer; nothing yet for voorjaars-/meivakantie 2029). Extend the
list when a new year is published. Voorjaars- and herfstvakantie are advice dates (schools may deviate, the
label's tooltip says so); mei, zomer and kerst are fixed (schools may extend the meivakantie by a week).
**Verification caveat:** rijksoverheid.nl cannot be fetched from the build environment, so the dates were
taken from search-engine extracts of the rijksoverheid.nl overview pages, not read from the pages
themselves; check them against the official overview before relying on them. The school holidays of 2026
before October are not included (past).

### No planning on weekends (2026-12-22)

Planning never lands on a Saturday or Sunday. The date functions in `src/lib/planning.ts`
(`setOccurrenceDate`, `setOccurrenceEndDate`, `scheduleOccurrenceOn`, `shiftOccurrence`, `setOccurrencePartDate`)
return the data untouched when a start, end or placed part would fall on a weekend - for a dragged range
that includes its end and any moved parts. The Planning tab shows a notice
(`WEEKEND_PLANNING_TEXT`) instead of changing anything, also for the start/end date fields on a card; the
dashboard shows the same text and the PATCH route answers 422 `weekend`. Weekend cells carry light stripes in both
calendars. The rule is on *input*: occurrences already saved on a weekend are not moved (they sit in a striped
cell; move them by hand). Public holidays, vacation and company days are different: they only warn, a block can
still be planned on them.

### Company days: a day off for the whole team (2026-12-22)

Next to public holidays and a person's own vacation there are **company days** (`TeamState.daysOff`, one list for
the whole team, table `TeamSettings`, migration `20261222150000_add_team_settings`, `PUT /api/team/days-off`
replaces the list). Each has a from/to and a **name** (e.g. "Company day", "Closed between the holidays").
They are entered on the Team page ("Company days (whole team)") or straight on a calendar: "Plan vacation" ->
person select -> **Whole team (company day)** -> name -> first and last day (same click rules as vacation; clearing
works on every name). Periods merge only when they overlap/touch **and share the same name**.

- Everyone has no capacity on such a day (`dayOffReason` returns `company`, text "company day"): the occupancy
  view, the 8-hour/day-off warnings and the Staffing tab skip it. Capacity only: hours and price never change.
- Both calendars show the name in an indigo pill and tint the cell; individual vacation pills are not repeated
  on that day (everyone is off anyway).
- **Limit**: a block over 8 hours still moves to the next day by weekdays and public holidays only
  (`nextWorkday` / `workDays` know no team), so its second part can land on a company day; the warning shows it.

### Dashboard calendar: client filter (2026-12-22)

"Client" select on the dashboard calendar: shows only the proposals of one company (several projects or SOWs of the
same client together; names are matched case-insensitively and without spaces at the ends, the option shows how
many proposals). While a client is selected a block's first line is the project name (falls back to the client
name) so the proposals can be told apart; the colour is per proposal as before. Like the people filter it only
changes what is drawn: warnings, the occupancy panel and "Plan from" keep using the full list.

### Planning proposal: automatic, tentative planning (2026-12-30)

The Planning tab can work out a planning itself ("Maak voorstel", `src/lib/autoPlan.ts`,
`AutoPlanCard.tsx`): every activity without a date gets one, marked **tentative**
(`occurrenceTentative` on the line). Planning aid only: hours, price and people never change.

- **Tentative vs. firm.** A tentative date counts everywhere like any date (occupancy, warnings, other
  proposals, Gantt), but is drawn dashed with "voorlopig", also on the dashboard and in the client-facing
  Planning overview (with a note), and is `tentative: true` in the JSON export. Moving it by hand or
  confirming it makes it firm. A new proposal replaces tentative dates only; discarding puts back a month
  that had been picked.
- **Method.** Each activity goes on the earliest days that fit, longest remaining chain of work first. A
  short, feasible planning, not a proven shortest one.
- **Order** (`STAGES` in `autoPlan.ts`; proposals read from the template, not confirmed with the team):
  phases 1, 2, 3; assessments before the implementations; in a hub: kick-off, workshops, build, validation,
  training, final check-in, go-live. The test load waits for the hub build, and the hubs' final check-in
  and go-live wait for the data migration. Preparation ends before its session; the write-up is on or after it.
- **Limits.** 8 h per person per day over all proposals (or won projects only), a chosen maximum per day on
  this project and of client sessions per week (never two on one day), vacation, holidays and company days.
- **Gets no date**: risk buffers (shown as hours that can make the project longer), retainers and project
  management lines, integrations. **Not known**: the client's availability, part-time days, Google/Outlook.
- `npx tsx scripts/verify-auto-plan.ts` re-checks all these rules on random estimations; run it after a change.

### Sign-in with Google (2026-12-31)

The app was open to anyone with the link. It now needs a Google account of the `elixir-solutions.nl`
Workspace (checked on Google's `hd` claim, not on the email text; `src/lib/auth.ts`), or one of the
full addresses in the Vercel setting `EXTRA_ALLOWED_EMAILS`. Everyone who can sign in
can see and change everything: there are no roles. A session lasts 7 days. Each saved version records who saved it
("Saved by" in the version history); older versions show a dash. Scripts that called the API without signing in
no longer work. A new page or API route must do its own check: see "Sign-in" in the README.

### Staffing tab - bezetting per role and per person (2026-12-17)

A "Staffing" (Bezetting) tab, always shown (not tied to the Planning toggle:
the split per role/person needs no dates), adds up the hours per role and per person from the
assignments above - `computeCapacity` in `src/lib/capacity.ts`. Read-only;
nothing feeds back into any total.

- **Hours**: one assignee row on one occurrence is one *slot*, worth
  (standard effort + complexity) hours (x months on a retainer). That is the
  same formula as Final Effort = (std + complexity) x people x occurrences,
  so assigned + not-assigned slots always add up to the activities' hours.
  Slots nobody was assigned to (line needs 2 people, 1 named) are shown as
  **Not assigned**, never silently dropped.
- **Naming more people than the line's People field** is allowed but flagged:
  those hours are not in the estimation's budget.
- **Timing**: hours sit in the month of the occurrence's *start* date; no date
  = "No date yet". A person with more than 8 hours on one day is flagged
  (`HOURS_PER_DAY`) - a rule of thumb, because Team has no capacity or
  availability field. Add one if real overbooking checks are wanted. Since
  2026-12-22 the per-day check spreads a multi-day occurrence's hours over the
  weekdays of its range (`workDays`), the same as the Planning calendar's
  warning; before, all hours counted on the start day. The monthly figures
  still use the start date.
- **A person's role** is the row's role, else their usual role from the Team
  page; a person without either goes in "Person without a role"; a role with
  no named person goes in "Role without a person yet".
- **Not included**: percentage-based project management (not a line, so not
  attributable - shown as its own figure; add an explicit Project Management
  line to have it staffed) and the Third Party / ElixirSync integrations
  (no occurrences or assignees).
- The same figures go into the Claude data block (section "Bezetting").

### Opportunity phase "Forecasted" (2026-12-21)

A new opportunity phase **Forecasted** sits between "Contract sent" and
"Closed won" (order = `OPPORTUNITY_PHASES` in `src/lib/types.ts`; the
Postgres enum got the value `BEFORE 'CLOSED_WON'` in migration
`20261221090000_add_forecasted_phase`, so its own order matches). Teal badge,
label "Forecasted" in both languages (`OPPORTUNITY_PHASE_STYLES`). The phases
are still a fixed list in code, not editable in the app: adding one means the
Prisma enum, `types.ts`, `style.ts` and the Zod enum in `validation.ts`.

**Meaning** (decided 2026-12-21): the chance of winning is very high, but
there is no signature yet. The sales owner counts these deals in their own
forecast. Hence no behaviour is attached: it does not lock the Planning tab
(that is for after a contract is out: "Contract sent", "Closed won" or the
Closed Won flag) and dragging a deal to it on the pipeline board does not set
the Closed Won flag - it is not signed. No win percentage per phase either
(not needed yet); the app has none for any phase. The dashboard board shows a total
per phase column, a **Forecast** line and one "Total pipeline" over every deal
except Closed lost (changed 2026-12-21; a deal flagged Closed Won stays in). Forecast = deals in phase Forecasted plus deals that
are won (phase Closed won, or the Closed Won flag), each counted once, with
the two parts shown next to it; Closed lost and the earlier phases are left
out (`PipelineBoard.tsx`). Neither line is shown on the List view.

### Claude prompts tab (2026-12-17)

An editor tab (nav item "Claude prompts") with three ticking prompts - **SOW**,
**Proposal (Google Doc)**, **Proposal slides (Elixir Slides in Claude Design)**
- whose ticks and any text edits are saved with the estimation
(`claudePrompts`). Ticked prompts are bundled with a data block (client,
totals, workstreams with all-inclusive session rows, planning with people,
team) built by `buildClaudeContext` (`src/lib/claudeExport.ts`) on top of the
same export model as the Excel/JSON export, so the numbers reconcile. Copy
or download as `.md`.

Default prompt texts live in `src/lib/claudePrompts.ts` (Dutch, output
language and client/project as placeholders). Decisions: they tell Claude to
copy numbers exactly and never recompute, to mark gaps `[TE BEVESTIGEN]`
instead of inventing facts (client quotes, references, terms), to treat
sessions/interviews as all-inclusive, and to follow the Elixir skills
(`elixir-brand-foundation`, `elixir-document-branding`,
`elixir-proposal-writer`, `elixir-sales-deck`) "if available" rather than
duplicating their house style. Changing the wording of a default does not
change prompts someone already edited.

### Workstream label: "Business Assessment" → "Assessment & Scoping" (2026-11-06)

The `business_assessment` workstream's label changed from "Business
Assessment" to "Assessment & Scoping" (`label` on the workstream in
`src/lib/templates.ts`, identical in `en`/`nl` — same convention as
"Technical Assessment"). Earlier sections of this document still say
"Business Assessment" where they describe decisions made under that name;
that history isn't rewritten, only this file's own usage going forward.
The key (`business_assessment`), line item ids, and all comment/topic text
are unchanged — only the workstream's own display label moved. Already
saved estimations get the new label through the one-time
`/api/admin/backfill-workstream-label` route (same pattern as the
Sales/Marketing workshop-title backfill): it patches a workstream's label
only while it's still exactly the old text, so an estimation whose label
was manually edited is left alone. Delete that route once it's been run
against production.

## Uni-dimensional vs. multi-dimensional projects

A **dimension** = one HubSpot hub in scope (Sales, Service, Marketing, CMS,
DealHub).

- **Uni-dimensional project**: exactly one hub is in scope.
- **Multi-dimensional project**: two or more hubs are in scope together.

Some line items only make sense, or only carry their full described effort,
in one of these two situations. Tag those items so estimators (human or
Claude) don't apply them where they don't belong. Two tags to use verbatim,
next to the relevant line item or rule:

- `Only for uni-dimensional projects`
- `Only for multi-dimensional projects`

Untagged items apply regardless of how many hubs are in scope.

### Confirmed tags (V2 workbook — no longer in the template)

**V3 update (2026-10-09):** the V3 workbook removed all four tagged items
below and replaced the workshop-vs-presentation split with a single
"Fit Gap Analysis & Solution Design" session (3h) + setup (4h), untagged.
V3 contains no "Only for..." tags at all, so the current template has none.
Estimations created from the V2 template still carry these tags, and the app
still renders them as a badge. Whether dropping the uni/multi-dimensional
distinction was intended has not been confirmed with the Elixir team.

Verified directly against the V2 spreadsheet's Comment column (not
inferred) — these were the *only* four "Only for..." tags in that
workbook, all in Business Assessment, rendered as a small badge next to the
Topic in the app (WorkstreamPanel and Proposal Summary):

| Line item | id | Tag |
|---|---|---|
| Solution design workshop | `business_assessment-6-solution-design-workshop` | `Only for uni-dimensional projects` |
| Assessment presentation | `business_assessment-7-assessment-presentation` | `Only for multi dimensional projects` |
| Create solution design & user stories | `business_assessment-8-create-solution-design-user-stories` | `Only for uni-dimensional projects` |
| Prepare assessment presentation | `business_assessment-9-prepare-assessment-presentation` | `Only for multi dimensional projects` |

Reading of the pattern: a uni-dimensional (single-hub) project wraps up
Business Assessment with a **workshop** (solution design workshop + desk
work to turn it into a design/user stories). A multi-dimensional (2+ hubs)
project instead wraps up with a **presentation** (assessment presentation +
desk work to prepare it) — presumably because a cross-hub outcome needs a
formal readout rather than a single working session. This is a reading of
the source data, not confirmed with the Elixir team — check before treating
it as a hard rule for *why*, even though the tags themselves are directly
from the sheet.

Note: an earlier version of this section listed "Sales Implementation →
Sales & marketing alignment" as `Only for multi-dimensional projects`. That
was this document's own inference, not sourced from the spreadsheet — the
source workbook has no such tag anywhere outside Business Assessment.
Retracted (2026-09-18); that item remains untagged below.

### Not yet reviewed

No line item in the V3 workbook carries an "Only for..." tag (and none
outside Business Assessment did in V2). That doesn't mean none of them are
dimension-specific in practice (e.g. V2's "Sales & marketing alignment"
session, dropped in V3, clearly only meant something with both Sales and
Marketing Hub in scope) — it means the spreadsheet never tagged it. Treat
any such item as untagged/applies-regardless until someone makes an
explicit business decision to tag it, and documents that decision here with
a one-line justification the same way the confirmed entries above are
documented. Guessing a tag onto an item without checking is worse than
leaving it untagged.
