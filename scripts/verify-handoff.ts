// Checks the estimator -> Projects hand-off (src/lib/export/handoff.ts) on a
// fabricated estimation: phase gate, stable IDs, planning, and that the file
// reconciles with the editor totals. Run: npm run verify-handoff
import assert from "node:assert/strict";
import { createDefaultEstimationState } from "../src/lib/templates";
import { computeEstimationTotals } from "../src/lib/calculations";
import { setOccurrenceDate } from "../src/lib/planning";
import { normalizeEstimationState } from "../src/lib/normalizeEstimation";
import { OPPORTUNITY_PHASES, type EstimationState, type OpportunityPhase } from "../src/lib/types";
import {
  buildProjectHandoff,
  handoffFileBaseName,
  HandoffNotAllowedError,
  HANDOFF_FORMAT,
  HANDOFF_SCHEMA_VERSION,
  isHandoffPhase,
  type HandoffSource,
} from "../src/lib/export/handoff";

const NOW = new Date("2026-12-21T10:00:00Z");

function fabricated(): EstimationState {
  const state = createDefaultEstimationState();
  // Three workstreams in, one of them already sold, one with a scheduled session.
  state.standardWorkstreams.forEach((ws, i) => {
    ws.enabled = i < 3;
  });
  state.standardWorkstreams[0].stage = "closed_won";
  const ws1 = state.standardWorkstreams[1];
  const line = ws1.items.find((it) => it.enabled) ?? ws1.items[0];
  state.standardWorkstreams[1] = setOccurrenceDate(ws1, line.id, 0, "2027-02-03");
  return normalizeEstimationState(state);
}

function source(overrides: Partial<HandoffSource> = {}): HandoffSource {
  return {
    estimateId: "est_fabricated_001",
    version: 4,
    clientName: "Voorbeeld B.V.",
    projectName: "CRM uitrol",
    ownerName: "Test Eigenaar",
    status: "FINAL",
    opportunityPhase: "CLOSED_WON",
    closedWonDeadline: "2027-01-15T00:00:00.000Z",
    data: fabricated(),
    ...overrides,
  };
}

let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  ok  ${name}`);
}

console.log("Hand-off checks (fabricated data):");

check("phase gate: only FORECASTED and CLOSED_WON export", () => {
  for (const phase of OPPORTUNITY_PHASES) {
    const allowed = phase === "FORECASTED" || phase === "CLOSED_WON";
    assert.equal(isHandoffPhase(phase), allowed, phase);
    if (allowed) {
      assert.equal(buildProjectHandoff(source({ opportunityPhase: phase }), NOW).phase, phase);
    } else {
      assert.throws(() => buildProjectHandoff(source({ opportunityPhase: phase as OpportunityPhase }), NOW), HandoffNotAllowedError, phase);
    }
  }
});

const file = buildProjectHandoff(source(), NOW);

check("fixed envelope: format, schemaVersion, estimateId, version", () => {
  assert.equal(file.format, HANDOFF_FORMAT);
  assert.equal(file.schemaVersion, HANDOFF_SCHEMA_VERSION);
  assert.equal(file.estimateId, "est_fabricated_001");
  assert.equal(file.version, 4);
  assert.equal(file.exportedAt, NOW.toISOString());
  assert.equal(file.project.closedWonDeadline, "2027-01-15");
  assert.equal(file.project.clientName, "Voorbeeld B.V.");
});

check("only enabled workstreams, with unique stable ids", () => {
  const ids = file.workstreams.map((w) => w.id);
  assert.ok(ids.length >= 3);
  assert.equal(new Set(ids).size, ids.length);
  const enabledKeys = source().data.standardWorkstreams.filter((w) => w.enabled).map((w) => w.key);
  for (const k of enabledKeys) assert.ok(ids.includes(k), `missing ${k}`);
});

check("ids survive a rename of the workstream", () => {
  const renamed = source();
  renamed.data.standardWorkstreams[0].label = { en: "Renamed on purpose", nl: "Bewust hernoemd" };
  const again = buildProjectHandoff(renamed, NOW);
  assert.equal(again.workstreams[0].id, file.workstreams[0].id);
  assert.notEqual(again.workstreams[0].name, file.workstreams[0].name);
});

check("reconciles with the editor totals (hours and EUR)", () => {
  const totals = computeEstimationTotals(source().data);
  const sumWork = file.workstreams.reduce((a, w) => a + w.budget, 0);
  const sumPm = file.workstreams.reduce((a, w) => a + w.pmBudget, 0);
  assert.ok(Math.abs(sumWork + sumPm + file.budget.subscriptions - file.budget.total) < 0.05);
  assert.ok(Math.abs(file.budget.total - totals.grandTotalPrice) < 0.05);
  assert.ok(Math.abs(file.budget.totalHours - totals.totalEffortHours) < 0.05);
  for (const w of file.workstreams) {
    assert.ok(Math.abs(w.hours * w.rate - w.budget) < 0.05 + w.hours * 0.005, `${w.id} hours x rate`);
    assert.ok(Math.abs(w.budget + w.pmBudget - w.totalBudget) < 0.02, `${w.id} total`);
  }
});

check("stage per workstream and closed won / proposal split add up", () => {
  assert.equal(file.workstreams[0].stage, "closed_won");
  assert.ok(Math.abs(file.budget.closedWon + file.budget.proposal - file.budget.total) < 0.05);
});

check("planning: a scheduled session gives start/end and slot counts", () => {
  const planned = file.workstreams.find((w) => w.planning.start);
  assert.ok(planned, "no workstream with a planned date");
  assert.equal(planned.planning.start, "2027-02-03");
  assert.ok(planned.planning.end && planned.planning.end >= "2027-02-03");
  assert.ok(planned.planning.plannedSlots >= 1 && planned.planning.plannedSlots <= planned.planning.totalSlots);
  assert.equal(file.planning.start, "2027-02-03");
  const unplanned = file.workstreams.find((w) => w.planning.plannedSlots === 0 && w.id !== planned.id);
  assert.ok(unplanned && unplanned.planning.start === null && unplanned.planning.end === null);
});

check("deterministic: same version + same clock = identical bytes", () => {
  assert.equal(JSON.stringify(buildProjectHandoff(source(), NOW)), JSON.stringify(file));
});

check("normalising an already-normalised state changes no number", () => {
  const once = source().data;
  const twice = normalizeEstimationState(once);
  assert.equal(computeEstimationTotals(once).grandTotalPrice, computeEstimationTotals(twice).grandTotalPrice);
});

check("file name carries the version", () => {
  assert.equal(handoffFileBaseName({ clientName: "Voorbeeld B.V.", projectName: "CRM uitrol", version: 4 }), "voorbeeld-b-v-crm-uitrol-project-handoff-v4");
});

console.log(`\n${passed} checks passed.`);
