import type { CatalogRow, PriceVersion } from "@/lib/prices";

/**
 * Real shapes from the backend's captures (docs/fe-captures/admin in the backend repo):
 * 146-pricing-update / 149-pricing-list (versions) and 913-admin-catalog-doctor-priced (catalogue rows).
 */
export const V2: PriceVersion = {
  base_fee: 6500.0,
  platform_fee_percent: 10.0,
  multipliers: { nurse: 1.0, doctor: 2.0 },
  surge_pricing: true,
  surge_multiplier: 1.5,
  discount: 0.0,
  id: "35727fd8-5030-48d5-b98f-b11bcdcfbe14",
  created_at: "2026-10-07T20:40:03.790260",
  updated_at: "2026-10-07T20:40:03.790260",
};

export const V1: PriceVersion = {
  base_fee: 5000.0,
  platform_fee_percent: 10.0,
  multipliers: { nurse: 1.0, doctor: 2.0 },
  surge_pricing: false,
  surge_multiplier: 1.0,
  discount: 0.0,
  id: "37fab89f-6286-4aa0-b23f-fcd28bd7096b",
  created_at: "2026-10-07T20:40:03.779220",
  updated_at: "2026-10-07T20:40:03.779220",
};

const row = (r: Partial<CatalogRow> & Pick<CatalogRow, "service_type" | "display_name" | "sort_order">): CatalogRow => ({
  enabled: false,
  mode: "home",
  min_minutes: 60,
  step_minutes: 30,
  max_minutes: 1440,
  priced: false,
  bookable: false,
  updated_at: "2026-11-08T21:03:42.005239",
  updated_by: null,
  ...r,
});

/** Capture 913: nurse on and bookable, doctor priced but off, the other three unpriced and off. */
export const CATALOG: CatalogRow[] = [
  row({ service_type: "nurse", display_name: "Nurse visit", sort_order: 10, enabled: true, priced: true, bookable: true }),
  row({ service_type: "doctor", display_name: "Doctor visit", sort_order: 20, priced: true }),
  row({ service_type: "physiotherapist", display_name: "Physiotherapy visit", sort_order: 30 }),
  row({ service_type: "caregiver", display_name: "Caregiver visit", sort_order: 40 }),
  row({ service_type: "nutritionist", display_name: "Nutrition consult", sort_order: 50, min_minutes: 30 }),
];

/** Capture 903: enabling a service that has no multiplier. */
export const NO_PRICE_DETAIL = {
  detail: {
    code: "service_has_no_price",
    message: "This service has no price yet. Set its multiplier in Pricing first, then enable it.",
  },
};

/** Capture 147: the version being edited is no longer the latest. */
export const SUPERSEDED_DETAIL = {
  detail: "A newer pricing version exists (35727fd8-5030-48d5-b98f-b11bcdcfbe14); reload it and edit that one",
};
