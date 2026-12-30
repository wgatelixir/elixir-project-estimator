import { z } from "zod";

const localizedStringSchema = z.object({
  en: z.string(),
  nl: z.string(),
});

const complexityTableEntrySchema = z.object({
  hours: z.number(),
  comment: localizedStringSchema.nullable().optional(),
});

const complexityTableSchema = z.record(z.string(), complexityTableEntrySchema);

const phaseSchema = z.union([z.literal(1), z.literal(2), z.literal(3)]).nullable().optional();
const stageSchema = z.enum(["proposal", "closed_won"]).optional();

const assigneeSchema = z.object({ roleId: z.string().nullable(), personId: z.string().nullable() });

const standardLineItemSchema = z.object({
  id: z.string(),
  activity: z.enum([
    "Session",
    "Preparation",
    "Wrap-up",
    "Interview",
    "Setup",
    "Risk Buffer",
    "Desk work",
    "Consulting",
    "Development",
    "Support",
    "Project Management",
    // Legacy literals kept accepted (never produced after normalization) so a
    // stale pre-deploy tab's PUT isn't rejected across a deploy. See
    // migrateActivityTypes.ts for the client-side rewrite to the above.
    "Session Prep",
    "Recap",
    "Interview Setup",
    "Interview Recap",
  ]),
  hourlyRate: z.number().nonnegative().nullable().optional(),
  topic: localizedStringSchema,
  standardEffort: z.number(),
  peopleCount: z.number().nullable().optional(),
  occurrences: z.number().nullable().optional(),
  plannedDates: z.array(z.string().nullable()).nullable().optional(),
  occurrenceTopics: z.array(localizedStringSchema.nullable()).nullable().optional(),
  occurrenceEndDates: z.array(z.string().nullable()).nullable().optional(),
  occurrencePartDates: z.array(z.array(z.string()).nullable()).nullable().optional(),
  plannedMonths: z.array(z.string().nullable()).nullable().optional(),
  occurrenceTentative: z.array(z.object({ month: z.string().nullable() }).nullable()).nullable().optional(),
  occurrenceParentLinks: z.array(z.number().int().nullable()).nullable().optional(),
  assignees: z.array(assigneeSchema).optional(),
  assigneesAuto: z.boolean().nullable().optional(),
  occurrenceAssignees: z.array(z.array(assigneeSchema).nullable()).nullable().optional(),
  // Deprecated first-version fields - still accepted so a stale pre-deploy tab can't fail validation; rewritten into `assignees` on load.
  assignedRoleId: z.string().nullable().optional(),
  assignedPersonId: z.string().nullable().optional(),
  occurrenceRoleIds: z.array(z.string().nullable()).nullable().optional(),
  occurrencePersonIds: z.array(z.string().nullable()).nullable().optional(),
  pmPercent: z.number().min(0).max(1).nullable().optional(),
  complexityTable: z.enum(["session", "setup"]),
  complexity: z.string(),
  rangeLow: z.string().nullable().optional(),
  rangeHigh: z.string().nullable().optional(),
  linkedTo: z.string().nullable().optional(),
  comment: localizedStringSchema.nullable().optional(),
  enabled: z.boolean(),
  phase: phaseSchema,
});

const workstreamViewStateSchema = z.object({
  activityFilter: z.string().optional(),
  showOnlyEnabled: z.boolean().optional(),
});

const standardWorkstreamSchema = z.object({
  key: z.string(),
  label: localizedStringSchema,
  phase: phaseSchema,
  stage: stageSchema,
  order: z.number().nullable().optional(),
  custom: z
    .object({
      type: z.enum(["support", "change_requests", "continuous_improvement", "other"]),
      retainerMonths: z.number().int().positive().max(120).nullable(),
    })
    .optional(),
  enabled: z.boolean(),
  hourlyRate: z.number().nonnegative(),
  pmPercent: z.number().min(0).max(1).nullable().optional(),
  items: z.array(standardLineItemSchema),
  sessionComplexity: complexityTableSchema,
  setupComplexity: complexityTableSchema,
  viewState: workstreamViewStateSchema.optional(),
});

const thirdPartyLineItemSchema = z.object({
  id: z.string(),
  activity: z.enum(["Session", "Setup"]),
  topic: localizedStringSchema,
  from: z.string().nullable().optional(),
  to: z.string().nullable().optional(),
  complexity: z.string(),
  enabled: z.boolean(),
});

const thirdPartyIntegrationSchema = z.object({
  enabled: z.boolean(),
  phase: phaseSchema,
  stage: stageSchema,
  hourlyRate: z.number().nonnegative(),
  items: z.array(thirdPartyLineItemSchema),
  sessionComplexity: complexityTableSchema,
  setupComplexity: complexityTableSchema,
  subscriptionQty: z.number().nonnegative(),
  subscriptionUnitPrice: z.number().nonnegative(),
});

