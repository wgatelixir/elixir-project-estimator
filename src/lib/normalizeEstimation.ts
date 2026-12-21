import type { EstimationState } from "./types";
import { createDefaultHubSpotLicenseState } from "./hubspotPricing";
import { DEFAULT_SERVICE_RATE } from "./templates";
import { migrateLegacyLocaleFields } from "./migrateLegacyLocale";
import { migrateActivityTypes } from "./migrateActivityTypes";
import { migrateAssignees } from "./migrateAssignees";
import { backfillTemplateLinks } from "./lineLinks";
import { refreshTemplateComments } from "./templateComments";

// Migrates topic/label/comment fields saved before bilingual support
// existed (see migrateLegacyLocale.ts for why that needs a real template
// lookup, not just string-duplication), rewrites pre-merge activity
// literals (see migrateActivityTypes.ts), and backfills `hubspotLicense` /
// `locale` for estimations saved before those fields existed - rather than
// requiring another DB migration for fields that default to "not included"
// / "English" anyway.
export function normalizeEstimationState(data: EstimationState): EstimationState {
  return {
    ...refreshTemplateComments(backfillTemplateLinks(migrateLegacyLocaleFields(migrateActivityTypes(migrateAssignees(data))))),
    hubspotLicense: data.hubspotLicense ?? createDefaultHubSpotLicenseState(),
    locale: data.locale ?? "en",
    serviceRate: data.serviceRate ?? DEFAULT_SERVICE_RATE,
  };
}