const elixirSyncLineItemSchema = z.object({
  id: z.string(),
  label: z.string(),
  optimistic: z.number(),
  pessimistic: z.number(),
  realistic: z.number(),
});

const elixirSyncStreamSchema = z.object({
  id: z.string(),
  label: z.string(),
  included: z.boolean(),
  items: z.array(elixirSyncLineItemSchema),
});

const elixirSyncIntegrationSchema = z.object({
  enabled: z.boolean(),
  phase: phaseSchema,
  stage: stageSchema,
  hourlyRate: z.number().nonnegative(),
  streams: z.array(elixirSyncStreamSchema),
  subscriptionQty: z.number().nonnegative(),
  subscriptionUnitPrice: z.number().nonnegative(),
});

const hubspotLicenseApplicabilitySchema = z.object({
  newEmeaCustomerSinceOct2026: z.boolean().nullable(),
  existingHubSpotCustomer: z.boolean().nullable(),
  beneluxOrNordicsPilot: z.boolean().nullable(),
  newPortalUnderExistingMultiPortal: z.boolean().nullable(),
});

const hubspotLicenseSchema = z.object({
  enabled: z.boolean(),
  applicability: hubspotLicenseApplicabilitySchema,
  edition: z.enum(["starter", "professional", "enterprise"]),
  gtmSeats: z.number().nonnegative(),
  opsSeats: z.number().nonnegative(),
  viewOnlySeats: z.number().nonnegative(),
  expectedRecords: z.number().nonnegative(),
  expectedEmailsPerMonth: z.number().nonnegative(),
  expectedCreditsPerMonth: z.number().nonnegative(),
  notes: z.string(),
});

export const estimationStateSchema = z.object({
  locale: z.enum(["en", "nl"]),
  standardWorkstreams: z.array(standardWorkstreamSchema),
  thirdPartyIntegration: thirdPartyIntegrationSchema,
  elixirSyncIntegration: elixirSyncIntegrationSchema,
  pmRate: z.number().nonnegative(),
  pmPercent: z.number().min(0).max(1),
  serviceRate: z.number().nonnegative(),
  hubspotLicense: hubspotLicenseSchema,
  planningEnabled: z.boolean().optional(),
  activeTab: z.string().optional(),
  ganttExpandedKeys: z.array(z.string()).optional(),
  projectManagers: z.array(assigneeSchema).optional(),
  roleCast: z.record(z.string(), z.string().nullable()).optional(),
  claudePrompts: z
    .object({
      selected: z.record(z.string(), z.boolean()),
      overrides: z.record(z.string(), z.string()).optional(),
    })
    .optional(),
});

export const estimationMetaSchema = z.object({
  clientName: z.string().trim().min(1, "Client name is required"),
  projectName: z.string().trim().optional().nullable(),
  ownerName: z.string().trim().optional().nullable(),
  status: z.enum(["DRAFT", "FINAL"]).optional(),
  opportunityPhase: z
    .enum([
      "QUALIFIED_TO_BUY",
      "DEMO_SCHEDULED",
      "PROPOSAL_SENT",
      "DECISION_MAKER_BOUGHT_IN",
      "CONTRACT_SENT",
      "FORECASTED",
      "CLOSED_WON",
      "CLOSED_LOST",
    ])
    .optional(),
  closedWon: z.boolean().optional(),
  // "" clears the deadline - routes map it to null before writing to Prisma.
  closedWonDeadline: z.string().trim().optional().nullable(),
});

export const createEstimationSchema = estimationMetaSchema;

export const updateEstimationSchema = estimationMetaSchema.partial().extend({
  data: estimationStateSchema.optional(),
});

export const createTeamRoleSchema = z.object({ name: z.string().trim().min(1).max(80) });
export const updateTeamRoleSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  archived: z.boolean().optional(),
});
export const createTeamMemberSchema = z.object({
  name: z.string().trim().min(1).max(80),
  roleId: z.string().nullable().optional(),
});
export const absenceSchema = z
  .object({
    id: z.string().min(1).max(64),
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    label: z.string().trim().max(80).optional(),
  })
  .refine((a) => a.to >= a.from, { message: "to must be on or after from" });
export const teamDaysOffSchema = z.object({
  daysOff: z
    .array(
      absenceSchema.and(z.object({ label: z.string().trim().min(1).max(80) }))
    )
    .max(200),
});
export const updateTeamMemberSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  roleId: z.string().nullable().optional(),
  archived: z.boolean().optional(),
  absences: z.array(absenceSchema).max(200).optional(),
});
